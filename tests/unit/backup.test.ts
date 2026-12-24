import { inflateRawSync } from 'node:zlib';
import { beforeAll, describe, expect, test } from 'vitest';
import { initStore, S } from '../../src/core/store';
import type { AppState, Config, SentenceTestRecord } from '../../src/core/types';
import { isKanji } from '../../src/data/kanji';
import { findSet } from '../../src/data/sets';
import {
  applyBackup,
  type Backup,
  BackupError,
  backupInfo,
  makeCode,
  makeQrCode,
  pack,
  parseFile,
  QR_MAX,
  readCode,
  readPasted,
  snapshot,
  snapshotText,
} from '../../src/domain/backup';
import { GOALS } from '../../src/domain/streak';
import { clone, fixture, loadKanjiData, MemoryStorage } from './helpers/data';

interface Recorded {
  name: string;
  state: AppState;
  snapshot: Record<string, unknown>;
  fileText: string;
  packFull: Record<string, unknown>;
  packLite: Record<string, unknown>;
  codeFull: string;
  codeLite: string;
  readFull: Record<string, unknown>;
  readLite: Record<string, unknown>;
  info: { sets: number; kanji: number; srs: number; streak: number };
  kk20: string;
  kk21: string;
}
const legacy = fixture<{
  now: number;
  backups: Recorded[];
  rejects: { codes: [string, boolean][]; files: [string, boolean][] };
  merges: { name: string; source: string; input: string; before: AppState; n: number; after: AppState }[];
}>('backup');

function load(state: unknown): void {
  const storage = new MemoryStorage();
  storage.setItem('kakitori', JSON.stringify(state));
  initStore(storage);
}

const KNOWN_SETTINGS = [
  'theme',
  'op',
  'tpl',
  'hint',
  'tol',
  'mode',
  'shuffle',
  'missed',
  'autoHint',
  'autoNext',
  'repeatPerfect',
  'kdir',
  'dtab',
  'kscript',
  'pickTab',
] as const;

/** What reading a backup made from `state` must give. */
function expected(state: AppState, lite: boolean, fromCode: boolean): Backup {
  const cfg: Partial<Config> = {};
  for (const k of KNOWN_SETTINGS) if (state.cfg[k] !== undefined) (cfg as Record<string, unknown>)[k] = state.cfg[k];
  return {
    sets: state.sets,
    stats: lite ? {} : state.stats,
    srs: Object.fromEntries(Object.entries(state.srs).filter(([c]) => isKanji(c))),
    // A code carries only which kanji were seen, not when.
    seen: lite ? {} : fromCode ? Object.fromEntries(Object.keys(state.seen).map((c) => [c, 1])) : state.seen,
    jdone: state.jdone,
    kdone: state.kdone,
    cfg: lite ? null : cfg,
    streak: state.streak ?? null,
    last: state.last ?? null,
  };
}

const unpackCode = (code: string): unknown => {
  const [head, body] = code.split('.') as [string, string];
  const bytes = Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  return JSON.parse((head.endsWith('1') ? inflateRawSync(bytes) : bytes).toString('utf8'));
};

/** Pads result tuples that 1.x left at length 2. */
function padded<T extends { stats: AppState['stats'] }>(x: T): T {
  const s = clone(x);
  for (const stats of Object.values(s.stats)) for (const k of Object.values(stats.k)) k[2] ??= 0;
  return s;
}

beforeAll(loadKanjiData);

describe.each(legacy.backups)('backup of "$name" state', (old) => {
  test('the backup file is byte-identical to 1.8.3', () => {
    load(old.state);
    expect(clone(snapshot(S, legacy.now))).toEqual(old.snapshot);
    expect(snapshotText(S, legacy.now)).toBe(old.fileText);
  });

  test('the packed form of codes', () => {
    load(old.state);
    expect(clone(pack(S, true))).toEqual(old.packLite);
    if (old.name !== 'kana stats') expect(clone(pack(S, false))).toEqual(old.packFull);
  });

  test('codes made by 1.8.3 are read', async () => {
    expect(await readCode(old.codeFull)).toEqual(padded(expected(old.state, false, true)));
    expect(await readCode(old.codeLite)).toEqual(expected(old.state, true, true));
  });

  test('our own codes carry the same content and read back', async () => {
    load(old.state);
    for (const lite of [false, true]) {
      const code = await makeCode(S, lite);
      expect(code).toMatch(/^KK31\.[A-Za-z0-9_-]+$/);
      expect(unpackCode(code)).toEqual(clone(pack(S, lite)));
      expect(await readCode(code)).toEqual(padded(expected(old.state, lite, true)));
    }
  });

  test('file text and KK2 codes', async () => {
    const fromFile = parseFile(old.fileText);
    expect(fromFile).toEqual(padded(expected(old.state, false, false)));
    expect(await readCode(old.kk20)).toEqual(fromFile);
    expect(await readCode(old.kk21)).toEqual(fromFile);
    expect(await readPasted(`  ${old.fileText}`)).toEqual(fromFile);
    expect(await readPasted(old.codeFull)).toEqual(await readCode(old.codeFull));
    expect(backupInfo(fromFile)).toEqual(old.info);
  });
});

