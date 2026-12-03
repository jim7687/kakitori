// Kanji search: by the kanji themselves, meaning, reading (kana or rōmaji), JLPT level ("n4") or stroke
// count ("8 strokes"). Several searches can be joined with commas.
import { LEVEL_OF } from '../data/jlpt';
import { toHiragana } from '../data/kana';
import { allKanji, isKanji } from '../data/kanji';
import { toKanaAll } from './romaji';

export interface SearchResult {
  total: number;
  /** Kanji, best first, at most 60. */
  list: string[];
}

interface IndexEntry {
  c: string;
  meanings: string[];
  on: string[];
  /** Kun’yomi stems: "ひと.つ" -> "ひと". */
  kun: string[];
  /** Kun’yomi with okurigana: "ひと.つ" -> "ひとつ". */
  full: string[];
  level: string;
  strokes: number;
}

let index: IndexEntry[] | null = null;

function searchIndex(): IndexEntry[] {
  index ??= allKanji().map((k) => ({
    c: k.c,
    meanings: k.meanings.map((x) => x.toLowerCase()),
    on: k.on,
    kun: k.kun.map((r) => r.replace(/-/g, '').split('.')[0]!).filter(Boolean),
    full: k.kun.map((r) => r.replace(/[-.]/g, '')),
    level: LEVEL_OF.get(k.c) ?? '',
    strokes: k.strokes,
  }));
  return index;
}

/** Forget the index (after the kanji data is replaced, in tests). */
export function resetSearchIndex(): void {
  index = null;
}

const LIMIT = 60;

export function kanjiSearch(query: string): SearchResult | null {
  const q = query.trim();
  if (!q) return null;

  if (/[,、]/.test(q)) {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const part of q.split(/[,、]/)) {
      const r = kanjiSearch(part);
      if (!r) continue;
      for (const c of r.list.slice(0, 20)) {
        if (!seen.has(c)) {
          seen.add(c);
          out.push(c);
        }
      }
    }
    return { total: out.length, list: out.slice(0, LIMIT) };
  }

  // Kanji typed directly (a word, a sentence): show each one, in order.
  const typed = [...new Set([...q].filter(isKanji))];
  if (typed.length) return { total: typed.length, list: typed.slice(0, LIMIT) };

  const lq = q.toLowerCase();
  const hira = toHiragana(q);
  const level = /^n[1-5]$/i.test(q) ? q.toUpperCase() : '';
  const strokes = q.match(/^(\d{1,2})\s*strokes?$/i)?.[1];
  const kanas = /^[\u3041-\u3096ー\s]+$/.test(hira)
    ? [hira.replace(/\s/g, '')]
    : /^[a-z' ]+$/i.test(q)
      ? toKanaAll(q.replace(/ /g, ''))
      : [];
  // Easier levels first among equal matches: N5 adds 5, N1 adds 1.
  const levelBonus = (l: string) => (l ? Number(l[1]) : 0);

  const results: [score: number, c: string][] = [];
  for (const e of searchIndex()) {
    let s = 0;
    if (level) {
      if (e.level === level) s = 100;
    } else if (strokes) {
      if (e.strokes === Number(strokes)) s = 100;
    } else {
      if (e.meanings.some((m) => m === lq)) s = 900;
      else if (lq.length > 1 && e.meanings.some((m) => m.split(/[\s,;()]+/).some((w) => w === lq))) s = 700;
      else if (lq.length > 1 && e.meanings.some((m) => m.startsWith(lq))) s = 500;
      else if (lq.length > 2 && e.meanings.some((m) => m.includes(lq))) s = 300;
      for (const kana of kanas) {
        if (e.on.includes(kana) || e.kun.includes(kana)) s = Math.max(s, 850);
        else if (e.full.includes(kana)) s = Math.max(s, 800);
        else if (kana.length > 1 && (e.kun.some((k) => k.startsWith(kana)) || e.full.some((k) => k.startsWith(kana))))
          s = Math.max(s, 400);
      }
    }
    if (s) results.push([s * 10 + levelBonus(e.level), e.c]);
  }
  results.sort((a, b) => b[0] - a[0]);
  return { total: results.length, list: results.slice(0, LIMIT).map((x) => x[1]) };
}
