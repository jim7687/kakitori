// Sentence kanji tests: which words a setting may ask, and how an answer is scored.
//
// The writing board checks one known character at a time. A word is that row of characters, kanji and
// okurigana together. Stopping early, or skipping a character, leaves a hole, so 行 without きます is not
// a correct 行きます even when 行 itself was recognised. A kanji in the chosen set is scored there and
// nowhere else; other kanji count only when they belong to a lower JLPT level than the one the learner picked.

import type { Rng } from '../core/random';
import { shuffle } from '../core/random';
import type {
  Level,
  SentenceCatScore,
  SentenceCharGrade,
  SentenceScore,
  SentenceSnap,
  SentenceStroke,
  SentenceTestRecord,
  SentenceTestRun,
  SentenceWordGrade,
  SentenceWordState,
} from '../core/types';
import { corpusExercise, corpusIds, corpusLoaded, loadCorpus } from '../data/corpus';
import { isLevel, LEVEL_OF } from '../data/jlpt';
import { kanji } from '../data/kanji';
import { SENTENCES, type SentenceExercise, type SentencePart, type SentenceToken } from '../data/sentences';

export type { SentenceExercise, SentencePart, SentenceToken };

export const HISTORY_LIMIT = 20;

const ORDER: readonly Level[] = ['N5', 'N4', 'N3', 'N2', 'N1'];

/** Levels already studied when the learner says they are on `level`. The level itself is not included. */
export function priorLevels(level: Level): Level[] {
  return ORDER.slice(0, ORDER.indexOf(level));
}

export type KanjiCat = 'set' | 'prior';

/**
 * Current set wins, even when the kanji also has a JLPT level.
 * Otherwise a lower level than the one selected. The selected level, and anything above it, do not count
 * unless the kanji is in the set.
 */
export function classifyKanji(c: string, setKanji: ReadonlySet<string>, level: Level): KanjiCat | null {
  if (setKanji.has(c)) return 'set';
  const found = LEVEL_OF.get(c);
  if (found && priorLevels(level).includes(found)) return 'prior';
  return null;
}

export interface WrittenChar {
  c: string;
  kind: 'kanji' | 'kana';
}

/** The written form, one character at a time, kanji and okurigana in order. */
export function charactersOf(parts: readonly SentencePart[]): WrittenChar[] {
  const out: WrittenChar[] = [];
  for (const part of parts) {
    if (part.k) out.push({ c: part.k, kind: 'kanji' });
    else for (const c of part.h) out.push({ c, kind: 'kana' });
  }
  return out;
}

type WordToken = Extract<SentenceToken, { kind: 'word' }>;

export function isWord(token: SentenceToken | undefined): token is WordToken {
  return token?.kind === 'word';
}

/** Every kanji in the word is in the set or a lower JLPT level, and the word has at least one kanji. */
export function wordEligible(token: WordToken, setKanji: ReadonlySet<string>, level: Level): boolean {
  const kanji = token.parts.filter((p) => p.k);
  if (!kanji.length) return false;
  return kanji.every((p) => classifyKanji(p.k!, setKanji, level) !== null);
}

export function targetIndexes(exercise: SentenceExercise, setKanji: ReadonlySet<string>, level: Level): number[] {
  const out: number[] = [];
  exercise.tokens.forEach((token, i) => {
    if (isWord(token) && wordEligible(token, setKanji, level)) out.push(i);
  });
  return out;
}

/** The sentence as it is normally written: the original of an example sentence, or the words in kanji. */
export function sentenceWritten(exercise: SentenceExercise): string {
  return exercise.ja ?? exercise.tokens.map((token) => (token.kind === 'word' ? token.w : token.h)).join('');
}

export function sentenceHiragana(exercise: SentenceExercise): string {
  return exercise.tokens.map((token) => token.h).join('');
}

function hasSetKanji(exercise: SentenceExercise, setKanji: ReadonlySet<string>, level: Level): boolean {
  for (const i of targetIndexes(exercise, setKanji, level)) {
    const token = exercise.tokens[i];
    if (!isWord(token)) continue;
    for (const part of token.parts) {
      if (part.k && classifyKanji(part.k, setKanji, level) === 'set') return true;
    }
  }
  return false;
}

