// Starting, resuming and leaving study sessions: the glue between screens and the session rules.
import { S, save } from '../core/store';
import { dayNumber } from '../core/time';
import type { SessionKind, StudySet } from '../core/types';
import { isKana } from '../data/kana';
import { isKanji } from '../data/kanji';
import { findSet, LOOKUP_ID, REVIEW_ID, setLookupSet, setReviewSet } from '../data/sets';
import { type Env, type Summary, startSession } from '../domain/session';
import { REVIEW_SIZE, srsDue } from '../domain/srs';
import { backTo, go } from './router';

export const env = (): Env => ({
  now: Date.now(),
  rng: Math.random,
  isItem: (item) => isKanji(item) || isKana(item),
  isKanji,
  save,
});

/**
 * Starts a new session on a set and opens it. False when the set has nothing to study.
 * `replace` puts it in place of the current screen (from the summary of the session before).
 */
export function beginSession(set: StudySet, kind: SessionKind, replace = false): boolean {
  const started = startSession(S, set, kind, false, env());
  if (!started.ok) return false;
  go('/practice', { replace });
  return true;
}

/** Up to twelve kanji that are due, written from memory. */
export function beginReview(): boolean {
  const due = srsDue(S.srs, dayNumber(), isKanji).slice(0, REVIEW_SIZE);
  if (!due.length) return false;
  return beginSession(setReviewSet(due), 'study');
}

/** One kanji, practised from its dictionary page. */
export const beginLookup = (c: string): boolean => beginSession(setLookupSet(c), 'study');

export function discardSession(): void {
  S.session = null;
  save();
}

/** The screen a session belongs to: where Close and "Back to set" lead. */
export function sessionHome(session: { id: string; kind: SessionKind; queue: string[] }): string {
  if (session.id === REVIEW_ID) return '/';
  if (session.id === LOOKUP_ID) return `/k/${encodeURIComponent(session.queue[0] ?? '')}`;
  const set = findSet(session.id);
  if (!set) return '/';
  if (set.kana) return `/kana/${set.id}${session.kind === 'quiz' ? '/quiz' : ''}`;
  return `/set/${encodeURIComponent(set.id)}/${session.kind === 'quiz' ? 'quiz' : 'write'}`;
}

/** Address of a set's own screen. */
export function setPath(set: StudySet, tab?: 'learn' | 'write' | 'quiz' | 'edit'): string {
  if (set.kana) return `/kana/${set.id}${tab === 'quiz' ? '/quiz' : ''}`;
  return `/set/${encodeURIComponent(set.id)}${tab ? `/${tab}` : ''}`;
}

/** Back to a set's own screen, on the given tab, without adding to the history. */
export function backToSet(set: StudySet, tab?: 'learn' | 'write' | 'quiz'): void {
  const base = setPath(set);
  backTo(setPath(set, tab), (p) => p === base || /^\/(learn|write|quiz)$/.test(p.slice(base.length)));
}

// --- the result of the session that has just finished, for the "done" screen

let lastSummary: Summary | null = null;
export const setSummary = (summary: Summary | null): void => {
  lastSummary = summary;
};
export const summary = (): Summary | null => lastSummary;
