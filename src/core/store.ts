// Loading, repairing and saving the user's data.
//
// The storage key and schema are shared with Kakitori 1.x (see types.ts). Loading is tolerant: a field with
// the wrong shape is repaired or reset on its own, unknown fields are kept, and data that cannot be parsed
// at all is copied aside before the app starts empty, so a later save can never destroy the only copy.
import { normalizeHistory, normalizeRun } from '../domain/sentence';
import type { AppState, Config, Daily, ItemStat, Session, SetStats, SrsEntry, StoredSet, Streak } from './types';

export const STORAGE_KEY = 'kakitori';
const CORRUPT_PREFIX = 'kakitori.corrupt.';
/** Facts about this device (src/core/device.ts), apart from progress. */
const UI_KEY = 'kk2.ui';
/** The back stack kept for one tab (src/app/router.ts). */
const NAV_KEY = 'kk2.nav';
/** Google Drive sync: its state on this device (src/app/sync.ts) and the access token (src/core/gdrive.ts). */
export const SYNC_KEYS = ['kk2.sync', 'kk2.gtoken'] as const;

export const DEFAULT_CONFIG: Readonly<Config> = {
  theme: 'auto',
  op: 0.3,
  tpl: true,
  hint: true,
  tol: 17,
  mode: 'trace',
  shuffle: false,
  missed: false,
  autoHint: true,
  autoNext: true,
  repeatPerfect: false,
  kdir: 'mix',
};

export const TOLERANCES = [12, 17, 24] as const;

