// Syncing progress between devices through a file the user keeps in their own Google Drive.
//
// The file holds the synced part of the state (`syncData`). Each device also keeps the data as it was after
// its last sync, the base. Merging is three-way: for every set, result and setting, a side that did not
// change it since the base takes the other side's value; when both changed it, the rule for that field
// decides, and counters add up what each device did since the base. Nothing practised on either device is
// lost, and a deletion on one device holds when the other did not touch the same thing.
//
// Without a base (the first sync of a device), nothing is known to be deleted, and counters take the larger
// of the two values instead of the sum, so data already shared by a backup is not counted twice.
import type {
  AppState,
  Config,
  Daily,
  ItemStat,
  SentenceTestRecord,
  SetStats,
  SrsEntry,
  StoredSet,
} from '../core/types';
import { HISTORY_LIMIT } from './sentence';

/** Fields of the state that stay on the device: what is on screen right now, and the support note. */
export const LOCAL_FIELDS = ['session', 'stest', 'sup', 'last'] as const;
/** Settings that belong to the device rather than the learner, or only remember the last tab. */
export const DEVICE_CONFIG = ['fs', 'haptics', 'dtab', 'kscript', 'pickTab'] as const;

type Dict<T> = Record<string, T>;
/** The synced part of the state. Fields this version does not know are carried along. */
export type SyncData = Dict<unknown> & {
  sets?: StoredSet[];
  stats?: Dict<SetStats>;
  srs?: Dict<SrsEntry>;
  seen?: Dict<number>;
  jdone?: Dict<1>;
  kdone?: Dict<{ w?: 1; q?: 1 }>;
  shist?: SentenceTestRecord[];
  streak?: { d: string; n: number };
  daily?: Daily;
  cfg?: Partial<Config>;
  notes?: Dict<string>;
};

/** What is stored in Drive. */
export interface SyncFile {
  kakitori: 'sync';
  v: 1;
  /** When it was written, in ms. */
  t: number;
  data: SyncData;
}

