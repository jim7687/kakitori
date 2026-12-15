import { beforeAll, describe, expect, test } from 'vitest';
import { initStore, repairState, S } from '../../src/core/store';
import type { Level } from '../../src/core/types';
import { LEVEL_OF } from '../../src/data/jlpt';
import { SENTENCES, type SentenceExercise, type SentencePart } from '../../src/data/sentences';
import { applyBackup, parseFile, snapshot, snapshotText } from '../../src/domain/backup';
import {
  beginRun,
  classifyKanji,
  countChoices,
  finishRun,
  gradeWord,
  loadSentenceExamples,
  matchingSentences,
  percent,
  practicePool,
  priorLevels,
  scoreWords,
  segmentWord,
  sentenceHiragana,
  sentenceIssues,
  sentenceRecall,
  sentenceTolerance,
  targetIndexes,
  troubledKanji,
  wordEligible,
} from '../../src/domain/sentence';
import { loadKanjiData, MemoryStorage } from './helpers/data';

function word(parts: SentencePart[]): SentenceExercise['tokens'][number] {
  return {
    kind: 'word',
    m: 'test',
    h: parts.map((p) => p.h).join(''),
    w: parts.map((p) => p.k ?? p.h).join(''),
    parts,
  };
}

function exercise(id: string, parts: SentencePart[]): SentenceExercise {
  return { id, tokens: [word(parts), { kind: 'text', h: '。' }] };
}

const gakusei = exercise('gakusei', [
  { k: '学', h: 'がく' },
  { k: '生', h: 'せい' },
]);
const toshokan = exercise('toshokan', [
  { k: '図', h: 'と' },
  { k: '書', h: 'しょ' },
  { k: '館', h: 'かん' },
]);
const ikimasu = exercise('ikimasu', [{ k: '行', h: 'い' }, { h: 'きます' }]);
const water = exercise('water', [{ k: '水', h: 'みず' }]);
const mountain = exercise('mountain', [{ k: '山', h: 'やま' }]);

const setOf = (...kanji: string[]) => new Set(kanji);

beforeAll(async () => {
  loadKanjiData();
  await loadSentenceExamples();
});

describe('JLPT levels included with a sentence test', () => {
  test('N5 adds none, and each higher level adds every level below it', () => {
    expect(priorLevels('N5')).toEqual([]);
    expect(priorLevels('N4')).toEqual(['N5']);
    expect(priorLevels('N3')).toEqual(['N5', 'N4']);
    expect(priorLevels('N2')).toEqual(['N5', 'N4', 'N3']);
    expect(priorLevels('N1')).toEqual(['N5', 'N4', 'N3', 'N2']);
  });

  test('a kanji counts for the set when it is in the set, and never also as an earlier level', () => {
    expect(classifyKanji('日', setOf(), 'N5')).toBeNull();
    expect(classifyKanji('日', setOf('日'), 'N5')).toBe('set');
    expect(classifyKanji('日', setOf('日'), 'N4')).toBe('set');
    expect(classifyKanji('日', setOf(), 'N4')).toBe('prior');
    expect(classifyKanji('会', setOf(), 'N4')).toBeNull();
    expect(classifyKanji('会', setOf(), 'N3')).toBe('prior');
    expect(classifyKanji('面', setOf(), 'N3')).toBeNull();
    expect(classifyKanji('面', setOf(), 'N2')).toBe('prior');
    expect(classifyKanji('党', setOf(), 'N2')).toBeNull();
    expect(classifyKanji('党', setOf(), 'N1')).toBe('prior');
    expect(classifyKanji('党', setOf('党'), 'N2')).toBe('set');
  });
});

