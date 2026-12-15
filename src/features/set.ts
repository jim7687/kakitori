// One kanji set: Learn, Write and Quiz, and the editor for the user's own sets.
import { backToSet, beginSession, discardSession, setPath } from '../app/actions';
import { backTo, go, setLocation } from '../app/router';
import type { ScreenContext, ScreenResult } from '../app/screen';
import { toast } from '../app/toast';
import { type Child, dotted, fill, h, ja, plural } from '../core/dom';
import { icon } from '../core/icons';
import { S, save } from '../core/store';
import { formatDuration } from '../core/time';
import type { Level, SetStats, StudySet } from '../core/types';
import { kanji, kunSummary, onReadings, readingLine } from '../data/kanji';
import {
  addKanjiTo,
  copyToOwnSets,
  deleteSet,
  findSet,
  isOwnSet,
  removeKanjiFrom,
  renameSet,
  setTitle,
} from '../data/sets';
import { itemStatus, missedOf, statsView } from '../domain/session';
import {
  armed,
  button,
  checkbox,
  iconButton,
  linkButton,
  note,
  row,
  rows,
  section,
  segmented,
  stat,
  status,
  statusChip,
  storageWarning,
  tabs,
  tile,
} from '../ui/kit';
import { sentencePanel } from './sentences/setup';

export type SetTab = 'learn' | 'write' | 'quiz' | 'sentences';

/** The four numbers and the "most missed" line under a set. */
export function statsBlock(title: string, stats: SetStats | undefined): HTMLElement | null {
  const view = statsView(stats);
  if (!view) return null;
  return section(
    title,
    h(
      'div',
      { class: 'stats' },
      stat(view.sessions, 'sessions'),
      stat(view.attempts, 'attempts'),
      stat(`${view.correct}%`, 'correct attempts'),
      stat(formatDuration(view.time), 'time studied'),
    ),
    view.hardest.length ? note('Most missed: ', ja(view.hardest.map(([c, n]) => `${c} (${n})`).join('  '))) : null,
  );
}

/** "Session in progress" with Resume and Discard. */
export function sessionPanel(text: string, discarded: () => void): HTMLElement {
  return h(
    'div',
    { class: 'card resume' },
    h('p', {}, h('b', {}, 'Session in progress'), h('small', {}, text)),
    h(
      'div',
      { class: 'btns' },
      linkButton('Resume', '/practice', { variant: 'primary' }),
      // Discarding loses what was written in it, so it takes two taps.
      armed('Discard', 'Tap again to discard', () => {
        discardSession();
        discarded();
      }),
    ),
  );
}

function learnPanel(set: StudySet): Child[] {
  const items = set.kanji;
  if (!items.length) return [note('This set has no kanji yet.')];
  const seen = items.filter((c) => S.seen[c]).length;
  const next = Math.max(
    0,
    items.findIndex((c) => !S.seen[c]),
  );
  const startAt = seen === items.length ? 0 : next;
  const label =
    seen === 0
      ? 'Start learning'
      : seen === items.length
        ? 'Go through them again'
        : ['Continue with ', ja(items[next]!)];
  return [
    note(
      `${seen} of ${items.length} kanji introduced. Meet each kanji one at a time: how it looks, how it is read, how it is written, and words that use it.`,
    ),
    linkButton(label, `/learn/${encodeURIComponent(set.id)}/${startAt}`, {
      variant: 'primary',
      big: true,
      block: true,
    }),
    rows(
      items.map((c, i) => {
        const k = kanji(c);
        return row({
          path: `/learn/${encodeURIComponent(set.id)}/${i}`,
          lead: tile(c),
          title: k?.meanings.slice(0, 3).join(', ') || c,
          // The tick sits in the text, as in the kana lists; the arrow stays, because the row still leads on.
          sub: k
            ? [
                h('span', {}, dotted(readingLine(k) && ja(readingLine(k)), plural(k.strokes, 'stroke'))),
                S.seen[c]
                  ? h('span', { class: 'ticks' }, h('span', { class: 'tick tick-on' }, icon('check', 14), 'Introduced'))
                  : null,
              ]
            : undefined,
        });
      }),
    ),
  ];
}

