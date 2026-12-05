// Example sentences from the Tatoeba list distributed by EDRDG (examples.utf), built by
// tools/build-corpus-sentences.mjs. Each sentence is one the index could give a reading for, and it
// contains more than a single word.

import raw from './corpus-sentences.json';
import type { SentenceExercise, SentenceToken } from './sentences';

interface CorpusFile {
  sentences: [id: string, tokens: SentenceToken[], english: string][];
  index: Record<string, string[]>;
}

const data = raw as unknown as CorpusFile;
const byId = new Map(data.sentences.map(([id, tokens]) => [id, tokens]));

export function corpusExercise(id: string): SentenceExercise | undefined {
  const tokens = byId.get(id);
  if (!tokens) return undefined;
  return { id: `cs${id}`, tokens };
}

/** Up to two sentence ids that contain this kanji. */
export function corpusIds(kanji: string): readonly string[] {
  return data.index[kanji] ?? [];
}
