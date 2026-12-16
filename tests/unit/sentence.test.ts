import { beforeAll, describe, expect, test } from 'vitest';
import { initStore, repairState, S } from '../../src/core/store';
import type { Level } from '../../src/core/types';
import { corpusExercise } from '../../src/data/corpus';
import corpusFile from '../../src/data/corpus-sentences.json';
import { LEVEL_OF } from '../../src/data/jlpt';
import { SENTENCES, type SentenceExercise, type SentencePart } from '../../src/data/sentences';
import { applyBackup, parseFile, snapshot, snapshotText } from '../../src/domain/backup';
import {
  askOnce,
  beginRun,
  classifyKanji,
  countChoices,
  exerciseById,
  finishRun,
  gradeWord,
  loadSentenceExamples,
  matchingSentences,
  normalizeHistory,
  percent,
  pickSentences,
  practicePool,
  practiceWeight,
  priorLevels,
  runExercises,
  scoreWords,
  segmentWord,
  sentenceHiragana,
  sentenceIssues,
  sentenceRecall,
  sentenceTolerance,
  sentenceWritten,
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

describe('the example sentences', () => {
  const all = (corpusFile as unknown as { sentences: [string, SentenceExercise['tokens'], string, string][] })
    .sentences;
  const words = all.flatMap(([, tokens]) => tokens.flatMap((t) => (t.kind === 'word' ? [t] : [])));

  test('every example sentence is internally consistent and keeps its translation', () => {
    expect(all.length).toBeGreaterThan(3000);
    for (const [id, , en] of all) {
      const exercise = corpusExercise(id);
      expect(exercise).toBeDefined();
      expect(sentenceIssues(exercise!)).toEqual([]);
      expect(exercise!.en).toBe(en);
    }
  });

  test('a word says what the word means, not what the whole sentence says', () => {
    for (const [, tokens, en] of all)
      for (const token of tokens) if (token.kind === 'word') expect(token.m).not.toBe(en);
    const footnote = corpusExercise('19894')!.tokens.find((t) => t.kind === 'word' && t.w === '脚注');
    expect(footnote?.kind === 'word' && footnote.m).toBe('footnote');
  });

  test('a loanword stays in katakana, and the sentence keeps its punctuation', () => {
    const page = corpusExercise('19894')!;
    expect(sentenceHiragana(page)).toBe('きゃくちゅうはページのしたらんにある。');
    const ended = all.filter(([, tokens]) => /[。？！]$/.test(tokens.at(-1)?.h ?? ''));
    expect(ended.length / all.length).toBeGreaterThan(0.99);
  });

  test('a particle is not part of the word to write, and grammar words in kana are not asked', () => {
    const written = new Set(words.map((t) => t.w));
    for (const w of ['私の', '彼の', '彼に', '其の', '此の', '迄']) expect(written.has(w)).toBe(false);
    expect(words.some((t) => /[\u30a0-\u30ff]/.test(t.w))).toBe(false);
  });

  test('the translation travels with a finished test and survives a reload', () => {
    const page = corpusExercise('19894')!;
    const run = beginRun({
      setId: 's',
      setName: 'S',
      kanji: ['脚'],
      level: 'N1',
      count: 1,
      now: 5,
      rng: () => 0,
      exercises: [page],
    });
    const record = finishRun(run!, [page], 9);
    expect(record.sentences[0]?.en).toBe('The footnotes are at the bottom of the page.');
    const [back] = normalizeHistory(JSON.parse(JSON.stringify([record])));
    expect(back?.sentences[0]?.en).toBe('The footnotes are at the bottom of the page.');
    const [old] = normalizeHistory([{ ...record, sentences: [{ ...record.sentences[0], en: undefined }] }]);
    expect(old?.sentences[0]).not.toHaveProperty('en');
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
    [20, [3, 5, 8, 12, 20]],
    [300, [3, 5, 8, 12, 20]],
  ])('%i available → %j', (available, choices) => {
    expect(countChoices(available)).toEqual(choices);
  });
});

describe('choosing the sentences of a test', () => {
  const pool = [gakusei, toshokan, ikimasu, water, mountain];
  const kanji = setOf('学', '生', '図', '書', '館', '行', '水', '山');
  const asked = (list: SentenceExercise[]) => list.map((e) => e.id).sort();
  let seed = 1;
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  test('a test covers the set before it asks a kanji twice', () => {
    const twice = exercise('twice', [
      { k: '学', h: 'がく' },
      { k: '校', h: 'こう' },
    ]);
    const picked = pickSentences({
      pool: [gakusei, twice, water],
      count: 2,
      setKanji: setOf('学', '水'),
      level: 'N5',
      rng,
    });
    expect(asked(picked)).toContain('water');
  });

  test('kanji that are due for review come first', () => {
    const weight = (c: string) => (c === '水' || c === '山' ? 10 : 1);
    for (let i = 0; i < 20; i++) {
      const picked = pickSentences({ pool, count: 2, setKanji: kanji, level: 'N5', weight, rng });
      expect(asked(picked)).toEqual(['mountain', 'water']);
    }
  });

  test('two tests of the same set are not always the same test', () => {
    const tree = exercise('tree', [{ k: '木', h: 'き' }]);
    const fire = exercise('fire', [{ k: '火', h: 'ひ' }]);
    const singles = [ikimasu, water, mountain, tree, fire];
    const own = setOf('行', '水', '山', '木', '火');
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++)
      seen.add(asked(pickSentences({ pool: singles, count: 2, setKanji: own, level: 'N5', rng })).join());
    expect(seen.size).toBeGreaterThan(5);
  });

  test('asking for more than there is gives everything once', () => {
    const picked = pickSentences({ pool, count: 99, setKanji: kanji, level: 'N5', rng });
    expect(asked(picked)).toEqual(asked(pool));
  });

  test('due and missed kanji weigh most, then new ones, then ones not due yet', () => {
    const w = practiceWeight({ due: [2, 10, 0], lapsed: [0, 9, 3], later: [3, 20, 0] }, 10);
    expect(w('lapsed')).toBeGreaterThan(w('due'));
    expect(w('due')).toBeGreaterThan(w('new'));
    expect(w('new')).toBeGreaterThan(w('later'));
  });

  test('the pool holds several example sentences for one kanji, and a test finds them again by id', () => {
    const list = practicePool(['脚'], 'N1');
    expect(list.length).toBeGreaterThan(1);
    for (const e of list) expect(exerciseById(e.id)).toEqual(e);
    expect(exerciseById('mainichi-gakkou')?.id).toBe('mainichi-gakkou');
    expect(exerciseById('cs-nothing')).toBeUndefined();
    const run = beginRun({ setId: 's', setName: 'S', kanji: ['脚'], level: 'N1', count: 3, now: 1, rng });
    expect(runExercises(run!).map((e) => e.id)).toEqual(run!.q.map((slot) => slot.id));
  });
});