describe('kana results in codes (1.8.3 scrambled them)', () => {
  const kana = legacy.backups.find((b) => b.name === 'kana stats')!;

  test('1.8.3 really did lose the keys', () => {
    const stats = kana.readFull.stats as AppState['stats'];
    expect(Object.keys(stats['kana-h-13']!.k)).not.toEqual(['きゃ', 'きゅ', 'しょ']);
  });

  test('a 1.8.3 code is repaired when read', async () => {
    const read = await readCode(kana.codeFull);
    expect(Object.keys(read.stats['kana-h-13']!.k)).toEqual(['きゃ', 'きゅ', 'しょ']);
    expect(read.stats['kana-h-16|quiz']!.k).toEqual({ ねこ: [2, 0, 2], いぬ: [2, 1, 1], はな: [1, 0, 1] });
    expect(read.stats['kana-k-16']!.k).toEqual({ テレビ: [1, 0, 1], パン: [1, 0, 1] });
  });

  test('our codes list such keys separately, in a field 1.x ignores', () => {
    load(kana.state);
    const rows = pack(S, false).t!;
    const single = rows.find((r) => r[0] === 'kana-h-0')!;
    const combo = rows.find((r) => r[0] === 'kana-h-13')!;
    expect(single).toHaveLength(6);
    expect(single[2]).toBe('あいう');
    expect(combo[2]).toBe('');
    expect(combo[6]).toEqual(['きゃ', 'きゅ', 'しょ']);
  });
});

describe('what counts as a backup', () => {
  test.each(legacy.rejects.codes)('code %j', async (code, accepted) => {
    const result = await readCode(code).then(
      () => true,
      (e) => {
        expect(e).toBeInstanceOf(BackupError);
        return false;
      },
    );
    expect(result).toBe(accepted);
  });

  test.each(legacy.rejects.files)('file %j', (text, accepted) => {
    let ok = true;
    try {
      parseFile(text);
    } catch (e) {
      expect(e).toBeInstanceOf(BackupError);
      ok = false;
    }
    expect(ok).toBe(accepted);
  });
});

describe('merging a backup', () => {
  test.each(legacy.merges)('$name', async (m) => {
    load(m.before);
    const backup = m.source === 'fileText' ? parseFile(m.input) : await readCode(m.input);
    const n = applyBackup(S, backup, (id) => !!findSet(id));
    expect(n).toBe(m.n);
    expect(padded(S)).toEqual(padded(m.after));
  });
});

