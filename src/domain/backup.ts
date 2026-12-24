// Backups: the JSON file, the text code (also carried by the QR code), and merging one into this device.
//
// Formats, all still readable:
//   file v1   {app:'kakitori', v:1, sets, stats}
//   file v2   {app:'kakitori', v:2, t, sets, stats, srs, seen, cfg, streak, last, jdone, kdone}
//             shist (finished sentence tests) is optional and only present when there are any
//             notes (the learner's notes on kanji, 2.4) is optional too
//   code      KK<format><compressed>.<base64url>   format 2 = a file object, 3 = the packed form below;
//             compressed 1 = raw DEFLATE of the UTF-8 JSON, 0 = plain
//   packed    {v:3, s, r, g, l, e, j, d, c, t, n}; the "lite" variant for QR codes leaves out e, c, t and n
//             n (notes, 2.5.4) is only present when there are any; earlier versions ignore it
//             shist is never packed: it holds the strokes that were drawn, and a full history makes a code of
//             well over 100,000 characters. The screens that offer a code say so.
//
// Everything read from a backup is untrusted: it is checked and rebuilt field by field before use.
import { cleanNote, dict, TOLERANCES } from '../core/store';
import type {
  AppState,
  Config,
  ItemStat,
  SentenceTestRecord,
  SetStats,
  SrsEntry,
  StoredSet,
  Streak,
} from '../core/types';
import { JLPT_SETS } from '../data/jlpt';
import { KANA, KANA_SETS } from '../data/kana';
import { isKanji } from '../data/kanji';
import { HISTORY_LIMIT, normalizeHistory } from './sentence';
import { GOALS } from './streak';

/** Longest code that still makes a QR code a phone camera reads easily. */
export const QR_MAX = 900;

export interface Backup {
  sets: StoredSet[];
  stats: Record<string, SetStats>;
  srs: Record<string, SrsEntry>;
  seen: Record<string, number>;
  jdone: Record<string, 1>;
  kdone: Record<string, { w?: 1; q?: 1 }>;
  cfg: Partial<Config> | null;
  streak: Streak | null;
  last: string | null;
  /** Finished sentence tests, when the backup has any. Absent in every backup made before they existed. */
  shist?: SentenceTestRecord[];
  notes?: Record<string, string>;
}

export class BackupError extends Error {
  constructor() {
    super('not a Kakitori backup');
    this.name = 'BackupError';
  }
}

// --- base64url and DEFLATE