/**
 * Sentences that underline at least one kanji from the set. A sentence of only earlier JLPT kanji is not
 * used: the set is the reason for the test. Not shuffled.
 */
export function matchingSentences(
  kanji: readonly string[],
  level: Level,
  exercises: readonly SentenceExercise[] = SENTENCES,
): SentenceExercise[] {
  const setKanji = new Set(kanji);
  return exercises.filter((exercise) => hasSetKanji(exercise, setKanji, level));
}

export function countMatching(kanji: readonly string[], level: Level, exercises?: readonly SentenceExercise[]): number {
  return (exercises ? matchingSentences(kanji, level, exercises) : practicePool(kanji, level)).length;
}

const HIRAGANA_CHAR = /[\u3040-\u309f]/;
const SOKUON_NEXT = new Set('かきくけこさしすせそたちつてとはひふへほぱぴぷぺぽ');

/** Readings a kanji may take inside a word: on’yomi, and kun’yomi that are not suffix-only. */
function readingsOf(c: string): string[] {
  const info = kanji(c);
  if (!info) return [];
  const out: string[] = [];
  const add = (r: string): void => {
    if (r && HIRAGANA_CHAR.test(r) && [...r].every((ch) => HIRAGANA_CHAR.test(ch)) && !out.includes(r)) out.push(r);
  };
  for (const on of info.on) add(on);
  for (const kun of info.kun) {
    if (kun.startsWith('-')) continue;
    const [stem = '', okuri = ''] = kun.split('.');
    const base = stem.replace(/-$/g, '');
    add(base);
    if (okuri) add(base + okuri);
  }
  return out;
}

function readingForms(reading: string): string[] {
  const forms = [reading];
  const last = reading.at(-1);
  if ((last === 'く' || last === 'つ') && reading.length > 1) forms.push(`${reading.slice(0, -1)}っ`);
  return forms;
}

/**
 * Splits a dictionary word into kanji and kana using that kanji's own readings.
 * A word that does not fit (今日 is きょう, not こん+にち) is refused rather than guessed.
 */
export function segmentWord(surface: string, reading: string): SentencePart[] | null {
  const chars = [...surface];
  type Best = { parts: SentencePart[]; score: number } | null;
  const memo = new Map<string, Best>();
  const go = (i: number, j: number): Best => {
    const key = `${i}:${j}`;
    const known = memo.get(key);
    if (known !== undefined) return known;
    let best: Best = null;
    const consider = (next: Best, part: SentencePart, gain: number): void => {
      if (!next) return;
      const score = gain + next.score;
      if (!best || score > best.score) best = { score, parts: [part, ...next.parts] };
    };
    if (i === chars.length) {
      const done = j === reading.length ? { parts: [] as SentencePart[], score: 0 } : null;
      memo.set(key, done);
      return done;
    }
    const c = chars[i]!;
    if (HIRAGANA_CHAR.test(c)) {
      if (reading[j] === c) consider(go(i + 1, j + 1), { h: c }, 0);
    } else {
      for (const r of readingsOf(c)) {
        for (const opt of readingForms(r)) {
          if (!reading.startsWith(opt, j)) continue;
          if (opt.endsWith('っ') && !SOKUON_NEXT.has(reading[j + opt.length] ?? '')) continue;
          consider(go(i + 1, j + opt.length), { k: c, h: opt }, opt.length);
        }
      }
    }
    memo.set(key, best);
    return best;
  };
  const found = go(0, 0);
  if (!found?.parts.length) return null;
  const merged: SentencePart[] = [];
  for (const part of found.parts) {
    const prev = merged.at(-1);
    if (prev && !prev.k && !part.k) prev.h += part.h;
    else merged.push({ ...part });
  }
  return merged;
}

