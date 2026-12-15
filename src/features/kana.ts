// The Kana tab: the two syllabaries group by group, and one group with its writing test and its quiz.
import { beginKanaMix, beginSession, setPath, writtenGroups } from '../app/actions';
import { setLocation } from '../app/router';
import type { Screen, ScreenContext, ScreenResult } from '../app/screen';
import { type Child, fill, h, ja } from '../core/dom';
import { icon } from '../core/icons';
import { S, save } from '../core/store';
import type { Script, StudySet } from '../core/types';
import { KANA, KANA_SECTIONS, KANA_SETS, romajiOf } from '../data/kana';
import { nextGroup } from '../data/sets';
import { missedOf, plannedItems } from '../domain/session';
import {
  button,
  canSpeak,
  checkbox,
  note,
  type Progress,
  progressBox,
  row,
  rows,
  section,
  segmented,
  speak,
  storageWarning,
  tabs,
  textLink,
} from '../ui/kit';
import { openSheet } from '../ui/sheet';
import { strokeGuideLater } from './kanji-card';
import { sessionPanel, statsBlock } from './set';

type KanaTab = 'write' | 'quiz';

const SCRIPTS: Record<Script, { en: string; jp: string }> = {
  h: { en: 'Hiragana', jp: 'ひらがな' },
  k: { en: 'Katakana', jp: 'カタカナ' },
};

/** A group of words, not of single kana. */
const isWords = (set: StudySet): boolean => !!KANA.get(set.kanji[0] ?? '')?.w;

/** "Writing" and "Quiz", each ticked once it has been finished. */
function marks(set: StudySet): HTMLElement {
  const done = S.kdone[set.id] ?? {};
  const mark = (label: string, on: boolean): HTMLElement =>
    h(
      'span',
      { class: `tick${on ? ' tick-on' : ''}` },
      on ? icon('check', 14) : null,
      label,
      h('span', { class: 'sr' }, on ? ' finished' : ' not finished yet'),
    );
  return h('span', { class: 'ticks' }, mark('Writing', !!done.w), mark('Quiz', !!done.q));
}

/** Inside a group: says that the test of this tab has been finished before. */
function finished(set: StudySet, tab: KanaTab): HTMLElement | null {
  const done = S.kdone[set.id];
  if (!(tab === 'quiz' ? done?.q : done?.w)) return null;
  return h(
    'p',
    { class: 'tick tick-on tick-line' },
    icon('check', 16),
    tab === 'quiz' ? 'You have finished this quiz.' : 'You have finished this writing test.',
  );
}

function groupProgress(set: StudySet): Progress {
  const done = S.kdone[set.id];
  if (done?.w && done.q) return 'done';
  return done?.w || done?.q || S.session?.id === set.id ? 'started' : 'none';
}

/** A mixed review of the rows already written, offered once there is at least one. */
function mixPanel(script: Script): Child {
  const groups = writtenGroups(script);
  if (!groups.length) return null;
  return section(
    'Mixed review',
    note(
      `Kana from the ${groups.length === 1 ? 'group' : `${groups.length} groups`} you have written, mixed together and written from memory. The ones you missed come first.`,
    ),
    button('Start a mixed review', { variant: 'primary', block: true, onclick: () => beginKanaMix(script) }),
  );
}

function scriptPanel(script: Script): Child[] {
  return [mixPanel(script), ...scriptSections(script)];
}

function scriptSections(script: Script): Child[] {
  return KANA_SECTIONS[script].map((group) =>
    section(
      [group.title, ' ', ja(group.jp, 'span', { class: 'jp' })],
      rows(
        group.sets.map((set) =>
          row({
            path: setPath(set),
            lead: progressBox(groupProgress(set)),
            title: set.name,
            sub: [
              ja(set.kanji.slice(0, 8).join(' ') + (set.kanji.length > 8 ? ' …' : ''), 'span', { class: 'preview' }),
              marks(set),
            ],
          }),
        ),
      ),
    ),
  );
}

