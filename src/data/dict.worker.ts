// The dictionary lives here, off the main thread: 3.5 MB of JSON is parsed once and every search scans
// all 33,501 entries, neither of which should ever stall a tap.
import dictUrl from '../assets/data/dict.json?url';
import type { DictEntry, PreparedDict } from '../domain/dict-search';
import { dictSearch, prepareDict } from '../domain/dict-search';
import type { DictRequest, DictResponse } from './dict-protocol';

const scope = self as unknown as DedicatedWorkerGlobalScope;
let dict: Promise<PreparedDict> | null = null;

function load(): Promise<PreparedDict> {
  dict ??= fetch(dictUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`dictionary: HTTP ${r.status}`);
      return r.json() as Promise<DictEntry[]>;
    })
    .then(prepareDict)
    .catch((e) => {
      dict = null;
      throw e;
    });
  return dict;
}

scope.onmessage = async (event: MessageEvent<DictRequest>) => {
  const request = event.data;
  try {
    const d = await load();
    if (request.op === 'warm') {
      scope.postMessage({ id: request.id, ok: true, op: 'warm' } satisfies DictResponse);
    } else if (request.op === 'search') {
      const result = dictSearch(d, request.q);
      const list = Int32Array.from(result.list);
      const first = result.list.slice(0, request.first).map((i) => d.entries[i]!);
      const response: DictResponse = { id: request.id, ok: true, op: 'search', total: result.total, list, first };
      scope.postMessage(response, [list.buffer]);
    } else {
      const entries = request.indices.map((i) => d.entries[i] ?? null);
      scope.postMessage({ id: request.id, ok: true, op: 'entries', entries } satisfies DictResponse);
    }
  } catch (e) {
    scope.postMessage({ id: request.id, ok: false, error: String(e) } satisfies DictResponse);
  }
};
