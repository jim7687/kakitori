// When to suggest saving a backup file: only when there is practice worth keeping that exists nowhere else.
import type { AppState } from '../core/types';

const DAY = 86_400_000;
/** This many finished sessions without a copy are worth a reminder. */
export const REMIND_SESSIONS = 10;
/** After a backup, or a sync, this long passes before the next reminder. */
export const REMIND_AFTER = 14 * DAY;
/** "Not now" keeps the reminder away for this long. */
export const REMIND_LATER = 14 * DAY;

/** Finished sessions over all sets, writing and quiz. */
export const sessionsDone = (stats: AppState['stats']): number =>
  Object.values(stats).reduce((sum, set) => sum + (set?.sessions || 0), 0);

export interface CopyFacts {
  now: number;
  /** Sessions finished so far. */
  sessions: number;
  /** The last backup file saved on this device: when, and how many sessions were done by then. */
  backup: { at: number; sessions: number } | null;
  /** When this device last synced with Google Drive. */
  synced: number | null;
  /** "Not now" was tapped: no reminder before this. */
  later: number;
}

export function backupDue({ now, sessions, backup, synced, later }: CopyFacts): boolean {
  if (now < later) return false;
  if (synced !== null && now - synced < REMIND_AFTER) return false;
  if (!backup) return sessions >= REMIND_SESSIONS;
  return now - backup.at >= REMIND_AFTER && sessions - backup.sessions >= REMIND_SESSIONS;
}
