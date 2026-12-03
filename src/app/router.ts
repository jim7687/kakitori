// Navigation on the History API with hash URLs, so that the system Back button, the Android back gesture
// and the iOS edge swipe all do what they do in a native app.
//
// Rules that keep this working:
// - A click navigates with pushState synchronously, before any await. Browsers skip entries on Back that
//   were not created inside a user gesture.
// - Every entry carries its position (state.idx). Direction is read from it; no stack is invented at boot.
// - Coming back, the screen is built again from the current data, then its scroll position and small view
//   state are put back.
// - Changes the user did not ask for as a step (next card, finished session) replace the entry.
// - The five tabs are not steps either: a tab shows its first screen in place of whatever tab was there, so
//   Back and Forward never move between tabs. Entries a tab change left ahead are dead: going forward into
//   one comes straight back.
import type { Direction, Route, Screen, ScreenContext, ScreenResult } from './screen';
import { isRedirect, TABS } from './screen';

interface Entry {
  path: string;
  scroll: number;
  view?: unknown;
}

export interface Presenter {
  present(screen: Screen, options: { direction: Direction; scroll: number; instant: boolean }): void;
  scrollTop(): number;
  setScroll(top: number, smooth?: boolean): void;
  dialogOpen(): boolean;
}

const MEMORY_KEY = 'kk2.nav';
const MEMORY_SIZE = 40;

let routes: Route[] = [];
let presenter: Presenter;
let errorScreen: (error: unknown) => Screen;

let idx = 0;
const entries = new Map<number, Entry>();
let shown: { path: string; screen: Screen } | null = null;
let pendingScroll = 0;

let modal: { close: () => void } | null = null;
let ignorePop = 0;
/** The address backTo() wants for the entry it is returning to, applied when the browser has gone there. */
let landing: string | null = null;
/** The landing is a change of tab: it is shown as one screen taking the place of another, not as a step back. */
let landingIsTab = false;
/** A navigation asked for while the browser was still closing a sheet's history entry. */
let afterPop: (() => void) | null = null;
/** The last entry Forward may reach. Entries past it belong to screens a tab change or a sheet left behind. */
let ceiling = Number.POSITIVE_INFINITY;

/** The current location: path plus query, always starting with a slash. */
export function currentPath(): string {
  const hash = location.hash.replace(/^#/, '');
  return hash.startsWith('/') ? hash : '/';
}

export const href = (path: string): string => `#${path}`;

function remember(): void {
  if (!shown) return;
  entries.set(idx, { path: shown.path, scroll: presenter.scrollTop(), view: shown.screen.state?.() });
}

function persistMemory(): void {
  remember();
  try {
    const recent = [...entries].filter(([i]) => i > idx - MEMORY_SIZE && i <= idx + MEMORY_SIZE);
    sessionStorage.setItem(MEMORY_KEY, JSON.stringify(recent));
  } catch {
    // Session storage is a nicety.
  }
}

function loadMemory(): void {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(MEMORY_KEY) ?? '[]');
    if (!Array.isArray(stored)) return;
    for (const item of stored) {
      if (Array.isArray(item) && typeof item[0] === 'number' && typeof item[1]?.path === 'string') {
        entries.set(item[0], item[1] as Entry);
      }
    }
  } catch {
    // Start without it.
  }
}

function build(fullPath: string, direction: Direction, saved: unknown): ScreenResult {
  const [path = '/', search = ''] = fullPath.split('?');
  for (const route of routes) {
    const match = route.pattern.exec(path);
    if (!match) continue;
    const ctx: ScreenContext = {
      path,
      params: match.slice(1).map((p) => {
        try {
          return decodeURIComponent(p ?? '');
        } catch {
          return p ?? '';
        }
      }),
      query: new URLSearchParams(search),
      direction,
      saved,
      restoreScroll: () => presenter.setScroll(pendingScroll),
    };
    return route.screen(ctx);
  }
  return { redirect: '/' };
}

