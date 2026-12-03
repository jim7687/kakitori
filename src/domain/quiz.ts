// Multiple-choice questions for kanji and kana.
//
// Random draws happen in a fixed order (question type, pool shuffle, extra picks, option shuffle) so that a
// seeded generator reproduces a question exactly.
import type { Rng } from '../core/random';
import { pick, shuffle } from '../core/random';
import type { QuizDirection, Script } from '../core/types';
import { hasKatakana, KANA } from '../data/kana';
import { allKanji, kanji } from '../data/kanji';

export interface QuizOption {
  label: string;
  item: string;
}

export type KanjiQuestionType = 'meaning' | 'reading' | 'kanji';

export interface KanjiQuestion {
  kind: 'kanji';
  type: KanjiQuestionType;
  item: string;
  /** Label of the correct option. */
  answer: string;
  question: string;
  options: QuizOption[];
}

export interface KanaQuestion {
  kind: 'kana';
  /** k2r: see kana, choose sound or meaning. r2k: see sound or meaning, choose kana. */
  dir: 'k2r' | 'r2k';
  item: string;
  answer: string;
  question: string;
  options: QuizOption[];
  /** The item is a word, not a single kana or combination. */
  word: boolean;
}

/** "ニチ / ひ" style line used in reading questions: first on’yomi and first kun’yomi as stored. */
export function quizReading(c: string): string {
  const k = kanji(c);
  if (!k) return '–';
  return `${k.on[0] || '–'} / ${(k.kun[0] || '–').replace(/-/g, '').replace(/\./g, '・')}`;
}

const KANJI_QUESTION: Record<KanjiQuestionType, string> = {
  meaning: 'What does this kanji mean?',
  reading: 'How is it read? (On’yomi / Kun’yomi)',
  kanji: 'Which kanji matches this?',
};

export function kanjiQuestion(item: string, pool: readonly string[], rng: Rng = Math.random): KanjiQuestion {
  const type = pick<KanjiQuestionType>(['meaning', 'reading', 'kanji'], rng);
  const text = (c: string): string => {
    if (type === 'kanji') return c;
    if (type === 'reading') return quizReading(c);
    return (kanji(c)?.meanings ?? []).slice(0, 2).join(', ');
  };
  const answer = text(item);
  const options = new Map<string, string>([[answer, item]]);
  const add = (c: string) => {
    const k = kanji(c);
    if (!k || c === item || !k.meanings.length) return;
    const label = text(c);
    if (!options.has(label)) options.set(label, c);
  };
  for (const c of shuffle(pool, rng)) if (options.size < 4) add(c);
  const all = allKanji();
  for (let tries = 0; options.size < 4 && tries < 800; tries++) add(pick(all, rng).c);
  return {
    kind: 'kanji',
    type,
    item,
    answer,
    question: KANJI_QUESTION[type],
    options: shuffle([...options.entries()], rng).map(([label, c]) => ({ label, item: c })),
  };
}

export function kanaQuestion(
  item: string,
  pool: readonly string[],
  script: Script | undefined,
  direction: QuizDirection,
  rng: Rng = Math.random,
): KanaQuestion {
  const info = KANA.get(item)!;
  const dir = direction === 'mix' ? pick<'k2r' | 'r2k'>(['k2r', 'r2k'], rng) : direction;
  const english = (c: string): string => {
    const k = KANA.get(c)!;
    return k.m || k.r;
  };
  const answer = dir === 'k2r' ? english(item) : item;
  const options = new Map<string, string>([[answer, item]]);
  const add = (c: string) => {
    if (c === item || !KANA.has(c) || english(c) === english(item)) return;
    const label = dir === 'k2r' ? english(c) : c;
    if (!options.has(label)) options.set(label, c);
  };
  // Distractors of the same kind: word or not, single or combination, same script.
  const alike = (c: string): boolean => {
    const k = KANA.get(c)!;
    return (
      !!k.w === !!info.w &&
      [...c].length > 1 === ([...item].length > 1 || !!info.w) &&
      (script === 'k') === hasKatakana(c)
    );
  };
  for (const c of shuffle(pool, rng)) if (options.size < 4) add(c);
  for (const c of shuffle([...KANA.keys()].filter(alike), rng)) if (options.size < 4) add(c);

  const word = !!info.w;
  const question =
    dir === 'k2r'
      ? word
        ? 'What does this word mean?'
        : 'How is this kana read?'
      : word
        ? 'Which word means this?'
        : 'Which kana makes this sound?';
  return {
    kind: 'kana',
    dir,
    item,
    answer,
    question,
    options: shuffle([...options.entries()], rng).map(([label, c]) => ({ label, item: c })),
    word,
  };
}
