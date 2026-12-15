import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG } from '../../src/core/store';
import type { AppState, StudySet } from '../../src/core/types';
import { kanaMix, studyFocus } from '../../src/domain/focus';

const TODAY = 20_000;
const isKanji = (c: string): boolean => /^[一-鿿]$/.test(c);
const state = (part: Partial<AppState>): AppState => ({
  v: 1,
  sets: [],
  stats: {},
  srs: {},
  seen: {},
  jdone: {},
  kdone: {},
  session: null,
  cfg: { ...DEFAULT_CONFIG },
  ...part,
});
const set = (kanji: string): StudySet => ({ id: 's', name: 'Set', kanji: [...kanji] });
const stats = (k: AppState['stats'][string]['k']): AppState['stats'] => ({
  s: { sessions: 1, attempts: 0, fails: 0, time: 0, k },
});

describe('what someone is studying', () => {
  test('nothing studied, nothing to suggest', () => {
    expect(studyFocus(state({}), TODAY, isKanji, undefined)).toEqual([]);
  });

  test('a set that was only made is already something to go by', () => {
    expect(studyFocus(state({}), TODAY, isKanji, set('日本語'))).toEqual([
      { item: '日', why: 'ahead' },
      { item: '本', why: 'ahead' },
      { item: '語', why: 'ahead' },
    ]);
  });

  test('kanji due for review come first, the weakest before the rest', () => {
    const focus = studyFocus(
      state({
        srs: { 日: [3, TODAY - 1, 0], 本: [0, TODAY, 1], 語: [2, TODAY + 3, 0], 学: [0, TODAY - 5, 0] },
      }),
      TODAY,
      isKanji,
      undefined,
    );
    expect(focus).toEqual([
      { item: '学', why: 'due' },
      { item: '本', why: 'due' },
      { item: '日', why: 'due' },
    ]);
  });

  test('mistakes count until the kanji was right three times in a row', () => {
    const focus = studyFocus(
      state({ stats: stats({ 日: [5, 2, 1], 本: [9, 4, 3], 語: [3, 3, 0], 学: [4, 0, 4], あ: [3, 3, 0] }) }),
      TODAY,
      isKanji,
      undefined,
    );
    expect(focus).toEqual([
      { item: '語', why: 'missed' },
      { item: '日', why: 'missed' },
    ]);
  });

  test('kanji that were only looked at come last, the latest first', () => {
    const focus = studyFocus(
      state({ seen: { 日: TODAY - 9, 本: TODAY, 語: 1 }, srs: { 語: [1, TODAY + 9, 0] } }),
      TODAY,
      isKanji,
      undefined,
    );
    expect(focus).toEqual([
      { item: '本', why: 'seen' },
      { item: '日', why: 'seen' },
    ]);
  });

  test('every kind gets a share, and nothing is named twice', () => {
    const due = '一二三四五六七八九十';
    // 一 has waited longest.
    const srs = Object.fromEntries([...due].map((c, n) => [c, [1, TODAY - 10 + n, 0] as [number, number, number]]));
    const focus = studyFocus(
      state({ srs, stats: stats({ 山: [2, 2, 0], 川: [2, 1, 0], 田: [3, 3, 0], 一: [4, 4, 0] }) }),
      TODAY,
      isKanji,
      set('一木林森'),
    );
    expect(focus).toHaveLength(8);
    expect(focus.map((f) => f.why)).toEqual(['due', 'due', 'due', 'due', 'missed', 'missed', 'ahead', 'ahead']);
    expect(new Set(focus.map((f) => f.item)).size).toBe(8);
    // 一 is due; it is not also listed as missed.
    expect(focus.filter((f) => f.item === '一')).toEqual([{ item: '一', why: 'due' }]);
    expect(focus.slice(4, 6).map((f) => f.item)).toEqual(['田', '山']);
    expect(focus.slice(6).map((f) => f.item)).toEqual(['木', '林']);
  });

  test('what one kind leaves over goes to the others', () => {
    const due = '一二三四五六七八九十';
    const srs = Object.fromEntries([...due].map((c, n) => [c, [1, TODAY - n, 0] as [number, number, number]]));
    const focus = studyFocus(state({ srs }), TODAY, isKanji, undefined, 6);
    expect(focus.map((f) => f.why)).toEqual(['due', 'due', 'due', 'due', 'due', 'due']);
  });

  test('kana are left out: the dictionary suggests kanji', () => {
    expect(studyFocus(state({}), TODAY, isKanji, set('あいう'))).toEqual([]);
  });
});

describe('mixed kana review', () => {
  const groups = [
    { id: 'g1', name: 'A', kanji: ['あ', 'い', 'う', 'あい'] },
    { id: 'g2', name: 'K', kanji: ['か', 'き', 'く'] },
  ] as StudySet[];
  const isWord = (c: string) => c.length > 1;

  test('missed kana first, then the rest; words left out; no repeats; at most `size`', () => {
    const stats = {
      g2: { sessions: 1, attempts: 3, fails: 2, time: 0, k: { き: [2, 2, 0], く: [1, 0, 1] } },
      g1: { sessions: 1, attempts: 2, fails: 1, time: 0, k: { う: [2, 1, 0] } },
    } as unknown as AppState['stats'];
    const mix = kanaMix(stats, groups, isWord, () => 0.5);
    expect(mix.slice(0, 2)).toEqual(['き', 'う']);
    expect([...mix].sort()).toEqual(['あ', 'い', 'う', 'か', 'き', 'く'].sort());
    expect(kanaMix(stats, groups, isWord, () => 0.5, 3)).toHaveLength(3);
    expect(kanaMix(stats, [], isWord, Math.random)).toEqual([]);
  });
});