describe('which words are underlined', () => {
  test('N5 does not pull in the rest of N5, and N4 does', () => {
    expect(wordEligible(gakusei.tokens[0] as never, setOf('学'), 'N5')).toBe(false);
    expect(targetIndexes(gakusei, setOf('学'), 'N5')).toEqual([]);
    expect(targetIndexes(gakusei, setOf('学'), 'N4')).toEqual([0]);
  });

  test('N3 includes N5 and N4, and the selected level itself does not', () => {
    expect(targetIndexes(toshokan, setOf(), 'N4')).toEqual([]);
    expect(targetIndexes(toshokan, setOf(), 'N3')).toEqual([0]);
    expect(targetIndexes(toshokan, setOf('書'), 'N5')).toEqual([]);
    expect(targetIndexes(toshokan, setOf('図', '書', '館'), 'N5')).toEqual([0]);
  });

  test('a different set underlines a different word', () => {
    const exercises = [water, mountain];
    expect(matchingSentences(['水'], 'N5', exercises).map((e) => e.id)).toEqual(['water']);
    expect(matchingSentences(['山'], 'N5', exercises).map((e) => e.id)).toEqual(['mountain']);
  });

  test('only sentences that use the set are asked, with no duplicates, and the list stops when it runs out', () => {
    const exercises = [mountain, water];
    const run = beginRun({
      setId: 's',
      setName: 'S',
      kanji: ['水'],
      level: 'N4',
      count: 10,
      now: 1,
      rng: () => 0,
      exercises,
    });
    expect(run?.q.map((slot) => slot.id)).toEqual(['water']);
    expect(new Set(run?.q.map((slot) => slot.id)).size).toBe(1);
    const kanji = ['水'];
    const copied = beginRun({
      setId: 's',
      setName: 'S',
      kanji,
      level: 'N5',
      count: 1,
      now: 2,
      rng: () => 0,
      exercises,
    });
    kanji.push('山');
    expect(copied?.kanji).toEqual(['水']);
  });

  test('earlier JLPT sentences are not used when the set is absent from them', () => {
    const set = [...'続企雇順類力格歴収想夫妻共産際減児低末昇労既加働損否公努'];
    const matched = matchingSentences(set, 'N3');
    expect(matched.length).toBeGreaterThan(0);
    expect(matched.some((exercise) => exercise.id === 'asa-gakkou')).toBe(false);
    const seen = new Set<string>();
    const setKanji = new Set(set);
    for (const exercise of matched) {
      const targets = targetIndexes(exercise, setKanji, 'N3');
      expect(targets.length, exercise.id).toBeGreaterThan(0);
      for (const index of targets) {
        const token = exercise.tokens[index];
        if (token?.kind !== 'word') continue;
        for (const part of token.parts) if (part.k && setKanji.has(part.k)) seen.add(part.k);
      }
    }
    expect([...set].filter((c) => !seen.has(c))).toEqual([]);
  });

  test('a kanji with no prepared sentence is asked inside a real example sentence', () => {
    expect(segmentWord('学校', 'がっこう')?.map((p) => p.k ?? p.h)).toEqual(['学', '校']);
    expect(segmentWord('学ぶ', 'まなぶ')?.map((p) => p.h)).toEqual(['まな', 'ぶ']);
    expect(segmentWord('今日', 'きょう')).toBeNull();
    const pool = practicePool(['印', '雇', '象'], 'N3');
    expect(practicePool(['印', '雇', '象'], 'N3')).toBe(pool);
    expect(pool.length).toBeGreaterThan(0);
    for (const exercise of pool) {
      const text = exercise.tokens
        .filter((token) => token.kind === 'text')
        .map((token) => token.h)
        .join('');
      const words = exercise.tokens.filter((token) => token.kind === 'word');
      expect(words.length > 1 || /[はをにでがもへとの]/.test(text), exercise.id).toBe(true);
    }
  });

  test('nothing to ask returns no test', () => {
    expect(
      beginRun({ setId: 's', setName: 'S', kanji: [], level: 'N5', count: 3, now: 1, exercises: [water] }),
    ).toBeNull();
  });
});

