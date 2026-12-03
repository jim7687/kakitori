// Finding the part of an example word's reading that belongs to the kanji being shown.
import type { KanjiInfo } from '../data/kanji';

/** First-kana changes when a reading is voiced inside a compound (rendaku): か -> が, は -> ば or ぱ. */
const VOICED: Record<string, string> = {
  か: 'が',
  き: 'ぎ',
  く: 'ぐ',
  け: 'げ',
  こ: 'ご',
  さ: 'ざ',
  し: 'じ',
  す: 'ず',
  せ: 'ぜ',
  そ: 'ぞ',
  た: 'だ',
  ち: 'ぢ',
  つ: 'づ',
  て: 'で',
  と: 'ど',
  は: 'ばぱ',
  ひ: 'びぴ',
  ふ: 'ぶぷ',
  へ: 'べぺ',
  ほ: 'ぼぽ',
};

/** A reading plus the forms it takes in compounds: voiced first kana, and a final く/き/ち/つ turned into っ. */
function variants(reading: string): string[] {
  const out = [reading];
  for (const v of VOICED[reading[0]!] ?? '') out.push(v + reading.slice(1));
  for (const y of [...out]) if (y.length > 1 && 'くきちつ'.includes(y.at(-1)!)) out.push(`${y.slice(0, -1)}っ`);
  return out;
}

/**
 * Splits a word's reading around the longest part that is a reading of the kanji, so it can be highlighted.
 * Returns null when no reading of the kanji occurs in it.
 */
export function splitReading(reading: string, k: KanjiInfo): [before: string, match: string, after: string] | null {
  const candidates = new Set(
    [...k.on, ...k.kun.map((r) => r.replace(/-/g, '').split('.')[0]!)].filter(Boolean).flatMap(variants),
  );
  let best: [index: number, text: string] | null = null;
  for (const x of candidates) {
    const i = reading.indexOf(x);
    if (i >= 0 && (!best || x.length > best[1].length)) best = [i, x];
  }
  if (!best) return null;
  return [reading.slice(0, best[0]), best[1], reading.slice(best[0] + best[1].length)];
}
