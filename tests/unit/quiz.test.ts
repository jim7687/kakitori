import { beforeAll, describe, expect, test } from 'vitest';
import type { QuizDirection, Script } from '../../src/core/types';
import { kanji } from '../../src/data/kanji';
import { kanaQuestion, kanjiQuestion, quizReading, wordQuestion } from '../../src/domain/quiz';
import { fixture, loadKanjiData, mulberry32 } from './helpers/data';

interface Scraped {
  seed: number;
  id: string;
  item: string;
  pool: string[];
  prompt: string;
  note: string[];
  options: string[];
}
const legacy = fixture<{ kanji: Scraped[]; kana: (Scraped & { kdir: QuizDirection; script: Script })[] }>('quiz');

beforeAll(loadKanjiData);

describe('quiz questions replay Kakitori 1.8.3 from the same random numbers', () => {
  test.each(legacy.kanji)('kanji $item in $id (seed $seed)', (old) => {
    const q = kanjiQuestion(old.item, old.pool, mulberry32(old.seed));
    expect(q.options.map((o) => o.label)).toEqual(old.options);
    expect(q.question).toBe(old.note.at(-1));
    expect(q.options.filter((o) => o.item === q.item)).toHaveLength(1);
    expect(q.options.find((o) => o.item === q.item)!.label).toBe(q.answer);
    if (q.type === 'kanji') {
      expect(old.prompt).toBe(kanji(old.item)!.meanings.slice(0, 3).join(', ') + quizReading(old.item));
    } else expect(old.prompt).toBe(old.item);
  });

  test.each(legacy.kana)('kana $item in $id, $kdir (seed $seed)', (old) => {
    const q = kanaQuestion(old.item, old.pool, old.script, old.kdir, mulberry32(old.seed));
    expect(q.options.map((o) => o.label)).toEqual(old.options);
    expect(q.question).toBe(old.note.at(-1));
    expect(q.options.find((o) => o.item === q.item)!.label).toBe(q.answer);
    if (old.kdir !== 'mix') expect(q.dir).toBe(old.kdir);
  });
});

describe('quiz rules', () => {
  test('four different options, exactly one of them right', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const q = kanjiQuestion('日', ['日', '本', '語', '学', '校'], mulberry32(seed));
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options.map((o) => o.label)).size).toBe(4);
      expect(q.options.filter((o) => o.item === '日')).toHaveLength(1);
    }
  });

  test('a word question: a word written with the kanji, four different readings, the right one its own', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const q = wordQuestion('見', ['見', '日', '本', '語'], mulberry32(seed));
      expect(q).not.toBeNull();
      if (!q) continue;
      expect(q.word?.[0]).toContain('見');
      expect(q.answer).toBe(q.word?.[1]);
      expect(new Set(q.options.map((o) => o.label)).size).toBe(4);
      expect(q.options.filter((o) => o.item === '見').map((o) => o.label)).toEqual([q.answer]);
    }
  });

  test('a character with no example word gets no word question', () => {
    expect(wordQuestion('x', ['日'], mulberry32(1))).toBeNull();
  });

  test('characters that are not in the kanji data are never offered', () => {
    const q = kanjiQuestion('日', ['日', 'x', '?', '本'], mulberry32(5));
    for (const o of q.options) expect(kanji(o.item)).toBeDefined();
  });

  test('kana distractors stay in the same script and the same kind', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const q = kanaQuestion('ア', ['ア', 'イ'], 'k', 'r2k', mulberry32(seed));
      for (const o of q.options) expect(o.item).toMatch(/^[ァ-ヺ]$/);
      const w = kanaQuestion('ねこ', ['ねこ', 'いぬ'], 'h', 'k2r', mulberry32(seed));
      expect(w.word).toBe(true);
      expect(w.question).toBe('What does this word mean?');
    }
  });
});