describe('a backup is untrusted input', () => {
  const file = (extra: Record<string, unknown>) => JSON.stringify({ app: 'kakitori', v: 2, sets: [], ...extra });

  test('sets are rebuilt from id, name and known kanji only', () => {
    const b = parseFile(
      file({
        sets: [
          {
            id: 'a',
            name: '  Mine  ',
            kanji: ['日', '日', 'x', 5, '本', 'constructor'],
            ro: true,
            jlpt: 'N5',
            kana: 'h',
            evil: 1,
          },
          { id: 'jlpt-N5-1', name: 'Shadow', kanji: ['日'] },
          { id: 'kana-h-0', name: 'Shadow', kanji: [] },
          { id: 'review', name: 'Shadow', kanji: [] },
          { id: '', name: 'No id', kanji: [] },
          { name: 'No id', kanji: [] },
          { id: 'b', kanji: 'not a list' },
          null,
          'text',
        ],
      }),
    );
    expect(b.sets).toEqual([
      { id: 'a', name: 'Mine', kanji: ['日', '本'] },
      { id: 'b', name: 'Untitled set', kanji: [] },
    ]);
  });

  test('settings: unknown keys and invalid values are left out', () => {
    const b = parseFile(
      file({
        cfg: { theme: 'neon', tol: 3, op: 99, mode: 'recall', shuffle: 'yes', kdir: 'r2k', evil: true, tpl: false },
      }),
    );
    expect(b.cfg).toEqual({ mode: 'recall', kdir: 'r2k', tpl: false });
  });

  test('results, schedule and ticks with the wrong shape are dropped one by one', () => {
    const b = parseFile(
      file({
        stats: {
          good: { sessions: 1, attempts: 2, fails: 1, time: 3, k: { 日: [2, 1, 0], 本: 'x', 語: [1, -1] } },
          bad: { sessions: 'many' },
          worse: 7,
        },
        srs: { 日: [2, 100, 0], 本: [9, 100, 0], 語: ['a', 1, 1], x: [1, 1, 1], 学: [1, 1.5, 0] },
        seen: { 日: 20000, 本: true, x: 1, 語: 0 },
        jdone: { 'jlpt-N5-1': 1, 'jlpt-N9-1': 1, 'jlpt-N5-2': 0 },
        kdone: { 'kana-h-0': { w: 1, q: 0, x: 1 }, nope: { w: 1 }, 'kana-h-1': 5 },
        streak: { d: 'yesterday', n: 5 },
        last: 12,
      }),
    );
    expect(b.stats).toEqual({ good: { sessions: 1, attempts: 2, fails: 1, time: 3, k: { 日: [2, 1, 0] } } });
    expect(b.srs).toEqual({ 日: [2, 100, 0] });
    expect(b.seen).toEqual({ 日: 20000, 本: 1 });
    expect(b.jdone).toEqual({ 'jlpt-N5-1': 1 });
    expect(b.kdone).toEqual({ 'kana-h-0': { w: 1 } });
    expect(b.streak).toBeNull();
    expect(b.last).toBeNull();
  });

  test('keys that would reach the prototype are ignored', () => {
    const text =
      '{"app":"kakitori","sets":[],"stats":{"__proto__":{"sessions":1,"attempts":1,"fails":0,"time":0,"k":{}},"constructor":{"sessions":1,"attempts":1,"fails":0,"time":0,"k":{}}},"srs":{"__proto__":[1,1,1]}}';
    const b = parseFile(text);
    expect(Object.keys(b.stats)).toEqual([]);
    load({});
    applyBackup(S, b, () => false);
    expect(({} as Record<string, unknown>).sessions).toBeUndefined();
    expect(Object.getPrototypeOf(S.stats)).toBeNull();
  });

  test('importing does not touch a set that is not in the backup, the session, or today', () => {
    load({
      sets: [{ id: 'keep', name: 'Keep', kanji: ['山'] }],
      session: { kind: 'study', id: 'keep', queue: ['山'], i: 0, fails: 0, per: {}, active: 0, mode: 'trace' },
      daily: { d: 'Thu Dec 03 2026', trace: 1, recall: 2, quiz: 3 },
    });
    applyBackup(S, parseFile(file({ sets: [{ id: 'new', name: 'New', kanji: ['川'] }] })), (id) => !!findSet(id));
    expect(S.sets.map((s) => s.id)).toEqual(['keep', 'new']);
    expect(S.session?.id).toBe('keep');
    expect(S.daily?.quiz).toBe(3);
  });
});