describe('words in phrases, word forms and the written sentence', () => {
  const all = (corpusFile as unknown as { sentences: [string, SentenceExercise['tokens'], string, string][] })
    .sentences;
  const words = all.flatMap(([, tokens]) => tokens.flatMap((t) => (t.kind === 'word' ? [t] : [])));
  const byJapanese = (text: string) => {
    const found = all.find(([, , , ja]) => ja === text);
    return found ? corpusExercise(found[0]) : undefined;
  };

  test('a set phrase is split at its particles, so no word to write holds a particle between kanji', () => {
    for (const token of words) {
      token.parts.forEach((part, i) => {
        const between =
          !part.k && token.parts.slice(0, i).some((p) => p.k) && token.parts.slice(i + 1).some((p) => p.k);
        if (between) expect(['を', 'が', 'に', 'で', 'は', 'と', 'も', 'へ']).not.toContain(part.h);
      });
    }
    const hangUp = byJapanese('彼は電話を切った。')!;
    const asked = hangUp.tokens.flatMap((t) => (t.kind === 'word' ? [t.w] : []));
    expect(asked).toEqual(['彼', '電話', '切った']);
    const cut = hangUp.tokens.find((t) => t.kind === 'word' && t.w === '切った');
    expect(cut?.kind === 'word' && cut.m).toMatch(/^in a phrase: to hang up/);
  });

  test('a meaning says when the word is not in its dictionary form', () => {
    const sleepy = byJapanese('眠くないんですか。')!.tokens.find((t) => t.kind === 'word');
    expect(sleepy?.kind === 'word' && sleepy.m).toMatch(/· not$/);
    const busy = byJapanese('彼は忙しかった。')!.tokens.find((t) => t.kind === 'word' && t.w === '忙しかった');
    expect(busy?.kind === 'word' && busy.m).toMatch(/· past$/);
    for (const token of words)
      if (/(なかった|ません|くない)$/.test(token.w) && token.w !== '構いません') expect(token.m).toMatch(/not/);
  });

  test('an example sentence keeps how it is written, and a prepared one is put together from its words', () => {
    expect(sentenceWritten(byJapanese('彼は電話を切った。')!)).toBe('彼は電話を切った。');
    const school = SENTENCES.find((item) => item.id === 'mainichi-gakkou')!;
    expect(sentenceWritten(school)).toBe('毎日学校へ行きます。');
  });

  test('a word is asked the first time it comes up in a test, and every sentence still asks one', () => {
    const he = (id: string, other: SentencePart[]): SentenceExercise => ({
      id,
      tokens: [
        { kind: 'word', h: 'かれ', w: '彼', m: 'he', parts: [{ k: '彼', h: 'かれ' }] },
        { kind: 'text', h: 'は' },
        word(other),
        { kind: 'text', h: '。' },
      ],
    });
    const one = he('one', [{ k: '山', h: 'やま' }]);
    const two = he('two', [{ k: '水', h: 'みず' }]);
    const three = he('three', [{ k: '山', h: 'やま' }]);
    const q = askOnce([one, two, three], setOf('山', '水'), 'N2');
    expect(q).toEqual([
      { id: 'one', targets: [0, 2] },
      { id: 'two', targets: [2] },
      { id: 'three', targets: [2] },
    ]);
  });

  test('the written sentence travels with a finished test and survives a reload', () => {
    const page = byJapanese('彼は電話を切った。')!;
    const run = beginRun({ setId: 's', setName: 'S', kanji: ['切'], level: 'N3', count: 1, now: 5, exercises: [page] });
    const record = finishRun(run!, [page], 9);
    expect(record.sentences[0]?.ja).toBe('彼は電話を切った。');
    const [back] = normalizeHistory(JSON.parse(JSON.stringify([record])));
    expect(back?.sentences[0]?.ja).toBe('彼は電話を切った。');
  });
});