function targetsKanji(exercise: SentenceExercise, c: string, setKanji: ReadonlySet<string>, level: Level): boolean {
  for (const index of targetIndexes(exercise, setKanji, level)) {
    const token = exercise.tokens[index];
    if (isWord(token) && token.parts.some((part) => part.k === c)) return true;
  }
  return false;
}

/** Fetches the example sentences. Counting and starting a test need this to have finished. */
export function loadSentenceExamples(): Promise<void> {
  return loadCorpus();
}

export const sentenceExamplesReady = corpusLoaded;

/**
 * Every sentence a test of these kanji may use: the prepared sentences first, then each kanji's example
 * sentences from Tatoeba (up to five each), never a dictionary word standing alone. A test picks from this
 * list ({@link pickSentences}), so two tests of the same set are not the same test.
 * The list depends only on the kanji and the level, so a repeated call for the same pair is free.
 */
let poolCache: { key: string; pool: SentenceExercise[] } | null = null;

export function practicePool(kanjiList: readonly string[], level: Level): SentenceExercise[] {
  if (!corpusLoaded()) throw new Error('sentence examples are not loaded');
  const key = `${level}\0${kanjiList.join('\0')}`;
  if (poolCache?.key === key) return poolCache.pool;
  const setKanji = new Set(kanjiList);
  const seen = new Set<string>();
  const extra: SentenceExercise[] = [];
  for (const c of kanjiList) {
    for (const id of corpusIds(c)) {
      if (seen.has(id)) continue;
      const exercise = corpusExercise(id);
      if (!exercise || !targetsKanji(exercise, c, setKanji, level)) continue;
      seen.add(id);
      extra.push(exercise);
    }
  }
  const pool = [...matchingSentences(kanjiList, level), ...extra];
  poolCache = { key, pool };
  return pool;
}

const AUTHORED = new Map(SENTENCES.map((exercise) => [exercise.id, exercise]));

/** A sentence by the id a test stored: a prepared one, or an example sentence (`cs…`) once they are loaded. */
export function exerciseById(id: string): SentenceExercise | undefined {
  return AUTHORED.get(id) ?? (id.startsWith('cs') ? corpusExercise(id.slice(2)) : undefined);
}

/** The sentences of a test, in its order. One that is no longer in the app is left out. */
export function runExercises(run: SentenceTestRun): SentenceExercise[] {
  return run.q.flatMap((slot) => {
    const exercise = exerciseById(slot.id);
    return exercise ? [exercise] : [];
  });
}

/** Set kanji a sentence would ask. */
function setKanjiAsked(exercise: SentenceExercise, setKanji: ReadonlySet<string>, level: Level): string[] {
  const out: string[] = [];
  for (const index of targetIndexes(exercise, setKanji, level)) {
    const token = exercise.tokens[index];
    if (!isWord(token)) continue;
    for (const part of token.parts) if (part.k && setKanji.has(part.k) && !out.includes(part.k)) out.push(part.k);
  }
  return out;
}

/** A set kanji asked again in the same test counts this much, so a test spreads over the set first. */
const REPEAT_WEIGHT = 0.15;

/**
 * Picks the sentences of one test. Each pick takes the sentence whose set kanji need it most and are not
 * asked yet, so a test covers as much of the set as it can and the kanji that need practice come first.
 * Random noise breaks ties, so two tests of the same set differ. The chosen sentences are shuffled.
 */
