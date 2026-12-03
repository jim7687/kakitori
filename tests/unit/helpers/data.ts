import { readFileSync } from 'node:fs';
import type { StorageLike } from '../../../src/core/store';
import { type KanjiRow, setKanjiData } from '../../../src/data/kanji';
import type { DictEntry } from '../../../src/domain/dict-search';
import { resetSearchIndex } from '../../../src/domain/search';

const read = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

/** Loads the real kanji table into the data module, as the app does at boot. */
export function loadKanjiData(): void {
  setKanjiData(JSON.parse(read('src/assets/data/kanji.json')) as KanjiRow[]);
  resetSearchIndex();
}

export const loadDictData = (): DictEntry[] => JSON.parse(read('src/assets/data/dict.json')) as DictEntry[];

/** A fixture recorded from Kakitori 1.8.3 by tools/gen-fixtures.mjs. */
export const fixture = <T>(name: string): T => JSON.parse(read(`tests/fixtures/legacy/${name}.json`)) as T;

/** The generator the fixtures were recorded with. */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class MemoryStorage implements StorageLike {
  readonly data = new Map<string, string>();
  /** Set to make every write fail, like a browser with storage blocked. */
  failWrites = false;

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
