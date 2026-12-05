// Picks real example sentences for the kanji the app can practise.
//
//   gzip -dc .cache/examples/examples.utf.gz | node tools/build-corpus-sentences.mjs
//
// examples.utf is the Tatoeba sentence list distributed by the Electronic Dictionary Research and
// Development Group, indexed to JMdict. Download it from
// https://www.edrdg.org/pub/Nihongo/examples.utf.gz into .cache/examples/ first.
// A sentence is kept only when every word's reading is either written in that index or is the one
// reading JMdict gives, and the result splits cleanly into kanji and okurigana. One-word lines are
// left out. The output is src/data/corpus-sentences.json.
import { createInterface } from 'node:readline';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const rows = JSON.parse(readFileSync(join(ROOT, 'src/assets/data/kanji.json'), 'utf8'));
const info = new Map(rows.map((r) => [r[0], { on: r[2], kun: r[3] }]));
const owned = new Set(rows.map((r) => r[0]));
const KANJI = /[\u3400-\u9fff]/u;
const HIRA = /[\u3040-\u309f]/u;
const SO = new Set('かきくけこさしすせそたちつてとはひふへほぱぴぷぺぽ');
const toHira = (s) => s.replace(/[\u30a1-\u30f6]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

function readingsOf(c) {
  const k = info.get(c);
  if (!k) return [];
  const out = [];
  const add = (r) => {
    const h = toHira(r);
    if (h && [...h].every((ch) => HIRA.test(ch)) && !out.includes(h)) out.push(h);
  };
  for (const on of k.on) add(on);
  for (const kun of k.kun) {
    if (kun.startsWith('-')) continue;
    const [stem = '', okuri = ''] = kun.split('.');
    add(stem.replace(/-$/u, ''));
    if (okuri) add(`${stem.replace(/-$/u, '')}${okuri}`);
  }
  return out;
}

function forms(reading) {
  const list = [reading];
  const last = reading.at(-1);
  if ((last === 'く' || last === 'つ') && reading.length > 1) list.push(`${reading.slice(0, -1)}っ`);
  return list;
}

function segment(surface, reading) {
  const chars = [...surface];
  const memo = new Map();
  const go = (i, j) => {
    const key = `${i}:${j}`;
    if (memo.has(key)) return memo.get(key);
    let best = null;
    const consider = (next, part, gain) => {
      if (!next) return;
      const score = gain + next.score;
      if (!best || score > best.score) best = { score, parts: [part, ...next.parts] };
    };
    if (i === chars.length) {
      const done = j === reading.length ? { parts: [], score: 0 } : null;
      memo.set(key, done);
      return done;
    }
    const c = chars[i];
    if (HIRA.test(toHira(c)) && /[\u3040-\u30ff]/u.test(c)) {
      if (toHira(reading[j] ?? '') === toHira(c)) consider(go(i + 1, j + 1), { h: toHira(c) }, 0);
    } else if (info.has(c)) {
      for (const r of readingsOf(c)) {
        for (const opt of forms(r)) {
          if (!reading.startsWith(opt, j)) continue;
          if (opt.endsWith('っ') && !SO.has(reading[j + opt.length] ?? '')) continue;
          consider(go(i + 1, j + opt.length), { k: c, h: opt }, opt.length);
        }
      }
    }
    memo.set(key, best);
    return best;
  };
  const found = go(0, 0);
  if (!found) return null;
  const merged = [];
  for (const part of found.parts) {
    const prev = merged.at(-1);
    if (prev && !prev.k && !part.k) prev.h += part.h;
    else merged.push({ ...part });
  }
  return merged;
}

function splitKnown(surface, reading) {
  const chunks = [];
  for (const c of surface) {
    const kana = !KANJI.test(c);
    const prev = chunks.at(-1);
    if (prev && prev.kana === kana) prev.text += toHira(c);
    else chunks.push({ kana, text: kana ? toHira(c) : c });
  }
  if (chunks.some((ch) => !ch.kana && [...ch.text].length > 1)) return segment(surface, reading);
  let j = 0;
  const parts = [];
  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    if (ch.kana) {
      if (!reading.startsWith(ch.text, j)) return null;
      parts.push({ h: ch.text });
      j += ch.text.length;
      continue;
    }
    const next = chunks[i + 1];
    if (next?.kana) {
      const at = reading.indexOf(next.text, j + 1);
      if (at < 0) return null;
      const h = reading.slice(j, at);
      if (!h) return null;
      parts.push({ k: ch.text, h });
      j = at;
      continue;
    }
    const h = reading.slice(j);
    if (!h) return null;
    parts.push({ k: ch.text, h });
    j = reading.length;
  }
  return j === reading.length ? parts : null;
}

