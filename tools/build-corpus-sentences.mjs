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
//
// Each word carries its own meaning from JMdict (the sense the index names, or the first), and the
// sentence keeps its English translation alongside. Katakana stays katakana, so a loanword is not shown
// in hiragana. A particle the index writes onto a word (私の, 彼に) is split off, so only the word is
// asked, as in the sentences written for the app. The punctuation of the original sentence is kept.
//
// A set phrase JMdict lists as one entry (電話を切った, 首を横に振った) is split at its particles into words,
// so a particle is never part of what is written. A meaning says the form the word is in when that differs
// from the dictionary form ("sleepy · not" for 眠くない). The original sentence is kept as written, for the
// result screen.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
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

/** Parts of speech of grammar words: pronouns, particles, conjunctions, adverbs, する. Not nouns or verbs. */
const GRAMMAR = new Set([
  'adj-pn',
  'prt',
  'conj',
  'aux',
  'aux-v',
  'aux-adj',
  'cop',
  'pn',
  'int',
  'adv',
  'vs-i',
  'vs-s',
]);
const grammar = (pos) => pos !== '' && pos.split(';').every((code) => GRAMMAR.has(code));

function loadDict() {
  let text = '';
  for (let i = 0; i < 7; i++)
    text += readFileSync(join(ROOT, `src/assets/data/dict/${String(i).padStart(2, '0')}.txt`), 'utf8');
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
  const index = take('index');
  const forms = take('forms');
  const readings = take('readings');
  const glosses = take('glosses');
  const details = take('details');
  const map = new Map();
  const byForm = new Map();
  const byId = new Map();
  const clean = (s) => toHira([...s].filter((ch) => ch.charCodeAt(0) > 4).join(''));
  let id = 0;
  for (let i = 0; i < forms.length; i++) {
    const line = index[i] ?? '';
    if (!line) continue;
    const [delta = '0', meta = ''] = line.split(' ');
    id += Number(delta);
    const reads = (readings[i] ?? '').split('\t').map(clean).filter(Boolean);
    if (!reads.length) continue;
    const entry = {
      id,
      reads,
      senses: (glosses[i] ?? '').split('\t'),
      common: meta.includes('c'),
      kana: meta.includes('k') && grammar((details[i] ?? '').split('\t')[0]?.split('\x1f')[0] ?? ''),
    };
    byId.set(id, entry);
    const written = forms[i].split('\t').map(clean).filter(Boolean);
    for (const form of written.length ? written : reads) {
      if (!byForm.has(form)) byForm.set(form, []);
      byForm.get(form).push(entry);
    }
    for (const form of written) {
      if (!map.has(form)) map.set(form, new Set());
      for (const r of reads) map.get(form).add(r);
    }
  }
  return { readings: map, byForm, byId };
}

const { readings: dict, byForm, byId: entryById } = loadDict();

/** A short gloss: the glosses of one sense, as many as fit in about 40 characters, and always the first. */
function shortGloss(sense) {
  const out = [];
  for (const g of sense.split('; ')) {
    const next = [...out, g].join('; ');
    if (out.length && next.length > 40) break;
    out.push(g);
  }
  return out.join('; ');
}

/**
 * The meaning of a word as it is used in this sentence. The index names the JMdict entry (#id) or the
 * sense ([02]) when the headword alone is ambiguous; otherwise the entry whose reading fits the word wins,
 * a common entry before a rare one, and its first sense. A grammar word JMdict says is usually written in
 * kana (其の, 此の, 迄, 為る) gets none: it is shown in kana and not asked. Nouns such as 豚 or 苺 are still
 * asked, because a learner with that kanji in a set wants it.
 */
function meaningOf(token, reading) {
  let entry = token.jmId ? entryById.get(token.jmId) : undefined;
  if (!entry) {
    const fits = (byForm.get(token.head) ?? []).filter((e) =>
      e.reads.some((r) => applySurface(token.head, r, token.shown) === reading),
    );
    entry = fits.find((e) => e.common) ?? fits[0];
  }
  if (!entry) return '';
  if (entry.kana) {
    kanaWords++;
    return '';
  }
  const sense = (token.sense && entry.senses[token.sense - 1]) || entry.senses[0] || '';
  return shortGloss(sense);
}

/** The meaning of a word written exactly like this in JMdict, with this reading; '' when there is none. */
function glossForm(w, h) {
  const fits = (byForm.get(w) ?? []).filter((e) => !e.kana && e.reads.includes(h));
  const entry = fits.find((e) => e.common) ?? fits[0];
  return entry ? shortGloss(entry.senses[0] ?? '') : '';
}