const b64u = {
  enc(bytes: Uint8Array): string {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  dec(text: string): Uint8Array {
    let t = text.replace(/-/g, '+').replace(/_/g, '/');
    t += '='.repeat((4 - (t.length % 4)) % 4);
    const s = atob(t);
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  },
};

async function pipe(bytes: Uint8Array, transform: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(transform as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// --- writing

/** The backup file (format v2). */
export function snapshot(S: AppState, now: number = Date.now()) {
  return {
    app: 'kakitori',
    v: 2,
    t: now,
    sets: S.sets,
    stats: S.stats,
    srs: S.srs,
    seen: S.seen,
    cfg: S.cfg,
    streak: S.streak,
    last: S.last,
    jdone: S.jdone,
    kdone: S.kdone,
    ...(S.shist?.length ? { shist: S.shist } : {}),
    ...(S.notes && Object.keys(S.notes).length ? { notes: S.notes } : {}),
  };
}

export const snapshotText = (S: AppState, now?: number): string => JSON.stringify(snapshot(S, now), null, 1);

type PackedStats = [
  id: string,
  rest: Omit<SetStats, 'k'>,
  /** Item keys joined, when every key is one character. Empty when `keys` is given. */
  joined: string,
  attempts: number[],
  fails: number[],
  streaks: (number | undefined)[],
  /**
   * Item keys as a list, when some key is longer than one character (kana combinations and words).
   * 1.x joined such keys and split them again per character, which scrambled kana results; it ignores this
   * field, and with `joined` empty it now simply restores the totals without per-item detail.
   */
  keys?: string[],
];

interface Packed {
  v: 3;
  s: (Omit<StoredSet, 'kanji'> & { kanji: string })[];
  r?: [chars: string, firstDue: number, boxes: string, dueOffsets: number[], lapses: number[]];
  g?: [date: string, n: number];
  l?: string;
  e?: string;
  j?: string[];
  d?: AppState['kdone'];
  c?: Config;
  t?: PackedStats[];
  /** Notes on kanji (2.5.4). Versions that do not know this key ignore it. */
  n?: Record<string, string>;
}

const isOneChar = (key: string): boolean => [...key].length === 1;

export function pack(S: AppState, lite: boolean): Packed {
  const o: Packed = { v: 3, s: S.sets.map((s) => ({ ...s, kanji: s.kanji.join('') })) };
  const chars = Object.keys(S.srs).filter(isKanji);
  if (chars.length) {
    const firstDue = Math.min(...chars.map((c) => S.srs[c]![1]));
    o.r = [
      chars.join(''),
      firstDue,
      chars.map((c) => S.srs[c]![0]).join(''),
      chars.map((c) => S.srs[c]![1] - firstDue),
      chars.map((c) => S.srs[c]![2]),
    ];
  }
  if (S.streak) o.g = [S.streak.d, S.streak.n];
  if (S.last) o.l = S.last;
  if (!lite) {
    const seen = Object.keys(S.seen);
    if (seen.length) o.e = seen.join('');
  }
  const done = Object.keys(S.jdone).filter((k) => S.jdone[k]);
  if (done.length) o.j = done;
  if (Object.keys(S.kdone).length) o.d = S.kdone;
  if (!lite) {
    o.c = S.cfg;
    o.t = Object.entries(S.stats).map(([id, stats]): PackedStats => {
      const { k = {}, ...rest } = stats;
      const keys = Object.keys(k);
      const columns = [keys.map((c) => k[c]![0]), keys.map((c) => k[c]![1]), keys.map((c) => k[c]![2])] as const;
      return keys.every(isOneChar) ? [id, rest, keys.join(''), ...columns] : [id, rest, '', ...columns, keys];
    });
    if (S.notes && Object.keys(S.notes).length) o.n = S.notes;
  }
  return o;
}

/** The text code. Compressed where the browser can; the first digit after KK3 says which. */
export async function makeCode(S: AppState, lite = false): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(pack(S, lite)));
  let bytes: Uint8Array = json;
  let flag = '0';
  if (typeof CompressionStream !== 'undefined') {
    try {
      bytes = await pipe(json, new CompressionStream('deflate-raw'));
      flag = '1';
    } catch {
      bytes = json;
    }
  }
  return `KK3${flag}.${b64u.enc(bytes)}`;
}

/** The code for a QR: everything if it fits, else the lite form, else nothing. */
export async function makeQrCode(S: AppState): Promise<{ code: string; lite: boolean } | null> {
  const full = await makeCode(S, false);
  if (full.length <= QR_MAX) return { code: full, lite: false };
  const lite = await makeCode(S, true);
  return lite.length <= QR_MAX ? { code: lite, lite: true } : null;
}

// --- reading

/** Kana keys that 1.x joined into one string, split back with the kana table (longest match first). */
function splitKanaKeys(joined: string, count: number): string[] | null {
  const out: string[] = [];
  let i = 0;
  const longest = 6;
  while (i < joined.length) {
    let found = '';
    for (let n = Math.min(longest, joined.length - i); n > 0; n--) {
      const part = joined.slice(i, i + n);
      if (KANA.has(part)) {
        found = part;
        break;
      }
    }
    if (!found) return null;
    out.push(found);
    i += found.length;
  }
  return out.length === count ? out : null;
}

function unpack(o: Record<string, unknown>): Record<string, unknown> {
  const sets = (Array.isArray(o.s) ? o.s : []).map((s: unknown) =>
    s && typeof s === 'object' ? { ...s, kanji: [...String((s as { kanji?: unknown }).kanji ?? '')] } : s,
  );
  const srs: Record<string, unknown> = dict();
  if (Array.isArray(o.r)) {
    const [chars, firstDue, boxes, offsets, lapses] = o.r as [string, number, string, number[], number[]];
    [...String(chars)].forEach((c, i) => {
      srs[c] = [Number(String(boxes)[i]), firstDue + (offsets?.[i] ?? 0), lapses?.[i] ?? 0];
    });
  }
  const jdone: Record<string, 1> = dict();
  for (const id of Array.isArray(o.j) ? o.j : []) if (typeof id === 'string') jdone[id] = 1;
  const stats: Record<string, unknown> = dict();
  for (const row of Array.isArray(o.t) ? o.t : []) {
    if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
    const [id, rest, joined, attempts, fails, streaks, list] = row as PackedStats;
    const size = Array.isArray(attempts) ? attempts.length : 0;
    const perChar = [...String(joined ?? '')];
    const keys =
      Array.isArray(list) && list.every((x) => typeof x === 'string')
        ? list
        : perChar.length === size
          ? perChar
          : (splitKanaKeys(String(joined), size) ?? perChar);
    const k: Record<string, unknown> = dict();
    keys.forEach((c, i) => {
      k[c] = [attempts?.[i], fails?.[i], streaks?.[i]];
    });
    stats[id] = { ...(rest && typeof rest === 'object' ? rest : {}), k };
  }
  const seen: Record<string, 1> = dict();
  for (const c of typeof o.e === 'string' ? o.e : '') seen[c] = 1;
  const g = Array.isArray(o.g) ? o.g : null;
  return {
    sets,
    srs,
    stats,
    jdone,
    seen,
    kdone: o.d ?? {},
    cfg: o.c,
    streak: g ? { d: g[0], n: g[1] } : null,
    last: o.l,
    notes: o.n,
  };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const count = (x: unknown): number | undefined =>
  typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : undefined;
const RESERVED_IDS = new Set(['review', 'lookup', 'kanamix', '__proto__', 'constructor', 'prototype']);

function cleanSet(x: unknown): StoredSet | undefined {
  if (!isObj(x) || typeof x.id !== 'string' || !x.id) return undefined;
  if (RESERVED_IDS.has(x.id) || JLPT_SETS.has(x.id) || KANA_SETS.has(x.id)) return undefined;
  const name = typeof x.name === 'string' && x.name.trim() ? x.name.trim() : 'Untitled set';
  const kanji = Array.isArray(x.kanji)
    ? [...new Set(x.kanji.filter((c): c is string => typeof c === 'string' && isKanji(c)))]
    : [];
  return { id: x.id, name, kanji };
}

function cleanItemStat(x: unknown): ItemStat | undefined {
  if (!Array.isArray(x)) return undefined;
  const attempts = count(x[0]);
  const fails = count(x[1]);
  if (attempts === undefined || fails === undefined) return undefined;
  return [attempts, fails, count(x[2]) ?? 0];
}

function cleanStats(x: unknown): SetStats | undefined {
  if (!isObj(x)) return undefined;
  const sessions = count(x.sessions);
  const attempts = count(x.attempts);
  const fails = count(x.fails);
  const time = count(x.time);
  if (sessions === undefined || attempts === undefined || fails === undefined || time === undefined) return undefined;
  return { sessions, attempts, fails, time, k: dict(x.k, cleanItemStat) };
}

function cleanSrs(x: unknown, c: string): SrsEntry | undefined {
  if (!isKanji(c) || !Array.isArray(x)) return undefined;
  const [box, due, lapses] = x;
  if (!Number.isInteger(box) || box < 0 || box > 5 || !Number.isInteger(due)) return undefined;
  return [box, due, count(lapses) ?? 0];
}

/** Only settings the app knows, each with a valid value. Anything else in a backup is left out. */
function cleanConfig(x: unknown): Partial<Config> | null {
  if (!isObj(x)) return null;
  const out: Partial<Config> = {};
  const flags = [
    'tpl',
    'hint',
    'shuffle',
    'missed',
    'autoHint',
    'autoNext',
    'repeatPerfect',
    'haptics',
    'supporter',
  ] as const;
  for (const k of flags) if (typeof x[k] === 'boolean') out[k] = x[k];
  if (x.theme === 'auto' || x.theme === 'light' || x.theme === 'dark') out.theme = x.theme;
  if (typeof x.op === 'number' && x.op >= 0.05 && x.op <= 0.8) out.op = x.op;
  if (TOLERANCES.includes(x.tol as (typeof TOLERANCES)[number])) out.tol = x.tol as number;
  if (x.mode === 'trace' || x.mode === 'recall') out.mode = x.mode;
  if (x.kdir === 'mix' || x.kdir === 'k2r' || x.kdir === 'r2k') out.kdir = x.kdir;
  if (x.dtab === 'words' || x.dtab === 'kanji') out.dtab = x.dtab;
  if (x.kscript === 'h' || x.kscript === 'k') out.kscript = x.kscript;
  if (x.pickTab === 'mine' || x.pickTab === 'jlpt') out.pickTab = x.pickTab;
  if (typeof x.fs === 'number' && Number.isInteger(x.fs) && x.fs >= -1 && x.fs <= 3) out.fs = x.fs;
  if (GOALS.includes(x.goal as (typeof GOALS)[number])) out.goal = x.goal as number;
  return out;
}

/** Checks a parsed backup and rebuilds it from known-good parts. Throws BackupError if it is not one. */
export function cleanBackup(raw: unknown): Backup {
  if (!isObj(raw) || !Array.isArray(raw.sets)) throw new BackupError();
  const streak =
    isObj(raw.streak) &&
    typeof raw.streak.d === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(raw.streak.d) &&
    Number.isInteger(raw.streak.n) &&
    (raw.streak.n as number) > 0
      ? { d: raw.streak.d, n: raw.streak.n as number }
      : null;
  const backup: Backup = {
    sets: raw.sets.map(cleanSet).filter((s): s is StoredSet => s !== undefined),
    stats: dict(raw.stats, cleanStats),
    srs: dict(raw.srs, cleanSrs),
    seen: dict(raw.seen, (v, c) => (isKanji(c) && v ? (count(v) ?? 1) : undefined)),
    jdone: dict(raw.jdone, (v, id) => (v && JLPT_SETS.has(id) ? (1 as const) : undefined)),
    kdone: dict(raw.kdone, (v, id) => {
      if (!isObj(v) || !KANA_SETS.has(id)) return undefined;
      const done: { w?: 1; q?: 1 } = {};
      if (v.w) done.w = 1;
      if (v.q) done.q = 1;
      return done;
    }),
    cfg: cleanConfig(raw.cfg),
    streak,
    last: typeof raw.last === 'string' ? raw.last : null,
  };
  const shist = normalizeHistory(raw.shist);
  if (shist.length) backup.shist = shist;
  const notes = dict(raw.notes, cleanNote);
  if (Object.keys(notes).length) backup.notes = notes;
  return backup;
}

/** Reads a backup file's text. */
export function parseFile(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError();
  }
  if (!isObj(raw) || raw.app !== 'kakitori') throw new BackupError();
  return cleanBackup(raw);
}

export const CODE_PATTERN = /^KK([23])([01])\.([A-Za-z0-9_-]+)$/;
/** What a scanned QR code must start with to be worth reading. */
export const CODE_PREFIX = /^KK[23][01]\./;

/** Reads a text code (whitespace anywhere is ignored). */
export async function readCode(code: string): Promise<Backup> {
  const m = code.trim().replace(/\s+/g, '').match(CODE_PATTERN);
  if (!m) throw new BackupError();
  try {
    let bytes = b64u.dec(m[3]!);
    if (m[2] === '1') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    let data: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!isObj(data)) throw new BackupError();
    if (m[1] === '3') {
      if (data.v !== 3) throw new BackupError();
      data = unpack(data);
    } else if (data.app !== 'kakitori') throw new BackupError();
    return cleanBackup(data);
  } catch {
    throw new BackupError();
  }
}

