import { beforeAll, describe, expect, test } from 'vitest';
import { initStore, S, save } from '../../src/core/store';
import { dayNumber, formatDuration } from '../../src/core/time';
import type { AppState, SessionKind } from '../../src/core/types';
import { isKana } from '../../src/data/kana';
import { isKanji } from '../../src/data/kanji';
import { findSet, restoreGeneratedSets, setLookupSet, setReviewSet } from '../../src/data/sets';
import {
  commitItem,
  type Env,
  finishSession,
  onVisibility,
  type Runtime,
  recordRetry,
  type Summary,
  startSession,
} from '../../src/domain/session';
import { REVIEW_SIZE, srsDue } from '../../src/domain/srs';
import { clone, fixture, loadKanjiData, MemoryStorage, mulberry32 } from './helpers/data';

interface Step {
  op: [string, ...(string | number | boolean)[]];
  now: number;
  state: AppState;
  cur: { queue: string[]; i: number; mode: string; sid: string | null; pool: string[] } | null;
  summary?: { stats: [string, string][]; worst: [string, string][]; buttons: string[] };
}
const legacy = fixture<{ t0: number; sessions: { name: string; seed: number; initial: AppState; steps: Step[] }[] }>(
  'sessions',
);

/**
 * Makes a state comparable: 1.x left some result tuples at length 2. The counter for the support note is
 * left out: 2.x asks at the first whole set, which 1.x did not (the cadence has tests of its own below).
 */
function comparable(state: AppState): unknown {
  const s = clone(state) as AppState;
  for (const stats of Object.values(s.stats)) for (const k of Object.values(stats.k)) k[2] ??= 0;
  delete s.sup;
  return s;
}

function load(state: unknown): MemoryStorage {
  const storage = new MemoryStorage();
  storage.setItem('kakitori', JSON.stringify(state));
  initStore(storage);
  return storage;
}

beforeAll(loadKanjiData);

describe('session accounting replays Kakitori 1.8.3 step by step', () => {
  test.each(legacy.sessions)('$name', (scenario) => {
    const storage = load(scenario.initial);
    const rng = mulberry32(scenario.seed);
    let rt: Runtime | null = null;
    let summary: Summary | null = null;
    // 1.x drew the gap of its support note from the same random numbers as its shuffles. 2.x draws it at
    // other moments, so here it gets numbers of its own, and the draws 1.x made are made in its place: the
    // shuffles that follow then see the numbers they saw in 1.x.
    let shadow = scenario.initial.sup ? { ...scenario.initial.sup } : undefined;
    const drawAsLegacy = (): void => {
      if (!shadow || shadow.t > 5) shadow = { n: 0, t: 3 + Math.floor(rng() * 3) };
      if (++shadow.n >= shadow.t) shadow = { n: 0, t: 3 + Math.floor(rng() * 3) };
    };

    for (const step of scenario.steps) {
      const env: Env = {
        now: step.now,
        rng,
        supportRng: () => 0.5,
        isItem: (c) => isKanji(c) || isKana(c),
        isKanji,
        save,
      };
      const [op, a, b, c] = step.op;
      if (op === 'begin' || op === 'review' || op === 'lookup') {
        const set =
          op === 'review'
            ? setReviewSet(srsDue(S.srs, dayNumber(new Date(step.now)), isKanji).slice(0, REVIEW_SIZE))
            : op === 'lookup'
              ? setLookupSet(a as string)
              : findSet(a as string)!;
        const started = startSession(S, set, op === 'begin' ? (b as SessionKind) : 'study', op === 'begin' && !!c, env);
        expect(started.ok).toBe(true);
        if (started.ok) rt = started.rt;
      } else if (op === 'commit') {
        const item = rt!.queue[rt!.i]!;
        if (commitItem(S, rt!, item, a as boolean, env)) {
          summary = finishSession(S, rt!, findSet(rt!.id), env);
          drawAsLegacy();
          rt = null;
        }
      } else if (op === 'retry') recordRetry(S, rt!, rt!.queue[rt!.i]!, env);

      expect(comparable(S), `after ${step.op.join(' ')}`).toEqual(comparable(step.state));
      // What is on disk is what is in memory.
      expect(comparable(JSON.parse(storage.getItem('kakitori')!) as AppState)).toEqual(comparable(step.state));
      if (step.cur) {
        expect({ queue: rt!.queue, i: rt!.i, mode: rt!.mode, sid: rt!.sid ?? null, pool: rt!.pool }).toEqual(step.cur);
      } else expect(rt).toBeNull();

      if (step.summary) {
        const s = summary!;
        expect([s.items, s.attempts, s.fails, s.rounds].map(String)).toEqual(
          step.summary.stats.slice(0, 4).map((x) => x[0]),
        );
        expect(formatDuration(s.time)).toBe(step.summary.stats[4]![0]);
        expect(s.worst.map(([item]) => item)).toEqual(step.summary.worst.map((x) => x[0]));
        expect(s.worst.map(([, n]) => `${n} failed attempt${n > 1 ? 's' : ''}`)).toEqual(
          step.summary.worst.map((x) => x[1]),
        );
      }
    }
    expect(S.session).toBeNull();
  });
});

