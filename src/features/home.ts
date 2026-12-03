// Home: today's page. What to do next comes first, then today's tally and the streak, then the sets.
import { beginReview, setPath } from '../app/actions';
import { go } from '../app/router';
import type { Screen } from '../app/screen';
import { supportNote } from '../app/shell';
import { h, ja, plural, svg } from '../core/dom';
import { icon } from '../core/icons';
import { isIOS, isStandalone } from '../core/platform';
import { S } from '../core/store';
import { dateKey, dayNumber } from '../core/time';
import { isKanji } from '../data/kanji';
import { findSet, lastSet, REVIEW_ID } from '../data/sets';
import { reviewSummary } from '../domain/srs';
import { currentStreak, DAILY_GOAL, daily, streakDoneToday } from '../domain/streak';
import { button, linkButton, note, progressBar, row, rows, storageWarning, textLink, tile } from '../ui/kit';
import { newSetForm, sampleSetButton, setRow } from './sets-common';
import { iosInstallSheet } from './settings';

const WEEKDAYS = ['月', '火', '水', '木', '金', '土', '日'];
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** "12月3日（木）" */
function japaneseDate(now: Date): string {
  return `${now.getMonth() + 1}月${now.getDate()}日（${WEEKDAYS[(now.getDay() + 6) % 7]}）`;
}

function nextBlock(): HTMLElement {
  const session = S.session;
  const set = (session && findSet(session.id)) || lastSet();
  const review = reviewSummary(S.srs, dayNumber(), isKanji);

  const entries: HTMLElement[] = [];
  if (set) {
    const active = session?.id === set.id ? session : null;
    const total = active ? active.queue.length : set.kanji.length;
    const done = active ? active.i : 0;
    const unit = set.kana ? 'kana' : 'kanji';
    entries.push(
      h(
        'div',
        { class: 'next-main' },
        tile(set.kanji[0] ?? '書', 'tile-l'),
        h(
          'div',
          { class: 'next-text' },
          h('b', {}, set.jlpt ? `JLPT ${set.name}` : set.name),
          h(
            'small',
            {},
            active ? `${active.kind === 'quiz' ? 'Quiz' : 'Writing'} · ${done} of ${total} done` : `${total} ${unit}`,
          ),
          progressBar(total ? done / total : 0, 'Session progress'),
        ),
        active
          ? linkButton('Continue', '/practice', { variant: 'primary', iconEnd: 'right' })
          : linkButton('Open', set.id === REVIEW_ID ? '/' : setPath(set), { variant: 'primary', iconEnd: 'right' }),
      ),
    );
  }

  if (review.known) {
    entries.push(
      review.due
        ? h(
            'div',
            { class: 'next-line' },
            h(
              'p',
              {},
              h('b', {}, 'Review'),
              ` ${plural(review.due, 'kanji', 'kanji')} ${review.due === 1 ? 'is' : 'are'} due` +
                (review.weak ? `, including ${review.weak} you often miss.` : '.'),
            ),
            button('Start review', {
              variant: set ? 'default' : 'primary',
              icon: 'review',
              onclick: () => beginReview(),
            }),
          )
        : h(
            'div',
            { class: 'next-line' },
            h(
              'p',
              {},
              h('b', {}, 'Review'),
              ' Nothing is due right now. Kanji you have studied return here when it is time.',
            ),
          ),
    );
  }

  if (!set) {
    return h(
      'section',
      { class: 'sec' },
      h('h2', {}, 'Where would you like to start?'),
      rows(
        row({ path: '/kana/kana-h-0', lead: tile('あ'), title: 'Hiragana', sub: 'Start with the basic sounds' }),
        row({
          path: '/set/jlpt-N5-1/learn',
          lead: tile('日'),
          title: 'First kanji',
          sub: 'Meet your first JLPT N5 kanji',
        }),
        row({
          path: '/kanji?tab=mine',
          lead: tile('書'),
          title: 'Your own kanji',
          sub: 'Create a set and paste in the kanji',
        }),
      ),
      entries,
    );
  }
  const heading = session && findSet(session.id) ? 'Continue studying' : 'Pick up where you left off';
  return h('section', { class: 'sec' }, h('h2', {}, heading), h('div', { class: 'card next' }, entries));
}

/** Small facts about this device that are not progress; kept apart from the state shared with 1.x. */
const UI_KEY = 'kk2.ui';

function uiFlag(name: string): boolean {
  try {
    return !!JSON.parse(localStorage.getItem(UI_KEY) ?? '{}')[name];
  } catch {
    return false;
  }
}

function setUiFlag(name: string): void {
  try {
    const flags = JSON.parse(localStorage.getItem(UI_KEY) ?? '{}');
    flags[name] = 1;
    localStorage.setItem(UI_KEY, JSON.stringify(flags));
  } catch {
    // Nothing is lost if this cannot be stored: the note comes back next time.
  }
}

/**
 * On an iPhone or iPad, in the browser, with progress worth keeping: Safari may remove it, the installed app
 * does not. Said once; "Not now" is remembered.
 */
function keepSafeNote(): HTMLElement | null {
  if (!isIOS() || isStandalone() || uiFlag('iosNote')) return null;
  if (!S.sets.length && !Object.keys(S.stats).length) return null;
  const el = h(
    'div',
    { class: 'card hintcard' },
    h(
      'p',
      {},
      'Safari can clear what a website has stored when it is not opened for seven days. Add Kakitori to the Home Screen to keep your progress.',
    ),
    h(
      'div',
      { class: 'btns' },
      button('Show me how', { onclick: iosInstallSheet }),
      button('Not now', {
        variant: 'ghost',
        onclick: () => {
          setUiFlag('iosNote');
          el.remove();
        },
      }),
    ),
  );
  return el;
}