function render(direction: Direction, options: { instant?: boolean; keepScroll?: boolean } = {}): void {
  let path = currentPath();
  const returning = direction === 'back' || direction === 'forward' || direction === 'boot';
  const known = entries.get(idx);
  const memory = returning && known?.path === path ? known : undefined;
  const scroll = options.keepScroll ? presenter.scrollTop() : (memory?.scroll ?? 0);
  pendingScroll = scroll;

  let result: ScreenResult;
  try {
    result = build(path, direction, memory?.view);
    for (let hops = 0; isRedirect(result) && hops < 5; hops++) {
      path = result.redirect;
      history.replaceState({ idx }, '', href(path));
      result = build(path, direction, undefined);
    }
    if (isRedirect(result)) throw new Error(`redirect loop at ${path}`);
  } catch (error) {
    console.error(error);
    result = errorScreen(error);
  }

  const previous = shown;
  shown = { path, screen: result };
  entries.set(idx, { path, scroll, view: memory?.view });
  presenter.present(result, { direction, scroll, instant: !!options.instant });
  previous?.screen.dispose?.();
}

/** Go to a path. Call it directly from the click handler. */
export function go(path: string, options: { replace?: boolean } = {}): void {
  if (ignorePop > 0) {
    // A sheet has just closed and the browser is still stepping back over its entry. A new entry made
    // now would be the one it steps back over, so the navigation waits for that step.
    afterPop = () => go(path, options);
    return;
  }
  let replace = !!options.replace;
  landing = null;
  landingIsTab = false;
  if (modal) {
    // Leaving from inside a sheet: the sheet's own history entry becomes the new screen.
    const open = modal;
    modal = null;
    open.close();
    replace = true;
  }
  if (path === currentPath() && !replace) {
    presenter.setScroll(0, true);
    return;
  }
  remember();
  if (replace) history.replaceState({ idx }, '', href(path));
  else {
    idx++;
    for (const i of entries.keys()) if (i >= idx) entries.delete(i);
    history.pushState({ idx }, '', href(path));
    ceiling = idx;
  }
  render(replace ? 'replace' : 'push');
}

/** Back one step; when the app was opened on this screen, go to `fallback` instead. */
export function back(fallback = '/'): void {
  if (idx > 0) history.back();
  else go(fallback, { replace: true });
}

/**
 * Returns to the nearest earlier entry that shows `path`; when there is none, shows it in place of the
 * current screen. For "Back to the set" style buttons, which must not grow the history.
 *
 * `same` widens the match to other addresses of the same screen (the tabs of a set); the entry found is
 * then given `path`, so the screen opens on the tab that was asked for.
 */
export function backTo(path: string, same?: (entryPath: string) => boolean): void {
  const wanted = path.split('?')[0]!;
  const matches = same ?? ((p: string) => p === wanted);
  for (let i = idx - 1; i >= 0 && i > idx - MEMORY_SIZE; i--) {
    const entry = entries.get(i);
    if (entry && matches(entry.path.split('?')[0]!)) {
      landing = same ? path : null;
      history.go(i - idx);
      return;
    }
  }
  go(path, { replace: true });
}

/** Builds the current screen again in place, after its data changed. */
export function refresh(): void {
  remember();
  render('replace', { instant: true, keepScroll: true });
}

/** Changes the address of the current entry without rebuilding the screen (search text, selected tab). */
export function setLocation(path: string): void {
  if (!shown || path === currentPath()) return;
  try {
    history.replaceState({ idx }, '', href(path));
  } catch {
    // Safari refuses more than 100 of these in 30 seconds (fast typing in a search box can get there).
    // The address then lags behind by one step, which only matters to a reload at that very moment.
    return;
  }
  shown.path = path;
}

const tabRoot = (path: string): boolean => TABS.some((t) => t.path === path);

/**
 * A tap on a tab. Tabs are places, not steps: the tab's first screen takes the place of the first screen of
 * whichever tab is open, and whatever was opened on top of that is left behind.
 */
