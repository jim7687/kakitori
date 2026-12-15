// Starting, resuming and leaving study sessions: the glue between screens and the session rules.

import { h } from '../core/dom';
import { S, save } from '../core/store';
import { dayNumber } from '../core/time';
import type { Script, SessionKind, StudySet, WriteMode } from '../core/types';
import { isKana, KANA, KANA_LIST } from '../data/kana';
import { isKanji } from '../data/kanji';
import { findSet, KANA_MIX_ID, LOOKUP_ID, REVIEW_ID, setKanaMixSet, setLookupSet, setReviewSet } from '../data/sets';
import { kanaMix } from '../domain/focus';
import { type Env, type Summary, startSession } from '../domain/session';
import { REVIEW_SIZE, srsDue } from '../domain/srs';
import { button, note } from '../ui/kit';
import { openSheet } from '../ui/sheet';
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
export function beginSession(set: StudySet, kind: SessionKind, replace = false, mode?: WriteMode): boolean {
  const open = S.session;
  // Starting something else would throw away a session with work in it: ask first.
  const other =
    open &&
    (open.id !== set.id ||
      open.kind !== kind ||
      (open.id === LOOKUP_ID && [...new Set(open.queue)].sort().join('') !== [...set.kanji].sort().join('')));
  if (open && open.i > 0 && other) {
    confirmReplace(open, () => start(set, kind, replace, mode));
    return true;
  }
  return start(set, kind, replace, mode);
}

function confirmReplace(open: { id: string; i: number; queue: string[] }, startNew: () => void): void {
  const name =
    open.id === REVIEW_ID
      ? 'Review'
      : open.id === KANA_MIX_ID
        ? 'A kana mix'
        : open.id === LOOKUP_ID
          ? new Set(open.queue).size > 1
            ? 'Practice of a word'
            : 'A single kanji'
          : (findSet(open.id)?.name ?? 'A set');
  openSheet({
    title: 'Finish the session in progress?',
    content: [
      note(
        `${name} is open, with ${open.i} of ${open.queue.length} written. Starting something new discards it, and what you wrote there will not count.`,
      ),
      h(
        'div',
        { class: 'btns btns-stack' },
        button('Continue that session', { variant: 'primary', block: true, onclick: () => go('/practice') }),
        button('Discard it and start this', { variant: 'danger', block: true, onclick: startNew }),
      ),
    ],
  });
}

function start(set: StudySet, kind: SessionKind, replace: boolean, mode?: WriteMode): boolean {
  const started = startSession(S, set, kind, false, env(), mode);
  if (!started.ok) return false;
  // Home's "Pick up where you left off" follows the set studied last, also when it was reached by "Next group".
  if (!set.ro || set.jlpt || set.kana) S.last = set.id;
  go('/practice', { replace });
  return true;
}

/** Up to twelve kanji that are due, written from memory. */
export function beginReview(replace = false): boolean {
  const due = srsDue(S.srs, dayNumber(), isKanji).slice(0, REVIEW_SIZE);
  if (!due.length) return false;
  return beginSession(setReviewSet(due), 'study', replace);
}

/** How many kanji are due for review now. */
export const dueCount = (): number => srsDue(S.srs, dayNumber(), isKanji).length;

/** The kana groups of a script that have been written at least once. */
export const writtenGroups = (script: Script): StudySet[] => KANA_LIST[script].filter((set) => S.kdone[set.id]?.w);

/** A mixed review of the kana already written in a script, from memory. False when none are written yet. */
export function beginKanaMix(script: Script, replace = false): boolean {
  const items = kanaMix(S.stats, writtenGroups(script), (c) => !!KANA.get(c)?.w, Math.random);
  if (!items.length) return false;
  return beginSession(setKanaMixSet(items), 'study', replace, 'recall');
}

/** One kanji, practised from its dictionary page. */
/** Writes one kanji, or the kanji of a word in order, outside any set. */
export const beginLookup = (chars: string | readonly string[]): boolean => beginSession(setLookupSet(chars), 'study');

export function discardSession(): void {
  S.session = null;
  save();
}

/** The screen a session belongs to: where Close and "Back to set" lead. */
export function sessionHome(session: { id: string; kind: SessionKind; queue: string[] }): string {
  if (session.id === REVIEW_ID) return '/';
  if (session.id === KANA_MIX_ID) return `/kana?s=${/[ァ-ヺ]/.test(session.queue[0] ?? '') ? 'k' : 'h'}`;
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