type Dict<T> = Record<string, T>;
const isObj = (x: unknown): x is Dict<unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const num = (x: unknown, fallback = 0): number => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** A dictionary without a prototype, so that keys such as "constructor" are just missing. */
export function dict<T>(source?: unknown, map?: (value: unknown, key: string) => T | undefined): Dict<T> {
  const out = Object.create(null) as Dict<T>;
  if (!isObj(source)) return out;
  for (const key of Object.keys(source)) {
    if (UNSAFE_KEYS.has(key)) continue;
    const value = map ? map(source[key], key) : (source[key] as T);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function repairSet(x: unknown): StoredSet | undefined {
  if (!isObj(x) || typeof x.id !== 'string' || !x.id) return undefined;
  const set = x as unknown as StoredSet;
  set.name = typeof x.name === 'string' && x.name ? x.name : 'Untitled set';
  set.kanji = Array.isArray(x.kanji) ? x.kanji.filter((c): c is string => typeof c === 'string' && c !== '') : [];
  return set;
}

function repairItemStat(x: unknown): ItemStat | undefined {
  if (!Array.isArray(x)) return undefined;
  return [num(x[0]), num(x[1]), num(x[2])];
}

function repairStats(x: unknown): SetStats | undefined {
  if (!isObj(x)) return undefined;
  const stats = x as unknown as SetStats;
  stats.sessions = num(x.sessions);
  stats.attempts = num(x.attempts);
  stats.fails = num(x.fails);
  stats.time = num(x.time);
  stats.k = dict(x.k, repairItemStat);
  return stats;
}

function repairSrs(x: unknown): SrsEntry | undefined {
  if (!Array.isArray(x) || typeof x[0] !== 'number' || typeof x[1] !== 'number') return undefined;
  return [Math.max(0, Math.min(5, Math.trunc(x[0]))), x[1], num(x[2])];
}

function repairSession(x: unknown): Session | null {
  if (!isObj(x)) return null;
  if (x.kind !== 'study' && x.kind !== 'quiz') return null;
  if (typeof x.id !== 'string' || !Array.isArray(x.queue)) return null;
  const queue = x.queue.filter((c): c is string => typeof c === 'string' && c !== '');
  const i = num(x.i, -1);
  if (!queue.length || i < 0 || i >= queue.length || !Number.isInteger(i)) return null;
  const session = x as unknown as Session;
  session.queue = queue;
  session.fails = num(x.fails);
  session.active = num(x.active);
  session.mode = x.mode === 'recall' ? 'recall' : 'trace';
  session.per = dict(x.per, (v) => {
    const s = repairItemStat(v);
    return s && ([s[0], s[1], s[2] ?? 0] as [number, number, number]);
  });
  if (x.kind === 'quiz') session.sid = `${x.id}|quiz`;
  else delete session.sid;
  if ('retries' in x) session.retries = num(x.retries);
  return session;
}

/** The longest a note on a kanji may be. */
export const NOTE_MAX = 500;
/** A note as stored: text on one character, trimmed, not empty, at most NOTE_MAX characters. */
export const cleanNote = (value: unknown, key: string): string | undefined => {
  if (typeof value !== 'string' || [...key].length !== 1) return undefined;
  const text = value.trim();
  return text ? [...text].slice(0, NOTE_MAX).join('') : undefined;
};

function repairConfig(x: unknown): Config {
  const cfg = { ...DEFAULT_CONFIG, ...(isObj(x) ? x : {}) } as Config;
  const bool = (k: 'tpl' | 'hint' | 'shuffle' | 'missed' | 'autoHint' | 'autoNext' | 'repeatPerfect') => {
    if (typeof cfg[k] !== 'boolean') cfg[k] = DEFAULT_CONFIG[k];
  };
  for (const k of ['tpl', 'hint', 'shuffle', 'missed', 'autoHint', 'autoNext', 'repeatPerfect'] as const) bool(k);
  if (cfg.theme !== 'light' && cfg.theme !== 'dark') cfg.theme = 'auto';
  cfg.op = Math.min(0.8, Math.max(0.05, num(cfg.op, DEFAULT_CONFIG.op)));
  if (!TOLERANCES.includes(cfg.tol as (typeof TOLERANCES)[number])) cfg.tol = DEFAULT_CONFIG.tol;
  if (cfg.mode !== 'recall') cfg.mode = 'trace';
  if (cfg.kdir !== 'k2r' && cfg.kdir !== 'r2k') cfg.kdir = 'mix';
  if (cfg.dtab !== undefined && cfg.dtab !== 'words' && cfg.dtab !== 'kanji') delete cfg.dtab;
  if (cfg.kscript !== undefined && cfg.kscript !== 'h' && cfg.kscript !== 'k') delete cfg.kscript;
  if (cfg.pickTab !== undefined && cfg.pickTab !== 'mine' && cfg.pickTab !== 'jlpt') delete cfg.pickTab;
  if (cfg.fs !== undefined) cfg.fs = Math.min(3, Math.max(-1, Math.round(num(cfg.fs))));
  if (cfg.haptics !== undefined && typeof cfg.haptics !== 'boolean') delete cfg.haptics;
  if (cfg.supporter !== undefined && typeof cfg.supporter !== 'boolean') delete cfg.supporter;
  if (cfg.goal !== undefined && ![10, 20, 30, 50].includes(cfg.goal)) delete cfg.goal;
  return cfg;
}

/** Turns whatever was stored into a state the app can run on. Never throws. */
export function repairState(raw: unknown): AppState {
  const state = (isObj(raw) ? raw : {}) as Dict<unknown> & Partial<AppState>;
  state.v = 1;
  state.sets = Array.isArray(state.sets)
    ? state.sets.map(repairSet).filter((s): s is StoredSet => s !== undefined)
    : [];
  state.stats = dict(state.stats, repairStats);
  state.srs = dict(state.srs, repairSrs);
  state.seen = dict(state.seen, (v) => (typeof v === 'number' ? v : v ? 1 : undefined));
  state.jdone = dict(state.jdone, (v) => (v ? (1 as const) : undefined));
  state.kdone = dict(state.kdone, (v) => {
    if (!isObj(v)) return undefined;
    const done: { w?: 1; q?: 1 } = {};
    if (v.w) done.w = 1;
    if (v.q) done.q = 1;
    return done;
  });
  state.session = repairSession(state.session);
  const sentenceRun = normalizeRun(state.stest);
  if (sentenceRun) state.stest = sentenceRun;
  else delete state.stest;
  const sentenceHistory = normalizeHistory(state.shist);
  if (sentenceHistory.length) state.shist = sentenceHistory;
  else delete state.shist;
  const notes = dict(state.notes, cleanNote);
  if (Object.keys(notes).length) state.notes = notes;
  else delete state.notes;
  state.cfg = repairConfig(state.cfg);

  const streak = state.streak as unknown;
  if (isObj(streak) && typeof streak.d === 'string' && typeof streak.n === 'number') {
    state.streak = streak as unknown as Streak;
  } else delete state.streak;

  const daily = state.daily as unknown;
  if (isObj(daily) && typeof daily.d === 'string') {
    state.daily = { ...daily, trace: num(daily.trace), recall: num(daily.recall), quiz: num(daily.quiz) } as Daily;
  } else delete state.daily;

  const sup = state.sup as unknown;
  if (isObj(sup) && typeof sup.n === 'number' && typeof sup.t === 'number') {
    state.sup = { n: Math.max(0, sup.n), t: Math.min(15, Math.max(1, sup.t)), ...(sup.w ? { w: 1 as const } : {}) };
  } else delete state.sup;

  if (typeof state.last !== 'string') delete state.last;
  return state as AppState;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key?(index: number): string | null;
  readonly length?: number;
}

export interface LoadResult {
  state: AppState;
  /** The browser refuses to store anything (private mode, blocked site data). */
  blocked: boolean;
  /** Storage key under which unreadable data was kept, if that happened. */
  recovered: string | null;
}

export function loadState(storage: StorageLike | null, now: number = Date.now()): LoadResult {
  let blocked = false;
  let recovered: string | null = null;
  let parsed: unknown = null;
  let raw: string | null = null;

  if (!storage) blocked = true;
  else {
    try {
      storage.setItem('_t', '1');
      storage.removeItem('_t');
    } catch {
      blocked = true;
    }
    try {
      raw = storage.getItem(STORAGE_KEY);
    } catch {
      blocked = true;
    }
  }

  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    if (!isObj(parsed)) {
      parsed = null;
      try {
        recovered = CORRUPT_PREFIX + now;
        storage!.setItem(recovered, raw);
      } catch {
        recovered = null;
      }
    }
  }
  return { state: repairState(parsed), blocked, recovered };
}

// --- the running app's state

/** The live state. Assigned once by initStore(); mutate it and call save(). */
export let S: AppState = repairState(null);
/** True when nothing can be stored: progress lasts only until the page is closed. */
export let blocked = false;
/** True when the last save failed because the device's storage is full (not because storage is refused). */
export let full = false;
/** Key of the copy that was kept if the stored data could not be read. */
export let recovered: string | null = null;

let backing: StorageLike | null = null;

function browserStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function initStore(storage: StorageLike | null = browserStorage()): AppState {
  backing = storage;
  const loaded = loadState(storage);
  S = loaded.state;
  blocked = loaded.blocked;
  recovered = loaded.recovered;
  return S;
}

const saveListeners = new Set<() => void>();

/** Calls `listener` after every save (sync uses it). Returns a function that stops it. */
export function onSave(listener: () => void): () => void {
  saveListeners.add(listener);
  return () => saveListeners.delete(listener);
}

const isQuotaError = (error: unknown): boolean =>
  error instanceof DOMException &&
  (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED' || error.code === 22);

export function save(): void {
  if (!backing) {
    blocked = true;
    return;
  }
  try {
    backing.setItem(STORAGE_KEY, JSON.stringify(S));
    if (full) blocked = full = false;
  } catch (error) {
    blocked = true;
    full = isQuotaError(error);
  }
  for (const listener of saveListeners) listener();
}

/** Repairs the live state in place after it was replaced wholesale (by a sync), and saves it. */
export function repairAndSave(): void {
  const repaired = repairState(S);
  if (repaired !== S) Object.assign(S, repaired);
  save();
}

/** Reads the stored state again, after another tab changed it. */
export function reloadState(): AppState {
  if (!backing) return S;
  const loaded = loadState(backing);
  if (!loaded.recovered) S = loaded.state;
  return S;
}

/**
 * Removes progress, device notes and any unreadable copy that was set aside. The next start then has nothing
 * stored, as on a first visit. Other keys in the browser are left alone.
 */
export function clearStoredData(local: StorageLike | null, session: StorageLike | null = null): void {
  if (local) {
    const keys: string[] = [];
    if (typeof local.key === 'function' && typeof local.length === 'number') {
      for (let i = 0; i < local.length; i++) {
        const key = local.key(i);
        if (key) keys.push(key);
      }
    }
    for (const key of keys) {
      if (key === STORAGE_KEY || key === UI_KEY || key.startsWith(CORRUPT_PREFIX)) local.removeItem(key);
    }
    local.removeItem(STORAGE_KEY);
    local.removeItem(UI_KEY);
    // Sync is switched off too, so that a reset on one device does not delete the copy in Google Drive.
    for (const key of SYNC_KEYS) local.removeItem(key);
  }
  try {
    session?.removeItem(NAV_KEY);
  } catch {
    // Session storage is a nicety; progress is already gone.
  }
}

/** The unreadable data that was set aside, for the user to download. */
export function recoveredData(): string | null {
  if (!backing || !recovered) return null;
  try {
    return backing.getItem(recovered);
  } catch {
    return null;
  }
}
