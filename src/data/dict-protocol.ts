// Messages between the page and the dictionary worker.
import type { DictEntry } from '../domain/dict-search';

export type DictRequest =
  | { id: number; op: 'warm' }
  | { id: number; op: 'search'; q: string; first: number }
  | { id: number; op: 'entries'; indices: number[] };

export type DictResponse =
  | { id: number; ok: true; op: 'warm' }
  | { id: number; ok: true; op: 'search'; total: number; list: Int32Array; first: DictEntry[] }
  | { id: number; ok: true; op: 'entries'; entries: (DictEntry | null)[] }
  | { id: number; ok: false; error: string };
