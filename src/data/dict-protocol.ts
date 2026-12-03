// Messages between the page and the dictionary worker.
import type { Word } from '../domain/dict-data';

export type DictRequest =
  | { id: number; op: 'warm' }
  | { id: number; op: 'search'; q: string; first: number }
  /** Words by their position in the dictionary (a page of search results). */
  | { id: number; op: 'entries'; indices: number[] }
  /** One word by what a link to it carries. */
  | { id: number; op: 'word'; link: number }
  /** Common words written with any of these kanji, most common first. */
  | { id: number; op: 'with'; kanji: string[]; limit: number };

/** How much of the dictionary has arrived, in bytes. Sent while it loads, to no request in particular. */
export interface DictProgress {
  op: 'progress';
  done: number;
  total: number;
}

export type DictResponse =
  | { id: number; ok: true; op: 'warm'; words: number; date: string }
  | { id: number; ok: true; op: 'search'; total: number; list: Int32Array; first: Word[] }
  | { id: number; ok: true; op: 'entries'; entries: (Word | null)[] }
  | { id: number; ok: true; op: 'word'; word: Word | null }
  | { id: number; ok: true; op: 'with'; words: Word[] }
  | { id: number; ok: false; error: string };