function applySurface(head, reading, shown) {
  if (shown === head) return splitKnown(shown, reading) ? reading : null;
  const headKana = head.match(/[\u3040-\u30ff]+$/u)?.[0] ?? '';
  const shownKana = shown.match(/[\u3040-\u30ff]+$/u)?.[0] ?? '';
  const headKanji = head.slice(0, head.length - headKana.length);
  const shownKanji = shown.slice(0, shown.length - shownKana.length);
  if (!headKanji || headKanji !== shownKanji) return null;
  const hiraHead = toHira(headKana);
  const hiraShown = toHira(shownKana);
  if (hiraHead && !reading.endsWith(hiraHead)) return null;
  const full = (hiraHead ? reading.slice(0, reading.length - hiraHead.length) : reading) + hiraShown;
  return splitKnown(shown, full) ? full : null;
}

function loadDictReadings() {
  let text = '';
  for (let i = 0; i < 7; i++) text += readFileSync(join(ROOT, `src/assets/data/dict/${String(i).padStart(2, '0')}.txt`), 'utf8');
  const nl = text.indexOf('\n');
  const header = JSON.parse(text.slice(0, nl));
  const body = Buffer.from(text.slice(nl + 1));
  let at = 0;
  const take = (name) => {
    const n = header.sections[name];
    const slice = body.subarray(at, at + n).toString('utf8');
    at += n;
    return slice.split('\n');
  };
  take('index');
  const forms = take('forms');
  const readings = take('readings');
  const map = new Map();
  const clean = (s) => toHira(s.replace(/[\u0001-\u0004]/gu, ''));
  for (let i = 0; i < forms.length; i++) {
    const reads = (readings[i] ?? '').split('\t').map(clean).filter(Boolean);
    if (!reads.length) continue;
    for (const form of forms[i].split('\t').map(clean).filter(Boolean)) {
      if (!map.has(form)) map.set(form, new Set());
      for (const r of reads) map.get(form).add(r);
    }
  }
  return map;
}

const dict = loadDictReadings();

function parseToken(raw) {
  let text = raw.replace(/~+$/u, '').replace(/\(#\d+\)/gu, '');
  let surface = null;
  const brace = text.match(/\{([^}]*)\}$/u);
  if (brace) {
    surface = brace[1];
    text = text.slice(0, brace.index);
  }
  text = text.replace(/\[\d+\]/gu, '');
  let reading = null;
  const paren = text.match(/\(([^)]*)\)$/u);
  if (paren) {
    reading = toHira(paren[1]);
    text = text.slice(0, paren.index);
  }
  return { head: text, reading, shown: surface ?? text };
}

function wordReading(token) {
  const shown = token.shown;
  if (![...shown].some((c) => KANJI.test(c))) return toHira(shown);
  if (token.reading) {
    const full = applySurface(token.head, token.reading, shown);
    if (full) return full;
  }
  const candidates = new Set([...(dict.get(token.head) ?? []), ...(dict.get(shown) ?? [])]);
  const ok = [];
  for (const reading of candidates) {
    const full = applySurface(token.head, reading, shown);
    if (full) ok.push(full);
  }
  const uniq = [...new Set(ok)];
  return uniq.length === 1 ? uniq[0] : null;
}

function partsOf(shown, reading) {
  return splitParts(shown, reading);
}

function splitParts(surface, reading) {
  const chunks = [];
  for (const c of surface) {
    const kana = !KANJI.test(c);
    const prev = chunks.at(-1);
    if (prev && prev.kana === kana) prev.text += toHira(c);
    else chunks.push({ kana, text: kana ? toHira(c) : c });
  }
  if (chunks.some((ch) => !ch.kana && [...ch.text].length > 1)) {
    const seg = segment(surface, reading);
    return seg;
  }
  let j = 0;
  const parts = [];
  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    if (ch.kana) {
      if (!reading.startsWith(ch.text, j)) return null;
      parts.push({ h: ch.text });
      j += ch.text.length;
      continue;
    }
    const next = chunks[i + 1];
    if (next?.kana) {
      const at = reading.indexOf(next.text, j + 1);
      if (at < 0) return null;
      const h = reading.slice(j, at);
      if (!h) return null;
      parts.push({ k: ch.text, h });
      j = at;
      continue;
    }
    const h = reading.slice(j);
    if (!h) return null;
    parts.push({ k: ch.text, h });
    j = reading.length;
  }
  return j === reading.length ? parts : null;
}