export function kanaScreen(ctx: ScreenContext): Screen {
  const asked = ctx.query.get('s');
  let script: Script = asked === 'h' || asked === 'k' ? asked : S.cfg.kscript === 'k' ? 'k' : 'h';
  const panel = h('div', { id: 'kana-panel', role: 'tabpanel' });
  const paint = (): void => fill(panel, scriptPanel(script));
  const bar = tabs<Script>(
    'Script',
    [
      ['h', SCRIPTS.h.en, SCRIPTS.h.jp],
      ['k', SCRIPTS.k.en, SCRIPTS.k.jp],
    ],
    script,
    (id) => {
      script = id;
      S.cfg.kscript = id;
      save();
      setLocation(`/kana?s=${id}`);
      paint();
    },
    'kana-panel',
  );
  paint();
  return {
    el: h(
      'div',
      {},
      storageWarning() ?? '',
      note('The two Japanese syllabaries, row by row. Each group has a writing test and a quiz.'),
      bar.el,
      panel,
    ),
    title: 'Kana',
    jp: 'かな',
    tab: 'kana',
  };
}

/** One kana or word of a group, opened from its tile: how it sounds and how it is written. */
function aboutKana(item: string): void {
  const info = KANA.get(item);
  if (!info) return;
  const chars = [...item];
  const listen = canSpeak() ? button('Listen', { icon: 'volume', onclick: () => speak(item) }) : null;
  openSheet({
    title: info.w ? 'About this word' : 'About this kana',
    content: h(
      'article',
      { class: 'kcard' },
      h(
        'div',
        { class: 'kcard-head' },
        ja(item, 'p', { class: `kcard-glyph${info.w ? ' kcard-word' : ''}` }),
        h(
          'div',
          { class: 'kcard-facts' },
          h('p', { class: 'kcard-meaning' }, info.m ?? info.r),
          info.m ? note(info.r) : null,
          listen ? h('div', { class: 'btns' }, listen) : null,
        ),
      ),
      info.w
        ? [
            h('h2', {}, 'Kana in this word'),
            h(
              'p',
              { class: 'w-strip' },
              chars.map((c) => h('span', {}, ja(c), h('small', {}, romajiOf(c)))),
            ),
          ]
        : chars.map((c) => [
            h('h2', {}, chars.length > 1 ? ['Stroke order of ', ja(c)] : 'Stroke order'),
            strokeGuideLater(c),
          ]),
    ),
  });
}

function tiles(set: StudySet): HTMLElement {
  const kind = isWords(set) ? ' ktiles-words' : [...(set.kanji[0] ?? '')].length > 1 ? ' ktiles-combos' : '';
  return h(
    'ul',
    { class: `ktiles${kind}` },
    set.kanji.map((item) => {
      const info = KANA.get(item);
      return h(
        'li',
        {},
        h(
          'button',
          { type: 'button', class: 'ktile', onclick: () => aboutKana(item) },
          ja(item, 'b'),
          h('small', {}, info?.r ?? ''),
          info?.m ? h('small', { class: 'ktile-meaning' }, info.m) : null,
        ),
      );
    }),
  );
}

function options(set: StudySet, rerender: () => void, repeat: boolean): HTMLElement {
  const missed = missedOf(S.stats, set);
  const toggle = (key: 'repeatPerfect' | 'shuffle' | 'missed') => (checked: boolean) => {
    S.cfg[key] = checked;
    save();
    rerender();
  };
  return h(
    'div',
    { class: 'checks' },
    repeat ? checkbox('Repeat until perfect', S.cfg.repeatPerfect, toggle('repeatPerfect')) : null,
    checkbox('Shuffle order', S.cfg.shuffle, toggle('shuffle')),
    missed.length
      ? checkbox(
          `Only missed ones (${missed.length})`,
          S.cfg.missed,
          toggle('missed'),
          'An item leaves this list after 3 correct in a row.',
        )
      : null,
  );
}