function ring(done: number): HTMLElement {
  const r = 52;
  const c = 2 * Math.PI * r;
  const part = Math.min(1, done / DAILY_GOAL);
  return h(
    'div',
    { class: 'ring', role: 'img', 'aria-label': `${done} of ${DAILY_GOAL} completed today` },
    svg(
      'svg',
      { viewBox: '0 0 120 120' },
      svg('circle', { cx: 60, cy: 60, r, class: 'ring-track' }),
      // Nothing yet: no arc at all (a zero-length arc with round ends would still show as a dot).
      part > 0
        ? svg('circle', {
            cx: 60,
            cy: 60,
            r,
            class: 'ring-value',
            'stroke-dasharray': `${c * part} ${c}`,
            transform: 'rotate(-90 60 60)',
          })
        : null,
    ),
    h('span', { class: 'ring-label', 'aria-hidden': 'true' }, `${done} / ${DAILY_GOAL}`),
  );
}

/** Monday to Sunday of this week, with a seal on every day the current streak covers. */
function week(now: Date): HTMLElement {
  const today = (now.getDay() + 6) % 7;
  const streak = currentStreak(S, now);
  const last = S.streak?.d;
  const lastOffset = last === dateKey(0, now) ? 0 : last === dateKey(-1, now) ? -1 : null;
  const cells = WEEKDAYS.map((label, i) => {
    const offset = i - today;
    const stamped = lastOffset !== null && streak > 0 && offset <= lastOffset && offset > lastOffset - streak;
    const state = stamped ? 'done' : offset === 0 ? 'today' : offset < 0 ? 'missed' : 'ahead';
    return h(
      'li',
      {
        class: `day day-${state}`,
        'aria-label': `${WEEKDAY_NAMES[i]}: ${stamped ? 'done' : offset === 0 ? 'not yet' : offset < 0 ? 'no session' : 'ahead'}`,
      },
      ja(label, 'span', { class: 'day-name', 'aria-hidden': 'true' }),
      h('span', { class: 'day-mark', 'aria-hidden': 'true' }, stamped ? ja('済') : null),
    );
  });
  return h('ul', { class: 'week', 'aria-label': 'This week' }, cells);
}

function todayBlock(now: Date): HTMLElement {
  const counts = daily(S, now);
  const total = counts.trace + counts.recall + counts.quiz;
  const streak = currentStreak(S, now);
  const doneToday = streakDoneToday(S, now);
  const message = doneToday
    ? 'Done for today. Come back tomorrow to keep it going.'
    : streak
      ? 'Finish a set today to keep your streak alive.'
      : 'Finish a full set today to start a streak.';
  return h(
    'section',
    { class: 'sec today' },
    h('h2', {}, 'Today'),
    h(
      'div',
      { class: 'tally' },
      h(
        'div',
        { class: 'today-row' },
        ring(total),
        h(
          'dl',
          { class: 'ledger' },
          ...(
            [
              ['Trace', counts.trace],
              ['Recall', counts.recall],
              ['Quiz', counts.quiz],
            ] as const
          ).map(([label, n]) => h('div', {}, h('dt', {}, label), h('dd', {}, String(n)))),
        ),
      ),
      note(`Items completed today. The daily goal is ${DAILY_GOAL}.`),
    ),
    h(
      'div',
      { class: `streak${doneToday ? ' streak-done' : ''}` },
      h('p', { class: 'streak-count' }, h('b', {}, String(streak)), ' day streak'),
      week(now),
      note(message),
    ),
  );
}

function setsBlock(): HTMLElement {
  const form = newSetForm((set) => go(`${setPath(set)}/edit`));
  form.el.hidden = true;
  const toggle = button('New set', {
    icon: 'plus',
    attrs: { 'aria-expanded': 'false' },
    onclick: () => {
      form.el.hidden = !form.el.hidden;
      toggle.setAttribute('aria-expanded', String(!form.el.hidden));
      if (!form.el.hidden) form.focus();
    },
  });
  return h(
    'section',
    { class: 'sec' },
    h('div', { class: 'sec-head' }, h('h2', {}, 'Your sets'), toggle),
    form.el,
    S.sets.length
      ? rows(S.sets.map((set) => setRow(set)))
      : h(
          'div',
          { class: 'empty' },
          h('p', { class: 'empty-title' }, 'Your notebook is empty.'),
          note('Create a set and paste in the kanji you want to practise, or start with a small sample.'),
          sampleSetButton((set) => go(setPath(set))),
        ),
  );
}

export function homeScreen(): Screen {
  const el = h('div', { class: 'home' });
  const render = () => {
    const now = new Date();
    el.replaceChildren(
      h(
        'header',
        { class: 'greet' },
        h(
          'p',
          { class: 'greet-title' },
          S.sets.length || S.session || S.last ? 'Good to see you again.' : 'Welcome to Kakitori.',
        ),
        h(
          'p',
          { class: 'jp' },
          ja(S.sets.length || S.session || S.last ? 'おかえり' : 'ようこそ'),
          ' · ',
          ja(japaneseDate(now)),
        ),
      ),
      storageWarning() ?? '',
      keepSafeNote() ?? '',
      nextBlock(),
      todayBlock(now),
      setsBlock(),
      h(
        'footer',
        { class: 'foot' },
        supportNote(),
        h('p', { class: 'note' }, `Version ${__APP_VERSION__} · `, textLink('About & credits', '/settings/about')),
      ),
    );
  };
  render();
  return {
    el,
    title: 'Home',
    jp: 'ホーム',
    tab: 'home',
    actions: [
      h(
        'a',
        { class: 'iconbtn', href: '#/dict', 'data-tab': 'dict', 'aria-label': 'Search the dictionary' },
        icon('search', 22),
      ),
    ],
  };
}
