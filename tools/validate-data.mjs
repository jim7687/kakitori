// Checks the data Kakitori ships: that every file has the shape the app expects, that the files agree with
// each other, and, where the history is at hand, that they still say exactly what Kakitori 1.8.3 carried.
//
//   node tools/validate-data.mjs
//
// Run it after touching anything under src/assets/data or src/data/jlpt-lists.json.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { legacyFile, legacyScript } from './legacy-source.mjs';
import { ROOT } from './root.mjs';

/** What the data holds today. A deliberate change of the data changes these numbers too. */
const EXPECTED = { kanji: 6413, jlpt: 2222, strokeFiles: 88, strokeChars: 6581, strokePaths: 79479, words: 33501 };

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

// --- dict.json: [written forms, readings, [[part of speech, meaning]…], frequency, flags, common]
const words = read('src/assets/data/dict.json');
words.forEach((entry, i) => {
  const [forms, readings, senses] = Array.isArray(entry) ? entry : [];
  if (!isStrings(forms) || !isStrings(readings) || !readings.length) fail(`dict.json: entry ${i} has no reading`);
  if (!Array.isArray(senses) || !senses.length || !senses.every((s) => isStrings(s) && s.length === 2)) {
    fail(`dict.json: entry ${i} has senses that are not [part of speech, meaning]`);
  }
});

const found = {
  kanji: kanji.length,
  jlpt: levels.size,
  strokeFiles: strokeFiles.length,
  strokeChars: drawn.size,
  strokePaths: paths,
  words: words.length,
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
  const packed = legacyScript(html, 'dict-data').trim().replace(/-/g, '+').replace(/_/g, '/');
  if (inflateRawSync(Buffer.from(packed, 'base64')).toString('utf8') !== JSON.stringify(words)) {
    fail('dict.json differs from the dictionary of 1.8.3');
  }
  compared = 'identical to the data of Kakitori 1.8.3';
}

console.log(
  `kanji ${found.kanji} · JLPT ${found.jlpt} · strokes ${found.strokeChars} characters, ${found.strokePaths} paths in ` +
    `${found.strokeFiles} files · words ${found.words}`,
);
if (problems.length) {
  console.error(`\n${problems.join('\n')}\n\ndata check failed`);
  process.exit(1);
}
console.log(`data check passed; ${compared}`);