describe('session rules', () => {
  const env = (now: number, rng = mulberry32(1)): Env => ({
    now,
    rng,
    isItem: (c) => isKanji(c) || isKana(c),
    isKanji,
    save,
  });
  const own = { id: 'own1', name: 'My set', kanji: ['日', '本', '語'] };

  test('an empty set cannot be started', () => {
    load({ sets: [{ id: 'e', name: 'Empty', kanji: [] }] });
    expect(startSession(S, findSet('e')!, 'study', false, env(0))).toEqual({ ok: false, reason: 'empty' });
  });

  test('items that are not in the data are dropped from the queue', () => {
    load({ sets: [{ id: 'x', name: 'Mixed', kanji: ['日', 'q', '本'] }] });
    const r = startSession(S, findSet('x')!, 'quiz', false, env(0));
    expect(r.ok && r.rt.queue).toEqual(['日', '本']);
  });

  test('a stored session for another set or kind is not resumed', () => {
    load({
      sets: [own],
      session: { kind: 'quiz', id: 'own1', queue: ['日', '本'], i: 1, fails: 0, per: {}, active: 5, mode: 'trace' },
    });
    const r = startSession(S, findSet('own1')!, 'study', true, env(0));
    expect(r.ok && r.rt.i).toBe(0);
    expect(r.ok && r.rt.kind).toBe('study');
  });

  test('a pause longer than five minutes counts as five minutes', () => {
    load({ sets: [own] });
    const r = startSession(S, findSet('own1')!, 'study', false, env(1_000_000));
    if (!r.ok) throw new Error('not started');
    commitItem(S, r.rt, '日', false, env(1_000_000 + 3_600_000));
    expect(r.rt.active).toBe(300_000);
  });

  test('time while the page is hidden is not counted', () => {
    load({ sets: [own] });
    const r = startSession(S, findSet('own1')!, 'study', false, env(0));
    if (!r.ok) throw new Error('not started');
    onVisibility(r.rt, true, 10_000);
    onVisibility(r.rt, false, 500_000);
    commitItem(S, r.rt, '日', false, env(504_000));
    expect(r.rt.active).toBe(14_000);
  });

  test('a review or lookup session can resume after a reload', () => {
    load({
      session: {
        kind: 'study',
        id: 'lookup',
        queue: ['鬱', '鬱'],
        i: 1,
        fails: 1,
        per: { 鬱: [1, 1, 0] },
        active: 100,
        mode: 'trace',
      },
    });
    restoreGeneratedSets();
    expect(findSet('lookup')!.kanji).toEqual(['鬱']);
    expect(findSet('review')).toBeUndefined();
    const r = startSession(S, findSet('lookup')!, 'study', true, env(0));
    expect(r.ok && r.rt.queue).toEqual(['鬱', '鬱']);

    load({
      session: {
        kind: 'study',
        id: 'review',
        queue: ['日', '本', '日'],
        i: 1,
        fails: 1,
        per: {},
        active: 0,
        mode: 'recall',
      },
    });
    restoreGeneratedSets();
    expect(findSet('review')!.kanji).toEqual(['日', '本']);
    expect(findSet('lookup')).toBeUndefined();
  });
});

describe('the note about supporting the app', () => {
  const own = { id: 'own1', name: 'My set', kanji: ['日', '本'] };
  /** Runs one whole session without mistakes and says whether the note is due after it. */
  function finish(set = findSet('own1')!, rng = mulberry32(7)): boolean {
    const env: Env = { now: 0, rng, isItem: (c) => isKanji(c) || isKana(c), isKanji, save };
    const started = startSession(S, set, 'study', false, env);
    if (!started.ok) throw new Error('not started');
    for (;;) {
      const item = started.rt.queue[started.rt.i]!;
      if (commitItem(S, started.rt, item, false, env)) return finishSession(S, started.rt, set, env).support;
    }
  }

  test('someone new sees it after the first whole set, then every 3 to 5 sessions', () => {
    load({ sets: [own] });
    expect(finish()).toBe(true);
    const gaps: number[] = [];
    let since = 0;
    for (let i = 0; i < 40; i++) {
      since++;
      if (finish()) {
        gaps.push(since);
        since = 0;
      }
    }
    expect(gaps.length).toBeGreaterThan(6);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(5);
  });

  test('one kanji looked up is not a whole set: the first note waits for one', () => {
    load({ sets: [own] });
    expect(finish(setLookupSet('日'))).toBe(false);
    expect(finish(setLookupSet('本'))).toBe(false);
    expect(S.sup?.w).toBe(1);
    expect(finish()).toBe(true);
    expect(S.sup?.w).toBeUndefined();
  });

  test('a counter that 1.x left is carried on, not started over', () => {
    load({ sets: [own], sup: { n: 1, t: 3 } });
    expect(finish()).toBe(false);
    expect(finish()).toBe(true);
  });

  test('someone who supports the project is not asked at the first set, and then every 10 to 15 sessions', () => {
    load({ sets: [own], cfg: { supporter: true } });
    expect(finish()).toBe(false);
    const gaps: number[] = [];
    let since = 0;
    for (let i = 0; i < 90; i++) {
      since++;
      if (finish()) {
        gaps.push(since);
        since = 0;
      }
    }
    expect(gaps.length).toBeGreaterThan(4);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(15);
  });
});

describe('practice outside a set', () => {
  test('the kanji of a word, each once and in order; a reload restores them all', () => {
    const set = setLookupSet(['日', '本', '日']);
    expect(set.kanji).toEqual(['日', '本']);
    S.session = {
      ...(S.session ?? {}),
      id: set.id,
      kind: 'study',
      queue: ['日', '本', '日'],
      i: 1,
    } as typeof S.session;
    restoreGeneratedSets();
    expect(findSet(set.id)?.kanji).toEqual(['日', '本']);
    S.session = null;
  });
});
