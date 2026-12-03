// The Kanji tab: JLPT levels and the user's own sets, and the groups of one level.
import { setPath } from '../app/actions';
import { go, setLocation } from '../app/router';
import type { Screen, ScreenContext, ScreenResult } from '../app/screen';
import { h, ja } from '../core/dom';
import { S, save } from '../core/store';
import { isLevel, JLPT, LEVELS } from '../data/jlpt';
import { note, progressBar, progressBox, row, rows, storageWarning, tabs } from '../ui/kit';
import { newSetForm, sampleSetButton, setRow } from './sets-common';

type PickTab = 'jlpt' | 'mine';

function levelsPanel(): HTMLElement {
  return h(
    'div',
    { class: 'stackv' },
    rows(
      LEVELS.map(({ level, jp, en }) => {
        const groups = JLPT[level];
        const done = groups.filter((g) => S.jdone[g.id]).length;
        const kanji = groups.reduce((n, g) => n + g.kanji.length, 0);
        return row({
          path: `/kanji/level/${level}`,
          lead: h('span', { class: 'tile tile-level', 'aria-hidden': 'true' }, level),
          title: [level, ' ', ja(jp, 'span', { class: 'jp' }), ' ', h('span', { class: 'en' }, en)],
          sub: [
            `${groups.length} groups · ${kanji} kanji · ${done} / ${groups.length} done`,
            progressBar(done / groups.length, `${level} progress`),
          ],
        });
      }),
    ),
    note(
      'Levels follow Jonathan Waller’s JLPT lists. Each level has only the kanji new at that level, most common first.',
    ),
  );
}

function minePanel(): HTMLElement {
  const form = newSetForm((set) => go(`${setPath(set)}/edit`));
  return h(
    'div',
    { class: 'stackv' },
    form.el,
    S.sets.length
      ? rows(S.sets.map((set) => setRow(set)))
      : h(
          'div',
          { class: 'empty' },
          h('p', { class: 'empty-title' }, 'Your notebook is empty.'),
          note('Name a set above and paste in the kanji you want to practise, or start with a small sample.'),
          sampleSetButton((set) => go(setPath(set))),
        ),
  );
}

export function kanjiScreen(ctx: ScreenContext): Screen {
  const asked = ctx.query.get('tab');
  let tab: PickTab =
    asked === 'mine' || asked === 'jlpt' ? asked : (S.cfg.pickTab ?? (S.sets.length ? 'mine' : 'jlpt'));
  const panel = h('div', { id: 'kanji-panel', role: 'tabpanel' });
  const paint = () => panel.replaceChildren(tab === 'jlpt' ? levelsPanel() : minePanel());
  const bar = tabs<PickTab>(
    'Kanji sets',
    [
      ['jlpt', 'JLPT levels'],
      ['mine', 'Your sets'],
    ],
    tab,
    (id) => {
      tab = id;
      S.cfg.pickTab = id;
      save();
      setLocation(`/kanji?tab=${id}`);
      paint();
    },
    'kanji-panel',
  );
  paint();
  return {
    el: h('div', {}, storageWarning() ?? '', bar.el, panel),
    title: 'Kanji',
    jp: '漢字',
    tab: 'kanji',
  };
}

export function levelScreen(ctx: ScreenContext): ScreenResult {
  const level = ctx.params[0] ?? '';
  if (!isLevel(level)) return { redirect: '/kanji?tab=jlpt' };
  const info = LEVELS.find((l) => l.level === level)!;
  const groups = JLPT[level];
  const done = groups.filter((g) => S.jdone[g.id]).length;
  return {
    el: h(
      'div',
      {},
      note(`${info.en} · ${done} of ${groups.length} groups done`),
      rows(
        groups.map((g) =>
          row({
            path: setPath(g),
            lead: progressBox(S.jdone[g.id] ? 'done' : S.session?.id === g.id ? 'started' : 'none'),
            title: [g.name, ' ', h('span', { class: 'en' }, `${g.kanji.length} kanji`)],
            sub: ja(g.kanji.slice(0, 6).join(' · ') + (g.kanji.length > 6 ? ' …' : ''), 'span', { class: 'preview' }),
          }),
        ),
      ),
    ),
    title: `JLPT ${level}`,
    jp: info.jp,
    tab: 'kanji',
    up: '/kanji?tab=jlpt',
  };
}
