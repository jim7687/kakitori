// Word search over the JMdict subset. Runs in the dictionary worker; no DOM here.
import { toHiragana } from '../data/kana';
import { toKanaAll } from './romaji';

/** One row of dict.json. Results are identified by their position in the file, so the order is fixed. */
export type DictEntry = [
  kanjiForms: string[],
  readings: string[],
  senses: [pos: string, gloss: string][],
  /** Frequency rank: lower is more common. */
  rank: number,
  /** Usually written in kana. */
  kanaOnly: 0 | 1,
  common: 0 | 1,
];

export interface PreparedDict {
  entries: DictEntry[];
  /** Readings in hiragana. */
  readings: string[][];
  /** Per sense, the lower-cased glosses. */
  glosses: string[][][];
  /** All glosses of an entry in one string, for the "every word occurs" test. */
  text: string[];
}

export function prepareDict(entries: DictEntry[]): PreparedDict {
  const readings: string[][] = [];
  const glosses: string[][][] = [];
  const text: string[] = [];
  for (const e of entries) {
    const gs = e[2].map((sense) => sense[1].toLowerCase().split('; '));
    readings.push(e[1].map(toHiragana));
    glosses.push(gs);
    text.push(gs.map((g) => g.join(' ')).join(' | '));
  }
  return { entries, readings, glosses, text };
}

export interface DictResult {
  total: number;
  /** Entry indices, best first. */
  list: number[];
}

export function dictSearch(dict: PreparedDict, query: string): DictResult {
  const q = query.trim();
  if (!q) return { total: 0, list: [] };

  const japanese = /[\u3040-\u30ff\u4e00-\u9fff々ー]/.test(q);
  const lq = q.toLowerCase().replace(/\s+/g, ' ');
  const hq = toHiragana(q.replace(/\s+/g, ''));
  const typed = !japanese && /^[a-z' -]+$/i.test(q) ? toKanaAll(q.replace(/[ -]/g, '')) : [];
  // "konnichiwa" is written こんにちは.
  const kanas = typed.flatMap((kana) => [kana, ...(kana.endsWith('わ') ? [`${kana.slice(0, -1)}は`] : [])]);
  const words = lq.split(' ');
  const wholeWord =
    !japanese && lq.length > 1 ? new RegExp(`(^|[^a-z])${lq.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z])`) : null;

  const results: [score: number, rank: number, length: number, index: number][] = [];
  const { entries, readings, glosses, text } = dict;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]!;
    const rl = readings[i]!;
    let s = 0;
    if (japanese) {
      const forms = e[0];
      if (forms.includes(q) || rl.includes(hq)) s = 1000;
      else if (forms.some((k) => k.startsWith(q)) || rl.some((r) => r.startsWith(hq))) s = 700;
      else if (forms.some((k) => k.includes(q)) || rl.some((r) => r.includes(hq))) s = 400;
    } else {
      if (kanas.length) {
        if (kanas.some((k) => rl.includes(k))) s = 850;
        else if (kanas.some((k) => rl.some((r) => r.startsWith(k)))) s = 450;
      }
      const t = text[i]!;
      if (words.every((w) => t.includes(w))) {
        let m = 250;
        const gs = glosses[i]!;
        for (let n = 0; n < gs.length; n++) {
          for (const g of gs[n]!) {
            // "to eat (a meal)" also answers "eat".
            const bare = g.replace(/^to /, '').replace(/ \(.*$/, '');
            if (bare === lq || g === lq) m = Math.max(m, n ? 800 : 900);
            else if (wholeWord?.test(g)) m = Math.max(m, n ? 500 : 600);
          }
        }
        s = Math.max(s, m);
      }
    }
    if (s) results.push([s, e[3], (e[0][0] || e[1][0] || '').length, i]);
  }
  // Best match, then most common, then shortest. Ties keep file order.
  results.sort((x, y) => y[0] - x[0] || x[1] - y[1] || x[2] - y[2]);
  return { total: results.length, list: results.map((x) => x[3]) };
}

/** The form shown as the headword: kana for kana-only words, else the first kanji form. */
export const headword = (e: DictEntry): string => (!e[0].length || e[4] ? e[1][0]! : e[0][0]!);
/** True when the headword is kana, so no reading is shown above it. */
export const isKanaWord = (e: DictEntry): boolean => !e[0].length || !!e[4];

const POS: Record<string, string> = {
  n: 'noun',
  'n-no': 'noun (+の)',
  vs: 'suru verb',
  v1: 'ichidan verb',
  v5: 'godan verb',
  vt: 'transitive',
  vi: 'intransitive',
  'adj-i': 'i-adjective',
  'adj-na': 'na-adjective',
  'adj-no': 'no-adjective',
  'adj-f': 'prenominal',
  adv: 'adverb',
  prt: 'particle',
  conj: 'conjunction',
  int: 'interjection',
  exp: 'expression',
  pn: 'pronoun',
  ctr: 'counter',
  pref: 'prefix',
  suf: 'suffix',
  aux: 'auxiliary',
  num: 'numeral',
  'n-adv': 'adverbial noun',
  'n-t': 'temporal noun',
  cop: 'copula',
};

/** "v1;vt" -> "ichidan verb, transitive" */
export const posText = (pos: string): string =>
  pos
    .split(';')
    .map((x) => (Object.hasOwn(POS, x) ? POS[x] : x))
    .filter(Boolean)
    .join(', ');
