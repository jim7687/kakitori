// Learn: meeting the kanji of a set one at a time, before writing them.
import { backToSet, beginSession, setPath } from '../app/actions';
import { go } from '../app/router';
import type { ScreenContext, ScreenResult } from '../app/screen';
import { h, ja } from '../core/dom';
import { S, save } from '../core/store';
import { dayNumber } from '../core/time';
import { findSet, setTitle } from '../data/sets';
import { button, note, progressBar } from '../ui/kit';
import { kanjiCard } from './kanji-card';

const cardPath = (id: string, index: number | 'done'): string => `/learn/${encodeURIComponent(id)}/${index}`;

/** One kanji of the set. Next and Previous replace the card: Back leaves Learn, it does not rewind it. */
export function learnScreen(ctx: ScreenContext): ScreenResult {
  const id = ctx.params[0] ?? '';
  const set = findSet(id);
  if (!set) return { redirect: '/kanji' };
  if (set.kana || !set.kanji.length) return { redirect: setPath(set) };
  const items = set.kanji;
  const index = Math.min(items.length - 1, Math.max(0, Number(ctx.params[1]) || 0));
  const c = items[index]!;
  if (!S.seen[c]) {
    S.seen[c] = dayNumber();
    save();
  }
  const last = index === items.length - 1;
  const next = (): void => go(cardPath(id, last ? 'done' : index + 1), { replace: true });
  const previous = (): void => {
    if (index) go(cardPath(id, index - 1), { replace: true });
    else backToSet(set, 'learn');
  };
  return {
    el: h(
      'div',
      { class: 'learn' },
      h(
        'div',
        { class: 'learn-top' },
        note(`Kanji ${index + 1} of ${items.length}`),
        progressBar((index + 1) / items.length, 'Position in this set'),
      ),
      kanjiCard(c, { note: true }),
      h(
        'div',
        { class: 'learn-nav' },
        button(index ? 'Previous' : 'List', { icon: 'left', onclick: previous }),
        button(last ? 'Finish' : 'Next', {
          variant: 'primary',
          iconEnd: last ? undefined : 'right',
          onclick: next,
        }),
      ),
    ),
    title: setTitle(set),
    tab: 'kanji',
    up: setPath(set, 'learn'),
    onKey(event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if ((event.target as Element | null)?.closest?.('input, textarea, select')) return;
      if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') previous();
    },
  };
}

/** After the last card: every kanji of the set counts as introduced, and writing comes next. */
export function learnDoneScreen(ctx: ScreenContext): ScreenResult {
  const id = ctx.params[0] ?? '';
  const set = findSet(id);
  if (!set) return { redirect: '/kanji' };
  if (set.kana || !set.kanji.length) return { redirect: setPath(set) };
  const today = dayNumber();
  let changed = false;
  for (const c of set.kanji) {
    if (!S.seen[c]) {
      S.seen[c] = today;
      changed = true;
    }
  }
  if (changed) save();
  return {
    el: h(
      'div',
      { class: 'stackv' },
      h('h2', { class: 'lead' }, 'You have met these kanji'),
      note('Next, trace them over a faint template. After that you can write them from memory.'),
      ja(set.kanji.join(' '), 'p', { class: 'glyphs' }),
      h(
        'div',
        { class: 'btns btns-stack' },
        button('Trace them now', {
          variant: 'primary',
          big: true,
          block: true,
          onclick: () => beginSession(set, 'study', false, 'trace'),
        }),
        button('Take the quiz', { block: true, onclick: () => backToSet(set, 'quiz') }),
        button('Review the list', { block: true, onclick: () => backToSet(set, 'learn') }),
      ),
    ),
    title: setTitle(set),
    tab: 'kanji',
    up: setPath(set, 'learn'),
  };
}
