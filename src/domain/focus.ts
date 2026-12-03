// What someone is working on, read from their own progress. The dictionary opens with these kanji, and with
// words written with them, instead of with examples that are the same for everyone.
import type { AppState, StudySet } from '../core/types';
import { srsDue } from './srs';

/**
 * due: the review schedule says today. missed: written or answered wrongly, and not yet right three times
 * in a row since. ahead: in the set in hand, not practised yet. seen: looked at, not practised yet.
 */
export type FocusReason = 'due' | 'missed' | 'ahead' | 'seen';

export interface Focus {
  item: string;
  why: FocusReason;
}

/** Kanji with mistakes that have not been made good yet, the most mistakes first. */
function missed(stats: AppState['stats']): string[] {
  const fails = new Map<string, number>();
  for (const set of Object.values(stats)) {
    for (const [item, result] of Object.entries(set?.k ?? {})) {
      if (result[1] > 0 && (result[2] ?? 0) < 3) fails.set(item, (fails.get(item) ?? 0) + result[1]);
    }
  }
  return [...fails].sort((a, b) => b[1] - a[1]).map(([item]) => item);
}

/**
 * Up to `limit` kanji, the most pressing first. Each kind gets a share, so that a long list of reviews does
 * not hide the set that was started yesterday; what a kind does not use goes to the others.
 *
 * @param current the set that is being studied: the one of the open session, or the one opened last
 */
export function studyFocus(
  state: AppState,
  today: number,
  isKanji: (c: string) => boolean,
  current: StudySet | undefined,
  limit = 8,
): Focus[] {
  const out: Focus[] = [];
  const taken = new Set<string>();
  const take = (items: string[], why: FocusReason, share: number): void => {
    for (const item of items) {
      if (out.length >= limit || share <= 0) return;
      if (taken.has(item) || !isKanji(item)) continue;
      taken.add(item);
      out.push({ item, why });
      share--;
    }
  };
  const practised = (c: string): boolean => state.srs[c] !== undefined;
  const due = srsDue(state.srs, today, isKanji);
  const wrong = missed(state.stats);
  const ahead = current?.kanji.filter((c) => !practised(c)) ?? [];
  const seen = Object.entries(state.seen)
    .filter(([c]) => !practised(c))
    .sort((a, b) => b[1] - a[1])
    .map(([c]) => c);

  take(due, 'due', Math.ceil(limit / 2));
  take(wrong, 'missed', Math.ceil(limit / 4));
  take(ahead, 'ahead', Math.ceil(limit / 4));
  take(seen, 'seen', limit);
  take(due, 'due', limit);
  take(wrong, 'missed', limit);
  take(ahead, 'ahead', limit);
  return out;
}
