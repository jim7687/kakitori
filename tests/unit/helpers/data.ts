import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { StorageLike } from '../../../src/core/store';
import { type KanjiRow, setKanjiData } from '../../../src/data/kanji';
import { resetSearchIndex } from '../../../src/domain/search';

const read = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

/** Loads the real kanji table into the data module, as the app does at boot. */
export function loadKanjiData(): void {
  setKanjiData(JSON.parse(read('src/assets/data/kanji.json')) as KanjiRow[]);
  resetSearchIndex();
}

/** One entry of the dictionary of Kakitori 1.8.3: at most four forms, three readings and four senses. */
export type LegacyWord = [
  forms: string[],
  readings: string[],
  senses: [pos: string, gloss: string][],
  rank: number,
  kana: 0 | 1,
  common: 0 | 1,
];

/** The 33,501 words 1.8.3 carried. The search is held to the answers 1.8.3 gave on them. */
export const loadLegacyWords = (): LegacyWord[] => JSON.parse(read('tests/fixtures/legacy/dict.json')) as LegacyWord[];

/** One entry as the lines it has in the dictionary file (tools/build-dict.mjs describes them). */
export interface DictRow {
  /** JMdict id; 0 for a place whose entry is gone. */
  id: number;
  rank: number;
  common: boolean;
  kana: boolean;
  forms: string;
  readings: string;
  glosses: string;
  details: string;
}

export const legacyRow = (word: LegacyWord, i: number): DictRow => ({
  id: 1_000_000 + i,
  rank: word[3],
  common: !!word[5],
  kana: !!word[4],
  forms: word[0].join('\t'),
  readings: word[1].join('\t'),
  glosses: word[2].map((sense) => sense[1]).join('\t'),
  details: word[2].map((sense) => sense[0]).join('\t'),
});

/** A form of the file without the mark (a control character) that may follow it. */
export const unmarked = (item: string): string => (item.charCodeAt(item.length - 1) < 5 ? item.slice(0, -1) : item);
/** The forms on one line of the file. */
export const formsOf = (line: string): string[] => (line ? line.split('\t').map(unmarked) : []);

/** Writes a dictionary file, the way tools/build-dict.mjs does. */
export function packDict(rows: DictRow[], labels: Record<string, string> = {}): Uint8Array {
  let before = 0;
  const index = rows.map((row) => {
    if (!row.id) return '';
    const line = `${row.id - before} ${row.rank}${row.common ? 'c' : ''}${row.kana ? 'k' : ''}`;
    before = row.id;
    return line;
  });
  const column = (lines: string[]): Buffer => Buffer.from(`${lines.join('\n')}\n`);
  const sections = {
    index: column(index),
    forms: column(rows.map((row) => row.forms)),
    readings: column(rows.map((row) => row.readings)),
    glosses: column(rows.map((row) => row.glosses)),
    details: column(rows.map((row) => row.details)),
  };
  const header = {
    format: 1,
    source: 'test',
    date: '2026-01-01',
    entries: rows.length,
    words: rows.filter((row) => row.id).length,
    sections: Object.fromEntries(Object.entries(sections).map(([name, bytes]) => [name, bytes.length])),
    labels,
  };
  return new Uint8Array(Buffer.concat([Buffer.from(`${JSON.stringify(header)}\n`), ...Object.values(sections)]));
}

/** The parts of the dictionary as the app ships them, compressed. */
export function loadDictParts(): Uint8Array<ArrayBuffer>[] {
  const folder = new URL('../../../src/assets/data/dict/', import.meta.url);
  return readdirSync(folder)
    .filter((name) => name.endsWith('.bin'))
    .sort()
    .map((name) => new Uint8Array(readFileSync(new URL(name, folder))));
}

/** The dictionary the app ships: its parts, unpacked and joined. */
export const loadDictFile = (): Uint8Array => new Uint8Array(Buffer.concat(loadDictParts().map((p) => gunzipSync(p))));

/** The entries of a dictionary file as rows, without going through the code under test. */
export function unpackDict(file: Uint8Array): DictRow[] {
  const buffer = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  const end = buffer.indexOf(10);
  const header = JSON.parse(buffer.subarray(0, end).toString('utf8')) as { sections: Record<string, number> };
  let at = end + 1;
  const lines: Record<string, string[]> = {};
  for (const [name, bytes] of Object.entries(header.sections)) {
    lines[name] = buffer
      .subarray(at, at + bytes - 1)
      .toString('utf8')
      .split('\n');
    at += bytes;
  }
  let id = 0;
  return lines.index!.map((line, i) => {
    const [, delta, rank, flags] = /^(-?\d+) (\d+)(\w*)$/.exec(line) ?? [];
    if (delta) id += Number(delta);
    return {
      id: delta ? id : 0,
      rank: Number(rank ?? 0),
      common: !!flags?.includes('c'),
      kana: !!flags?.includes('k'),
      forms: lines.forms![i]!,
      readings: lines.readings![i]!,
      glosses: lines.glosses![i]!,
      details: lines.details![i]!,
    };
  });
}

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

  get length(): number {
    return this.data.size;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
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
