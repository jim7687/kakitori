// Spaced repetition for kanji: six boxes, with the next review 1, 2, 4, 8, 16 or 32 days away.
import type { Session, SrsEntry } from '../core/types';

export const SRS_INTERVALS = [1, 2, 4, 8, 16, 32] as const;
/** How many due kanji one review session takes. */
export const REVIEW_SIZE = 12;

type Srs = Record<string, SrsEntry>;

/**
 * Applies the results of a finished session.
 *
 * - any mistake: two boxes down (not below 0), a lapse if the kanji was already known, due tomorrow
 * - first time, no mistake: box 0, due tomorrow
 * - known, due, no mistake: one box up, due after that box's interval
 * - known, not yet due, no mistake: unchanged
 */
/**
 * Moves each kanji's review schedule after a session. Only writing from memory (`fromMemory`) moves a kanji
 * that is already scheduled: tracing it or picking it in the quiz says little about recalling it, so those only
 * start the schedule of a kanji met for the first time.
 */
export function srsUpdate(
  srs: Srs,
  per: Session['per'],
  today: number,
  isKanji: (c: string) => boolean,
  fromMemory = true,
): void {
  for (const [c, result] of Object.entries(per)) {
    if (!isKanji(c)) continue;
    if (!fromMemory && srs[c]) continue;
    const entry = (srs[c] ??= [-1, today, 0]);
    const was = entry[0];
    if (result[1] > 0) {
      entry[0] = Math.max(0, was - 2);
      if (was >= 0) entry[2]++;
      entry[1] = today + 1;
    } else if (was < 0) {
      entry[0] = 0;
      entry[1] = today + SRS_INTERVALS[0];
    } else if (entry[1] <= today) {
      entry[0] = Math.min(5, was + 1);
      entry[1] = today + SRS_INTERVALS[entry[0]]!;
    }
  }
}

/** Kanji due today or earlier: lowest box first, then longest overdue. */
export function srsDue(srs: Srs, today: number, isKanji: (c: string) => boolean): string[] {
  return Object.entries(srs)
    .filter(([c, e]) => isKanji(c) && e[1] <= today)
    .sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1])
    .map(([c]) => c);
}

export interface ReviewSummary {
  /** Kanji that are in the schedule at all. */
  known: number;
  due: number;
  /** Due kanji that were missed in two or more sessions. */
  weak: number;
}

/** When the next kanji come due after today, and how many: null when none are scheduled. */
export function nextReview(
  srs: Srs,
  today: number,
  isKanji: (c: string) => boolean,
): { inDays: number; count: number } | null {
  let day = Number.POSITIVE_INFINITY;
  let count = 0;
  for (const [c, e] of Object.entries(srs)) {
    if (!isKanji(c) || e[1] <= today) continue;
    if (e[1] < day) {
      day = e[1];
      count = 1;
    } else if (e[1] === day) count++;
  }
  return count ? { inDays: day - today, count } : null;
}

export function reviewSummary(srs: Srs, today: number, isKanji: (c: string) => boolean): ReviewSummary {
  let known = 0;
  let due = 0;
  let weak = 0;
  for (const [c, e] of Object.entries(srs)) {
    if (!isKanji(c)) continue;
    known++;
    if (e[1] <= today) {
      due++;
      if (e[2] >= 2) weak++;
    }
  }
  return { known, due, weak };
}
