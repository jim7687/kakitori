// Checks the data Kakitori ships: that every file has the shape the app expects, that the files agree with
// each other, and, where the history is at hand, that they still say exactly what Kakitori 1.8.3 carried.
//
//   node tools/validate-data.mjs
//
// Run it after touching anything under src/assets/data or src/data/jlpt-lists.json.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { readDict } from './dict-file.mjs';
import { legacyFile, legacyScript } from './legacy-source.mjs';
import { ROOT } from './root.mjs';

/**
 * What the data holds today. A deliberate change of the data changes these numbers too (the dictionary
 * grows by a few entries with every new JMdict).
 */
const EXPECTED = { kanji: 6413, jlpt: 2222, strokeFiles: 88, strokeChars: 6581, strokePaths: 79479, words: 219368 };
/** The words Kakitori 1.x carried. They keep their places at the head of the dictionary. */
const WORDS_OF_1X = 33501;

const problems = [];
const fail = (message) => {
  if (problems.length < 40) problems.push(message);
};
const read = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
const isStrings = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string');
const single = (text) => typeof text === 'string' && [...text].length === 1;

// --- kanji.json: [character, meanings, on readings, kun readings, strokes, example words]
const kanji = read('src/assets/data/kanji.json');
const known = new Map();
for (const row of kanji) {
  const [c, meanings, on, kun, strokes, words] = Array.isArray(row) ? row : [];
  if (!single(c)) fail(`kanji.json: ${JSON.stringify(c)} is not one character`);
  else if (known.has(c)) fail(`kanji.json: ${c} appears twice`);
  else known.set(c, strokes);
  // (A handful of rare kanji come without an English meaning; the app shows the character in its place.)
  if (!isStrings(meanings)) fail(`kanji.json: ${c} has meanings that are not text`);
  if (!isStrings(on) || !isStrings(kun)) fail(`kanji.json: ${c} has readings that are not text`);
  if (!Number.isInteger(strokes) || strokes < 1) fail(`kanji.json: ${c} has no stroke count`);
  if (!Array.isArray(words) || !words.every((w) => isStrings(w) && w.length === 3)) {
    fail(`kanji.json: ${c} has example words that are not [word, reading, meaning]`);
  }
}

// --- jlpt-lists.json: {"N5": "日一国…"}; every kanji is known and belongs to one level only
const lists = read('src/data/jlpt-lists.json');
const levels = new Map();
if (Object.keys(lists).join() !== 'N5,N4,N3,N2,N1') fail(`jlpt-lists.json: levels are ${Object.keys(lists)}`);
for (const [level, text] of Object.entries(lists)) {
  for (const c of text) {
    if (!known.has(c)) fail(`jlpt-lists.json: ${c} (${level}) is not in kanji.json`);
    if (levels.has(c)) fail(`jlpt-lists.json: ${c} is in ${levels.get(c)} and in ${level}`);
    levels.set(c, level);
  }
}

// --- strokes/<block>.json: {"一": ["M11,54.2c…"]}, one file per block of 256 code points
const strokeDir = join(ROOT, 'src/assets/data/strokes');
const strokeFiles = readdirSync(strokeDir).filter((name) => name.endsWith('.json'));
const drawn = new Map();
let paths = 0;
for (const name of strokeFiles) {
  const block = Number.parseInt(name, 16);
  for (const [c, list] of Object.entries(read(`src/assets/data/strokes/${name}`))) {
    if (!single(c) || c.codePointAt(0) >> 8 !== block) fail(`strokes/${name}: ${c} does not belong in this file`);
    if (!isStrings(list) || !list.length) fail(`strokes/${name}: ${c} has no strokes`);
    // (A few paths open with a lower-case m; SVG reads the first move as absolute either way.)
    else if (!list.every((d) => /^[Mm][\dMmLlCcSsQqTtHhVvAaZz .,-]+$/.test(d))) {
      fail(`strokes/${name}: ${c} has a stroke that is not an SVG path`);
    }
    drawn.set(c, list.length);
    paths += list.length;
  }
}
// Everything a session can ask for must be writable: all JLPT kanji and both syllabaries.
for (const c of levels.keys()) if (!drawn.has(c)) fail(`strokes: ${c} (${levels.get(c)}) has no stroke data`);
for (const [from, to] of [
  [0x3041, 0x3093], // ぁ … ん
  [0x30a1, 0x30f3], // ァ … ン
]) {
  for (let code = from; code <= to; code++) {
    const c = String.fromCodePoint(code);
    // Small ゎ/ヮ and the historic ゐ/ゑ are not taught.
    if (!'ゎヮゐゑヰヱ'.includes(c) && !drawn.has(c)) fail(`strokes: the kana ${c} has no stroke data`);
  }
}