const isObj = (x: unknown): x is Dict<unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** JSON with object keys sorted: the same data compares equal whatever order its keys were added in. */
export const canonical = (x: unknown): string =>
  JSON.stringify(x, (_key, v: unknown) =>
    isObj(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
const same = (a: unknown, b: unknown): boolean => a === b || canonical(a) === canonical(b);
const clone = <T>(x: T): T => (x === undefined ? x : (JSON.parse(JSON.stringify(x)) as T));
const n = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

/** The part of the state that is synced, as a copy. */
export function syncData(state: AppState): SyncData {
  const data = clone(state) as unknown as Dict<unknown>;
  for (const key of LOCAL_FIELDS) delete data[key];
  if (isObj(data.cfg)) for (const key of DEVICE_CONFIG) delete data.cfg[key];
  return data as SyncData;
}

/** Reads a file from Drive; null when it is not a Kakitori sync file. */
export function readSyncFile(raw: unknown): SyncFile | null {
  if (!isObj(raw) || raw.kakitori !== 'sync' || raw.v !== 1 || !isObj(raw.data)) return null;
  return { kakitori: 'sync', v: 1, t: n(raw.t), data: raw.data as SyncData };
}

export const syncFile = (data: SyncData, now: number = Date.now()): SyncFile => ({
  kakitori: 'sync',
  v: 1,
  t: now,
  data,
});

/**
 * Merges two versions of a keyed collection. `both` decides a key that changed on both sides since the base
 * (or, without a base, a key that differs). A key removed on one side and changed on the other is kept.
 */
function threeWay<T>(
  base: Dict<T> | undefined,
  local: Dict<T> | undefined,
  remote: Dict<T> | undefined,
  both: (b: T | undefined, l: T, r: T) => T,
): Dict<T> {
  const out = Object.create(null) as Dict<T>;
  const l = isObj(local) ? local : {};
  const r = isObj(remote) ? remote : {};
  const b = isObj(base) ? base : undefined;
  for (const key of new Set([...Object.keys(l), ...Object.keys(r)])) {
    const lv = l[key];
    const rv = r[key];
    const bv = b?.[key];
    let value: T | undefined;
    if (same(lv, rv)) value = lv;
    else if (b && same(lv, bv)) value = rv;
    else if (b && same(rv, bv)) value = lv;
    else if (lv === undefined) value = rv;
    else if (rv === undefined) value = lv;
    else value = both(bv, lv, rv);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** A counter both devices added to: the remote value plus what this device did since the base. */
const add = (b: number | undefined, l: number, r: number): number =>
  b === undefined ? Math.max(l, r) : Math.max(0, r + l - b);

function mergeItem(b: ItemStat | undefined, l: ItemStat, r: ItemStat): ItemStat {
  // "Correct in a row" belongs to the side that practised the item more since the base.
  const lNew = n(l[0]) - n(b?.[0]);
  const rNew = n(r[0]) - n(b?.[0]);
  return [add(b && n(b[0]), n(l[0]), n(r[0])), add(b && n(b[1]), n(l[1]), n(r[1])), n((rNew > lNew ? r : l)[2])];
}

function mergeStats(b: SetStats | undefined, l: SetStats, r: SetStats): SetStats {
  return {
    ...r,
    ...l,
    sessions: add(b?.sessions, n(l.sessions), n(r.sessions)),
    attempts: add(b?.attempts, n(l.attempts), n(r.attempts)),
    fails: add(b?.fails, n(l.fails), n(r.fails)),
    time: add(b?.time, n(l.time), n(r.time)),
    k: threeWay(b?.k, l.k, r.k, mergeItem),
  };
}

/** Both devices reviewed the kanji: the later schedule is the more recent review. */
// A kanji forgotten on one device stays forgotten: the side with more lapses wins, then the later schedule.
const mergeSrs = (_b: SrsEntry | undefined, l: SrsEntry, r: SrsEntry): SrsEntry =>
  n(r[2]) !== n(l[2]) ? (n(r[2]) > n(l[2]) ? r : l) : r[1] > l[1] || (r[1] === l[1] && r[0] > l[0]) ? r : l;

/** The day a kanji was first met; 1 means "restored from a code" and gives way to a real day. */
const mergeSeen = (_b: number | undefined, l: number, r: number): number => (l <= 1 ? r : r <= 1 ? l : Math.min(l, r));

const mergeKdone = (_b: unknown, l: { w?: 1; q?: 1 }, r: { w?: 1; q?: 1 }): { w?: 1; q?: 1 } => ({ ...r, ...l });
const keepLocal = <T>(_b: T | undefined, l: T): T => l;

function byId<T extends { id: string }>(list: unknown): Dict<T> {
  const out = Object.create(null) as Dict<T>;
  if (Array.isArray(list))
    for (const x of list) if (isObj(x) && typeof x.id === 'string') out[x.id] = x as unknown as T;
  return out;
}

/** A set changed on both devices: this device's name and order, with kanji added or removed on either side. */
function mergeSet(b: StoredSet | undefined, l: StoredSet, r: StoredSet): StoredSet {
  const lk = Array.isArray(l.kanji) ? l.kanji : [];
  const rk = Array.isArray(r.kanji) ? r.kanji : [];
  const bk = b && Array.isArray(b.kanji) ? b.kanji : [];
  const removedThere = new Set(b ? bk.filter((c) => !rk.includes(c)) : []);
  const removedHere = new Set(b ? bk.filter((c) => !lk.includes(c)) : []);
  const kanji = [
    ...lk.filter((c) => !removedThere.has(c)),
    ...rk.filter((c) => !lk.includes(c) && !removedHere.has(c)),
  ];
  return { ...l, kanji: [...new Set(kanji)] };
}

/** User sets: in this device's order, then sets that came from the other device. */
function mergeSets(b: unknown, l: unknown, r: unknown): StoredSet[] {
  const merged = threeWay(
    b === undefined ? undefined : byId<StoredSet>(b),
    byId<StoredSet>(l),
    byId<StoredSet>(r),
    mergeSet,
  );
  const order = [...Object.keys(byId(l)), ...Object.keys(byId(r))];
  return [...new Set(order)].filter((id) => id in merged).map((id) => merged[id]!);
}

/** Finished sentence tests from both devices, newest first. */
function mergeHistory(l: unknown, r: unknown): SentenceTestRecord[] | undefined {
  const all = new Map<string, SentenceTestRecord>();
  for (const list of [r, l]) {
    if (!Array.isArray(list)) continue;
    for (const x of list as SentenceTestRecord[]) if (isObj(x) && typeof x.id === 'string') all.set(x.id, x);
  }
  const out = [...all.values()].sort((a, c) => n(c.t) - n(a.t)).slice(0, HISTORY_LIMIT);
  return out.length ? out : undefined;
}

function mergeStreak(l: SyncData['streak'], r: SyncData['streak']): SyncData['streak'] {
  if (!isObj(l)) return isObj(r) ? r : undefined;
  if (!isObj(r)) return l;
  // Two runs of days that overlap or touch are one streak: from the earlier start to the later end.
  const [late, early] = dayOf(l.d) >= dayOf(r.d) ? [l, r] : [r, l];
  const end = dayOf(late.d);
  const start = (s: typeof l): number => dayOf(s.d) - (Math.max(1, n(s.n)) - 1) * DAY;
  if (!end || !dayOf(early.d) || dayOf(early.d) < start(late) - DAY) return late;
  const from = Math.min(start(late), start(early));
  return { ...late, n: Math.round((end - from) / DAY) + 1 };
}

const DAY = 86_400_000;
const dayOf = (d: unknown): number => (typeof d === 'string' ? Date.parse(d) || 0 : 0);

function mergeDaily(b: Daily | undefined, l: Daily | undefined, r: Daily | undefined): Daily | undefined {
  if (!isObj(l)) return isObj(r) ? r : undefined;
  if (!isObj(r)) return l;
  if (l.d !== r.d) return dayOf(l.d) > dayOf(r.d) ? l : r;
  // A base from an earlier day means both devices counted today from zero; with no base at all, take the larger.
  const base = isObj(b) ? (b.d === l.d ? b : { d: l.d, trace: 0, recall: 0, quiz: 0 }) : undefined;
  return {
    ...r,
    ...l,
    trace: add(base?.trace, n(l.trace), n(r.trace)),
    recall: add(base?.recall, n(l.recall), n(r.recall)),
    quiz: add(base?.quiz, n(l.quiz), n(r.quiz)),
  };
}

const HANDLED = new Set([
  'v',
  'sets',
  'stats',
  'srs',
  'seen',
  'jdone',
  'kdone',
  'shist',
  'streak',
  'daily',
  'cfg',
  'notes',
]);

/** Merges this device's data with the data in Drive, given the data as it was after the last sync. */
export function mergeSync(base: SyncData | null, local: SyncData, remote: SyncData): SyncData {
  const b = base ?? undefined;
  const out: SyncData = { v: 1 } as SyncData;
  // Fields a later version added: decided like settings, this device's value winning a conflict.
  const rest = threeWay(
    b && Object.fromEntries(Object.entries(b).filter(([k]) => !HANDLED.has(k))),
    Object.fromEntries(Object.entries(local).filter(([k]) => !HANDLED.has(k))),
    Object.fromEntries(Object.entries(remote).filter(([k]) => !HANDLED.has(k))),
    keepLocal,
  );
  Object.assign(out, rest);
  out.sets = mergeSets(b?.sets, local.sets, remote.sets);
  out.stats = threeWay(b?.stats, local.stats, remote.stats, mergeStats);
  out.srs = threeWay(b?.srs, local.srs, remote.srs, mergeSrs);
  out.seen = threeWay(b?.seen, local.seen, remote.seen, mergeSeen);
  out.jdone = threeWay(b?.jdone, local.jdone, remote.jdone, keepLocal);
  out.kdone = threeWay(b?.kdone, local.kdone, remote.kdone, mergeKdone);
  // Without a base (a device that has just signed in) the settings already in Drive win: otherwise a new
  // device's defaults would replace the learner's settings on every device.
  out.cfg = threeWay(
    b?.cfg as Dict<unknown>,
    local.cfg as Dict<unknown>,
    remote.cfg as Dict<unknown>,
    b ? keepLocal : (_b, _l, r) => r,
  );
  // Notes kanji by kanji: one written on each device both stay; the same note changed on both keeps this one.
  const notes = threeWay(b?.notes, local.notes, remote.notes, keepLocal);
  if (Object.keys(notes).length) out.notes = notes;
  const history = mergeHistory(local.shist, remote.shist);
  if (history) out.shist = history;
  const streak = mergeStreak(local.streak, remote.streak);
  if (streak) out.streak = streak;
  const today = mergeDaily(b?.daily, local.daily, remote.daily);
  if (today) out.daily = today;
  return { ...out };
}

/**
 * Puts merged data into the live state, in place: the fields that stay on the device and the device's own
 * settings are kept. The caller repairs the result (repairState) before saving it.
 */
export function applySyncData(state: AppState, data: SyncData): void {
  const target = state as unknown as Dict<unknown>;
  const next = clone(data) as Dict<unknown>;
  const cfg = { ...(isObj(next.cfg) ? next.cfg : {}) } as Dict<unknown>;
  for (const key of DEVICE_CONFIG) {
    if (state.cfg[key] !== undefined) cfg[key] = state.cfg[key];
    else delete cfg[key];
  }
  next.cfg = cfg;
  const keep = new Set<string>(LOCAL_FIELDS);
  for (const key of Object.keys(target)) if (!keep.has(key) && !(key in next)) delete target[key];
  for (const [key, value] of Object.entries(next)) if (!keep.has(key)) target[key] = value;
}
