// Example sentences from the Tatoeba list distributed by EDRDG (examples.utf), built by
// tools/build-corpus-sentences.mjs. Each sentence is one the index could give a reading for, and it
// contains more than a single word.
//
// The file is large, and most starts never open a sentence test, so it is fetched the first time one
// does. The service worker still keeps it for offline use.

import type { SentenceExercise, SentenceToken } from './sentences';

interface CorpusFile {
  sentences: [id: string, tokens: SentenceToken[], english: string, japanese?: string][];
  index: Record<string, string[]>;
}

let byId: Map<string, { tokens: SentenceToken[]; en: string; ja: string }> | null = null;
let index: Record<string, string[]> | null = null;
let loading: Promise<void> | null = null;

export const corpusLoaded = (): boolean => byId !== null;

/** Fetches and indexes the example sentences. Repeated calls share one load. */
export function loadCorpus(): Promise<void> {
  if (byId) return Promise.resolve();
  loading ??= import('./corpus-sentences.json')
    .then((mod) => {
      const data = mod.default as unknown as CorpusFile;
      byId = new Map(data.sentences.map(([id, tokens, en, ja = '']) => [id, { tokens, en, ja }]));
      index = data.index;
    })
    .catch((error) => {
      loading = null;
      throw error;
    });
  return loading;
}

export function corpusExercise(id: string): SentenceExercise | undefined {
  const found = byId?.get(id);
  if (!found) return undefined;
  return {
    id: `cs${id}`,
    tokens: found.tokens,
    ...(found.en ? { en: found.en } : {}),
    ...(found.ja ? { ja: found.ja } : {}),
  };
}

/** Up to five sentence ids that contain this kanji, the shortest first. Empty until {@link loadCorpus} has finished. */
export function corpusIds(kanji: string): readonly string[] {
  return index?.[kanji] ?? [];
}