describe('scoring a word', () => {
  const token = ikimasu.tokens[0] as Extract<SentenceExercise['tokens'][number], { kind: 'word' }>;

  test('the kanji can be right while the okurigana, and the word, are not', () => {
    const grade = gradeWord(
      token,
      { status: 'answered', chars: [{ ok: true }, { ok: false }, { ok: true }, { ok: true }] },
      setOf('行'),
      'N5',
    );
    expect(grade.shown).toBe('行□ます');
    expect(grade.wordOk).toBe(false);
    expect(grade.okuriganaMiss).toBe(true);
    const score = scoreWords([grade]);
    expect(score.set).toEqual({ correct: 1, incorrect: 0, unanswered: 0, total: 1 });
    expect(score.prior.total).toBe(0);
    expect(score.overall).toEqual(score.set);
    expect(score.wordsCorrect).toBe(0);
    expect(score.wordsAnswered).toBe(1);
    expect(score.okuriganaMisses).toBe(1);
    expect(score.wrongKanji).toEqual([]);
  });

  test('a wrong kanji is named, and correct kana is not an okurigana miss', () => {
    const grade = gradeWord(
      token,
      { status: 'answered', chars: [{ ok: false }, { ok: true }, { ok: true }, { ok: true }] },
      setOf('行'),
      'N5',
    );
    expect(scoreWords([grade]).wrongKanji).toEqual(['行']);
    expect(scoreWords([grade]).okuriganaMisses).toBe(0);
    expect(grade.wordOk).toBe(false);
  });

  test('a word split across the set and an earlier level is not double-counted', () => {
    const token = gakusei.tokens[0] as Extract<SentenceExercise['tokens'][number], { kind: 'word' }>;
    const grade = gradeWord(token, { status: 'answered', chars: [{ ok: true }, { ok: true }] }, setOf('学'), 'N4');
    const score = scoreWords([grade]);
    expect(score.set).toEqual({ correct: 1, incorrect: 0, unanswered: 0, total: 1 });
    expect(score.prior).toEqual({ correct: 1, incorrect: 0, unanswered: 0, total: 1 });
    expect(score.overall.total).toBe(2);
    expect(grade.chars.map((ch) => ch.cat)).toEqual(['set', 'prior']);
    expect(grade.wordOk).toBe(true);
  });

  test('a skipped word is unanswered on both sides and adds nothing to the numerator', () => {
    const token = gakusei.tokens[0] as Extract<SentenceExercise['tokens'][number], { kind: 'word' }>;
    const score = scoreWords([gradeWord(token, { status: 'skipped' }, setOf('学'), 'N4')]);
    expect(score.set).toEqual({ correct: 0, incorrect: 0, unanswered: 1, total: 1 });
    expect(score.prior.unanswered).toBe(1);
    expect(score.skippedWords).toBe(1);
    expect(score.wordsAnswered).toBe(0);
    expect(percent(score.overall.correct, score.overall.total)).toBe(0);
  });

  test('redrawn strokes stay correct, and only a kanji tried more than once is offered', () => {
    const slipped = gradeWord(
      token,
      { status: 'answered', chars: [{ ok: true, misses: 1 }, { ok: true }, { ok: true }, { ok: true }] },
      setOf('行'),
      'N5',
    );
    expect(slipped.chars[0]?.result).toBe('correct');
    expect(slipped.wordOk).toBe(true);
    expect(scoreWords([slipped]).wrongKanji).toEqual([]);
    expect(troubledKanji([slipped])).toEqual([]);
    const struggled = gradeWord(
      token,
      { status: 'answered', chars: [{ ok: true, misses: 2 }, { ok: true }, { ok: true }, { ok: true }] },
      setOf('行'),
      'N5',
    );
    expect(troubledKanji([struggled])).toEqual(['行']);
    expect(scoreWords([struggled]).set.correct).toBe(1);
  });

  test('a sentence left untouched is skipped when the test ends', () => {
    const run = beginRun({
      setId: 's',
      setName: 'S',
      kanji: ['学'],
      level: 'N4',
      count: 1,
      now: 5,
      rng: () => 0,
      exercises: [gakusei],
    });
    const record = finishRun(run!, [gakusei], 9);
    expect(record.score.skippedWords).toBe(1);
    expect(record.score.set.unanswered).toBe(1);
    expect(record.score.prior.unanswered).toBe(1);
    expect(record.sentences[0]?.parts[0]?.word?.status).toBe('skipped');
  });
});

describe('the sentence list', () => {
  test('every sentence is internally consistent, and its kanji are in the JLPT lists', () => {
    const ids = SENTENCES.map((exercise) => exercise.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const exercise of SENTENCES) {
      expect(sentenceIssues(exercise)).toEqual([]);
      expect(sentenceHiragana(exercise)).not.toMatch(/\s/);
      for (const token of exercise.tokens) {
        if (token.kind !== 'word') continue;
        for (const part of token.parts) if (part.k) expect(LEVEL_OF.has(part.k)).toBe(true);
      }
    }
  });

  test('the school sentence is the one in the specification, without spaces', () => {
    const exercise = SENTENCES.find((item) => item.id === 'mainichi-gakkou');
    expect(sentenceHiragana(exercise!)).toBe('まいにちがっこうへいきます。');
    const words = exercise!.tokens.filter((token) => token.kind === 'word');
    expect(words.map((token) => (token.kind === 'word' ? token.w : ''))).toEqual(['毎日', '学校', '行きます']);
  });
});

