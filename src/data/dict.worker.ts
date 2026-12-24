// The dictionary lives here, off the main thread: 19 MB of text are unpacked once, and a search looks
// through all of it, neither of which should ever stall a tap.
import { type Dict, dictWord, indexOfLink, openDict, unpackPart } from '../domain/dict-data';
import { dictSearch, wordsWith } from '../domain/dict-search';
import info from './dict-info.json';
import type { DictProgress, DictRequest, DictResponse } from './dict-protocol';

/** The file is shipped in compressed parts (tools/build-dict.mjs); their names sort into the order they go together. */
const parts = Object.entries(
  import.meta.glob<string>('../assets/data/dict/*.bin', { query: '?url', import: 'default', eager: true }),
)
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([, url]) => url);

const scope = self as unknown as DedicatedWorkerGlobalScope;
let dict: Promise<Dict> | null = null;

async function read(url: string, into: Uint8Array, arrived: (bytes: number) => void): Promise<void> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`dictionary: HTTP ${response.status}`);
  await unpackPart(response.body, into, arrived);
}

function load(): Promise<Dict> {
  dict ??= (async () => {
    const sizes = info.parts;
    if (sizes.length !== parts.length) throw new Error('dictionary: the parts are not those of this version');
    const total = sizes.reduce((sum, size) => sum + size, 0);
    const file = new Uint8Array(total);
    let done = 0;
    let timer = 0;
    const tell = (): void => {
      timer = 0;
      scope.postMessage({ op: 'progress', done, total } satisfies DictProgress);
    };
    // A few times a second is as often as anyone can read a number. The last figure before a pause is always
    // told, so a connection that stalls shows how far it got.
    const arrived = (bytes: number): void => {
      done += bytes;
      if (done < total) timer ||= scope.setTimeout(tell, 150);
      else {
        scope.clearTimeout(timer);
        tell();
      }
    };
    let from = 0;
    await Promise.all(
      parts.map((url, n) => {
        const into = file.subarray(from, from + sizes[n]!);
        from += sizes[n]!;
        return read(url, into, arrived);
      }),
    );
    return openDict(file);
  })().catch((e) => {
    dict = null;
    throw e;
  });
  return dict;
}

const present = <T>(value: T | null): value is T => value !== null;

scope.onmessage = async (event: MessageEvent<DictRequest>) => {
  const request = event.data;
  const { id } = request;
  try {
    const d = await load();
    if (request.op === 'warm') {
      scope.postMessage({ id, ok: true, op: 'warm', words: d.words, date: d.date } satisfies DictResponse);
    } else if (request.op === 'search') {
      const result = dictSearch(d, request.q);
      const first = Array.from(result.list.subarray(0, request.first), (i) => dictWord(d, i)).filter(present);
      const response: DictResponse = { id, ok: true, op: 'search', total: result.total, list: result.list, first };
      scope.postMessage(response, [result.list.buffer]);
    } else if (request.op === 'entries') {
      const entries = request.indices.map((i) => dictWord(d, i));
      scope.postMessage({ id, ok: true, op: 'entries', entries } satisfies DictResponse);
    } else if (request.op === 'word') {
      const word = dictWord(d, indexOfLink(d, request.link));
      scope.postMessage({ id, ok: true, op: 'word', word } satisfies DictResponse);
    } else {
      const words = wordsWith(d, request.kanji, request.limit)
        .map((i) => dictWord(d, i))
        .filter(present);
      scope.postMessage({ id, ok: true, op: 'with', words } satisfies DictResponse);
    }
  } catch (e) {
    scope.postMessage({ id, ok: false, error: String(e) } satisfies DictResponse);
  }
};