function writePanel(set: StudySet, rerender: () => void, showLearn: () => void): Child[] {
  const own = isOwnSet(set.id);
  const session = S.session?.id === set.id && S.session.kind === 'study' ? S.session : null;
  const missed = missedOf(S.stats, set);
  const count = S.cfg.missed && missed.length ? missed.length : set.kanji.length;
  const unseen = set.kanji.filter((c) => !S.seen[c]).length;
  const hint = set.kanji.length > 0 && !S.stats[set.id] && unseen >= set.kanji.length / 2;
  const toggle = (key: 'repeatPerfect' | 'shuffle' | 'missed') => (checked: boolean) => {
    S.cfg[key] = checked;
    save();
    rerender();
  };
  return [
    hint
      ? h(
          'div',
          { class: 'card hintcard' },
          h('p', {}, 'New kanji? Meet them one at a time before you practise.'),
          button('Start learning', { onclick: showLearn }),
        )
      : null,
    session ? sessionPanel(`Writing · attempt ${session.i + 1} of ${session.queue.length}`, rerender) : null,
    segmented(
      'Writing mode',
      [
        ['trace', 'Trace'],
        ['recall', 'Recall'],
      ] as const,
      S.cfg.mode,
      (mode) => {
        S.cfg.mode = mode;
        save();
        rerender();
      },
    ),
    note(
      S.cfg.mode === 'recall'
        ? 'Recall: an empty square. You see the meaning, readings and example words, and write the kanji from memory.'
        : 'Trace: write over a faint template with numbered strokes.',
    ),
    h(
      'div',
      { class: 'checks' },
      checkbox('Repeat until perfect', S.cfg.repeatPerfect, toggle('repeatPerfect')),
      checkbox('Shuffle order', S.cfg.shuffle, toggle('shuffle')),
      missed.length
        ? checkbox(
            `Only missed kanji (${missed.length})`,
            S.cfg.missed,
            toggle('missed'),
            'A kanji leaves this list after 3 correct in a row.',
          )
        : null,
    ),
    set.kanji.length
      ? button(session ? `Start over with ${count} kanji` : `Study ${count} kanji`, {
          variant: session ? 'default' : 'primary',
          big: true,
          block: true,
          onclick: () => beginSession(set, 'study'),
        })
      : own
        ? linkButton('Add kanji to study', `${setPath(set)}/edit`, { variant: 'primary', big: true, block: true })
        : null,
    set.ro
      ? [
          h(
            'div',
            { class: 'sec-head' },
            note(`${set.kanji.length} kanji in this group.`),
            button('Copy to Your sets', {
              variant: 'ghost',
              icon: 'copy',
              onclick: () => go(`${setPath(copyToOwnSets(set))}/edit?note=copied`),
            }),
          ),
          ja(set.kanji.join(' '), 'p', { class: 'glyphs' }),
        ]
      : null,
    statsBlock('Writing statistics', S.stats[set.id]),
  ];
}

function quizPanel(set: StudySet, rerender: () => void): Child[] {
  const own = isOwnSet(set.id);
  const session = S.session?.id === set.id && S.session.kind === 'quiz' ? S.session : null;
  const missed = missedOf(S.stats, set);
  const toggle = (key: 'shuffle' | 'missed') => (checked: boolean) => {
    S.cfg[key] = checked;
    save();
    rerender();
  };
  return [
    session ? sessionPanel(`Quiz · question ${session.i + 1} of ${session.queue.length}`, rerender) : null,
    note(
      `Multiple choice: see a meaning and its readings, then pick the matching kanji from four options. ${set.kanji.length} kanji in this set.`,
    ),
    h(
      'div',
      { class: 'checks' },
      checkbox('Shuffle order', S.cfg.shuffle, toggle('shuffle')),
      missed.length
        ? checkbox(
            `Only missed kanji (${missed.length})`,
            S.cfg.missed,
            toggle('missed'),
            'A kanji leaves this list after 3 correct in a row.',
          )
        : null,
    ),
    set.kanji.length
      ? button(session ? 'Start a new quiz' : 'Begin quiz', {
          variant: session ? 'default' : 'primary',
          big: true,
          block: true,
          onclick: () => beginSession(set, 'quiz'),
        })
      : own
        ? linkButton('Add kanji to this set', `${setPath(set)}/edit`, { variant: 'primary', big: true, block: true })
        : null,
    statsBlock('Quiz statistics', S.stats[`${set.id}|quiz`]),
  ];
}