/** Endings that say what form a word is in, longest first, with how a meaning names them. */
const FORMS = [
  ['ませんでした', 'not, past, polite'],
  ['なかった', 'not, past'],
  ['ません', 'not, polite'],
  ['なくて', 'not, te-form'],
  ['ない', 'not'],
  ['ず', 'not'],
  ['ました', 'past, polite'],
  ['ましょう', 'let’s'],
  ['ます', 'polite'],
  ['なさい', 'do it'],
  ['たい', 'want to'],
  ['かった', 'past'],
  ['ていた', 'was doing'],
  ['でいた', 'was doing'],
  ['ている', 'doing'],
  ['でいる', 'doing'],
  ['てる', 'doing'],
  ['でる', 'doing'],
  ['た', 'past'],
  ['だ', 'past'],
  ['て', 'te-form'],
  ['で', 'te-form'],
];

/** The form of a word that is not in its dictionary form: 眠くない → "not". '' for the dictionary form. */
function formNote(head, shown) {
  if (toHira(head) === toHira(shown)) return '';
  const end = toHira(shown);
  for (const [suffix, note] of FORMS) {
    if (!end.endsWith(suffix)) continue;
    // The dictionary form already ends this way (危ない, 仕方ない): nothing to say.
    if (toHira(head).endsWith(suffix)) return '';
    return note;
  }
  return '';
}

/** Particles a phrase entry holds between its words. を and が also end a run of okurigana (別れを告げた). */
const SPLIT_AT = new Set(['を', 'が', 'に', 'で', 'は', 'と', 'も', 'へ']);

/**
 * A phrase split at its particles: pieces of parts and the particles between them. Null when the word has
 * no particle between two kanji.
 */
function phrasePieces(parts) {
  const pieces = [];
  let cur = [];
  parts.forEach((part, i) => {
    const between = !part.k && cur.some((p) => p.k) && parts.slice(i + 1).some((p) => p.k);
    if (between && SPLIT_AT.has(part.h)) {
      pieces.push({ parts: cur }, { text: part.h });
      cur = [];
      return;
    }
    const last = part.h.at(-1);
    if (between && part.h.length > 1 && (last === 'を' || last === 'が')) {
      cur.push({ h: part.h.slice(0, -1) });
      pieces.push({ parts: cur }, { text: last });
      cur = [];
      return;
    }
    cur.push(part);
  });
  pieces.push({ parts: cur });
  return pieces.length > 1 ? pieces : null;
}

const wordOf = (parts, m) => ({
  kind: 'word',
  h: parts.map((p) => p.h).join(''),
  w: parts.map((p) => p.k ?? p.h).join(''),
  parts,
  m,
});

