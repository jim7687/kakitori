// A study or quiz session: starting, recording answers, finishing, and the statistics that follow.
//
// The accounting here decides what users see as progress (results, review schedule, streak, ticks). It is a
// faithful port of 1.8.3 and is pinned by tests; change it only on purpose.
import type { Rng } from '../core/random';
import { shuffle } from '../core/random';
import { dict } from '../core/store';
import { dayNumber } from '../core/time';
import type { AppState, Session, SessionKind, SetStats, StudySet, WriteMode } from '../core/types';
import { srsUpdate } from './srs';
import { bumpStreak, daily } from './streak';

/** A pause longer than this is not counted as study time. */
const MAX_GAP_MS = 300_000;

/** A session while it is being played. `pool` and `last` are not stored. */
export interface Runtime extends Session {
  /** All items of the set, for quiz distractors. */
  pool: string[];
  /** Timestamp of the last activity. */
  last: number;
}

export interface Env {
  now: number;
  rng: Rng;
  /** Where the gap until the next support note is drawn from. Left out: `rng`. */
  supportRng?: Rng;
  /** True for anything that can be studied: a kanji in the data, a kana, or a kana word. */
  isItem: (item: string) => boolean;
  isKanji: (c: string) => boolean;
  save: () => void;
}

/** Items of a set that were missed and not yet answered correctly three times in a row, worst first. */
export function missedOf(stats: AppState['stats'], set: StudySet): string[] {
  const fails = new Map<string, number>();
  for (const key of [set.id, `${set.id}|quiz`]) {
    for (const [c, q] of Object.entries(stats[key]?.k ?? {})) {
      if (q[1] > 0 && (q[2] || 0) < 3 && set.kanji.includes(c)) fails.set(c, (fails.get(c) ?? 0) + q[1]);
    }
  }
  return [...fails.keys()].sort((a, b) => fails.get(b)! - fails.get(a)!);
}

export type ItemStatus = 'new' | 'learning' | 'mastered';

/** New until practised; mastered once writing and quiz (whichever were tried) each stand at 3 in a row. */
export function itemStatus(stats: AppState['stats'], setId: string, item: string): ItemStatus {
  const results = [stats[setId]?.k?.[item], stats[`${setId}|quiz`]?.k?.[item]].filter((x) => x !== undefined);
  if (!results.length) return 'new';
  return results.every((x) => (x[2] ?? 0) >= 3) ? 'mastered' : 'learning';
}

/** What would be studied if a session started now. */
export function plannedItems(state: AppState, set: StudySet): string[] {
  const missed = missedOf(state.stats, set);
  return state.cfg.missed && missed.length ? missed : set.kanji;
}

export function persist(state: AppState, rt: Runtime, save: () => void): void {
  const { pool: _pool, last: _last, ...stored } = rt;
  state.session = stored;
  save();
}

export type StartResult = { ok: true; rt: Runtime } | { ok: false; reason: 'empty' | 'stale' };

export function startSession(
  state: AppState,
  set: StudySet,
  kind: SessionKind,
  resume: boolean,
  env: Env,
  /** The writing mode for this session only, instead of the one chosen in the set's screen. */
  modeOverride?: WriteMode,
): StartResult {
  if (!set.kanji.length) return { ok: false, reason: 'empty' };
  let session: Session;
  const saved = state.session;
  if (resume && saved?.id === set.id && saved.kind === kind) session = { ...saved };
  else {
    const missed = missedOf(state.stats, set);
    let queue = state.cfg.missed && set.id !== 'review' && missed.length ? missed : [...set.kanji];
    if (state.cfg.shuffle) queue = shuffle(queue, env.rng);
    const mode: WriteMode = set.id === 'review' ? 'recall' : (modeOverride ?? state.cfg.mode);
    session = { kind, id: set.id, queue, i: 0, fails: 0, per: dict(), active: 0, mode };
  }
  session.queue = session.queue.filter(env.isItem);
  if (session.i >= session.queue.length) {
    state.session = null;
    env.save();
    return { ok: false, reason: resume ? 'stale' : 'empty' };
  }
  const rt: Runtime = { ...session, pool: set.kanji, last: env.now };
  if (kind === 'quiz') rt.sid = `${set.id}|quiz`;
  if (!resume) persist(state, rt, env.save);
  return { ok: true, rt };
}

function addActiveTime(rt: Runtime, now: number): void {
  rt.active += Math.min(now - rt.last, MAX_GAP_MS);
  rt.last = now;
}

/** Called when the page is hidden or shown, so that time away is not counted. */
export function onVisibility(rt: Runtime, hidden: boolean, now: number): void {
  if (hidden) rt.active += Math.min(now - rt.last, MAX_GAP_MS);
  rt.last = now;
}

/**
 * Records the answer for the current item and moves on. A wrong item is queued again at the end.
 * Returns true when that was the last item; the caller then calls finishSession().
 */
export function commitItem(state: AppState, rt: Runtime, item: string, bad: boolean, env: Env): boolean {
  addActiveTime(rt, env.now);
  const q = (rt.per[item] ??= [0, 0, 0]);
  q[0]++;
  if (bad) {
    q[1]++;
    q[2] = 0;
    rt.fails++;
    rt.queue.push(item);
  } else q[2]++;
  rt.i++;
  if (rt.i >= rt.queue.length) return true;
  persist(state, rt, env.save);
  return false;
}

