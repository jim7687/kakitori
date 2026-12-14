import { describe, expect, test } from 'vitest';
import { repairState } from '../../src/core/store';
import type { AppState } from '../../src/core/types';
import {
  applySyncData,
  canonical,
  mergeSync,
  readSyncFile,
  type SyncData,
  syncData,
  syncFile,
} from '../../src/domain/sync';

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function state(over: Partial<AppState> = {}): AppState {
  return repairState(clone({ ...over }));
}

const stat = (sessions: number, k: AppState['stats'][string]['k'] = {}) => ({
  sessions,
  attempts: sessions * 10,
  fails: sessions,
  time: sessions * 1000,
  k,
});

describe('what is synced', () => {
  test('sessions in progress, the support note and device settings stay on the device', () => {
    const s = state({ last: 'a', sup: { n: 1, t: 5 }, cfg: { ...state().cfg, fs: 2, haptics: false, tol: 24 } });
    s.session = { kind: 'study', id: 'a', queue: ['日'], i: 0, fails: 0, per: {}, active: 0, mode: 'trace' };
    const data = syncData(s);
    expect(data).not.toHaveProperty('session');
    expect(data).not.toHaveProperty('last');
    expect(data).not.toHaveProperty('sup');
    expect(data.cfg).not.toHaveProperty('fs');
    expect(data.cfg).not.toHaveProperty('haptics');
    expect(data.cfg?.tol).toBe(24);
  });

  test('a sync file reads back, and anything else is refused', () => {
    const file = syncFile(syncData(state()), 5);
    expect(readSyncFile(clone(file))).toEqual(file);
    expect(readSyncFile({ v: 1, data: {} })).toBeNull();
    expect(readSyncFile('x')).toBeNull();
  });
});

describe('merging with a base', () => {
  const base = syncData(
    state({ sets: [{ id: 'a', name: 'A', kanji: ['日'] }], stats: { a: stat(2, { 日: [4, 1, 2] }) } }),
  );

  test('practice on both devices adds up', () => {
    const local = clone(base);
    local.stats!.a = stat(3, { 日: [6, 1, 3] });
    const remote = clone(base);
    remote.stats!.a = stat(5, { 日: [10, 3, 0] });
    const merged = mergeSync(base, local, remote);
    expect(merged.stats!.a).toMatchObject({ sessions: 6, attempts: 60, fails: 6, time: 6000 });
    // 4 attempts before; +2 here and +6 there. The streak comes from the side that practised more.
    expect(merged.stats!.a!.k['日']).toEqual([12, 3, 0]);
  });

  test('a change on one side is taken as it is', () => {
    const local = clone(base);
    const remote = clone(base);
    remote.sets = [{ id: 'a', name: 'Renamed', kanji: ['日', '月'] }];
    expect(mergeSync(base, local, remote).sets).toEqual(remote.sets);
  });

  test('a set deleted on one device stays deleted, unless the other changed it', () => {
    const local = clone(base);
    local.sets = [];
    delete local.stats!.a;
    expect(mergeSync(base, local, clone(base)).sets).toEqual([]);
    expect(mergeSync(base, local, clone(base)).stats).toEqual({});

    const remote = clone(base);
    remote.sets = [{ id: 'a', name: 'A', kanji: ['日', '火'] }];
    expect(mergeSync(base, local, remote).sets).toEqual(remote.sets);
  });

  test('sets made on each device are all kept, this device first', () => {
    const local = clone(base);
    local.sets!.push({ id: 'l', name: 'L', kanji: ['山'] });
    const remote = clone(base);
    remote.sets!.push({ id: 'r', name: 'R', kanji: ['川'] });
    expect(mergeSync(base, local, remote).sets!.map((s) => s.id)).toEqual(['a', 'l', 'r']);
  });

  test('both reviewed a kanji: a lapse wins, otherwise the later schedule', () => {
    const b = { ...clone(base), srs: { 日: [1, 10, 0] } } as SyncData;
    const local = { ...clone(b), srs: { 日: [2, 14, 0] } } as SyncData;
    const remote = { ...clone(b), srs: { 日: [0, 12, 1] } } as SyncData;
    expect(mergeSync(b, local, remote).srs).toEqual({ 日: [0, 12, 1] });
    const passed = { ...clone(b), srs: { 日: [2, 12, 0] } } as SyncData;
    expect(mergeSync(b, local, passed).srs).toEqual({ 日: [2, 14, 0] });
  });

  test('settings: each side’s change is kept; a clash goes to this device', () => {
    const local = clone(base);
    local.cfg = { ...local.cfg, tol: 12 };
    const remote = clone(base);
    remote.cfg = { ...remote.cfg, mode: 'recall', tol: 24 };
    expect(mergeSync(base, local, remote).cfg).toMatchObject({ tol: 12, mode: 'recall' });
  });

  test('today’s counters add up; another day takes the later one', () => {
    const d = 'Mon Dec 14 2026';
    const b = { ...clone(base), daily: { d, trace: 2, recall: 0, quiz: 0 } } as SyncData;
    const local = { ...clone(b), daily: { d, trace: 5, recall: 0, quiz: 0 } } as SyncData;
    const remote = { ...clone(b), daily: { d, trace: 4, recall: 1, quiz: 0 } } as SyncData;
    expect(mergeSync(b, local, remote).daily).toEqual({ d, trace: 7, recall: 1, quiz: 0 });
    const tomorrow = { ...clone(b), daily: { d: 'Tue Dec 15 2026', trace: 1, recall: 0, quiz: 0 } } as SyncData;
    expect(mergeSync(b, local, tomorrow).daily!.d).toBe('Tue Dec 15 2026');
  });

  test('streaks that overlap or touch join up; one that ended earlier gives way', () => {
    const local = { ...clone(base), streak: { d: '2026-12-14', n: 3 } };
    const remote = { ...clone(base), streak: { d: '2026-12-13', n: 9 } };
    expect(mergeSync(base, local, remote).streak).toEqual({ d: '2026-12-14', n: 10 });
    const old = { ...clone(base), streak: { d: '2026-12-01', n: 9 } };
    expect(mergeSync(base, local, old).streak).toEqual({ d: '2026-12-14', n: 3 });
  });

  test('every sync compares equal when nothing changed, whatever the key order', () => {
    const a = {
      ...clone(base),
      daily: { d: '2026-12-14', trace: 1, recall: 0, quiz: 0 },
      streak: { d: '2026-12-14', n: 1 },
    };
    expect(canonical(mergeSync(a, a, clone(a)))).toBe(canonical(a));
  });

  test('a device signing in for the first time takes the settings in Drive', () => {
    const local = { ...clone(base), cfg: { tol: 50 } };
    const remote = { ...clone(base), cfg: { tol: 99 } };
    expect(mergeSync(null, local, remote).cfg).toEqual({ tol: 99 });
  });

  test('kanji added to the same set on both devices are all kept', () => {
    const b = { ...clone(base), sets: [{ id: 's', name: 'S', kanji: ['日'] }] };
    const local = { ...clone(b), sets: [{ id: 's', name: 'S', kanji: ['日', '火'] }] };
    const remote = { ...clone(b), sets: [{ id: 's', name: 'S', kanji: ['日', '水'] }] };
    expect(mergeSync(b as never, local as never, remote as never).sets![0]!.kanji).toEqual(['日', '火', '水']);
  });

  test('a lapse on either device wins over a pass', () => {
    const b = { ...clone(base), srs: { 日: [3, 10, 1] } };
    const local = { ...clone(b), srs: { 日: [1, 11, 2] } };
    const remote = { ...clone(b), srs: { 日: [4, 30, 1] } };
    expect(mergeSync(b as never, local as never, remote as never).srs!['日']).toEqual([1, 11, 2]);
  });

  test('fields this version does not know are carried along', () => {
    const remote = { ...clone(base), future: { x: 1 } };
    expect(mergeSync(base, clone(base), remote)).toHaveProperty('future', { x: 1 });
  });
});

