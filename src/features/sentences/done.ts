// The result of a sentence test, and the same screen again from Past tests.

import type { ScreenContext, ScreenResult } from '../../app/screen';
import { type Child, h, ja } from '../../core/dom';
import { S } from '../../core/store';
import type { SentenceCatScore, SentenceTestRecord, SentenceWordGrade } from '../../core/types';
import { addOneKanji, createSet, findSet, ownSet } from '../../data/sets';
import { percent, troubledKanji } from '../../domain/sentence';
import { button, linkButton, note, seal, section, stat } from '../../ui/kit';
import { wordBlock } from './review';

function wordsOf(record: SentenceTestRecord): SentenceWordGrade[] {
  return record.sentences.flatMap((sentence) => sentence.parts.flatMap((part) => (part.word ? [part.word] : [])));
}

/** Kanji that took several tries. The learner decides whether they join a set. */
function practiseOffer(kanji: string[]): HTMLElement | null {
  if (!kanji.length) return null;
  const status = h('p', { class: 'note' });
  const tell = (text: string): void => {
    status.textContent = text;
  };
  const select = h(
    'select',
    { class: 'input', 'aria-label': 'Set to add these kanji to' },
    S.sets.map((set) => h('option', { value: set.id }, set.name)),
  );
  const add = (): void => {
    const set = ownSet(select.value);
    if (!set) return;
    let added = 0;
    for (const c of kanji) if (addOneKanji(set.id, c)) added++;
    tell(added ? `Added ${added} to ${set.name}.` : `Already in ${set.name}.`);
  };
  const input = h('input', {
    class: 'input',
    type: 'text',
    placeholder: 'Name a new set',
    maxlength: 40,
    'aria-label': 'New set name',
    autocomplete: 'off',
  });
  const create = (): void => {
    const name = input.value.trim();
    if (!name) {
      input.focus();
      return;
    }
    const set = createSet(name, [...kanji]);
    tell(`Created ${set.name}.`);
    input.value = '';
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') create();
  });
  return section(
    'Worth another look',
    h(
      'p',
      { class: 'st-offer', lang: 'ja' },
      kanji.map((c) => ja(c)),
    ),
    note(
      'These took more than one try. The score above does not count that. Add them to a set if you want to practise them.',
    ),
    S.sets.length
      ? h('div', { class: 'newset' }, select, button('Add to set', { variant: 'primary', onclick: add }))
      : null,
    h('div', { class: 'newset' }, input, button('Create set', { onclick: create })),
    status,
  );
}

function catSection(title: string, cat: SentenceCatScore): HTMLElement {
  const pct = percent(cat.correct, cat.total);
  return section(
    title,
    cat.total
      ? h(
          'div',
          { class: 'stats' },
          stat(pct === null ? '—' : `${pct}%`, 'accuracy'),
          stat(`${cat.correct} / ${cat.total}`, 'correct'),
          stat(cat.incorrect, 'incorrect'),
          stat(cat.unanswered, 'unanswered'),
        )
      : note('None in this test.'),
  );
}

function recordOf(id: string): SentenceTestRecord | undefined {
  return (S.shist ?? []).find((record) => record.id === id);
}

export function sentenceDoneScreen(ctx: ScreenContext): ScreenResult {
  const record = recordOf(ctx.params[0] ?? '');
  if (!record) return { redirect: '/' };
  const { score } = record;
  const spelling = score.wordsAnswered > 0 ? `${percent(score.wordsCorrect, score.wordsAnswered) ?? 0}%` : '—';
  const back = findSet(record.setId) ? `/set/${encodeURIComponent(record.setId)}/sentences` : '/kanji?tab=mine';
  const sentences: Child[] = record.sentences.map((sentence, index) =>
    section(
      `Sentence ${index + 1}`,
      // As it is normally written, then the hiragana with each word marked right or wrong.
      sentence.ja ? ja(sentence.ja, 'p', { class: 'st-written' }) : null,
      h(
        'p',
        { class: 'st-line st-result-line' },
        sentence.parts.map((part) =>
          part.word
            ? h(
                'span',
                {
                  class: 'st-word st-static',
                  'data-state': part.word.status === 'skipped' ? 'skip' : part.word.wordOk ? 'ok' : 'bad',
                },
                ja(part.h),
              )
            : ja(part.h),
        ),
      ),
      sentence.en ? h('p', { class: 'st-en' }, sentence.en) : null,
      sentence.parts.map((part) => (part.word ? wordBlock(part.word) : null)),
    ),
  );

  return {
    el: h(
      'div',
      { class: 'stackv st-done' },
      h('div', { class: 'done-head' }, seal(), h('h2', {}, 'Sentence test')),
      note(`${record.setName} · ${record.level}`),
      catSection('Overall', score.overall),
      catSection('Current set kanji', score.set),
      catSection('Previous JLPT kanji', score.prior),
      section(
        'Words',
        h(
          'div',
          { class: 'stats' },
          stat(spelling, 'spelled correctly'),
          stat(`${score.wordsCorrect} / ${score.wordsAnswered}`, 'words'),
          stat(score.okuriganaMisses, 'okurigana misses'),
          stat(score.skippedWords, 'skipped'),
        ),
        score.wrongKanji.length
          ? note(
              'Kanji not written correctly: ',
              score.wrongKanji.map((c, i) => [i ? ' ' : null, ja(c)]),
            )
          : note('No kanji was marked incorrect.'),
        note(
          'A kanji is incorrect only when it was skipped, revealed, or left unfinished. Incorrect kanji come back in Review tomorrow; correct ones count as reviewed.',
        ),
      ),
      practiseOffer(troubledKanji(wordsOf(record))),
      ...sentences,
      linkButton('Back to the set', back, { variant: 'primary', big: true, block: true }),
    ),
    title: 'Sentence test',
    jp: '文章',
    tab: 'kanji',
    up: back,
  };
}
