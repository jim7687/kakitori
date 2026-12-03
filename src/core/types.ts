// The shape of everything Kakitori keeps in localStorage under the key "kakitori".
//
// This is schema v1, shared with the 1.x single-file app. Installed copies of 1.x read and rewrite the whole
// object, so nothing here may be renamed or change meaning. New fields must be optional.

export type Theme = 'auto' | 'light' | 'dark';
export type WriteMode = 'trace' | 'recall';
export type QuizDirection = 'mix' | 'k2r' | 'r2k';
export type SessionKind = 'study' | 'quiz';
export type Level = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
export type Script = 'h' | 'k';

export interface Config {
  theme: Theme;
  /** Template opacity on the writing board, 0.05–0.8. */
  op: number;
  /** Show the template and stroke numbers (trace mode). */
  tpl: boolean;
  /** Highlight the current stroke and its direction (trace mode). */
  hint: boolean;
  /** Matching tolerance in board units: 12 strict, 17 normal, 24 lenient. */
  tol: number;
  mode: WriteMode;
  shuffle: boolean;
  /** Study only the items that were missed and not yet answered 3 times in a row. */
  missed: boolean;
  /** Play the stroke after 3 misses on it. */
  autoHint: boolean;
  /** Move on by itself after a character written without mistakes. */
  autoNext: boolean;
  repeatPerfect: boolean;
  kdir: QuizDirection;
  /** Last dictionary tab. */
  dtab?: 'words' | 'kanji';
  /** Last kana script. */
  kscript?: Script;
  /** Last tab on the Kanji screen. */
  pickTab?: 'mine' | 'jlpt';
  /** v2: text size step, -1 … 3. Ignored by 1.x. */
  fs?: number;
  /** v2: vibrate on mistakes where the device supports it. Ignored by 1.x. */
  haptics?: boolean;
  /** v2: the user has said that they support the project; the note asking for support comes less often. */
  supporter?: boolean;
}

/** A set the user made. Built-in groups have the same three fields plus flags, and are never stored. */
export interface StoredSet {
  id: string;
  name: string;
  kanji: string[];
}

/** [attempts, fails, correct in a row]. Results written by very old builds may lack the third number. */
export type ItemStat = [attempts: number, fails: number, streak?: number];

export interface SetStats {
  sessions: number;
  attempts: number;
  fails: number;
  /** Active time in milliseconds. */
  time: number;
  k: Record<string, ItemStat>;
}

/** [box 0–5, day number it is due, lapses]. */
export type SrsEntry = [box: number, due: number, lapses: number];

/** A study or quiz session that can be resumed. */
export interface Session {
  kind: SessionKind;
  /** Set id, or the pseudo-sets "review" and "lookup". */
  id: string;
  /** Items in order; an item answered wrongly is appended again. */
  queue: string[];
  i: number;
  fails: number;
  per: Record<string, [attempts: number, fails: number, streak: number]>;
  /** Active milliseconds so far. */
  active: number;
  mode: WriteMode;
  /** Stats key for quizzes: `${id}|quiz`. */
  sid?: string;
  /** Extra writing attempts caused by "repeat until perfect". */
  retries?: number;
}

export interface Streak {
  /** Local date, YYYY-MM-DD. */
  d: string;
  n: number;
}

export interface Daily {
  /** `new Date().toDateString()` of the day the counters belong to. */
  d: string;
  trace: number;
  recall: number;
  quiz: number;
}

export interface AppState {
  v: 1;
  sets: StoredSet[];
  /** Keyed by set id for writing and `${id}|quiz` for quizzes. */
  stats: Record<string, SetStats>;
  srs: Record<string, SrsEntry>;
  /** Kanji met in Learn or opened in the dictionary: day number, or 1 when restored from a backup code. */
  seen: Record<string, number>;
  /** JLPT groups finished at least once. */
  jdone: Record<string, 1>;
  /** Kana groups: writing test and quiz finished at least once. */
  kdone: Record<string, { w?: 1; q?: 1 }>;
  session: Session | null;
  streak?: Streak;
  daily?: Daily;
  /**
   * Counter for the occasional "support Kakitori" note: shown after `t` finished sessions.
   * `w` (v2): nobody has been asked on this device yet; the note is owed at the first whole set.
   */
  sup?: { n: number; t: number; w?: 1 };
  /** Id of the set opened last. */
  last?: string;
  cfg: Config;
}

/** Anything that can be studied: a stored set, a JLPT group, a kana group, or a pseudo-set. */
export interface StudySet {
  id: string;
  name: string;
  /** Kanji, kana, or kana words. The field name is the stored one. */
  kanji: string[];
  /** Built-in or generated: cannot be edited. */
  ro?: true;
  jlpt?: Level;
  kana?: Script;
  /** Position inside its level or script. */
  g?: number;
}
