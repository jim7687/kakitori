import { beforeAll, describe, expect, test } from 'vitest';
import { dict, repairState } from '../../src/core/store';
import type { AppState, SrsEntry, StudySet } from '../../src/core/types';
import { isKanji } from '../../src/data/kanji';
import { itemStatus, missedOf } from '../../src/domain/session';
import { nextReview, reviewSummary, srsDue, srsUpdate } from '../../src/domain/srs';
import { bumpStreak, currentStreak, DAILY_GOAL, daily, dailyGoal, streakDoneToday } from '../../src/domain/streak';
import { clone, fixture, loadKanjiData } from './helpers/data';

const legacy = fixture<{
  today: number;
  due: { srs: Record<string, SrsEntry>; due: string[]; all: number; weak: number }[];
  missed: { stats: AppState['stats']; set: StudySet; missed: string[] }[];
  status: [string, string][];
}>('srs');
const streaks =
  fixture<
    {
      now: number;
      in: { d: string; n: number } | null;
      shown: number;
      bumped: { d: string; n: number };
      daily: unknown;
    }[]
  >('streak');

beforeAll(loadKanjiData);

describe('review schedule', () => {
  test.each(legacy.due)('due list %#', ({ srs, due, all }) => {
    const table = repairState({ srs: clone(srs) }).srs;
    // 1.8.3 treated the key "constructor" as a kanji; it is not one.
    expect(srsDue(table, legacy.today, isKanji)).toEqual(due.filter((c) => c !== 'constructor'));
    expect(reviewSummary(table, legacy.today, isKanji).known).toBe(all - (Object.hasOwn(srs, 'constructor') ? 1 : 0));
  });

  test('"often missed" counts only kanji that are due', () => {
    const srs = dict<SrsEntry>({
      日: [0, legacy.today, 2],
      本: [0, legacy.today + 5, 4],
      語: [1, legacy.today - 1, 1],
    });
    expect(reviewSummary(srs, legacy.today, isKanji)).toEqual({ known: 3, due: 2, weak: 1 });
  });

  test('the next review: the earliest day after today, and how many kanji come due on it', () => {
    const srs = dict<SrsEntry>({
      日: [0, legacy.today, 2],
      本: [0, legacy.today + 3, 4],
      語: [1, legacy.today + 1, 1],
      学: [1, legacy.today + 1, 0],
      あ: [1, legacy.today + 1, 0],
    });
    expect(nextReview(srs, legacy.today, isKanji)).toEqual({ inDays: 1, count: 2 });
    expect(nextReview(dict<SrsEntry>({ 日: [0, legacy.today, 2] }), legacy.today, isKanji)).toBeNull();
  });

  test('a daily goal is one of the offered ones, else 20', () => {
    expect(dailyGoal({})).toBe(DAILY_GOAL);
    expect(dailyGoal({ goal: 30 })).toBe(30);
    expect(dailyGoal({ goal: 7 })).toBe(DAILY_GOAL);
    expect(repairState({ cfg: { goal: 50 } }).cfg.goal).toBe(50);
    expect(repairState({ cfg: { goal: 'lots' } }).cfg.goal).toBeUndefined();
  });

  test('the four cases of a finished session', () => {
    const today = 100;
    const srs = dict<SrsEntry>({ 日: [3, 100, 0], 本: [3, 105, 1], 語: [1, 90, 0], 学: [5, 100, 0] });
    srsUpdate(
      srs,
      { 日: [1, 0, 1], 本: [1, 0, 1], 語: [2, 1, 1], 学: [1, 0, 1], 校: [1, 0, 1], 先: [2, 1, 1], あ: [1, 0, 1] },
      today,
      isKanji,
    );
    expect(srs.日).toEqual([4, 116, 0]); // due and clean: one box up, 16 days
    expect(srs.本).toEqual([3, 105, 1]); // not due yet and clean: unchanged
    expect(srs.語).toEqual([0, 101, 1]); // mistake: two boxes down, a lapse, tomorrow
    expect(srs.学).toEqual([5, 132, 0]); // top box stays at 32 days
    expect(srs.校).toEqual([0, 101, 0]); // new and clean
    expect(srs.先).toEqual([0, 101, 0]); // new with a mistake: no lapse yet
    expect(srs.あ).toBeUndefined(); // kana are not scheduled
  });

  test('tracing or the quiz only starts the schedule of a new kanji; it never moves one already scheduled', () => {
    const srs: Record<string, SrsEntry> = { 日: [3, 100, 0], 本: [3, 100, 0] };
    srsUpdate(srs, { 日: [1, 0, 1], 本: [2, 1, 0], 校: [1, 0, 1] }, 100, isKanji, false);
    expect(srs.日).toEqual([3, 100, 0]); // due and clean: still due
    expect(srs.本).toEqual([3, 100, 0]); // a slip while tracing is not a lapse
    expect(srs.校).toEqual([0, 101, 0]); // met for the first time: scheduled
  });
});

describe('missed items and status', () => {
  test.each(legacy.missed)('missed list %#', ({ stats, set, missed }) => {
    expect(missedOf(repairState({ stats: clone(stats) }).stats, set)).toEqual(missed);
  });

  test('new, learning, mastered', () => {
    const stats = repairState({ stats: clone(legacy.missed[0]!.stats) }).stats;
    for (const [c, status] of legacy.status) expect(itemStatus(stats, 'a', c), c).toBe(status);
  });
});

describe('streak and today counters', () => {
  test.each(streaks)('case %#', (old) => {
    const now = new Date(old.now);
    const state: Pick<AppState, 'streak' | 'daily'> = old.in ? { streak: { ...old.in } } : {};
    expect(currentStreak(state, now)).toBe(old.shown);
    bumpStreak(state, now);
    expect(state.streak).toEqual(old.bumped);
    expect(streakDoneToday(state, now)).toBe(true);
    expect(daily(state, now)).toEqual(old.daily);
  });

  test('the counters start again on a new day', () => {
    const state: Pick<AppState, 'daily'> = { daily: { d: 'Wed Dec 02 2026', trace: 5, recall: 1, quiz: 2 } };
    const today = daily(state, new Date(Date.UTC(2026, 11, 3, 10)));
    expect(today).toEqual({ d: 'Thu Dec 03 2026', trace: 0, recall: 0, quiz: 0 });
    today.quiz += 3;
    expect(daily(state, new Date(Date.UTC(2026, 11, 3, 23))).quiz).toBe(3);
  });
});