describe('storage and backup', () => {
  const session = {
    kind: 'study' as const,
    id: 'keep',
    queue: ['山'],
    i: 0,
    fails: 0,
    per: {},
    active: 0,
    mode: 'trace' as const,
  };

  test('older progress is unchanged when there is no sentence test', () => {
    const state = repairState({
      sets: [{ id: 'keep', name: 'Keep', kanji: ['山'] }],
      session,
    });
    expect(state.stest).toBeUndefined();
    expect(state.shist).toBeUndefined();
    expect(state.session?.queue).toEqual(['山']);
    expect(state.sets[0]?.kanji).toEqual(['山']);
  });

  test('a finished test survives a reload, and a broken one is dropped', () => {
    const run = beginRun({
      setId: 'keep',
      setName: 'Keep',
      kanji: ['行'],
      level: 'N5' satisfies Level,
      count: 1,
      now: 8,
      rng: () => 0,
      exercises: [ikimasu],
    })!;
    const token = ikimasu.tokens[0] as Extract<SentenceExercise['tokens'][number], { kind: 'word' }>;
    run.words[`${ikimasu.id}:0`] = gradeWord(
      token,
      { status: 'answered', chars: [{ ok: true }, { ok: true }, { ok: true }, { ok: true }] },
      setOf('行'),
      'N5',
    );
    const record = finishRun(run, [ikimasu], 9);
    const state = repairState(
      JSON.parse(
        JSON.stringify({ sets: [{ id: 'keep', name: 'Keep', kanji: ['山'] }], session, shist: [record], stest: run }),
      ),
    );
    expect(state.session?.id).toBe('keep');
    expect(state.sets[0]?.kanji).toEqual(['山']);
    expect(state.shist?.[0]?.score.wordsCorrect).toBe(1);
    expect(state.stest?.q[0]?.id).toBe('ikimasu');
    expect(repairState({ shist: [{ id: 'nope' }], stest: { id: 'x' } }).shist).toBeUndefined();
  });

  test('a finished test counts as recall: right kanji as recalled, wrong ones as mistakes', () => {
    const char = (c: string, result: 'correct' | 'incorrect' | 'unanswered', kind: 'kanji' | 'kana' = 'kanji') => ({
      c,
      kind,
      result,
    });
    const word = (status: 'answered' | 'skipped', chars: ReturnType<typeof char>[]) => ({
      word: { status, h: '', expected: '', shown: '', wordOk: true, okuriganaMiss: false, chars },
      h: '',
    });
    const record = {
      sentences: [
        {
          id: 'a',
          parts: [
            word('answered', [char('行', 'correct'), char('く', 'correct', 'kana')]),
            word('answered', [char('学', 'incorrect'), char('生', 'unanswered')]),
            word('answered', [char('行', 'incorrect')]),
            word('skipped', [char('山', 'incorrect')]),
          ],
        },
      ],
    } as unknown as Parameters<typeof sentenceRecall>[0];
    expect(sentenceRecall(record)).toEqual({ 行: [1, 1, 0], 学: [1, 1, 0] });
  });

  test('a backup keeps sentence history and an older backup does not erase it', () => {
    const record = finishRun(
      beginRun({
        setId: 'keep',
        setName: 'Keep',
        kanji: ['行'],
        level: 'N5',
        count: 1,
        now: 4,
        rng: () => 0,
        exercises: [ikimasu],
      })!,
      [ikimasu],
      6,
    );
    const storage = new MemoryStorage();
    storage.setItem('kakitori', JSON.stringify({ shist: [record], sets: [], session: null }));
    initStore(storage);
    expect(snapshot(S)).toHaveProperty('shist');
    expect(parseFile(snapshotText(S, 1)).shist?.[0]?.id).toBe(record.id);
    const kept = S.shist;
    applyBackup(S, parseFile('{"app":"kakitori","v":2,"sets":[]}'), () => false);
    expect(S.shist).toEqual(kept);
    initStore(new MemoryStorage());
    expect(snapshot(S)).not.toHaveProperty('shist');
  });
});

describe('stroke room while the character is hidden', () => {
  test('each writing setting stays in order, and all of them are looser than tracing', () => {
    const strict = sentenceTolerance(12);
    const normal = sentenceTolerance(17);
    const lenient = sentenceTolerance(24);
    expect(strict).toBeGreaterThan(24);
    expect(normal).toBeGreaterThan(strict);
    expect(lenient).toBeGreaterThan(normal);
  });
});

describe('how many sentences to offer', () => {
  test.each([
    [0, []],
    [1, [1]],
    [5, [3, 5]],
    [12, [3, 5, 8, 12]],
    [15, [3, 5, 8, 12, 15]],
  ])('%i available → %j', (available, choices) => {
    expect(countChoices(available)).toEqual(choices);
  });
});
