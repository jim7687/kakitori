// Everything that can be studied, looked up by id: the user's sets, JLPT groups, kana groups, and the two
// generated pseudo-sets ("review" and "lookup").
import { S, save } from '../core/store';
import type { StoredSet, StudySet } from '../core/types';
import { JLPT, JLPT_SETS, LEVELS } from './jlpt';
import { KANA, KANA_LIST, KANA_SETS } from './kana';
import { extractKanji, isKanji, kanji } from './kanji';

export const REVIEW_ID = 'review';
export const LOOKUP_ID = 'lookup';
export const KANA_MIX_ID = 'kanamix';

const generated = new Map<string, StudySet>();

/** The due kanji picked for a review session. */
export function setReviewSet(kanji: string[]): StudySet {
  const set: StudySet = { id: REVIEW_ID, name: 'Review', kanji, ro: true };
  generated.set(REVIEW_ID, set);
  return set;
}

/** A single kanji practised from its dictionary page. */
/** Practice outside any set: one kanji from its page, or the kanji of a word from the dictionary, in order. */
export function setLookupSet(chars: string | readonly string[]): StudySet {
  const kanji = [...new Set(typeof chars === 'string' ? [chars] : chars)];
  const set: StudySet = { id: LOOKUP_ID, name: 'Practice', kanji, ro: true };
  generated.set(LOOKUP_ID, set);
  return set;
}

/** Kana from the rows already written, mixed, written from memory. */
export function setKanaMixSet(items: string[]): StudySet {
  const name = items.some((c) => /[ァ-ヺ]/.test(c)) ? 'Katakana mix' : 'Hiragana mix';
  const set: StudySet = { id: KANA_MIX_ID, name, kanji: items, ro: true };
  generated.set(KANA_MIX_ID, set);
  return set;
}

/**
 * Rebuilds the pseudo-sets from the stored session. After a reload (or when another tab has changed the
 * state) a saved review or lookup session needs its set back before it can resume.
 */
export function restoreGeneratedSets(): void {
  generated.clear();
  const session = S.session;
  if (session?.id === REVIEW_ID) setReviewSet([...new Set(session.queue)]);
  if (session?.id === LOOKUP_ID && session.queue[0]) setLookupSet(session.queue);
  if (session?.id === KANA_MIX_ID) setKanaMixSet([...new Set(session.queue)]);
}

export const ownSet = (id: string | undefined): StoredSet | undefined =>
  id === undefined ? undefined : S.sets.find((x) => x.id === id);

export const isOwnSet = (id: string): boolean => ownSet(id) !== undefined;

/** The user's sets win over built-in ids, as they always have. */
export function findSet(id: string | undefined): StudySet | undefined {
  if (id === undefined) return undefined;
  const own = ownSet(id);
  // A stored set is only ever {id, name, kanji}: flags that say "built-in" are never read from storage.
  if (own) return { id: own.id, name: own.name, kanji: own.kanji };
  return JLPT_SETS.get(id) ?? KANA_SETS.get(id) ?? generated.get(id);
}

/**
 * The group after this one: the next in its JLPT level or kana script, and after the last one the first of the
 * next level (N5 to N4 …) or, after hiragana, the first of katakana.
 */
export function nextGroup(set: StudySet | undefined): StudySet | undefined {
  if (!set || set.g === undefined) return undefined;
  if (set.jlpt) {
    const after = JLPT[set.jlpt][set.g + 1];
    if (after) return after;
    const level = LEVELS[LEVELS.findIndex((l) => l.level === set.jlpt) + 1];
    return level ? JLPT[level.level][0] : undefined;
  }
  if (set.kana) return KANA_LIST[set.kana][set.g + 1] ?? (set.kana === 'h' ? KANA_LIST.k[0] : undefined);
  return undefined;
}

/** How to name the way on from one group to the next: plain inside a level or script, said when it moves on. */
export function nextLabel(from: StudySet, next: StudySet): string {
  if (next.kana && next.kana !== from.kana) return `On to katakana (${next.name})`;
  if (next.jlpt && next.jlpt !== from.jlpt) return `On to JLPT ${next.jlpt} (${next.name})`;
  return `Next group (${next.name})`;
}

/** The set to offer on Home: the one opened last, else the newest of the user's sets. */
export const lastSet = (): StudySet | undefined => findSet(S.last) ?? findSet(S.sets.at(-1)?.id);

/** Title of a set as shown on its own screen. */
export const setTitle = (set: StudySet): string => (set.jlpt ? `JLPT ${set.name}` : set.name);

// --- editing the user's sets

export const SAMPLE_SET = '日本語学校先生時間勉強';

export function createSet(name: string, kanji: string[] = []): StoredSet {
  let id = Date.now().toString(36);
  while (findSet(id)) id = (Number.parseInt(id, 36) + 1).toString(36);
  const set: StoredSet = { id, name, kanji };
  S.sets.push(set);
  save();
  return set;
}

export function renameSet(id: string, name: string): void {
  const set = ownSet(id);
  const clean = name.trim();
  if (!set || !clean || clean === set.name) return;
  set.name = clean;
  save();
}

/** Adds the kanji found in a pasted text. Returns how many were new and how many characters were ignored. */
export function addKanjiTo(id: string, text: string): { added: number; skipped: number } {
  const set = ownSet(id);
  if (!set) return { added: 0, skipped: 0 };
  const { out, skip } = extractKanji(text);
  let added = 0;
  for (const c of out) {
    if (!set.kanji.includes(c)) {
      set.kanji.push(c);
      added++;
    }
  }
  save();
  return { added, skipped: skip };
}

/** Adds one kanji; false when it is already there or the set is not the user's. */
export function addOneKanji(id: string, c: string): boolean {
  const set = ownSet(id);
  if (!set || !isKanji(c) || set.kanji.includes(c)) return false;
  set.kanji.push(c);
  save();
  return true;
}

export function removeKanjiFrom(id: string, c: string): void {
  const set = ownSet(id);
  if (!set) return;
  set.kanji = set.kanji.filter((x) => x !== c);
  save();
}

export function deleteSet(id: string): void {
  if (!ownSet(id)) return;
  S.sets = S.sets.filter((x) => x.id !== id);
  delete S.stats[id];
  delete S.stats[`${id}|quiz`];
  if (S.session?.id === id) S.session = null;
  save();
}

/** A copy of a built-in group that the user can edit. */
export const copyToOwnSets = (set: StudySet): StoredSet => createSet(`JLPT ${set.name}`, [...set.kanji]);

/**
 * Short English label of an item: a kana word's meaning, a kana's rōmaji, or a kanji's first meaning.
 * Empty when there is none (a few rare kanji have no recorded meaning).
 */
export function itemLabel(item: string): string {
  const kana = KANA.get(item);
  if (kana) return kana.m || kana.r;
  return kanji(item)?.meanings[0] ?? '';
}
