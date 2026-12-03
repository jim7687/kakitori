// What a screen is, as the router and the shell see it.

export type TabId = 'home' | 'kana' | 'kanji' | 'dict' | 'settings';

export const TABS: readonly {
  id: TabId;
  path: string;
  label: string;
  icon: 'home' | 'kana' | 'pen' | 'book' | 'sliders';
}[] = [
  { id: 'home', path: '/', label: 'Home', icon: 'home' },
  { id: 'kana', path: '/kana', label: 'Kana', icon: 'kana' },
  { id: 'kanji', path: '/kanji', label: 'Kanji', icon: 'pen' },
  { id: 'dict', path: '/dict', label: 'Dictionary', icon: 'book' },
  { id: 'settings', path: '/settings', label: 'Settings', icon: 'sliders' },
];

/** How the current history entry was reached. */
export type Direction = 'boot' | 'push' | 'replace' | 'back' | 'forward';

export interface ScreenContext {
  /** Path without the query, e.g. "/set/jlpt-N5-2/write". */
  path: string;
  /** Captured parts of the path, decoded. */
  params: string[];
  query: URLSearchParams;
  direction: Direction;
  /** What this screen's state() returned when it was last left; undefined on a fresh visit. */
  saved: unknown;
  /** Puts the remembered scroll position back, for screens whose content arrives late. */
  restoreScroll(): void;
}

export interface Screen {
  /** The content. The shell wraps it in a scroller. */
  el: HTMLElement;
  title: string;
  /** The same word in Japanese, shown small beside the title. */
  jp?: string;
  /** The tab this screen belongs to. */
  tab: TabId | null;
  /** Where Back leads when there is no history to go back to. Left out on the five tab roots. */
  up?: string;
  /** Buttons at the end of the top bar. */
  actions?: HTMLElement[];
  /** 'focus': the screen takes the whole window and draws its own bar (writing, quiz). */
  mode?: 'focus';
  onKey?(event: KeyboardEvent): void;
  /** Small view state to get back when the user returns (search text, pages shown). */
  state?(): unknown;
  /** Called once the screen is on display. */
  shown?(): void;
  dispose?(): void;
}

export type ScreenResult = Screen | { redirect: string };
export type ScreenFactory = (ctx: ScreenContext) => ScreenResult;

export interface Route {
  pattern: RegExp;
  screen: ScreenFactory;
}

export const isRedirect = (r: ScreenResult): r is { redirect: string } => 'redirect' in r;
