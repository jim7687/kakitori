// Main-thread side of the dictionary worker.
import type { Word } from '../domain/dict-data';
import type { DictProgress, DictRequest, DictResponse } from './dict-protocol';

export interface WordSearch {
  total: number;
  /** The position in the dictionary of every match, best first. */
  list: Int32Array;
  /** The words for the first page of `list`. */
  first: Word[];
}

/** Results per page in the word list. */
export const WORD_PAGE = 40;

type Pending = { resolve: (r: DictResponse) => void; reject: (e: Error) => void };
type Unsent = { [K in DictRequest['op']]: Omit<Extract<DictRequest, { op: K }>, 'id'> }[DictRequest['op']];
type Reply<K extends DictRequest['op']> = Extract<DictResponse, { op: K }>;

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();

/** The share of the dictionary that has arrived, 0 to 1. It only moves while the dictionary is loading. */
let loaded = 0;
const watchers = new Set<(share: number) => void>();

/**
 * Calls `watcher` with the share of the dictionary that has arrived, now and whenever more comes in. From
 * the device's own copy that takes no time; over a slow connection, the first time, it can take a while.
 * Returns the function that stops it.
 */
export function watchDictionaryLoad(watcher: (share: number) => void): () => void {
  watchers.add(watcher);
  watcher(loaded);
  return () => watchers.delete(watcher);
}

function failAll(error: Error): void {
  for (const p of pending.values()) p.reject(error);
  pending.clear();
  worker?.terminate();
  worker = null;
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./dict.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<DictResponse | DictProgress>) => {
    if ('op' in event.data && event.data.op === 'progress') {
      loaded = event.data.total > 0 ? Math.min(1, event.data.done / event.data.total) : 0;
      for (const watcher of watchers) watcher(loaded);
      return;
    }
    const p = pending.get(event.data.id);
    if (!p) return;
    pending.delete(event.data.id);
    if (event.data.ok) p.resolve(event.data);
    else p.reject(new Error(event.data.error));
  };
  worker.onerror = () => failAll(new Error('dictionary worker failed'));
  return worker;
}

async function call<K extends DictRequest['op']>(request: Extract<Unsent, { op: K }>): Promise<Reply<K>> {
  const reply = await new Promise<DictResponse>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    try {
      getWorker().postMessage({ ...request, id } as DictRequest);
    } catch (e) {
      pending.delete(id);
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
  if (!reply.ok || reply.op !== request.op) throw new Error('dictionary: unexpected reply');
  return reply as Reply<K>;
}

// The whole dictionary in a worker takes tens of megabytes. A phone keeps a backgrounded app alive longer
// when it holds less, so after a few minutes out of sight the worker is let go; the next search starts it again
// from the device's own copy, which takes a moment.
const IDLE_HIDDEN_MS = 3 * 60_000;
let idleTimer = 0;
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    clearTimeout(idleTimer);
    if (document.visibilityState !== 'hidden' || !worker) return;
    idleTimer = window.setTimeout(() => {
      if (pending.size || searching || document.visibilityState !== 'hidden') return;
      worker?.terminate();
      worker = null;
      loaded = 0;
    }, IDLE_HIDDEN_MS);
  });

/** Starts loading the dictionary so the first search is fast. Errors surface on the first real call. */
export function warmDictionary(): void {
  call({ op: 'warm' }).catch(() => {});
}

// A search of everything takes a moment on a phone, and typing asks faster than that. Only one search is
// with the worker at a time, and of those that come in meanwhile only the newest is worth answering.
interface Asked {
  q: string;
  resolve: (r: WordSearch) => void;
  reject: (e: Error) => void;
}
let searching = false;
let waiting: Asked | null = null;

function search(asked: Asked): void {
  searching = true;
  call({ op: 'search', q: asked.q, first: WORD_PAGE })
    .then((r) => asked.resolve({ total: r.total, list: r.list, first: r.first }), asked.reject)
    .finally(() => {
      searching = false;
      const next = waiting;
      waiting = null;
      if (next) search(next);
    });
}

/** Rejects when a newer search has taken its place before it started. */
export function searchWords(q: string): Promise<WordSearch> {
  return new Promise((resolve, reject) => {
    const asked = { q, resolve, reject };
    if (!searching) return search(asked);
    waiting?.reject(new Error('dictionary: a newer search took over'));
    waiting = asked;
  });
}

/** Words by their position in the dictionary, as a search lists them. */
export const wordEntries = async (indices: number[]): Promise<(Word | null)[]> =>
  (await call({ op: 'entries', indices })).entries;

/** The word a link (#/word/…) points to. */
export const wordByLink = async (link: number): Promise<Word | null> => (await call({ op: 'word', link })).word;

/** Common words written with these kanji: one for each kanji in turn, the most common first. */
export const wordsWithKanji = async (kanji: string[], limit: number): Promise<Word[]> =>
  (await call({ op: 'with', kanji, limit })).words;
