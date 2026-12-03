// What the session screen and its two kinds of content (writing, quiz) know about each other.
import type { StudySet } from '../../core/types';
import type { Runtime } from '../../domain/session';

/** The content for one item of the session. */
export interface PracticeView {
  el: HTMLElement;
  onKey?(event: KeyboardEvent): void;
  /** Opens the settings that apply to this view, when it has any. */
  settings?(): void;
  dispose?(): void;
}

export interface PracticeHost {
  rt: Runtime;
  set: StudySet;
  /** Records the answer for the current item, then shows the next item or the summary. */
  commit(item: string, bad: boolean): void;
  /** Puts another view in place: the next character of a kana word. */
  show(view: PracticeView): void;
}