function parseToken(raw) {
  let text = raw.replace(/~+$/u, '');
  const idMatch = text.match(/\(#(\d+)\)/u);
  const jmId = idMatch ? Number(idMatch[1]) : 0;
  text = text.replace(/\(#\d+\)/gu, '');
  let surface = null;
  const brace = text.match(/\{([^}]*)\}$/u);
  if (brace) {
    surface = brace[1];
    text = text.slice(0, brace.index);
  }
  const senseMatch = text.match(/\[(\d+)\]/u);
  const sense = senseMatch ? Number(senseMatch[1]) : 0;
  text = text.replace(/\[\d+\]/gu, '');
  let reading = null;
  const paren = text.match(/\(([^)]*)\)$/u);
  if (paren) {
    reading = toHira(paren[1]);
    text = text.slice(0, paren.index);
  }
  return { head: text, reading, shown: surface ?? text, sense, jmId };
}

/** Particles and endings the index writes onto a word: 私{私の}, 丁寧{丁寧に}, 忙しい{忙しいん}. */
const ATTACHED = new Set(
  'の は が を に へ と も で や か な ね よ わ ぞ ん だ です には では とは にも でも へは とも のは のが のを のに のも ので から まで より'.split(
    ' ',
  ),
);

/** A word written with a particle on it becomes the word and the particle. */
function splitAttached(token) {
  const { head, shown } = token;
  if (shown === head || !shown.startsWith(head) || ![...head].some((c) => KANJI.test(c))) return [token];
  const rest = shown.slice(head.length);
  if (!ATTACHED.has(toHira(rest))) return [token];
  return [
    { ...token, shown: head },
    { head: rest, reading: null, shown: rest, sense: 0, jmId: 0 },
  ];
}

/** How a word that is not asked is shown: its kanji in hiragana, its kana as written (katakana stays). */
function asKana(parts, shown) {
  const chars = [...shown];
  let i = 0;
  let out = '';
  for (const part of parts) {
    if (part.k) {
      out += part.h;
      i++;
    } else {
      for (let n = 0; n < part.h.length; n++) out += chars[i++] ?? '';
    }
  }
  return out;
}

const PUNCT = new Map(
  [...'。、？！「」『』（）・…']
    .map((c) => [c, c])
    .concat([
      ['?', '？'],
      ['!', '！'],
      ['(', '（'],
      [')', '）'],
    ]),
);

/**
 * Puts back the punctuation of the original sentence between the tokens. Null when the tokens do not line
 * up with it.
 */
function withPunctuation(japanese, tokens, shownOf) {
  const chars = [...japanese];
  const out = [];
  let p = 0;
  const punct = () => {
    let run = '';
    while (p < chars.length && (PUNCT.has(chars[p]) || /\s/u.test(chars[p]))) {
      if (PUNCT.has(chars[p])) run += PUNCT.get(chars[p]);
      p++;
    }
    if (run) out.push({ kind: 'text', h: run });
  };
  for (let i = 0; i < tokens.length; i++) {
    punct();
    const shown = [...shownOf[i]];
    if (toHira(chars.slice(p, p + shown.length).join('')) !== toHira(shown.join(''))) return null;
    p += shown.length;
    out.push(tokens[i]);
  }
  punct();
  return p === chars.length ? out : null;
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
let unglossed = 0;
let kanaWords = 0;
let noted = 0;
let phrases = 0;
let unaligned = 0;
let japanese = null;
let english = null;
let japaneseId = '';

function keep(id, tokens, en, kanji, ja) {
  if (seenIds.has(id)) return;
  seenIds.add(id);
  const entry = { id, tokens, en, ja, kanji, len: tokens.reduce((n, t) => n + t.h.length, 0) };
  for (const c of kanji) {
    if (!owned.has(c)) continue;
    const arr = best.get(c) ?? [];
    arr.push(entry);
    arr.sort((a, b) => a.len - b.len);
    if (arr.length > PER_KANJI) arr.length = PER_KANJI;
    best.set(c, arr);
  }
}

/** Sentences kept for each kanji, the shortest first. More than one, so a repeated test is not the same test. */
const PER_KANJI = 5;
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
  const rawTokens = line.slice(3).trim().split(/\s+/u).map(parseToken).flatMap(splitAttached);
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
  const plain = [];
  const shownOf = [];
  const add = (token, shown) => {
    plain.push(token);
    shownOf.push(shown);
  };
  let failed = false;
  rawTokens.forEach((token, i) => {
    const reading = readings[i];
    if (![...token.shown].some((c) => KANJI.test(c))) {
      add({ kind: 'text', h: token.shown }, token.shown);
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
    // A word with katakana in it (アメリカ人) would have to be written in hiragana: it is shown, not asked.
    const practise = parts.every((p) => !p.k || owned.has(p.k)) && !/[゠-ヿ]/u.test(token.shown);
    const before = kanaWords;
    const m = practise ? meaningOf(token, reading) : '';
    const wasKana = kanaWords > before;
    if (!m) {
      if (practise && !wasKana) unglossed++;
      add({ kind: 'text', h: asKana(parts, token.shown) }, token.shown);
      return;
    }
    const note = formNote(token.head, token.shown);
    if (note) noted++;
    const pieces = phrasePieces(parts);
    if (!pieces) {
      add(wordOf(parts, note ? `${m} · ${note}` : m), token.shown);
      return;
    }
    // A phrase: each piece with kanji is a word. A piece before the last has its own meaning when JMdict has
    // it as it is written (電話, 首); the last piece carries the phrase (気が利く is "attentive", not 利く
    // alone), and so does a piece JMdict does not have. The form belongs to the last piece.
    phrases++;
    pieces.forEach((piece, n) => {
      if (piece.text) {
        add({ kind: 'text', h: piece.text }, piece.text);
        return;
      }
      const kana = piece.parts.map((p) => p.h).join('');
      const written = piece.parts.map((p) => p.k ?? p.h).join('');
      if (!piece.parts.some((p) => p.k)) {
        add({ kind: 'text', h: kana }, written);
        return;
      }
      const last = n === pieces.length - 1;
      const own = last ? '' : glossForm(written, kana);
      const gloss = own || `in a phrase: ${m}`;
      add(wordOf(piece.parts, last && note ? `${gloss} · ${note}` : gloss), written);
    });
  });
  const tokens = failed ? null : withPunctuation(japanese, plain, shownOf);
  if (!failed && !tokens) unaligned++;
  const words = tokens ? tokens.filter((t) => t.kind === 'word') : [];
  if (tokens && words.length > 0 && tokens.some((t) => t.kind === 'text' && /[はをにでがもへとの]/.test(t.h))) {
    const kanji = new Set();
    for (const word of words) for (const part of word.parts) if (part.k) kanji.add(part.k);
    keep(japaneseId, tokens, english, kanji, japanese);
  }
  japanese = null;
}

const chosen = new Map();
let covered = 0;
for (const [, list] of best) {
  if (!list?.length) continue;
  covered++;
  for (const entry of list) chosen.set(entry.id, entry);
}

const sentences = [...chosen.values()].map((entry) => [entry.id, entry.tokens, entry.en, entry.ja]);
const index = {};
for (const [c, list] of best) {
  index[c] = list.map((entry) => entry.id);
}

writeFileSync(join(ROOT, 'src/data/corpus-sentences.json'), JSON.stringify({ sentences, index }));
console.log(
  JSON.stringify({
    scanned: seen,
    stored: sentences.length,
    kanji: covered,
    unglossed,
    kanaWords,
    noted,
    phrases,
    unaligned,
  }),
);
