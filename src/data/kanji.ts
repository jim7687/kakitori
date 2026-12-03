// Kanji readings, meanings and example words (KANJIDIC + JMdict), loaded once at boot.
import kanjiUrl from '../assets/data/kanji.json?url';
import { toKatakana } from './kana';

export type ExampleWord = [word: string, reading: string, gloss: string];

/** One row of kanji.json. */
export type KanjiRow = [
  char: string,
  meanings: string[],
  on: string[],
  kun: string[],
  strokes: number,
  words: ExampleWord[],
];

export interface KanjiInfo {
  c: string;
  meanings: string[];
  /** On’yomi in hiragana, as stored. */
  on: string[];
  /** Kun’yomi with okurigana after a dot and hyphens for affixes, e.g. "ひと.つ", "ひと-". */
  kun: string[];
  /** Stroke count from KANJIDIC. It differs from the KanjiVG path count for about a hundred kanji. */
  strokes: number;
  words: ExampleWord[];
}

const table = new Map<string, KanjiInfo>();
let list: KanjiInfo[] = [];

export function setKanjiData(rows: KanjiRow[]): void {
  table.clear();
  list = rows.map(([c, meanings, on, kun, strokes, words]) => ({ c, meanings, on, kun, strokes, words }));
  for (const k of list) table.set(k.c, k);
}

let loading: Promise<void> | null = null;

export function loadKanji(): Promise<void> {
  loading ??= fetch(kanjiUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`kanji data: HTTP ${r.status}`);
      return r.json() as Promise<KanjiRow[]>;
    })
    .then(setKanjiData)
    .catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}

export const kanji = (c: string): KanjiInfo | undefined => table.get(c);
export const isKanji = (c: string): boolean => table.has(c);
/** All kanji in data order. Search results that tie keep this order. */
export const allKanji = (): readonly KanjiInfo[] => list;

/** The kanji of a text that are in the data, without whitespace, plus how many other characters were skipped. */
export function extractKanji(text: string): { out: string[]; skip: number } {
  const out: string[] = [];
  let skip = 0;
  for (const c of text) {
    if (/\s/.test(c)) continue;
    if (table.has(c)) out.push(c);
    else skip++;
  }
  return { out, skip };
}

// --- how readings are shown

/** On’yomi are shown in katakana. */
export const onReadings = (k: KanjiInfo): string[] => k.on.map(toKatakana);

/** Kun’yomi: "ひと.つ" becomes "ひと(つ)", a leading or trailing hyphen becomes "〜". */
export const kunReadings = (k: KanjiInfo): string[] =>
  k.kun.map((r) =>
    r
      .replace(/^-/, '〜')
      .replace(/-$/, '〜')
      .replace(/^(.+?)\.(.+)$/, '$1($2)'),
  );

/** The first three kun’yomi, with an ellipsis when there are more. */
export function kunSummary(k: KanjiInfo): string {
  const all = kunReadings(k);
  return all.slice(0, 3).join('、') + (all.length > 3 ? ' …' : '');
}

/** One-line reading summary for list rows: two on’yomi, then two kun’yomi. */
export function readingLine(k: KanjiInfo): string {
  // Some characters have no on’yomi (radicals, kokuji), some no kun’yomi: only what exists is joined.
  return [onReadings(k).slice(0, 2).join('、'), kunReadings(k).slice(0, 2).join('、')].filter(Boolean).join(' · ');
}