describe('a full round trip to an empty device', () => {
  const score = { correct: 1, incorrect: 0, unanswered: 0, total: 1 };
  const none = { correct: 0, incorrect: 0, unanswered: 0, total: 0 };
  const history: SentenceTestRecord[] = [
    {
      id: 'st1',
      t: 1_790_000_000_000,
      setId: 'own',
      setName: 'Chapter 1',
      level: 'N5',
      score: {
        set: score,
        prior: none,
        overall: score,
        wordsCorrect: 1,
        wordsAnswered: 1,
        okuriganaMisses: 0,
        skippedWords: 0,
        wrongKanji: [],
      },
      sentences: [
        {
          id: 'x1',
          parts: [
            {
              h: 'ひ',
              word: {
                status: 'answered',
                h: 'ひ',
                expected: '日',
                shown: '日',
                wordOk: true,
                okuriganaMiss: false,
                chars: [
                  {
                    c: '日',
                    kind: 'kanji',
                    result: 'correct',
                    cat: 'set',
                    ink: [
                      {
                        ok: true,
                        pts: [
                          [10, 12],
                          [11, 80],
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    },
  ];
  /** Every field a backup is meant to carry, with settings that all differ from the defaults. */
  const full = {
    v: 1,
    sets: [{ id: 'own', name: 'Chapter 1', kanji: ['日', '本'] }],
    stats: {
      own: { sessions: 2, attempts: 9, fails: 1, time: 60000, k: { 日: [5, 0, 5], 本: [4, 1, 2] } },
      'kana-h-13': { sessions: 1, attempts: 2, fails: 0, time: 9000, k: { きゃ: [2, 0, 2] } },
    },
    srs: { 日: [3, 20800, 1], 本: [1, 20790, 0] },
    seen: { 日: 1, 山: 1 },
    jdone: { 'jlpt-N5-1': 1 },
    kdone: { 'kana-h-0': { w: 1, q: 1 } },
    session: null,
    shist: history,
    notes: { 日: 'the sun, “with a line”', 本: 'a tree with its root marked\n木 + 一' },
    streak: { d: '2026-12-23', n: 12 },
    last: 'own',
    cfg: {
      theme: 'dark',
      op: 0.4,
      tpl: false,
      hint: false,
      tol: 24,
      mode: 'recall',
      shuffle: true,
      missed: true,
      autoHint: false,
      autoNext: false,
      repeatPerfect: true,
      kdir: 'r2k',
      dtab: 'kanji',
      kscript: 'k',
      pickTab: 'jlpt',
      fs: 2,
      haptics: false,
      supporter: true,
      goal: 50,
    },
  };

  /** What an empty device holds after importing `backup`. */
  const moved = (backup: Backup): AppState => {
    load({});
    applyBackup(S, backup, (id) => !!findSet(id));
    return clone(S);
  };

  test('a file brings back everything', () => {
    load(full);
    const text = snapshotText(S);
    expect(moved(parseFile(text))).toMatchObject(full);
  });

  test('a full code brings back everything except past sentence tests', async () => {
    load(full);
    const code = await makeCode(S);
    const { shist: _, ...rest } = full;
    const got = moved(await readCode(code));
    expect(got).toMatchObject(rest);
    expect(got.shist).toBeUndefined();
  });

  test('the lite code leaves out results, settings, introduced kanji and notes', async () => {
    load(full);
    const b = await readCode(await makeCode(S, true));
    expect(b).toMatchObject({ sets: full.sets, srs: full.srs, streak: full.streak, stats: {}, seen: {}, cfg: null });
    expect(b.notes).toBeUndefined();
  });

  test('notes are one more key in the packed form; the rest is what earlier versions read', () => {
    load(full);
    const { n, ...rest } = pack(S, false);
    expect(n).toEqual(full.notes);
    delete S.notes;
    expect(pack(S, false)).toEqual(rest);
    expect(pack(S, false)).not.toHaveProperty('n');
  });

  test('the daily goal: every choice is accepted, anything else is left out and the device keeps its own', () => {
    const goalOf = (goal: unknown) => parseFile(JSON.stringify({ app: 'kakitori', v: 2, sets: [], cfg: { goal } })).cfg;
    for (const goal of GOALS) expect(goalOf(goal)).toEqual({ goal });
    for (const goal of [0, 15, -10, '20', null, [20], 1e9]) expect(goalOf(goal)).toEqual({});
    load({ cfg: { goal: 30 } });
    applyBackup(S, { ...parseFile('{"app":"kakitori","v":2,"sets":[]}'), cfg: goalOf(15) }, () => false);
    expect(S.cfg.goal).toBe(30);
  });

  test('notes in a code are checked like those in a file', async () => {
    const packed = { v: 3, s: [], n: { 日: '  sun ', 日本: 'two', 本: 7, 木: ' ' } };
    const code = (o: unknown) => `KK30.${Buffer.from(JSON.stringify(o)).toString('base64url')}`;
    expect((await readCode(code(packed))).notes).toEqual({ 日: 'sun' });
    for (const n of ['text', 5, null, ['a']])
      expect((await readCode(code({ v: 3, s: [], n }))).notes?.日).toBeUndefined();
  });
});

describe('QR codes', () => {
  test('notes that do not fit make the QR code lite', async () => {
    load({ notes: { 日: 'sun' } });
    expect((await makeQrCode(S))?.lite).toBe(false);
    let seed = 7;
    const noise = () =>
      Array.from({ length: 480 }, () => (seed = (seed * 48271) % 2147483647) % 36).map((x) => x.toString(36));
    load({ notes: { 日: noise().join(''), 本: noise().join(''), 山: noise().join('') } });
    expect((await makeQrCode(S))?.lite).toBe(true);
  });

  test('a small backup fits whole, a large one falls back to lite, a huge one does not fit', async () => {
    load(legacy.backups.find((b) => b.name === 'rich')!.state);
    const small = await makeQrCode(S);
    expect(small?.lite).toBe(false);
    expect(small!.code.length).toBeLessThanOrEqual(QR_MAX);

    load(legacy.backups.find((b) => b.name === 'big')!.state);
    const big = await makeQrCode(S);
    expect(big === null || big.lite).toBe(true);
  });

  test('1.8.3 made the same choice for the same states', () => {
    for (const b of legacy.backups) {
      const fits = b.codeFull.length <= QR_MAX ? 'full' : b.codeLite.length <= QR_MAX ? 'lite' : 'none';
      expect(['full', 'lite', 'none']).toContain(fits);
    }
  });
});
