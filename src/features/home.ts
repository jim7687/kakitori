// Home: today's page. What to do next comes first, then today's tally and the streak, then the sets.
import { beginReview, setPath } from '../app/actions';
import { go } from '../app/router';
import type { Screen } from '../app/screen';
import { supportNote } from '../app/shell';
import { h, ja, mixed, plural, svg } from '../core/dom';
import { icon } from '../core/icons';
import { S } from '../core/store';
import { dateKey, dayNumber } from '../core/time';
import { isKanji } from '../data/kanji';
import { findSet, lastSet, REVIEW_ID } from '../data/sets';
import { nextReview, reviewSummary } from '../domain/srs';
import { currentStreak, daily, dailyGoal, streakDoneToday } from '../domain/streak';
import { button, linkButton, note, progressBar, row, rows, storageWarning, textLink, tile } from '../ui/kit';
import { backupCard } from './backup-card';
import { installCard } from './install';
import { newSetForm, sampleSetButton, setRow } from './sets-common';
import { reconnectNote } from './sync-settings';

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
          h('b', {}, mixed(set.jlpt ? `JLPT ${set.name}` : set.name)),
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
            h('p', {}, h('b', {}, 'Review'), ` Nothing is due right now. ${upcoming()}`),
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

/** Nothing studied yet on this device: no set, no session, nothing opened, nothing scheduled. */
const firstVisit = (): boolean =>
  !S.sets.length && !S.session && !S.last && !Object.keys(S.srs).length && !Object.keys(S.stats).length;

/** For a first visit: the way through, in four short steps. It goes once something has been studied. */
function howItWorks(): HTMLElement {
  const step = (title: string, text: string): HTMLElement => h('li', {}, h('b', {}, title), ' ', text);
  return h(
    'section',
    { class: 'sec' },
    h('h2', {}, 'How Kakitori works'),
    h(
      'ol',
      { class: 'how' },
      step('Trace.', 'Write each character over a faint template, stroke by stroke, in the right order.'),
      step('Write it from memory.', 'The board is empty this time; Reveal shows the strokes if you are stuck.'),
      step('Take the quiz.', 'Readings and meanings, four choices each.'),
      step(
        'Review.',
        'What you wrote from memory comes back on Home when it is time, a day later, then a few days, then weeks.',
      ),
    ),
    note(
      'Everything stays on this device; there is no account to make. You can save a backup or sync with Google Drive in Settings.',
    ),
  );
}

/** When the next review comes, in a few words. */
function upcoming(): string {
  const next = nextReview(S.srs, dayNumber(), isKanji);
  if (!next) return 'Kanji you have written from memory return here when it is time.';
  const when = next.inDays === 1 ? 'tomorrow' : `in ${next.inDays} days`;
  return `Next: ${plural(next.count, 'kanji', 'kanji')} ${when}.`;
}

function ring(done: number): HTMLElement {
  const r = 52;
  const c = 2 * Math.PI * r;
  const part = Math.min(1, done / dailyGoal(S.cfg));
  return h(
    'div',
    { class: 'ring', role: 'img', 'aria-label': `${done} of ${dailyGoal(S.cfg)} completed today` },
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
    h('span', { class: 'ring-label', 'aria-hidden': 'true' }, `${done} / ${dailyGoal(S.cfg)}`),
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
      note(`Items completed today. The daily goal is ${dailyGoal(S.cfg)}.`),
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
  const installing = installCard();
  const reconnect = reconnectNote();
  const backup = backupCard([installing.el, reconnect.el]);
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
      // What to do next comes first; offers about the app itself come after it.
      nextBlock(),
      firstVisit() ? howItWorks() : '',
      reconnect.el,
      installing.el,
      backup.el,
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
    dispose: () => {
      installing.stop();
      reconnect.stop();
      backup.stop();
    },
    actions: [
      h(
        'a',
        { class: 'iconbtn', href: '#/dict', 'data-tab': 'dict', 'aria-label': 'Search the dictionary' },
        icon('search', 22),
      ),
    ],
  };
}
