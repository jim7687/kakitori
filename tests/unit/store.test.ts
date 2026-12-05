import { describe, expect, test } from 'vitest';
import {
  blocked,
  clearStoredData,
  DEFAULT_CONFIG,
  initStore,
  loadState,
  recovered,
  recoveredData,
  repairState,
  S,
  STORAGE_KEY,
  save,
} from '../../src/core/store';
import { MemoryStorage } from './helpers/data';

describe('loading stored data', () => {
  test('nothing stored: a fresh state with default settings', () => {
    const { state, blocked, recovered } = loadState(new MemoryStorage());
    expect(state).toMatchObject({ v: 1, sets: [], session: null, cfg: DEFAULT_CONFIG });
    expect(blocked).toBe(false);
    expect(recovered).toBeNull();
  });

  test('unreadable data is copied aside before the app starts empty, and survives later saves', () => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, '{"sets":[{"id":"a","name":"Mine","kanji":["日"');
    initStore(storage);
    expect(S.sets).toEqual([]);
    expect(recovered).toMatch(/^kakitori\.corrupt\.\d+$/);
    save();
    expect(storage.getItem(recovered!)).toBe('{"sets":[{"id":"a","name":"Mine","kanji":["日"');
    expect(recoveredData()).toContain('Mine');
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).sets).toEqual([]);
  });

  test.each(['[]', '5', '"text"', 'null', 'true'])('stored %s is not a state and is kept aside too', (raw) => {
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, raw);
    const r = loadState(storage, 42);
    expect(r.recovered).toBe('kakitori.corrupt.42');
    expect(storage.getItem('kakitori.corrupt.42')).toBe(raw);
    expect(r.state.sets).toEqual([]);
  });

  test('storage that cannot be written: the app still runs and says so', () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    initStore(storage);
    expect(blocked).toBe(true);
    S.sets.push({ id: 'a', name: 'A', kanji: [] });
    expect(() => save()).not.toThrow();
    expect(S.sets).toHaveLength(1);
  });

  test('no storage at all', () => {
    initStore(null);
    expect(blocked).toBe(true);
    expect(() => save()).not.toThrow();
  });

  test('clearing stored data leaves a first visit and keeps unrelated keys', () => {
    const local = new MemoryStorage();
    const session = new MemoryStorage();
    local.setItem(STORAGE_KEY, '{"v":1}');
    local.setItem('kk2.ui', '{"version":"2.1.2"}');
    local.setItem('kakitori.corrupt.9', 'broken');
    local.setItem('other', 'keep');
    session.setItem('kk2.nav', '[]');
    clearStoredData(local, session);
    expect(local.getItem(STORAGE_KEY)).toBeNull();
    expect(local.getItem('kk2.ui')).toBeNull();
    expect(local.getItem('kakitori.corrupt.9')).toBeNull();
    expect(local.getItem('other')).toBe('keep');
    expect(session.getItem('kk2.nav')).toBeNull();
    expect(loadState(local).state.sets).toEqual([]);
  });
});

describe('repairing a stored state', () => {
  test('unknown fields are kept, at the top level and in settings', () => {
    const s = repairState({ future: { a: 1 }, cfg: { theme: 'dark', newOption: 'x' } }) as unknown as Record<
      string,
      unknown
    >;
    expect(s.future).toEqual({ a: 1 });
    expect(s.cfg).toMatchObject({ theme: 'dark', newOption: 'x', tol: 17 });
  });

  test('settings with invalid values fall back one by one', () => {
    const s = repairState({
      cfg: {
        theme: 'pink',
        op: 7,
        tol: 20,
        mode: 'x',
        kdir: 0,
        tpl: 'no',
        shuffle: true,
        dtab: 'x',
        kscript: 'k',
        fs: 9,
      },
    });
    expect(s.cfg).toMatchObject({
      theme: 'auto',
      op: 0.8,
      tol: 17,
      mode: 'trace',
      kdir: 'mix',
      tpl: true,
      shuffle: true,
      kscript: 'k',
      fs: 3,
    });
    expect(s.cfg.dtab).toBeUndefined();
  });

  test('sets: bad entries go, the rest keep their extra fields', () => {
    const s = repairState({
      sets: [{ id: 'a', name: 'A', kanji: ['日', 3, ''], note: 'mine' }, { name: 'no id' }, 7, { id: 'b' }],
    });
    expect(s.sets).toEqual([
      { id: 'a', name: 'A', kanji: ['日'], note: 'mine' },
      { id: 'b', name: 'Untitled set', kanji: [] },
    ]);
  });

  test('results from old builds: tuples of two numbers, missing counters', () => {
    const s = repairState({ stats: { a: { sessions: 1, k: { 日: [2, 1], 本: 'x' } }, b: 'x' } });
    expect(s.stats).toEqual({ a: { sessions: 1, attempts: 0, fails: 0, time: 0, k: { 日: [2, 1, 0] } } });
  });

  test('a session that cannot be resumed is dropped, a good one is kept', () => {
    const good = {
      kind: 'quiz',
      id: 'a',
      queue: ['日', '本'],
      i: 1,
      fails: 0,
      per: { 日: [1, 0, 1] },
      active: 10,
      mode: 'trace',
    };
    expect(repairState({ session: good }).session).toEqual({ ...good, sid: 'a|quiz' });
    for (const bad of [
      { ...good, i: 2 },
      { ...good, i: -1 },
      { ...good, queue: [] },
      { ...good, kind: 'x' },
      { ...good, queue: 'ab' },
      5,
    ]) {
      expect(repairState({ session: bad }).session).toBeNull();
    }
  });

  test('streak, today counters, support counter and last set must have the right shape', () => {
    const s = repairState({ streak: { d: 5 }, daily: { trace: 1 }, sup: 'x', last: 9 });
    expect(s.streak).toBeUndefined();
    expect(s.daily).toBeUndefined();
    expect(s.sup).toBeUndefined();
    expect(s.last).toBeUndefined();
    const ok = repairState({
      streak: { d: '2026-12-03', n: 2 },
      daily: { d: 'Thu Dec 03 2026', trace: 1 },
      sup: { n: 1, t: 4 },
      last: 'a',
    });
    expect(ok).toMatchObject({
      streak: { d: '2026-12-03', n: 2 },
      daily: { d: 'Thu Dec 03 2026', trace: 1, recall: 0, quiz: 0 },
      sup: { n: 1, t: 4 },
      last: 'a',
    });
  });

  test('dictionaries have no prototype: "constructor" is just a missing key', () => {
    const s = repairState(JSON.parse('{"srs":{"__proto__":[1,1,1],"日":[1,5,0]},"stats":{},"seen":{"constructor":1}}'));
    expect(s.srs.constructor).toBeUndefined();
    expect(s.stats.toString).toBeUndefined();
    expect(Object.keys(s.srs)).toEqual(['日']);
    expect(Object.keys(s.seen)).toEqual([]);
  });

  test('never throws, whatever is stored', () => {
    for (const junk of [null, undefined, 0, '', [], { sets: 'x', stats: [], srs: 5, cfg: null, session: [] }]) {
      expect(() => repairState(junk)).not.toThrow();
    }
  });

  test('a repaired state survives a save and a reload unchanged', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        sets: [{ id: 'a', name: 'A', kanji: ['日'] }],
        stats: { a: { sessions: 1, attempts: 1, fails: 0, time: 5, k: { 日: [1, 0, 1] } } },
        srs: { 日: [1, 20791, 0] },
      }),
    );
    initStore(storage);
    const before = JSON.stringify(S);
    save();
    initStore(storage);
    expect(JSON.stringify(S)).toBe(before);
  });
});