// --- dict/NN.txt: one line per entry in each of five sections (tools/build-dict.mjs describes them)
const dict = readDict();
const { index, forms, readings, glosses, details } = dict.sections;
if (dict.header.format !== 1) fail(`dictionary: format ${dict.header.format}`);
for (const [name, lines] of Object.entries(dict.sections)) {
  if (lines.length !== dict.header.entries)
    fail(`dictionary: ${name} has ${lines.length} lines, not ${dict.header.entries}`);
}
const ids = new Set();
const codes = new Set();
/** For each entry, the ways it is written and read, without their marks. Null where the entry is gone. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: the marks of the file are control characters
const written = (line) => (line ? line.split('\t').map((item) => item.replace(/[\u0001-\u0004]$/, '')) : []);
let id = 0;
let goneOf1x = 0;
const entries = index.map((line, i) => {
  if (!line) {
    if (i < WORDS_OF_1X) goneOf1x++;
    else fail(`dictionary: entry ${i} is empty`);
    if (forms[i] || readings[i] || glosses[i] || details[i]) fail(`dictionary: entry ${i} is gone but has text`);
    return null;
  }
  const [, step, rank] = /^(-?\d+) (\d+)c?k?$/.exec(line) ?? [];
  if (!step) fail(`dictionary: line ${i} of the index is ${JSON.stringify(line)}`);
  id += Number(step);
  if (id <= 0 || ids.has(id)) fail(`dictionary: entry ${i} has the id ${id}, which is not a new one`);
  ids.add(id);
  if (Number(rank) < 1 || Number(rank) > 99) fail(`dictionary: entry ${i} has the rank ${rank}`);
  if (!readings[i] || readings[i].startsWith('\t')) fail(`dictionary: entry ${i} has no reading`);
  const senses = glosses[i].split('\t');
  if (!glosses[i] || senses.some((sense) => !sense)) fail(`dictionary: entry ${i} has an empty sense`);
  const about = details[i].split('\t');
  if (about.length !== senses.length)
    fail(`dictionary: entry ${i} has ${senses.length} senses and ${about.length} details`);
  for (const sense of about) {
    const [pos = '', tags = ''] = sense.split('\u001f');
    for (const code of `${pos};${tags}`.split(';')) if (code) codes.add(code);
  }
  return [...written(forms[i]), ...written(readings[i])];
});
if (ids.size !== dict.header.words) fail(`dictionary: ${ids.size} words, but the header says ${dict.header.words}`);
for (const code of codes) {
  if (!Object.hasOwn(dict.header.labels, code)) fail(`dictionary: the code ${code} has no label`);
}
if (goneOf1x > 40) fail(`dictionary: ${goneOf1x} of the words of 1.x are gone; the base table and JMdict do not agree`);

const found = {
  kanji: kanji.length,
  jlpt: levels.size,
  strokeFiles: strokeFiles.length,
  strokeChars: drawn.size,
  strokePaths: paths,
  words: ids.size,
};
for (const [key, value] of Object.entries(EXPECTED)) {
  if (found[key] !== value) fail(`${key}: expected ${value}, found ${found[key]}`);
}

// --- against Kakitori 1.8.3, read from the commit that released it
let compared = 'not compared with Kakitori 1.8.3 (that commit is not in this clone)';
let html = '';
try {
  html = legacyFile('index.html');
} catch {
  // A shallow clone, or no git at all: the checks above still stand.
}
if (html) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const kd = Object.entries(JSON.parse(legacyScript(html, 'kd'))).map(([c, d]) => [
    c,
    d[1],
    d[2],
    d[3],
    d[4],
    d[5] ?? [],
  ]);
  if (!same(kd, kanji)) fail('kanji.json differs from the kanji data of 1.8.3');
  if (!same(JSON.parse(legacyScript(html, 'jl')), lists)) fail('jlpt-lists.json differs from the lists of 1.8.3');
  const sk = JSON.parse(legacyScript(html, 'sk'));
  const mine = {};
  for (const name of strokeFiles) Object.assign(mine, read(`src/assets/data/strokes/${name}`));
  const keys = Object.keys(sk);
  if (keys.length !== Object.keys(mine).length || !keys.every((c) => same(sk[c], mine[c]))) {
    fail('the stroke files differ from the stroke data of 1.8.3');
  }
  // The dictionary is no longer that of 1.8.3; what has to hold is that its words are still where a link of
  // Kakitori 2.0 expects them.
  const packed = legacyScript(html, 'dict-data').trim().replace(/-/g, '+').replace(/_/g, '/');
  const old = JSON.parse(inflateRawSync(Buffer.from(packed, 'base64')).toString('utf8'));
  if (old.length !== WORDS_OF_1X) fail(`1.8.3 had ${old.length} words, not ${WORDS_OF_1X}`);
  old.forEach((word, i) => {
    const now = entries[i];
    if (now && ![...word[0], ...word[1]].some((form) => now.includes(form))) {
      fail(`dictionary: entry ${i} was ${word[0][0] ?? word[1][0]} in 1.8.3 and is ${now[0]} now`);
    }
  });
  compared = 'kanji, JLPT lists and strokes identical to Kakitori 1.8.3, and its words still in their places';
}

console.log(
  `kanji ${found.kanji} · JLPT ${found.jlpt} · strokes ${found.strokeChars} characters, ${found.strokePaths} paths in ` +
    `${found.strokeFiles} files · words ${found.words} (JMdict of ${dict.header.date}, ${(dict.bytes / 1024 / 1024).toFixed(1)} MB ` +
    `in ${dict.parts.length} parts; ${goneOf1x} words of 1.x are gone)`,
);
if (problems.length) {
  console.error(`\n${problems.join('\n')}\n\ndata check failed`);
  process.exit(1);
}
console.log(`data check passed; ${compared}`);
