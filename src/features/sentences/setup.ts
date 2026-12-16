// The Sentences tab of a kanji set: which set, which earlier JLPT levels, how many sentences.
import { go } from '../../app/router';
import { type Child, h } from '../../core/dom';
import { S, save } from '../../core/store';
import { dayNumber } from '../../core/time';
import type { Level, StudySet } from '../../core/types';
import { JLPT, LEVELS } from '../../data/jlpt';
import { setTitle } from '../../data/sets';
import {
  beginRun,
  countChoices,
  countMatching,
  loadSentenceExamples,
  percent,
  practiceWeight,
  sentenceExamplesReady,
} from '../../domain/sentence';
import { button, linkButton, note, row, rows, section, segmented } from '../../ui/kit';
import { openSheet } from '../../ui/sheet';

export function sentencePanel(
  set: StudySet,
  level: Level,
  count: number,
  change: (level: Level, count: number) => void,
): Child[] {
  if (!sentenceExamplesReady()) {
    const status = note('Loading example sentences.');
    const retry = button('Try again', { onclick: () => change(level, count) });
    retry.hidden = true;
    void loadSentenceExamples().then(
      () => {
        if (status.isConnected) change(level, count);
      },
      () => {
        if (!status.isConnected) return;
        status.textContent = 'The example sentences could not be loaded. Check your connection and try again.';
        retry.hidden = false;
      },
    );
    return [status, retry];
  }
  const available = countMatching(set.kanji, level);
  const choices = countChoices(available);
  const use = choices.includes(count) ? count : (choices.at(-1) ?? 0);
  const running = S.stest;
  const history = (S.shist ?? []).slice(0, 8);

  const start = (): void => {
    const run = beginRun({
      setId: set.id,
      setName: setTitle(set),
      kanji: set.kanji,
      level,
      count: use,
      now: Date.now(),
      weight: practiceWeight(S.srs, dayNumber()),
    });
    if (!run) return;
    S.stest = run;
    save();
    go('/sentence');
  };
  const confirmStart = (): void => {
    const sheet = openSheet({
      title: 'Sentence tests are in beta',
      content: [
        note(
          'This feature is still being tested and is available as a beta. Sentences or readings may be wrong, and the app may not work correctly.',
        ),
        button('Start', {
          variant: 'primary',
          block: true,
          onclick: () => {
            sheet.close();
            start();
          },
        }),
      ],
    });
  };

  const select = h(
    'select',
    {
      class: 'input',
      'aria-label': 'Kanji set',
      onchange: () => {
        if (select.value && select.value !== set.id) go(`/set/${encodeURIComponent(select.value)}/sentences`);
      },
    },
    S.sets.length
      ? h(
          'optgroup',
          { label: 'Your sets' },
          S.sets.map((item) => h('option', { value: item.id, selected: item.id === set.id }, item.name)),
        )
      : null,
    LEVELS.map(({ level: lv }) =>
      h(
        'optgroup',
        { label: `JLPT ${lv}` },
        JLPT[lv].map((item) => h('option', { value: item.id, selected: item.id === set.id }, item.name)),
      ),
    ),
  );

  return [
    note(
      'A sentence is shown in hiragana. You tap a word and write it the way it is spelled, kanji and the hiragana that stays hiragana. Words can be answered in any order, and a word you skip counts as unanswered.',
    ),
    h('label', { class: 'st-field' }, 'Kanji set', select),
    segmented(
      'JLPT level you are on',
      LEVELS.map((item) => [item.level, item.level] as const),
      level,
      (next) => change(next, count),
    ),
    note(
      'Every sentence uses at least one kanji from this set. A few are written for the app; the rest are example sentences. A kanji with no real sentence yet is left out. Other words are underlined only when their kanji are from a lower level: N5 adds none, N4 adds N5, N3 adds N5 and N4, N2 adds those plus N3, and N1 adds those plus N2.',
    ),
    available
      ? note(
          `${available === 1 ? '1 sentence uses' : `${available} sentences use`} kanji from this set at ${level}.`,
          available > 1
            ? ' Each test picks from them, kanji due for review or missed before first, so the next test is a different one.'
            : '',
        )
      : note(
          'None of these kanji can be asked at this level yet. A word is left out when it also needs a kanji from the level you are on, or from a higher one. Try the next level up.',
        ),
    choices.length > 1
      ? segmented(
          'Number of sentences',
          choices.map((n) => [String(n), String(n)] as const),
          String(use),
          (next) => change(level, Number(next)),
        )
      : null,
    running
      ? note(
          running.setId === set.id
            ? 'A sentence test from this set is still open. Starting a new one discards it.'
            : `A sentence test from ${running.setName} is still open. Starting a new one discards it.`,
        )
      : null,
    running
      ? h(
          'div',
          { class: 'btns' },
          linkButton('Resume test', '/sentence', { variant: 'primary' }),
          button('Discard test', {
            onclick: () => {
              delete S.stest;
              save();
              change(level, count);
            },
          }),
        )
      : null,
    available
      ? button(running ? 'Start a new test' : `Start ${use === 1 ? '1 sentence' : `${use} sentences`}`, {
          variant: running ? 'default' : 'primary',
          big: true,
          block: true,
          onclick: confirmStart,
        })
      : null,
    history.length
      ? section(
          'Past tests',
          rows(
            history.map((record) => {
              const pct = percent(record.score.overall.correct, record.score.overall.total);
              const when = new Date(record.t).toLocaleDateString('en', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              });
              return row({
                path: `/sentence/done/${encodeURIComponent(record.id)}`,
                title: record.setName,
                sub: `${when} · ${record.level} · ${pct === null ? 'no kanji scored' : `${pct}%`}`,
              });
            }),
          ),
        )
      : null,
  ];
}