export function pickSentences(args: {
  pool: readonly SentenceExercise[];
  count: number;
  setKanji: ReadonlySet<string>;
  level: Level;
  weight?: (kanji: string) => number;
  rng?: Rng;
}): SentenceExercise[] {
  const rng = args.rng ?? Math.random;
  const weight = args.weight ?? (() => 1);
  const left = args.pool.map((exercise) => ({ exercise, kanji: setKanjiAsked(exercise, args.setKanji, args.level) }));
  const asked = new Set<string>();
  const picked: SentenceExercise[] = [];
  while (picked.length < args.count && left.length) {
    let best = -1;
    let bestScore = Number.NEGATIVE_INFINITY;
    left.forEach((item, i) => {
      let score = 0;
      for (const c of item.kanji) score += asked.has(c) ? REPEAT_WEIGHT : Math.max(0, weight(c));
      score *= 0.5 + rng();
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    const [item] = left.splice(best, 1);
    if (!item) break;
    picked.push(item.exercise);
    for (const c of item.kanji) asked.add(c);
  }
  return shuffle(picked, rng);
}

/**
 * How much a kanji needs practice, from its review schedule ([box, due day, lapses]): due or overdue most,
 * more for each lapse; never studied next; scheduled and not due least.
 */
export function practiceWeight(
  srs: Readonly<Record<string, readonly [number, number, number]>>,
  today: number,
): (kanji: string) => number {
  return (c) => {
    const entry = srs[c];
    if (!entry) return 2;
    const [box, due, lapses] = entry;
    if (due <= today) return 4 + Math.min(lapses, 4);
    return 1 + (5 - Math.min(5, Math.max(0, box))) * 0.1;
  };
}

/** Most sentences one test offers. A set with more is spread over several tests. */
export const MAX_TEST = 20;

/** Choices for "how many sentences", ending with however many exist, up to {@link MAX_TEST}. */
export function countChoices(available: number): number[] {
  if (available <= 0) return [];
  const most = Math.min(available, MAX_TEST);
  const presets = [3, 5, 8, 12].filter((n) => n < most);
  return [...presets, most];
}

export function wordKey(exerciseId: string, index: number): string {
  return `${exerciseId}:${index}`;
}

/**
 * Stroke room for a sentence test, in the same board units as the writing setting (12, 17 or 24).
 * The character is hidden, so a stroke that would pass while tracing needs more room here.
 */
export function sentenceTolerance(setting: number): number {
  return setting + 18;
}

export interface CharInput {
  /** Strokes matched, and the character was not revealed. A rejected stroke does not make this false. */
  ok: boolean;
  ink?: SentenceStroke[];
  /** How many strokes were rejected before this character was finished or left. */
  misses?: number;
}

function blankCat(): SentenceCatScore {
  return { correct: 0, incorrect: 0, unanswered: 0, total: 0 };
}

export function percent(correct: number, total: number): number | null {
  if (!total) return null;
  return Math.round((100 * correct) / total);
}

export function gradeWord(
  token: WordToken,
  input: { status: 'skipped'; misses?: readonly number[] } | { status: 'answered'; chars: readonly CharInput[] },
  setKanji: ReadonlySet<string>,
  level: Level,
): SentenceWordGrade {
  const written = charactersOf(token.parts);
  const skipped = input.status === 'skipped';
  const given = skipped ? [] : input.chars;
  const skippedMisses = skipped ? input.misses : undefined;
  const chars: SentenceCharGrade[] = written.map((ch, i) => {
    const attempt = given[i];
    const result = skipped ? 'unanswered' : attempt?.ok ? 'correct' : 'incorrect';
    const grade: SentenceCharGrade = { c: ch.c, kind: ch.kind, result };
    if (ch.kind === 'kanji') {
      const cat = classifyKanji(ch.c, setKanji, level);
      if (cat) grade.cat = cat;
      const misses = skipped ? skippedMisses?.[i] : attempt?.misses;
      if (misses) grade.misses = misses;
    }
    if (attempt?.ink?.length) grade.ink = attempt.ink;
    return grade;
  });
  const wordOk = !skipped && written.length > 0 && written.every((_, i) => given[i]?.ok === true);
  const okuriganaMiss = !skipped && chars.some((ch) => ch.kind === 'kana' && ch.result !== 'correct');
  return {
    status: skipped ? 'skipped' : 'answered',
    h: token.h,
    expected: token.w,
    shown: skipped ? '' : chars.map((ch) => (ch.result === 'correct' ? ch.c : '□')).join(''),
    wordOk,
    okuriganaMiss,
    chars,
  };
}

export function scoreWords(words: readonly SentenceWordGrade[]): SentenceScore {
  const set = blankCat();
  const prior = blankCat();
  let wordsCorrect = 0;
  let wordsAnswered = 0;
  let okuriganaMisses = 0;
  let skippedWords = 0;
  const wrongKanji: string[] = [];
  const seen = new Set<string>();
  for (const word of words) {
    if (word.status === 'skipped') skippedWords++;
    else {
      wordsAnswered++;
      if (word.wordOk) wordsCorrect++;
      if (word.okuriganaMiss) okuriganaMisses++;
    }
    for (const ch of word.chars) {
      if (ch.kind !== 'kanji' || (ch.cat !== 'set' && ch.cat !== 'prior')) continue;
      const cat = ch.cat === 'set' ? set : prior;
      cat.total++;
      if (ch.result === 'correct' || ch.result === 'incorrect' || ch.result === 'unanswered') cat[ch.result]++;
      if (ch.result === 'incorrect' && !seen.has(ch.c)) {
        seen.add(ch.c);
        wrongKanji.push(ch.c);
      }
    }
  }
  const overall = {
    correct: set.correct + prior.correct,
    incorrect: set.incorrect + prior.incorrect,
    unanswered: set.unanswered + prior.unanswered,
    total: set.total + prior.total,
  };
  return { set, prior, overall, wordsCorrect, wordsAnswered, okuriganaMisses, skippedWords, wrongKanji };
}

/** A kanji is offered for practice when it was redrawn at least this many times in the test. */
export const STROKE_TROUBLE = 2;

/** Kanji whose rejected strokes add up to {@link STROKE_TROUBLE} or more. The score does not use this. */
export function troubledKanji(words: readonly SentenceWordGrade[]): string[] {
  const counts = new Map<string, number>();
  const order: string[] = [];
  for (const word of words) {
    for (const ch of word.chars) {
      if (ch.kind !== 'kanji' || !ch.misses) continue;
      if (!counts.has(ch.c)) order.push(ch.c);
      counts.set(ch.c, (counts.get(ch.c) ?? 0) + ch.misses);
    }
  }
  return order.filter((c) => (counts.get(c) ?? 0) >= STROKE_TROUBLE);
}

function settleWord(
  token: WordToken,
  state: SentenceWordState | undefined,
  setKanji: ReadonlySet<string>,
  level: Level,
): SentenceWordGrade {
  if (!state || state.status === 'draft') {
    if (!state || state.chars.length === 0) return gradeWord(token, { status: 'skipped' }, setKanji, level);
    return gradeWord(token, { status: 'answered', chars: state.chars }, setKanji, level);
  }
  return state;
}

export function beginRun(args: {
  setId: string;
  setName: string;
  kanji: readonly string[];
  level: Level;
  count: number;
  now: number;
  rng?: Rng;
  exercises?: readonly SentenceExercise[];
  /** How much each kanji needs practice ({@link practiceWeight}). Every kanji counts the same without it. */
  weight?: (kanji: string) => number;
}): SentenceTestRun | null {
  const setKanji = new Set(args.kanji);
  const pool = args.exercises
    ? matchingSentences(args.kanji, args.level, args.exercises)
    : practicePool(args.kanji, args.level);
  if (!pool.length || args.count < 1) return null;
  const picked = pickSentences({
    pool,
    count: args.count,
    setKanji,
    level: args.level,
    ...(args.weight ? { weight: args.weight } : {}),
    ...(args.rng ? { rng: args.rng } : {}),
  });
  return {
    id: `st${args.now.toString(36)}`,
    setId: args.setId,
    setName: args.setName,
    level: args.level,
    kanji: [...args.kanji],
    q: askOnce(picked, setKanji, args.level),
    i: 0,
    words: {},
    t: args.now,
  };
}

/**
 * The words each sentence of a test asks. A word is asked the first time it comes up in the test; later it
 * stays in the sentence as text, so 彼 or 私 is not written again in every sentence. A sentence keeps at least
 * one word, a set kanji first, so it is never empty.
 */
export function askOnce(
  exercises: readonly SentenceExercise[],
  setKanji: ReadonlySet<string>,
  level: Level,
): SentenceTestRun['q'] {
  const asked = new Set<string>();
  return exercises.map((exercise) => {
    const all = targetIndexes(exercise, setKanji, level);
    const written = (index: number): string => {
      const token = exercise.tokens[index];
      return isWord(token) ? token.w : '';
    };
    let targets = all.filter((index) => !asked.has(written(index)));
    if (!targets.length) {
      const fromSet = all.find((index) => {
        const token = exercise.tokens[index];
        return isWord(token) && token.parts.some((part) => part.k && setKanji.has(part.k));
      });
      targets = [fromSet ?? all[0]!];
    }
    for (const index of targets) asked.add(written(index));
    return { id: exercise.id, targets };
  });
}

/** The characters the learner will write, so their strokes can be loaded before the board opens. */
export function practiceText(run: SentenceTestRun, exercises: readonly SentenceExercise[] = SENTENCES): string {
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  let text = '';
  for (const slot of run.q) {
    const exercise = byId.get(slot.id);
    if (!exercise) continue;
    for (const index of slot.targets) {
      const token = exercise.tokens[index];
      if (isWord(token)) text += token.w;
    }
  }
  return text;
}

export function finishRun(
  run: SentenceTestRun,
  exercises: readonly SentenceExercise[] = SENTENCES,
  now: number = Date.now(),
): SentenceTestRecord {
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  const setKanji = new Set(run.kanji);
  const sentences: SentenceSnap[] = [];
  const graded: SentenceWordGrade[] = [];
  for (const slot of run.q) {
    const exercise = byId.get(slot.id);
    if (!exercise) continue;
    const targets = new Set(slot.targets);
    sentences.push({
      id: exercise.id,
      ...(exercise.en ? { en: exercise.en } : {}),
      ja: sentenceWritten(exercise),
      parts: exercise.tokens.map((token, index) => {
        if (!isWord(token) || !targets.has(index)) return { h: token.h };
        const grade = settleWord(token, run.words[wordKey(exercise.id, index)], setKanji, run.level);
        graded.push(grade);
        return { h: token.h, word: grade };
      }),
    });
  }
  return {
    id: run.id,
    t: now,
    setId: run.setId,
    setName: run.setName,
    level: run.level,
    score: scoreWords(graded),
    sentences,
  };
}

const HIRAGANA = /^[\u3040-\u309f]+$/;
/** Text between the words: hiragana, katakana for loanwords (ページ), digits and letters (ビタミンＣ), and punctuation. */
const TEXT = /^[\u3040-\u309f\u30a0-\u30ff0-9\uff10-\uff19\uff21-\uff3a\uff41-\uff5a〜。、？！「」『』（）・…]+$/;

/** Why a sentence should not ship. Empty when it is internally consistent. */
export function sentenceIssues(exercise: SentenceExercise): string[] {
  const issues: string[] = [];
  if (!exercise.id) issues.push('missing id');
  if (!exercise.tokens.length) issues.push('no tokens');
  for (const token of exercise.tokens) {
    if (!token.h) issues.push('empty token');
    if (token.kind === 'text') {
      if (!TEXT.test(token.h)) issues.push(`text is not kana or punctuation: ${token.h}`);
      continue;
    }
    const h = token.parts.map((p) => p.h).join('');
    const w = charactersOf(token.parts)
      .map((ch) => ch.c)
      .join('');
    if (h !== token.h) issues.push(`${token.w}: reading ${token.h} does not match parts ${h}`);
    if (w !== token.w) issues.push(`${token.w}: written form does not match parts ${w}`);
    if (!HIRAGANA.test(token.h)) issues.push(`${token.w}: reading is not hiragana`);
    if (!token.parts.some((p) => p.k)) issues.push(`${token.w}: no kanji`);
    if (!token.m.trim()) issues.push(`${token.w}: no meaning`);
    for (const part of token.parts) {
      if (!part.h || !HIRAGANA.test(part.h)) issues.push(`${token.w}: bad part ${part.h}`);
      if (part.k && [...part.k].length !== 1) issues.push(`${token.w}: ${part.k} is not one kanji`);
    }
  }
  return issues;
}

// --- what may be read back from storage or a backup. Never throws.

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function cleanMisses(x: unknown): number | undefined {
  if (typeof x !== 'number' || !Number.isFinite(x) || x <= 0) return undefined;
  return Math.min(99, Math.floor(x));
}

function cleanInk(x: unknown): SentenceStroke[] | undefined {
  if (!Array.isArray(x)) return undefined;
  const ink: SentenceStroke[] = [];
  for (const stroke of x.slice(0, 8)) {
    if (!isObj(stroke) || !Array.isArray(stroke.pts)) continue;
    const pts: [number, number][] = [];
    for (const pt of stroke.pts.slice(0, 12)) {
      if (!Array.isArray(pt) || typeof pt[0] !== 'number' || typeof pt[1] !== 'number') continue;
      pts.push([pt[0], pt[1]]);
    }
    if (pts.length) ink.push({ ok: stroke.ok === true, pts });
  }
  return ink.length ? ink : undefined;
}

function cleanGrade(x: unknown): SentenceWordGrade | undefined {
  if (!isObj(x) || (x.status !== 'answered' && x.status !== 'skipped')) return undefined;
  if (typeof x.h !== 'string' || typeof x.expected !== 'string' || typeof x.shown !== 'string') return undefined;
  if (!Array.isArray(x.chars)) return undefined;
  const chars: SentenceCharGrade[] = [];
  for (const raw of x.chars) {
    if (!isObj(raw) || typeof raw.c !== 'string' || (raw.kind !== 'kanji' && raw.kind !== 'kana')) continue;
    const result = raw.result === 'correct' || raw.result === 'unanswered' ? raw.result : 'incorrect';
    const grade: SentenceCharGrade = { c: raw.c, kind: raw.kind, result };
    if (raw.kind === 'kanji' && (raw.cat === 'set' || raw.cat === 'prior')) grade.cat = raw.cat;
    const misses = cleanMisses(raw.misses);
    if (raw.kind === 'kanji' && misses) grade.misses = misses;
    const ink = cleanInk(raw.ink);
    if (ink) grade.ink = ink;
    chars.push(grade);
  }
  return {
    status: x.status,
    h: x.h,
    expected: x.expected,
    shown: x.shown,
    wordOk: x.wordOk === true,
    okuriganaMiss: x.okuriganaMiss === true,
    chars,
  };
}

function cleanState(x: unknown): SentenceWordState | undefined {
  const grade = cleanGrade(x);
  if (grade) return grade;
  if (!isObj(x) || x.status !== 'draft' || !Array.isArray(x.chars)) return undefined;
  const chars: { ok: boolean; ink?: SentenceStroke[] }[] = [];
  for (const raw of x.chars.slice(0, 24)) {
    if (!isObj(raw)) continue;
    const ink = cleanInk(raw.ink);
    const misses = cleanMisses(raw.misses);
    chars.push({ ok: raw.ok === true, ...(ink ? { ink } : {}), ...(misses ? { misses } : {}) });
  }
  return { status: 'draft', chars };
}

function cleanCat(x: unknown): SentenceCatScore {
  const o = isObj(x) ? x : {};
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  return { correct: n(o.correct), incorrect: n(o.incorrect), unanswered: n(o.unanswered), total: n(o.total) };
}

export function normalizeRun(raw: unknown): SentenceTestRun | undefined {
  if (!isObj(raw) || typeof raw.id !== 'string' || !raw.id) return undefined;
  if (typeof raw.setId !== 'string' || typeof raw.setName !== 'string' || !isLevel(String(raw.level))) return undefined;
  if (!Array.isArray(raw.q) || !raw.q.length || !Array.isArray(raw.kanji)) return undefined;
  const q: SentenceTestRun['q'] = [];
  for (const slot of raw.q) {
    if (!isObj(slot) || typeof slot.id !== 'string' || !Array.isArray(slot.targets)) continue;
    const targets = slot.targets.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0);
    if (targets.length) q.push({ id: slot.id, targets });
  }
  if (!q.length) return undefined;
  const kanji = raw.kanji.filter((c): c is string => typeof c === 'string' && c !== '');
  const words: SentenceTestRun['words'] = {};
  if (isObj(raw.words)) {
    for (const [key, value] of Object.entries(raw.words)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      const state = cleanState(value);
      if (state) words[key] = state;
    }
  }
  const i = typeof raw.i === 'number' && Number.isInteger(raw.i) && raw.i >= 0 ? Math.min(raw.i, q.length - 1) : 0;
  return {
    id: raw.id,
    setId: raw.setId,
    setName: raw.setName,
    level: raw.level as Level,
    kanji,
    q,
    i,
    words,
    t: typeof raw.t === 'number' && Number.isFinite(raw.t) ? raw.t : 0,
  };
}

export function normalizeHistory(raw: unknown): SentenceTestRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: SentenceTestRecord[] = [];
  for (const item of raw) {
    if (!isObj(item) || typeof item.id !== 'string' || !item.id) continue;
    if (typeof item.setId !== 'string' || typeof item.setName !== 'string' || !isLevel(String(item.level))) continue;
    if (typeof item.t !== 'number' || !Array.isArray(item.sentences)) continue;
    const sentences: SentenceSnap[] = [];
    for (const sentence of item.sentences) {
      if (!isObj(sentence) || typeof sentence.id !== 'string' || !Array.isArray(sentence.parts)) continue;
      const parts: SentenceSnap['parts'] = [];
      for (const part of sentence.parts) {
        if (!isObj(part) || typeof part.h !== 'string') continue;
        const word = cleanGrade(part.word);
        parts.push(word ? { h: part.h, word } : { h: part.h });
      }
      if (!parts.length) continue;
      const en = typeof sentence.en === 'string' && sentence.en ? sentence.en.slice(0, 300) : '';
      const ja = typeof sentence.ja === 'string' && sentence.ja ? sentence.ja.slice(0, 300) : '';
      sentences.push({ id: sentence.id, parts, ...(en ? { en } : {}), ...(ja ? { ja } : {}) });
    }
    if (!sentences.length || !isObj(item.score)) continue;
    const score = item.score;
    out.push({
      id: item.id,
      t: item.t,
      setId: item.setId,
      setName: item.setName,
      level: item.level as Level,
      score: {
        set: cleanCat(score.set),
        prior: cleanCat(score.prior),
        overall: cleanCat(score.overall),
        wordsCorrect: cleanCat({ correct: (score as { wordsCorrect?: unknown }).wordsCorrect }).correct,
        wordsAnswered: cleanCat({ correct: (score as { wordsAnswered?: unknown }).wordsAnswered }).correct,
        okuriganaMisses: cleanCat({ correct: (score as { okuriganaMisses?: unknown }).okuriganaMisses }).correct,
        skippedWords: cleanCat({ correct: (score as { skippedWords?: unknown }).skippedWords }).correct,
        wrongKanji: Array.isArray(score.wrongKanji)
          ? score.wrongKanji.filter((c): c is string => typeof c === 'string').slice(0, 80)
          : [],
      },
      sentences,
    });
    if (out.length >= HISTORY_LIMIT) break;
  }
  return out;
}

/**
 * What a finished test says about each kanji written in it, in the form a session records
 * ([attempts, mistakes, correct in a row]): a kanji written right counts as recalled, a wrong one as a mistake.
 * Skipped and unanswered kanji say nothing. A kanji met several times counts once, a mistake winning.
 */
export function sentenceRecall(record: SentenceTestRecord): Record<string, [number, number, number]> {
  const out: Record<string, [number, number, number]> = {};
  for (const sentence of record.sentences)
    for (const part of sentence.parts) {
      if (!part.word || part.word.status !== 'answered') continue;
      for (const ch of part.word.chars) {
        if (ch.kind !== 'kanji' || ch.result === 'unanswered') continue;
        const bad = ch.result === 'incorrect';
        const was = out[ch.c];
        out[ch.c] = was && (was[1] > 0 || !bad) ? was : [1, bad ? 1 : 0, bad ? 0 : 1];
      }
    }
  return out;
}