function writePanel(set: StudySet, rerender: () => void): Child[] {
  const words = isWords(set);
  const session = S.session?.id === set.id && S.session.kind === 'study' ? S.session : null;
  const count = plannedItems(S, set).length;
  const unit = words ? (count === 1 ? 'word' : 'words') : 'kana';
  return [
    finished(set, 'write'),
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
        ? `Recall: an empty square. You see the sound${words ? ' and the meaning' : ''}, and write the kana from memory.`
        : 'Trace: write over a faint template with numbered strokes.',
    ),
    options(set, rerender, true),
    button(session ? `Start over with ${count} ${unit}` : `Write ${count} ${unit}`, {
      variant: session ? 'default' : 'primary',
      big: true,
      block: true,
      onclick: () => beginSession(set, 'study'),
    }),
    statsBlock('Writing statistics', S.stats[set.id]),
  ];
}

function quizPanel(set: StudySet, rerender: () => void): Child[] {
  const words = isWords(set);
  const session = S.session?.id === set.id && S.session.kind === 'quiz' ? S.session : null;
  return [
    finished(set, 'quiz'),
    session ? sessionPanel(`Quiz · question ${session.i + 1} of ${session.queue.length}`, rerender) : null,
    segmented(
      'Direction',
      [
        ['mix', 'Mixed'],
        ['k2r', words ? 'Word → meaning' : 'Kana → rōmaji'],
        ['r2k', words ? 'Meaning → word' : 'Rōmaji → kana'],
      ] as const,
      S.cfg.kdir,
      (direction) => {
        S.cfg.kdir = direction;
        save();
      },
    ),
    note(
      words
        ? 'Multiple choice: match each word with its meaning.'
        : 'Multiple choice: match each kana with its sound in rōmaji.',
    ),
    options(set, rerender, false),
    button(session ? 'Start a new quiz' : 'Begin quiz', {
      variant: session ? 'default' : 'primary',
      big: true,
      block: true,
      onclick: () => beginSession(set, 'quiz'),
    }),
    statsBlock('Quiz statistics', S.stats[`${set.id}|quiz`]),
  ];
}

export function kanaSetScreen(ctx: ScreenContext): ScreenResult {
  const id = ctx.params[0] ?? '';
  const set = KANA_SETS.get(id);
  if (!set?.kana) return { redirect: '/kana' };
  const script = set.kana;
  if (S.last !== id || S.cfg.kscript !== script) {
    S.last = id;
    S.cfg.kscript = script;
    save();
  }
  let tab: KanaTab = ctx.params[1] === 'quiz' ? 'quiz' : 'write';
  const panel = h('div', { id: 'kana-set-panel', role: 'tabpanel', class: 'stackv' });
  const paint = (): void => fill(panel, tab === 'quiz' ? quizPanel(set, paint) : writePanel(set, paint));
  const bar = tabs<KanaTab>(
    'Study modes',
    [
      ['write', 'Write'],
      ['quiz', 'Quiz'],
    ],
    tab,
    (next) => {
      tab = next;
      setLocation(setPath(set, next === 'quiz' ? 'quiz' : undefined));
      paint();
    },
    'kana-set-panel',
  );
  paint();
  const next = nextGroup(set);
  const words = isWords(set);
  return {
    el: h(
      'div',
      {},
      storageWarning() ?? '',
      // A row of kana fits above the tests. A list of words is long, so it follows them.
      words
        ? null
        : h('div', { class: 'stackv' }, note('Tap a kana to hear it and see how it is written.'), tiles(set)),
      bar.el,
      panel,
      words ? section('Words in this group', note('Tap a word to hear it and see its kana.'), tiles(set)) : null,
      next
        ? note(
            next.kana === set.kana ? 'Next group: ' : 'Next: katakana, ',
            textLink(next.name, setPath(next), { 'data-replace': true }),
          )
        : null,
    ),
    title: set.name,
    jp: SCRIPTS[script].jp,
    tab: 'kana',
    up: `/kana?s=${script}`,
  };
}
