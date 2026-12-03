// Word search over the whole of JMdict. Runs in the dictionary worker; no DOM here.
//
// The rules are those of Kakitori 1.8.3, which went through its 33,501 entries one by one. With 220,000
// entries that is too slow for a phone and takes too much memory, so here the text of the dictionary is
// searched as text (src/domain/dict-data.ts): every place where the query occurs is found with indexOf, and
// what stands around it says how good a match it is. tests/unit/dict-search.test.ts holds both to the same
// answers.
//
//   Japanese query   a written form or a reading that is the query: 1000; that starts with it: 700; that
//                    contains it: 400.
//   Latin query      read as rōmaji: a reading that is it: 850; that starts with it: 450.
//                    As English: every word of the query occurs in the glosses: 250. The query is a whole
//                    gloss (also without "to " before it or " (…)" after it): 900 in the first sense, 800
//                    in a later one. It stands in a gloss as whole words: 600, or 500.
//
// Best match first, then the more common word, then the shorter one, then the order of the dictionary.
import { toHiragana } from '../data/kana';
import { type Dict, firstLength } from './dict-data';
import { toKanaAll } from './romaji';

export interface DictResult {
  total: number;
  /** Positions in the dictionary, best first. */
  list: Int32Array;
}

const JAPANESE = /[぀-ヿ一-鿿々ー]/;
/** Control characters separate and mark the items of the dictionary text; a query with one finds nothing. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: the separators of the file are control characters
const CONTROL = /[\u0000-\u001f]/;
const TAB = 9;
const NEWLINE = 10;
const SPACE = 32;
const SEMICOLON = 59;

/**
 * Finds the needle in lines of tab-separated items and gives each line the best of: the needle is an item
 * (`exact`), starts one (`prefix`), or is inside one (`inside`; 0 to leave those out).
 */
function scanItems(
  text: string,
  at: Uint32Array,
  needle: string,
  score: Uint16Array,
  exact: number,
  prefix: number,
  inside: number,
): void {
  if (!needle) return;
  const length = needle.length;
  let line = 0;
  for (let p = text.indexOf(needle); p >= 0; p = text.indexOf(needle, p + 1)) {
    while (at[line + 1]! <= p) line++;
    let s = inside;
    const before = p === 0 ? NEWLINE : text.charCodeAt(p - 1);
    // After an item comes a tab, the end of the line, or the mark of the item: all below 32.
    if (before === TAB || before === NEWLINE) s = text.charCodeAt(p + length) < SPACE ? exact : prefix;
    if (s > score[line]!) score[line] = s;
  }
}

/**
 * English. A line of the text is the senses of one entry, separated by tabs; in a sense the glosses are
 * separated by "; ".
 */
function scanGlosses(dict: Dict, query: string, score: Uint16Array): void {
  const text = dict.english;
  const at = dict.englishAt;
  const length = query.length;
  const words = [...new Set(query.split(' '))].filter(Boolean);
  if (!words.length) return;
  // 1.8.3 looked for each word in the glosses joined with spaces, so a ";" that ends a gloss was not there.
  const real = (p: number, word: string): boolean =>
    !(word.charCodeAt(word.length - 1) === SEMICOLON && text.charCodeAt(p + word.length) === SPACE);

  // Every word of the query has to be somewhere in the entry. With one word, finding the query is that.
  let all = 0;
  let has: Uint32Array | null = null;
  if (words.length > 1) {
    if (words.length > 30) return;
    dict.mask ??= new Uint32Array(dict.count);
    has = dict.mask;
    has.fill(0);
    words.forEach((word, bit) => {
      let line = 0;
      for (let p = text.indexOf(word); p >= 0; p = text.indexOf(word, p + 1)) {
        while (at[line + 1]! <= p) line++;
        if (real(p, word)) has![line]! |= 1 << bit;
      }
    });
    all = 2 ** words.length - 1;
    for (let i = 0; i < dict.count; i++) if (has[i] === all && score[i]! < 250) score[i] = 250;
  }

  const paren = query.includes(' (');
  const letter = (c: number): boolean => c >= 97 && c <= 122;
  let line = 0;
  for (let p = text.indexOf(query); p >= 0; p = text.indexOf(query, p + 1)) {
    while (at[line + 1]! <= p) line++;
    if (has ? has[line] !== all : !real(p, query)) continue;
    const start = at[line]!;
    const end = p + length;
    // A gloss starts at the start of the line, after a tab, or after "; ". It ends before "; ", a tab or the
    // end of the line.
    const glossStarts = (x: number): boolean => {
      if (x === start) return true;
      const c = text.charCodeAt(x - 1);
      return c === TAB || (c === SPACE && x - 2 >= start && text.charCodeAt(x - 2) === SEMICOLON);
    };
    const after = text.charCodeAt(end);
    const glossEnds = after === TAB || after === NEWLINE || (after === SEMICOLON && text.charCodeAt(end + 1) === SPACE);
    const first = glossStarts(p);
    let s = 250;
    // The gloss is the query, or is it once "to " in front and " (…)" behind are taken away.
    const afterTo = p - 3 >= start && text.startsWith('to ', p - 3) && glossStarts(p - 3);
    const bare =
      !paren &&
      (glossEnds || (after === SPACE && text.charCodeAt(end + 1) === 40)) &&
      (afterTo || (first && !text.startsWith('to ', p)));
    if ((first && glossEnds) || bare) s = 900;
    else if (length > 1 && !letter(after) && !(p > 0 && letter(text.charCodeAt(p - 1)))) s = 600;
    // 100 less in any sense but the first. (Looked up only when it can matter: it means going back to
    // the tab before.)
    if (s > 250 && s > score[line]! && text.lastIndexOf('\t', p - 1) >= start) s -= 100;
    if (s > score[line]!) score[line] = s;
  }
}