export function setScreen(ctx: ScreenContext): ScreenResult {
  const id = ctx.params[0] ?? '';
  const set = findSet(id);
  // Only a set of the user's own can be gone (deleted here or on another device).
  if (!set) return { redirect: '/kanji?tab=mine' };
  if (set.kana) return { redirect: `/kana/${set.id}` };
  if (set.ro && !set.jlpt) return { redirect: '/' };
  if (S.last !== id) {
    S.last = id;
    save();
  }
  const asked = ctx.params[1];
  let tab: SetTab = asked === 'learn' || asked === 'quiz' || asked === 'sentences' ? asked : 'write';
  let sentenceLevel: Level = set.jlpt ?? 'N5';
  let sentenceCount = 5;
  const panel = h('div', { id: 'set-panel', role: 'tabpanel', class: 'stackv' });
  const paint = (): void => {
    const current = findSet(id) ?? set;
    fill(
      panel,
      tab === 'learn'
        ? learnPanel(current)
        : tab === 'quiz'
          ? quizPanel(current, paint)
          : tab === 'sentences'
            ? sentencePanel(current, sentenceLevel, sentenceCount, (level, count) => {
                sentenceLevel = level;
                sentenceCount = count;
                paint();
              })
            : writePanel(current, paint, () => select('learn')),
    );
  };
  const select = (next: SetTab): void => {
    tab = next;
    bar.select(next);
    setLocation(`/set/${encodeURIComponent(id)}/${next}`);
    paint();
  };
  const bar = tabs<SetTab>(
    'Study modes',
    [
      ['learn', 'Learn'],
      ['write', 'Write'],
      ['quiz', 'Quiz'],
      ['sentences', 'Sentences\n(Beta)'],
    ],
    tab,
    select,
    'set-panel',
  );
  paint();
  const own = isOwnSet(id);
  return {
    el: h('div', {}, storageWarning() ?? '', bar.el, panel),
    title: setTitle(set),
    tab: 'kanji',
    up: set.jlpt ? `/kanji/level/${set.jlpt}` : '/kanji?tab=mine',
    actions: own ? [h('a', { class: 'btn btn-ghost btn-bar', href: `#${setPath(set)}/edit` }, 'Edit')] : undefined,
  };
}

export function editScreen(ctx: ScreenContext): ScreenResult {
  const id = ctx.params[0] ?? '';
  if (!isOwnSet(id)) return { redirect: findSet(id) ? `/set/${encodeURIComponent(id)}` : '/kanji?tab=mine' };
  const message = status(ctx.query.get('note') === 'copied' ? 'Copied. You can edit this set freely.' : '');
  const list = h('ul', { class: 'kanji-list' });

  const paintList = (): void => {
    const set = findSet(id);
    if (!set) return;
    list.replaceChildren(
      ...set.kanji.map((c) => {
        const k = kanji(c);
        return h(
          'li',
          {},
          tile(c),
          h(
            'div',
            { class: 'row-main' },
            h('b', {}, k?.meanings.slice(0, 3).join(', ') || c),
            k
              ? h(
                  'small',
                  {},
                  dotted(
                    h('span', {}, 'On ', ja(onReadings(k).join('、') || '–')),
                    h('span', {}, 'Kun ', ja(kunSummary(k) || '–')),
                    plural(k.strokes, 'stroke'),
                  ),
                )
              : null,
            statusChip(itemStatus(S.stats, id, c)),
          ),
          iconButton('x', `Remove ${c}`, () => {
            removeKanjiFrom(id, c);
            message.textContent = `Removed ${c}.`;
            paintList();
          }),
        );
      }),
    );
  };

  const name = h('input', {
    class: 'input input-title',
    type: 'text',
    value: findSet(id)!.name,
    maxlength: 40,
    'aria-label': 'Set name',
    enterkeyhint: 'done',
    autocomplete: 'off',
    onchange: () => {
      renameSet(id, name.value);
      name.value = findSet(id)?.name ?? name.value;
    },
  });
  const paste = h('textarea', {
    class: 'input',
    rows: 2,
    placeholder: 'Paste kanji here, e.g. 日本語学校先生',
    'aria-label': 'Paste kanji',
    lang: 'ja',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
  });
  /** Adds what is in the box to the set. Returns what to tell the user, or nothing if the box was empty. */
  const add = (): string => {
    if (!paste.value.trim()) return '';
    const { added, skipped } = addKanjiTo(id, paste.value);
    paste.value = '';
    message.textContent =
      `Added ${added} new kanji.` +
      (skipped ? ` Ignored ${skipped} characters that aren’t in the kanji data (kana, punctuation, rare kanji).` : '');
    paintList();
    return message.textContent;
  };
  // Pasted text is added at once; typed text waits for the button.
  paste.addEventListener('paste', () => setTimeout(add, 0));
  paintList();

  return {
    el: h(
      'div',
      { class: 'stackv' },
      name,
      storageWarning() ?? '',
      paste,
      h('div', { class: 'btns' }, button('Add pasted kanji', { onclick: add })),
      message,
      list,
      h(
        'div',
        { class: 'btns' },
        armed(
          'Delete set',
          'Tap again to delete',
          () => {
            deleteSet(id);
            // Past the set's own screen, which is gone too, to the list it was opened from.
            backTo('/kanji?tab=mine');
          },
          { variant: 'danger', icon: 'trash' },
        ),
      ),
    ),
    title: 'Edit set',
    tab: 'kanji',
    up: `/set/${encodeURIComponent(id)}`,
    actions: [
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-ghost btn-bar',
          onclick: () => {
            // Kanji still waiting in the box belong to the set too.
            const added = add();
            const set = findSet(id);
            if (!set) return;
            // To the set, in place of this screen: Back from there is the list, not the editor again.
            backToSet(set);
            if (added) toast(added);
          },
        },
        'Done',
      ),
    ],
  };
}