const seenIds = new Set();
let seen = 0;
let japanese = null;
let english = null;
let japaneseId = '';

function keep(id, tokens, en, kanji) {
  if (seenIds.has(id)) return;
  seenIds.add(id);
  const entry = { id, tokens, en, kanji, len: tokens.reduce((n, t) => n + t.h.length, 0) };
  for (const c of kanji) {
    if (!owned.has(c)) continue;
    const arr = best.get(c) ?? [];
    arr.push(entry);
    arr.sort((a, b) => a.len - b.len);
    if (arr.length > 4) arr.length = 4;
    best.set(c, arr);
  }
}

const best = new Map();
const rl = createInterface({ input: process.stdin });

for await (const line of rl) {
  if (line.startsWith('A: ')) {
    const [jp, rest = ''] = line.slice(3).split('\t');
    japanese = jp;
    english = rest.replace(/#ID=\d+_\d+.*$/u, '').trim();
    const idm = rest.match(/#ID=(\d+)/u);
    japaneseId = idm ? idm[1] : '';
    continue;
  }
  if (!line.startsWith('B: ') || !japanese || !japaneseId) continue;
  seen++;
  const rawTokens = line.slice(3).trim().split(/\s+/u).map(parseToken);
  const shown = rawTokens.map((token) => token.shown).join('');
  const normalize = (s) => toHira(s).replace(/[。、？！?!\s「」『』（）()]/gu, '');
  if (normalize(shown) !== normalize(japanese)) {
    japanese = null;
    continue;
  }
  const readings = rawTokens.map(wordReading);
  if (readings.some((r) => r === null)) {
    japanese = null;
    continue;
  }
  if (japanese.length < 8 || japanese.length > 42) {
    japanese = null;
    continue;
  }
  if (!/[はをにでがもへとの]/.test(japanese)) {
    japanese = null;
    continue;
  }
  const tokens = [];
  let failed = false;
  rawTokens.forEach((token, i) => {
    const reading = readings[i];
    if (![...token.shown].some((c) => KANJI.test(c))) {
      tokens.push({ kind: 'text', h: reading });
      return;
    }
    const parts = splitParts(token.shown, reading);
    if (!parts?.some((p) => p.k)) {
      failed = true;
      return;
    }
    const h = parts.map((p) => p.h).join('');
    const w = parts.map((p) => p.k ?? p.h).join('');
    if (h !== reading || w !== token.shown) {
      failed = true;
      return;
    }
    const practise = parts.every((p) => !p.k || owned.has(p.k));
    if (!practise) tokens.push({ kind: 'text', h: reading });
    else tokens.push({ kind: 'word', h, w, parts, m: english.slice(0, 120) });
  });
  const words = tokens.filter((t) => t.kind === 'word');
  if (!failed && words.length > 0 && tokens.some((t) => t.kind === 'text' && /[はをにでがもへとの]/.test(t.h))) {
    const kanji = new Set();
    for (const word of words) for (const part of word.parts) if (part.k) kanji.add(part.k);
    keep(japaneseId, tokens, english, kanji);
  }
  japanese = null;
}

const chosen = new Map();
let covered = 0;
for (const [c, list] of best) {
  if (!list?.length) continue;
  covered++;
  for (const entry of list.slice(0, 2)) chosen.set(entry.id, entry);
}

const sentences = [...chosen.values()].map((entry) => [entry.id, entry.tokens, entry.en]);
const index = {};
for (const [c, list] of best) {
  index[c] = list.slice(0, 2).map((entry) => entry.id);
}

writeFileSync(
  join(ROOT, 'src/data/corpus-sentences.json'),
  JSON.stringify({ sentences, index }),
);
console.log(
  JSON.stringify({
    scanned: seen,
    stored: sentences.length,
    kanji: covered,
  }),
);