export function goTab(path: string): void {
  const here = currentPath().split('?')[0]!;
  if (here === path) {
    presenter.setScroll(0, true);
    return;
  }
  if (!tabRoot(here)) {
    // Deep inside a tab: back down to the entry that holds a tab's first screen, and show the new tab there.
    for (let i = idx - 1; i >= 0 && i > idx - MEMORY_SIZE; i--) {
      const entry = entries.get(i);
      if (entry && tabRoot(entry.path.split('?')[0]!)) {
        landing = path;
        landingIsTab = true;
        ceiling = i;
        history.go(i - idx);
        return;
      }
    }
  }
  go(path, { replace: true });
}

/**
 * Gives an open sheet or dialog its own history entry, so that Back closes it.
 * Returns the function to call when it was closed some other way.
 */
export function pushModal(close: () => void): () => void {
  remember();
  idx++;
  history.pushState({ idx, modal: true }, '');
  const mine = { close };
  modal = mine;
  ceiling = idx;
  return () => {
    if (modal !== mine) return;
    modal = null;
    ignorePop++;
    // The sheet's entry stays ahead in the history, with nothing to show.
    ceiling = idx - 1;
    history.back();
  };
}

function onPopState(event: PopStateEvent): void {
  const state = event.state as { idx?: number; modal?: boolean } | null;
  if (ignorePop > 0) {
    ignorePop--;
    if (typeof state?.idx === 'number') idx = state.idx;
    if (ignorePop === 0 && afterPop) {
      const run = afterPop;
      afterPop = null;
      run();
    }
    return;
  }
  if (modal) {
    const open = modal;
    modal = null;
    idx = typeof state?.idx === 'number' ? state.idx : idx - 1;
    ceiling = idx;
    open.close();
    return;
  }
  if (typeof state?.idx === 'number' && state.idx > ceiling) {
    // Forward into an entry that a tab change or a closed sheet left behind: there is nothing there.
    ignorePop++;
    history.go(idx - state.idx);
    return;
  }
  remember();
  let direction: Direction;
  if (typeof state?.idx === 'number') {
    direction = state.idx < idx ? 'back' : 'forward';
    idx = state.idx;
  } else {
    // An entry the browser made on its own (a typed address, a plain link): give it a position.
    idx++;
    history.replaceState({ idx }, '');
    direction = 'push';
  }
  if (landing !== null) {
    if (landing !== currentPath()) history.replaceState({ idx }, '', href(landing));
    landing = null;
    if (landingIsTab) direction = 'replace';
    landingIsTab = false;
  }
  // Forward into the entry of a sheet that was closed before a reload: same screen, nothing to show.
  if (state?.modal && shown && currentPath() === shown.path) return;
  render(direction, { instant: (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition });
}

function onClick(event: MouseEvent): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  const link = (event.target as Element | null)?.closest?.('a');
  const target = link?.getAttribute('href');
  if (!link || !target?.startsWith('#/')) return;
  event.preventDefault();
  const path = target.slice(1);
  if (link.dataset.tab !== undefined) goTab(path);
  else go(path, { replace: link.dataset.replace !== undefined });
}

function onKeyDown(event: KeyboardEvent): void {
  if (presenter.dialogOpen() || !shown) return;
  const target = event.target as HTMLElement | null;
  const typing = !!target?.closest?.('input, textarea, select, [contenteditable]');
  if (event.key === 'Escape' && !typing && shown.screen.up !== undefined) {
    event.preventDefault();
    back(shown.screen.up);
    return;
  }
  shown.screen.onKey?.(event);
}

export function startRouter(options: {
  routes: Route[];
  presenter: Presenter;
  errorScreen: (error: unknown) => Screen;
}): void {
  routes = options.routes;
  presenter = options.presenter;
  errorScreen = options.errorScreen;
  try {
    history.scrollRestoration = 'manual';
  } catch {
    // Older browsers restore scroll themselves; our scrollers are not the document, so it does not matter.
  }
  loadMemory();
  const state = history.state as { idx?: number } | null;
  if (typeof state?.idx === 'number') idx = state.idx;
  else history.replaceState({ idx: 0 }, '');
  addEventListener('popstate', onPopState);
  addEventListener('pagehide', persistMemory);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) persistMemory();
  });
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKeyDown);
  render('boot', { instant: true });
}

/** The screen on display, for the shell's own controls. */
export const currentScreen = (): Screen | null => shown?.screen ?? null;
