// Day arithmetic. Every function takes the current time so that tests can pin it.

/** Whole local days since 1970-01-01; the unit of the review schedule. */
export function dayNumber(now: Date = new Date()): number {
  return Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
}

/** Local date as YYYY-MM-DD, optionally shifted by whole days; the unit of the streak. */
export function dateKey(offsetDays = 0, now: Date = new Date()): string {
  const d = new Date(now.getTime());
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The key of the "today" counters, e.g. "Thu Dec 03 2026". */
export const dayString = (now: Date = new Date()): string => now.toDateString();

/** "3m 07s" */
export function formatDuration(ms: number): string {
  const t = Math.round(ms / 1000);
  return `${Math.floor(t / 60)}m ${String(t % 60).padStart(2, '0')}s`;
}
