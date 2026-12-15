// The day streak and the "today" counters shown on Home.
import { dateKey, dayString } from '../core/time';
import type { AppState, Daily } from '../core/types';

export const DAILY_GOAL = 20;
/** The daily goals a learner can choose. */
export const GOALS = [10, 20, 30, 50] as const;
/** The learner's daily goal. */
export const dailyGoal = (cfg: { goal?: number }): number =>
  GOALS.includes(cfg.goal as (typeof GOALS)[number]) ? (cfg.goal as number) : DAILY_GOAL;

/** The streak as it stands now: it lapses when neither today nor yesterday has a finished session. */
export function currentStreak(state: Pick<AppState, 'streak'>, now: Date = new Date()): number {
  const k = state.streak;
  return k && (k.d === dateKey(0, now) || k.d === dateKey(-1, now)) ? k.n : 0;
}

export const streakDoneToday = (state: Pick<AppState, 'streak'>, now: Date = new Date()): boolean =>
  state.streak?.d === dateKey(0, now);

/** Counts today once: continues yesterday's streak or starts a new one. */
export function bumpStreak(state: Pick<AppState, 'streak'>, now: Date = new Date()): void {
  const k = state.streak;
  const today = dateKey(0, now);
  if (k?.d === today) return;
  state.streak = { d: today, n: k?.d === dateKey(-1, now) ? k.n + 1 : 1 };
}

/** Today's counters, started afresh when the day has changed. */
export function daily(state: Pick<AppState, 'daily'>, now: Date = new Date()): Daily {
  const today = dayString(now);
  if (!state.daily || state.daily.d !== today) state.daily = { d: today, trace: 0, recall: 0, quiz: 0 };
  return state.daily;
}