export function dictSearch(dict: Dict, query: string): DictResult {
  const q = query.trim();
  if (!q) return { total: 0, list: new Int32Array(0) };
  const { score, count } = dict;
  score.fill(0);

  if (JAPANESE.test(q)) {
    const kana = toHiragana(q.replace(/\s+/g, ''));
    if (!CONTROL.test(q)) scanItems(dict.forms, dict.formAt, q, score, 1000, 700, 400);
    if (!CONTROL.test(kana)) scanItems(dict.kana, dict.kanaAt, kana, score, 1000, 700, 400);
  } else {
    const typed = /^[a-z' -]+$/i.test(q) ? toKanaAll(q.replace(/[ -]/g, '')) : [];
    for (const kana of typed) {
      scanItems(dict.kana, dict.kanaAt, kana, score, 850, 450, 0);
      // "konnichiwa" is written こんにちは.
      if (kana.endsWith('わ')) scanItems(dict.kana, dict.kanaAt, `${kana.slice(0, -1)}は`, score, 850, 450, 0);
    }
    const english = q.toLowerCase().replace(/\s+/g, ' ');
    if (!CONTROL.test(english)) scanGlosses(dict, english, score);
  }

  // Sorted as one number per hit: match, rank, length, position. The position breaks every tie, which is
  // what a stable sort of the entries in file order did in 1.8.3.
  let total = 0;
  for (let i = 0; i < count; i++) if (score[i]) total++;
  const keys = new Float64Array(total);
  const { rank, head } = dict;
  for (let i = 0, n = 0; i < count; i++) {
    const s = score[i]!;
    if (s) keys[n++] = (1000 - s) * 2 ** 35 + rank[i]! * 2 ** 28 + head[i]! * 2 ** 20 + i;
  }
  keys.sort();
  const list = new Int32Array(total);
  for (let n = 0; n < total; n++) list[n] = keys[n]! % 2 ** 20;
  return { total, list };
}

/**
 * Common words whose headword is written with one of these kanji: the most common word of the first kanji,
 * of the second, and so on, then the next most common of each, until there are `limit`.
 */
export function wordsWith(dict: Dict, kanji: string[], limit: number): number[] {
  const { forms, formAt, flags, rank, head } = dict;
  const perKanji = kanji.map((c) => {
    const keys = new Set<number>();
    if (!c || CONTROL.test(c)) return [];
    let line = 0;
    for (let p = forms.indexOf(c); p >= 0; p = forms.indexOf(c, p + 1)) {
      while (formAt[line + 1]! <= p) line++;
      // A common word that is shown with its kanji, and the kanji is in the form that is shown first.
      if (flags[line] !== 1 || p - formAt[line]! >= firstLength(forms, formAt[line]!)) continue;
      keys.add(rank[line]! * 2 ** 28 + head[line]! * 2 ** 20 + line);
    }
    return [...keys].sort((a, b) => a - b).map((key) => key % 2 ** 20);
  });
  // In turns. A word with two of the kanji is taken once, and the second kanji gets its next word instead.
  const out: number[] = [];
  const next = perKanji.map(() => 0);
  for (let taken = true; taken && out.length < limit; ) {
    taken = false;
    perKanji.forEach((list, k) => {
      while (next[k]! < list.length && out.includes(list[next[k]!]!)) next[k]!++;
      if (next[k]! < list.length && out.length < limit) {
        out.push(list[next[k]!++]!);
        taken = true;
      }
    });
  }
  return out;
}
