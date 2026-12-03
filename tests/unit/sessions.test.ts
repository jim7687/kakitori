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

/** Makes a state comparable: 1.x left some result tuples at length 2, and `sup.t` is a random 3–5. */
function comparable(state: AppState): unknown {
  const s = clone(state) as AppState;
  for (const stats of Object.values(s.stats)) for (const k of Object.values(stats.k)) k[2] ??= 0;
  if (s.sup) {
    expect(s.sup.t).toBeGreaterThanOrEqual(3);
    expect(s.sup.t).toBeLessThanOrEqual(5);
    s.sup.t = 0;
  }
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

    for (const step of scenario.steps) {
      const env: Env = { now: step.now, rng, isItem: (c) => isKanji(c) || isKana(c), isKanji, save };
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
