// Main-thread side of the dictionary worker.
import type { DictEntry } from '../domain/dict-search';
import type { DictRequest, DictResponse } from './dict-protocol';

export interface WordSearch {
  total: number;
  /** Every matching entry index, best first. */
  list: Int32Array;
  /** The entries for the first page of `list`. */
  first: DictEntry[];
}

/** Results per page in the word list. */
export const WORD_PAGE = 40;

type Pending = { resolve: (r: DictResponse) => void; reject: (e: Error) => void };
type Unsent = { [K in DictRequest['op']]: Omit<Extract<DictRequest, { op: K }>, 'id'> }[DictRequest['op']];

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();

function failAll(error: Error): void {
  for (const p of pending.values()) p.reject(error);
  pending.clear();
  worker?.terminate();
  worker = null;
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./dict.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<DictResponse>) => {
    const p = pending.get(event.data.id);
    if (!p) return;
    pending.delete(event.data.id);
    if (event.data.ok) p.resolve(event.data);
    else p.reject(new Error(event.data.error));
  };
  worker.onerror = () => failAll(new Error('dictionary worker failed'));
  return worker;
}

function call(request: Unsent): Promise<DictResponse> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    try {
      getWorker().postMessage({ ...request, id } as DictRequest);
    } catch (e) {
      pending.delete(id);
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

/** Starts loading the dictionary so the first search is fast. Errors surface on the first real call. */
export function warmDictionary(): void {
  call({ op: 'warm' }).catch(() => {});
}

export async function searchWords(q: string): Promise<WordSearch> {
  const r = await call({ op: 'search', q, first: WORD_PAGE });
  if (!r.ok || r.op !== 'search') throw new Error('dictionary: unexpected reply');
  return { total: r.total, list: r.list, first: r.first };
}

export async function wordEntries(indices: number[]): Promise<(DictEntry | null)[]> {
  const r = await call({ op: 'entries', indices });
  if (!r.ok || r.op !== 'entries') throw new Error('dictionary: unexpected reply');
  return r.entries;
}

export const wordEntry = async (index: number): Promise<DictEntry | null> => (await wordEntries([index]))[0] ?? null;