describe('the first sync of a device', () => {
  test('nothing is lost and nothing shared is counted twice', () => {
    const local = syncData(state({ sets: [{ id: 'l', name: 'L', kanji: [] }], stats: { a: stat(4) } }));
    const remote = syncData(state({ sets: [{ id: 'r', name: 'R', kanji: [] }], stats: { a: stat(3), b: stat(1) } }));
    const merged = mergeSync(null, local, remote);
    expect(merged.sets!.map((s) => s.id)).toEqual(['l', 'r']);
    expect(merged.stats!.a!.sessions).toBe(4);
    expect(merged.stats!.b!.sessions).toBe(1);
  });

  test('merging is stable: merging the result again changes nothing', () => {
    const local = syncData(state({ stats: { a: stat(4) }, srs: { 日: [1, 5, 0] } }));
    const remote = syncData(state({ stats: { a: stat(3) }, srs: { 月: [0, 2, 0] } }));
    const merged = mergeSync(null, local, remote);
    expect(mergeSync(merged, merged, merged)).toEqual(merged);
    expect(mergeSync(null, merged, merged)).toEqual(merged);
  });
});

describe('putting merged data into the state', () => {
  test('keeps the session on screen and the device settings, replaces the rest', () => {
    const s = state({ cfg: { ...state().cfg, fs: 2 }, sets: [{ id: 'old', name: 'Old', kanji: [] }] });
    s.session = { kind: 'study', id: 'a', queue: ['日'], i: 0, fails: 0, per: {}, active: 0, mode: 'trace' };
    const data = syncData(state({ sets: [{ id: 'new', name: 'New', kanji: [] }], cfg: { ...state().cfg, tol: 12 } }));
    applySyncData(s, data);
    const repaired = repairState(s);
    expect(repaired.sets.map((x) => x.id)).toEqual(['new']);
    expect(repaired.cfg).toMatchObject({ fs: 2, tol: 12 });
    expect(repaired.session?.id).toBe('a');
  });
});
