// Writing one character: which stroke is next, what counts as a mistake, and what happens when the last
// stroke is down. The board view draws; this decides. Ported from 1.x and pinned by tests.

export interface AttemptOptions {
  /** Play the stroke after three misses on it. */
  autoHint: boolean;
  /** Move on by itself after a character with no mistakes. */
  autoNext: boolean;
  /** Write the character again until it is done without mistakes. */
  repeatPerfect: boolean;
}

export type Completion =
  /** Finished with mistakes while "repeat until perfect" is on: clear the board and write it again. */
  | { kind: 'retry' }
  /** Finished. `auto` is true when the app should move on without waiting for Next. */
  | { kind: 'done'; mistakes: number; auto: boolean };

/** The stroke index that stands for "the answer was revealed" in the set of failed strokes. */
const REVEALED = -1;
const MISSES_BEFORE_HINT = 3;

export class Attempt {
  /** Index of the stroke to write next; equals `strokes` when the character is complete. */
  idx = 0;
  /** Strokes that were missed at least once (and −1 when the answer was revealed). */
  readonly fails = new Set<number>();
  /** Something went wrong at some point, even if it was corrected. Decides "repeat until perfect". */
  imperfect = false;
  done = false;
  /** The character had to be repeated at least once: it counts as a mistake even if the repeat is clean. */
  repeated = false;
  private missesOnStroke = 0;

  constructor(readonly strokes: number) {}

  private advance(): void {
    this.missesOnStroke = 0;
    if (this.idx >= this.strokes) this.done = true;
  }

  /** The drawn stroke matched. */
  accept(): void {
    if (this.done) return;
    this.idx++;
    this.advance();
  }

  /** The drawn stroke did not match. Returns true when it is time to show the animated hint. */
  reject(options: Pick<AttemptOptions, 'autoHint'>): boolean {
    this.imperfect = true;
    this.fails.add(this.idx);
    if (options.autoHint && ++this.missesOnStroke >= MISSES_BEFORE_HINT) {
      this.missesOnStroke = 0;
      return true;
    }
    return false;
  }

  /**
   * "Accept my stroke": the user says a stroke the checker rejected was right. Clears the mistake on it and
   * moves on. Only after a rejection, so it cannot be used to skip a stroke in Recall or Review.
   */
  markCorrect(): boolean {
    if (this.done || !this.fails.has(this.idx)) return false;
    this.fails.delete(this.idx);
    this.imperfect = this.fails.size > 0;
    this.idx++;
    this.advance();
    return true;
  }

  /**
   * Undo. If the current stroke has a mistake on it, only that mistake is cleared ('cleared').
   * Otherwise the last accepted stroke is taken back ('removed'), or nothing happens at the start ('none').
   */
  undo(): 'cleared' | 'removed' | 'none' {
    const hadFail = !this.done && this.fails.has(this.idx);
    this.fails.delete(this.idx);
    if (hadFail || !this.idx) {
      this.missesOnStroke = 0;
      return hadFail ? 'cleared' : 'none';
    }
    this.idx--;
    this.fails.delete(this.idx);
    this.done = false;
    this.missesOnStroke = 0;
    return 'removed';
  }

  /** Recall mode: the answer was shown. Counts as a mistake that cannot be undone. */
  reveal(): void {
    this.imperfect = true;
    this.fails.add(REVEALED);
  }

  /** Call when `done` turns true. */
  completion(options: Pick<AttemptOptions, 'autoNext' | 'repeatPerfect'>): Completion {
    if (options.repeatPerfect && this.imperfect) return { kind: 'retry' };
    const mistakes = this.fails.size;
    return { kind: 'done', mistakes, auto: !mistakes && !this.repeated && options.autoNext };
  }

  /** Clears the board for another try after a 'retry' completion. */
  restart(): void {
    this.repeated = true;
    this.idx = 0;
    this.fails.clear();
    this.imperfect = false;
    this.done = false;
    this.missesOnStroke = 0;
  }

  /**
   * Whether this character goes down as a mistake.
   * @param earlier a previous character of the same kana word was already written with mistakes
   */
  isBad(earlier = false): boolean {
    return earlier || this.repeated || this.fails.size > 0;
  }
}

// --- the status line under the board

export const attemptText = {
  stroke: (index: number, total: number): string => `Stroke ${index + 1} of ${total}`,
  hint: (index: number): string => `Hint: this is stroke ${index + 1}.`,
  revealed: 'Revealed. This counts as a mistake.',
  retry: 'Finished with mistakes. Try this character again.',
  /**
   * @param last this is the last (or only) character of the item
   * @param earlier an earlier character of the same word had mistakes
   * @param repeated the character was written again under "repeat until perfect". The clean repeat still
   *   goes down as a mistake, so it is not called simply "Correct" (1.8.3 did, and then brought it back).
   */
  finished(mistakes: number, last: boolean, earlier: boolean, kana: boolean, repeated = false): string {
    if (!last) {
      return mistakes
        ? `${mistakes} stroke mistake${mistakes > 1 ? 's' : ''}. Tap Next for the next character.`
        : 'Good. Next character.';
    }
    const item = kana ? 'one' : 'kanji';
    if (mistakes || earlier) return `Finished with mistakes. This ${item} will come back at the end.`;
    return repeated ? `Correct this time. This ${item} will come back at the end.` : 'Correct.';
  },
};