/** "Repeat until perfect": the character was finished with mistakes and is written again straight away. */
export function recordRetry(state: AppState, rt: Runtime, item: string, env: Env): void {
  addActiveTime(rt, env.now);
  const q = (rt.per[item] ??= [0, 0, 0]);
  q[0]++;
  q[1]++;
  q[2] = 0;
  rt.fails++;
  rt.retries = (rt.retries || 0) + 1;
  persist(state, rt, env.save);
}

export interface Summary {
  setId: string;
  kind: SessionKind;
  mode: WriteMode;
  /** Distinct items. */
  items: number;
  /** Answers given, including repeats. */
  attempts: number;
  fails: number;
  /** attempts − items. */
  rounds: number;
  /** Active milliseconds. */
  time: number;
  /** Up to five items with the most failed attempts. */
  worst: [item: string, fails: number][];
  /** True when it is time to show the occasional "support Kakitori" note. */
  support: boolean;
}

export function finishSession(state: AppState, rt: Runtime, set: StudySet | undefined, env: Env): Summary {
  const now = new Date(env.now);
  const time = rt.active;
  const items = new Set(rt.queue).size;
  const attempts = rt.queue.length + (rt.retries || 0);

  const stats: SetStats = (state.stats[rt.sid || rt.id] ??= { sessions: 0, attempts: 0, fails: 0, time: 0, k: dict() });
  stats.sessions++;
  stats.attempts += attempts;
  stats.fails += rt.fails;
  stats.time += time;
  for (const [c, v] of Object.entries(rt.per)) {
    const q = (stats.k[c] ??= [0, 0, 0]);
    q[0] += v[0];
    q[1] += v[1];
    // A mistake resets the run of correct answers; otherwise this session's run extends it.
    q[2] = v[1] > 0 ? v[2] : (q[2] || 0) + v[2];
  }

  srsUpdate(state.srs, rt.per, dayNumber(now), env.isKanji, rt.mode === 'recall' && !rt.sid);

  const today = daily(state, now);
  if (rt.sid) today.quiz += items;
  else today[rt.mode === 'recall' ? 'recall' : 'trace'] += items;
  bumpStreak(state, now);

  // The note about supporting the app. Someone new sees it once, after the first whole set (that is the
  // moment they know what the app is), then every 3 to 5 finished sessions; someone who has said that they
  // support it, every 10 to 15.
  const supporter = state.cfg.supporter === true;
  const sup = (state.sup ??= { n: 0, t: supportGap(supporter, env.supportRng ?? env.rng), w: 1 });
  let support = false;
  if (sup.w) {
    // One kanji looked up, or a review, is not "a whole set": the first note waits for one.
    if (set && (!set.ro || set.jlpt || set.kana)) {
      delete sup.w;
      sup.n = 0;
      support = !supporter;
    }
  } else if (++sup.n >= sup.t) {
    state.sup = { n: 0, t: supportGap(supporter, env.supportRng ?? env.rng) };
    support = true;
  }

  if (set?.jlpt) state.jdone[set.id] = 1;
  if (set?.kana) (state.kdone[set.id] ??= {})[rt.sid ? 'q' : 'w'] = 1;
  state.session = null;
  env.save();

  const worst = Object.entries(rt.per)
    .filter((e) => e[1][1])
    .sort((a, b) => b[1][1] - a[1][1])
    .slice(0, 5)
    .map(([item, v]): [string, number] => [item, v[1]]);

  return {
    setId: rt.id,
    kind: rt.kind,
    mode: rt.mode,
    items,
    attempts,
    fails: rt.fails,
    rounds: attempts - items,
    time,
    worst,
    support,
  };
}

/** How many finished sessions pass before the support note comes again. */
export function supportGap(supporter: boolean, rng: Rng): number {
  return supporter ? 10 + Math.floor(rng() * 6) : 3 + Math.floor(rng() * 3);
}

export interface StatsView {
  sessions: number;
  attempts: number;
  /** Share of correct attempts, 0–100. */
  correct: number;
  time: number;
  /** Up to five items with the most failed attempts overall. */
  hardest: [item: string, fails: number][];
}

export function statsView(stats: SetStats | undefined): StatsView | null {
  if (!stats) return null;
  return {
    sessions: stats.sessions,
    attempts: stats.attempts,
    correct: stats.attempts ? Math.round((100 * (stats.attempts - stats.fails)) / stats.attempts) : 0,
    time: stats.time,
    hardest: Object.entries(stats.k)
      .filter((e) => e[1][1])
      .sort((a, b) => b[1][1] - a[1][1])
      .slice(0, 5)
      .map(([item, v]): [string, number] => [item, v[1]]),
  };
}

/** Attempts and mistakes for one kanji across every set and both kinds of session. */
export function totalsFor(stats: AppState['stats'], item: string): { attempts: number; fails: number } {
  let attempts = 0;
  let fails = 0;
  for (const s of Object.values(stats)) {
    const k = s?.k?.[item];
    if (k) {
      attempts += k[0];
      fails += k[1];
    }
  }
  return { attempts, fails };
}