/** Reads whatever was pasted: a backup file's text or a code. */
export const readPasted = (text: string): Promise<Backup> | Backup =>
  text.trim().startsWith('{') ? parseFile(text) : readCode(text);

// --- merging

export interface BackupInfo {
  sets: number;
  /** Items with results, summed over sets. */
  kanji: number;
  srs: number;
  streak: number;
}

export const backupInfo = (b: Backup): BackupInfo => ({
  sets: b.sets.length,
  kanji: Object.values(b.stats).reduce((n, s) => n + Object.keys(s.k).length, 0),
  srs: Object.keys(b.srs).length,
  streak: b.streak?.n ?? 0,
});

/**
 * Merges a backup into the state. Sets and results that are also in the backup are replaced by it;
 * everything else on this device is kept. Returns the number of sets imported.
 */
export function applyBackup(S: AppState, b: Backup, setExists: (id: string) => boolean): number {
  let n = 0;
  for (const set of b.sets) {
    const i = S.sets.findIndex((x) => x.id === set.id);
    if (i < 0) S.sets.push(set);
    else S.sets[i] = set;
    n++;
  }
  Object.assign(S.stats, b.stats);
  Object.assign(S.srs, b.srs);
  Object.assign(S.seen, b.seen);
  Object.assign(S.jdone, b.jdone);
  for (const [id, done] of Object.entries(b.kdone)) S.kdone[id] = { ...S.kdone[id], ...done };
  if (b.cfg) Object.assign(S.cfg, b.cfg);
  if (b.streak && (!S.streak || b.streak.d >= String(S.streak.d))) S.streak = b.streak;
  if (b.last && setExists(b.last)) S.last = b.last;
  if (b.notes) S.notes = { ...S.notes, ...b.notes };
  if (b.shist?.length) {
    const byId = new Map<string, SentenceTestRecord>();
    for (const record of [...b.shist, ...(S.shist ?? [])]) {
      const prev = byId.get(record.id);
      if (!prev || record.t >= prev.t) byId.set(record.id, record);
    }
    const merged = [...byId.values()].sort((a, c) => c.t - a.t);
    S.shist = merged.slice(0, HISTORY_LIMIT);
  }
  return n;
}
