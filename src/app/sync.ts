// Keeping progress in step with the copy in the user's Google Drive, when they have chosen to sign in.
//
// Sync runs on its own: at start-up, a little while after something was saved, when the connection comes
// back, and when the app goes to the background. It waits while a session is on screen. Each run reads the
// file in Drive, merges it with this device (src/domain/sync.ts), puts the result here, and writes it back.
// When the hour-long access token has run out, sync pauses until the user taps Reconnect; nothing done in
// the meantime is lost, it is merged at the next run.
import {
  AuthNeeded,
  accountEmail,
  currentToken,
  driveAvailable,
  findFile,
  Offline,
  preloadSignIn,
  readFile,
  signIn,
  signOut,
  writeFile,
} from '../core/gdrive';
import { onSave, repairAndSave, S } from '../core/store';
import { restoreGeneratedSets } from '../data/sets';
import { applySyncData, canonical, mergeSync, readSyncFile, type SyncData, syncData, syncFile } from '../domain/sync';
import { refresh } from './router';
import { applyTheme } from './theme';

const META_KEY = 'kk2.sync';
/** After a save, wait this long for more before syncing, so a session's saves go up together. */
const AFTER_SAVE = 15_000;
/** Coming back to the app after this long syncs again. */
const ON_RETURN = 60_000;

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'reconnect' | 'offline' | 'error';

interface Meta {
  /** The Google account, to show and to skip the account chooser on reconnect. */
  email?: string;
  fileId?: string | null;
  /** The synced data as it was after the last sync: the base of the next merge. */
  base?: SyncData;
  /** Time of the last successful sync. */
  at?: number;
}

function readMeta(): Meta | null {
  try {
    const raw = JSON.parse(localStorage.getItem(META_KEY) ?? 'null') as unknown;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Meta) : null;
  } catch {
    return null;
  }
}

function writeMeta(meta: Meta | null): void {
  try {
    if (meta) localStorage.setItem(META_KEY, JSON.stringify(meta));
    else localStorage.removeItem(META_KEY);
  } catch {
    // Without storage, sync works until the page is closed.
  }
}

let status: SyncStatus = 'off';
let timer = 0;
let running: Promise<void> | null = null;
let again = false;
/** True while merged data is being saved, so that save does not schedule another sync. */
let applying = false;
const listeners = new Set<() => void>();

export const syncStatus = (): SyncStatus => status;
export const syncAccount = (): string | null => readMeta()?.email ?? null;
export const lastSynced = (): number | null => readMeta()?.at ?? null;
export const syncOffered = driveAvailable;

/** Calls `listener` when the status changes. Returns a function that stops it. */
export function onSyncChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setStatus(next: SyncStatus): void {
  status = next;
  for (const listener of listeners) listener();
}

const sameData = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);
const sessionOnScreen = (): boolean => document.documentElement.dataset.mode === 'focus';

function schedule(delay: number): void {
  if (!readMeta()) return;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void syncNow(), delay);
}

async function run(): Promise<void> {
  const meta = readMeta();
  if (!meta) return setStatus('off');
  if (sessionOnScreen()) return schedule(10_000);
  if (!currentToken()) return setStatus('reconnect');
  if (!navigator.onLine) return setStatus('offline');
  setStatus('syncing');
  try {
    let fileId = meta.fileId ?? (await findFile());
    let remote = null;
    let raw = fileId ? await readFile(fileId) : undefined;
    // The file was deleted: another device may already have made a new one, so look before making one.
    if (fileId && raw === undefined) {
      fileId = await findFile();
      raw = fileId ? await readFile(fileId) : undefined;
    }
    if (fileId) {
      if (raw === undefined) fileId = null;
      else {
        remote = readSyncFile(raw);
        // A file this version cannot read (a newer format, or damaged) is never overwritten.
        if (!remote) return setStatus('error');
      }
    }
    // From here to the write of the state nothing waits, so no save can slip in between.
    if (sessionOnScreen()) {
      setStatus('synced');
      return schedule(10_000);
    }
    // Signed out, or progress reset (perhaps in another tab), while Drive was being read: stop before anything
    // is applied or written, so a reset can never empty the copy in Drive.
    if (!readMeta()) return setStatus('off');
    const local = syncData(S);
    const merged = remote ? mergeSync(meta.base ?? null, local, remote.data) : local;
    if (!sameData(merged, local)) {
      applySyncData(S, merged);
      applying = true;
      try {
        repairAndSave();
      } finally {
        applying = false;
      }
      restoreGeneratedSets();
      applyTheme();
      refresh();
    }
    const data = syncData(S);
    // This device now holds everything in the Drive copy, so that copy is a safe base even if the write below
    // fails or the page is closed: the next run cannot count the other device's practice twice.
    if (remote) writeMeta({ ...meta, fileId, base: remote.data });
    if (!remote || !sameData(remote.data, data)) fileId = await writeFile(fileId, syncFile(data));
    // The user may have signed out while this ran.
    if (!readMeta()) return setStatus('off');
    writeMeta({ ...meta, fileId, base: data, at: Date.now() });
    setStatus('synced');
  } catch (error) {
    if (error instanceof AuthNeeded) setStatus('reconnect');
    else if (error instanceof Offline) setStatus('offline');
    else {
      console.error(error);
      setStatus('error');
    }
  }
}

/** Syncs now. Calls made during a run are folded into one more run after it. */
export function syncNow(): Promise<void> {
  window.clearTimeout(timer);
  timer = 0;
  if (running) {
    again = true;
    return running;
  }
  running = run().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return running;
}

/** Starts sync for a device that has it switched on. Called once at start-up. */
export function startSync(): void {
  if (!driveAvailable()) return;
  onSave(() => {
    if (!applying) schedule(AFTER_SAVE);
  });
  addEventListener('online', () => schedule(0));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (timer) void syncNow();
    } else if (Date.now() - (lastSynced() ?? 0) > ON_RETURN) schedule(0);
  });
  if (readMeta()) {
    // Load Google's script now if the user will need to reconnect, so the tap opens its window at once.
    if (!currentToken()) preloadSignIn();
    schedule(0);
  }
}

/** Signs in (from a tap) and syncs. Also used to reconnect after the token ran out. */
export async function connect(): Promise<void> {
  const before = readMeta();
  await signIn(before?.email);
  const email = (await accountEmail().catch(() => null)) ?? before?.email;
  // A different account than before starts over: its file has no common base with this device.
  const meta: Meta = before && before.email === email ? before : { ...(email ? { email } : {}) };
  writeMeta(meta);
  await syncNow();
}

/** Stops syncing on this device. Progress here and the copy in Drive both stay. */
export async function disconnect(): Promise<void> {
  window.clearTimeout(timer);
  writeMeta(null);
  await signOut();
  setStatus('off');
}

export { loadSignIn, signInReady } from '../core/gdrive';
