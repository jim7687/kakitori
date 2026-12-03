// The frame around every screen: top bar, tabs (bottom bar on phones, side rail on wide windows) and the
// stack in which screens slide over each other.
import markUrl from '../assets/img/mark.svg';
import { h, ja } from '../core/dom';
import { icon } from '../core/icons';
import { isWide, reducedMotion } from '../core/platform';
import { back, currentScreen, type Presenter } from './router';
import type { Direction, Screen } from './screen';
import { TABS } from './screen';
import { KOFI } from './support';
import { updateCard } from './update-card';

/** Exponential ease-out: quick to start, soft to land. */
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

interface Mounted {
  screen: Screen;
  el: HTMLElement;
}

let stack: HTMLElement;
let bar: HTMLElement;
let title: HTMLElement;
let actions: HTMLElement;
let backButton: HTMLButtonElement;
let tabLinks: HTMLAnchorElement[] = [];
let current: Mounted | null = null;
let leaving: { el: HTMLElement; animations: Animation[] } | null = null;

export function supportNote(): HTMLElement {
  return h(
    'p',
    { class: 'kofi' },
    'Kakitori is free and ad-free. If it helps your studies, please consider ',
    h('a', { href: KOFI, target: '_blank', rel: 'noopener' }, 'supporting'),
    '!',
  );
}

export function mountShell(root: HTMLElement): Presenter {
  backButton = h(
    'button',
    {
      class: 'iconbtn bar-back',
      type: 'button',
      'aria-label': 'Back',
      onclick: () => back(currentScreen()?.up ?? '/'),
    },
    icon('left', 22),
  );
  title = h('h1', { class: 'bar-title', tabindex: '-1', onclick: () => presenter.setScroll(0, true) });
  actions = h('div', { class: 'bar-actions' });
  bar = h('header', { class: 'bar' }, backButton, title, actions);

  tabLinks = TABS.map((tab) =>
    h('a', { class: 'tab', href: `#${tab.path}`, 'data-tab': tab.id }, icon(tab.icon, 22), h('span', {}, tab.label)),
  );
  const nav = h(
    'nav',
    { class: 'tabs', 'aria-label': 'Main' },
    h(
      'a',
      { class: 'rail-brand', href: '#/', 'data-tab': 'home' },
      h('img', { src: markUrl, alt: '', width: 44, height: 44 }),
      'Kakitori',
    ),
    h('div', { class: 'tablist' }, tabLinks),
    h('div', { class: 'rail-foot' }, supportNote()),
  );

  stack = h('main', { class: 'stack' });
  root.replaceChildren(
    bar,
    stack,
    nav,
    // Above the tabs: the card about a new version, and short messages under it.
    h(
      'div',
      { class: 'float' },
      updateCard(),
      h('div', { class: 'toasts', id: 'toasts', role: 'status', 'aria-live': 'polite' }),
    ),
  );
  keepPageInPlace();
  return presenter;
}

/**
 * iOS pans the whole page to lift a focused field above the keyboard, and can leave it panned when the
 * keyboard has gone, with the top bar out of reach. Nothing in the app scrolls the page itself, so an offset
 * that is still there once no field has the focus is exactly that.
 */
function keepPageInPlace(): void {
  const settle = (): void => {
    const typing = document.activeElement?.matches('input, textarea, select, [contenteditable]');
    if (!typing && (window.scrollX || window.scrollY)) window.scrollTo(0, 0);
  };
  // The focus has moved on by the time the timer fires; the keyboard is on its way down.
  document.addEventListener('focusout', () => window.setTimeout(settle, 60));
  window.visualViewport?.addEventListener('resize', settle);
}

function finishLeaving(): void {
  if (!leaving) return;
  for (const a of leaving.animations) a.cancel();
  leaving.el.remove();
  leaving = null;
}

function renderBar(screen: Screen): void {
  const root = screen.up === undefined;
  const home = screen.tab === 'home' && root;
  document.documentElement.dataset.mode = screen.mode ?? 'app';
  document.documentElement.dataset.root = root ? (screen.tab ?? '') : '';
  backButton.hidden = root;
  title.replaceChildren(h('span', { class: 'bar-text' }, screen.title));
  if (screen.jp) title.append(ja(screen.jp, 'span', { class: 'jp' }));
  // On a phone, Home carries the name of the app; beside the rail of a wide window it is just "Home".
  if (home)
    title.prepend(
      h(
        'span',
        { class: 'bar-brand' },
        h('img', { class: 'mark', src: markUrl, alt: '', width: 30, height: 30 }),
        'Kakitori',
      ),
    );
  title.classList.toggle('brand', home);
  actions.replaceChildren(...(screen.actions ?? []));
  for (const link of tabLinks) {
    if (link.dataset.tab === screen.tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = home ? 'Kakitori' : `${screen.title} · Kakitori`;
}

function animate(next: HTMLElement, previous: HTMLElement, direction: Direction): void {
  const wide = isWide();
  const shift = wide ? 0 : 32;
  const run = (el: HTMLElement, frames: Keyframe[], duration: number, easing = EASE): Animation =>
    el.animate(frames, { duration, easing, fill: 'both' });
  const animations: Animation[] = [];
  previous.inert = true;

  if (direction === 'push') {
    animations.push(run(previous, [{ opacity: 1 }, { opacity: 0 }], 140, 'ease-out'));
    run(
      next,
      [
        { opacity: 0, transform: `translate3d(${shift}px, ${wide ? 6 : 0}px, 0)` },
        { opacity: 1, transform: 'none' },
      ],
      260,
    ).onfinish = (event) => (event.target as Animation).cancel();
  } else if (direction === 'back') {
    animations.push(
      run(
        previous,
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: `translate3d(${shift}px, 0, 0)` },
        ],
        200,
        'cubic-bezier(0.4, 0, 1, 1)',
      ),
    );
    run(next, [{ opacity: 0 }, { opacity: 1 }], 200, 'ease-out').onfinish = (event) =>
      (event.target as Animation).cancel();
  } else {
    animations.push(run(previous, [{ opacity: 1 }, { opacity: 0 }], 90, 'ease-out'));
    run(next, [{ opacity: 0 }, { opacity: 1 }], 160, 'ease-out').onfinish = (event) =>
      (event.target as Animation).cancel();
  }

  const mine = { el: previous, animations };
  leaving = mine;
  const last = animations[animations.length - 1]!;
  last.onfinish = () => {
    if (leaving === mine) finishLeaving();
  };
}

const presenter: Presenter = {
  present(screen, { direction, scroll, instant }) {
    finishLeaving();
    // A sheet that opened by itself has no history entry; it must not outlive its screen.
    for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) dialog.close();
    const el = h(
      'div',
      { class: `screen${screen.mode === 'focus' ? ' screen-focus' : ''}` },
      h('div', { class: 'page' }, screen.el),
    );
    const previous = current;
    stack.append(el);
    el.scrollTop = scroll;
    current = { screen, el };
    renderBar(screen);

    if (previous) {
      if (instant || reducedMotion() || direction === 'boot') previous.el.remove();
      else animate(el, previous.el, direction);
    }
    if (direction !== 'boot') {
      // Keyboard and screen-reader users land at the top of the new screen.
      const target = el.querySelector<HTMLElement>('[data-autofocus]') ?? (screen.mode === 'focus' ? el : title);
      if (target === el) el.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
    screen.shown?.();
  },
  scrollTop: () => current?.el.scrollTop ?? 0,
  setScroll(top, smooth = false) {
    current?.el.scrollTo({ top, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
  },
  dialogOpen: () => document.querySelector('dialog[open]') !== null,
};
