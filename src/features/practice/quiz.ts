// One multiple-choice question: the card, four choices, and what the right answer was.
import { type Child, fill, h, ja } from '../../core/dom';
import { icon } from '../../core/icons';
import { buzz } from '../../core/platform';
import { S } from '../../core/store';
import { KANA } from '../../data/kana';
import { kanji, kunSummary, onReadings } from '../../data/kanji';
import {
  type KanaQuestion,
  type KanjiQuestion,
  kanaQuestion,
  kanjiQuestion,
  quizReading,
  wordQuestion,
} from '../../domain/quiz';
import { button } from '../../ui/kit';
import type { PracticeHost, PracticeView } from './types';

type Question = KanjiQuestion | KanaQuestion;

/** What the card shows while the question is open. */
function asked(q: Question): Child {
  if (q.kind === 'kanji') {
    const k = kanji(q.item);
    if (q.word) return [ja(q.word[0], 'p', { class: 'q-big q-big-word' }), h('p', { class: 'q-sub' }, q.word[2])];
    return q.type === 'kanji'
      ? [
          h('p', { class: 'q-big q-big-text' }, k?.meanings.slice(0, 3).join(', ') ?? ''),
          ja(quizReading(q.item), 'p', { class: 'q-sub' }),
        ]
      : ja(q.item, 'p', { class: 'q-big' });
  }
  const info = KANA.get(q.item)!;
  return q.dir === 'k2r'
    ? ja(q.item, 'p', { class: `q-big${q.word ? ' q-big-word' : ''}` })
    : h('p', { class: 'q-big q-big-text' }, info.m || info.r);
}

/** What the card shows once the question is answered: the item with everything about it. */
function explained(q: Question): Child {
  if (q.kind === 'kanji') {
    const k = kanji(q.item);
    const word = q.word ?? k?.words[0];
    return [
      ja(q.item, 'p', { class: 'q-big' }),
      h('p', { class: 'q-meaning' }, k?.meanings.join(', ') ?? ''),
      k
        ? h(
            'p',
            { class: 'q-sub' },
            'On’yomi: ',
            ja(onReadings(k).join('、') || '–'),
            ' · Kun’yomi: ',
            ja(kunSummary(k) || '–'),
          )
        : null,
      word ? h('p', { class: 'q-sub' }, ja(`${word[0]} ${word[1]}`), ` – ${word[2]}`) : null,
    ];
  }
  const info = KANA.get(q.item)!;
  return [
    ja(q.item, 'p', { class: `q-big${q.word ? ' q-big-word' : ''}` }),
    h('p', { class: 'q-meaning' }, info.r),
    info.m ? h('p', { class: 'q-sub' }, info.m) : null,
  ];
}

export function quizView(host: PracticeHost, item: string): PracticeView {
  const { rt, set } = host;
  // About one kanji question in four asks how a word with it is read, when it has such a word.
  const q: Question = KANA.has(item)
    ? kanaQuestion(item, rt.pool, set.kana, S.cfg.kdir)
    : ((Math.random() < 0.25 ? wordQuestion(item, rt.pool) : null) ?? kanjiQuestion(item, rt.pool));
  // The choices are Japanese when the answer is a kanji or a kana.
  const japanese = q.kind === 'kanji' ? q.type !== 'meaning' : q.dir === 'r2k';
  const glyphs = q.kind === 'kanji' ? q.type === 'kanji' : q.dir === 'r2k';
  let answered = false;
  let wrong = false;

  const card = h('div', { class: 'q-card' }, asked(q), h('p', { class: 'q-question' }, q.question));
  const message = h('p', { class: 'q-msg', role: 'status' });
  const next = button('Next', {
    variant: 'primary',
    big: true,
    iconEnd: 'right',
    onclick: () => host.commit(item, wrong),
  });
  next.classList.add('q-next');
  next.hidden = true;

  const choices = q.options.map((option, i) => {
    const b = h(
      'button',
      {
        type: 'button',
        class: `choice${glyphs ? ' choice-glyph' : ''}`,
        'aria-keyshortcuts': String(i + 1),
        onclick: () => answer(i),
      },
      h('kbd', { 'aria-hidden': 'true' }, String(i + 1)),
      japanese ? ja(option.label, 'span', { class: 'choice-text' }) : h('span', { class: 'choice-text' }, option.label),
      h('span', { class: 'choice-mark', 'aria-hidden': 'true' }),
    );
    return b;
  });

  function answer(index: number): void {
    const chosen = q.options[index];
    if (answered || !chosen) return;
    answered = true;
    wrong = chosen.item !== q.item;
    q.options.forEach((option, i) => {
      const b = choices[i]!;
      const right = option.label === q.answer;
      if (right) b.dataset.state = 'ok';
      else if (i === index) b.dataset.state = 'bad';
      b.querySelector('.choice-mark')?.replaceChildren(right ? icon('check', 18) : i === index ? icon('x', 18) : '');
      // The marks are pictures: say in words which one was right and which was picked.
      if (right || i === index)
        b.append(h('span', { class: 'sr-only' }, right ? ' (correct answer)' : ' (your answer)'));
      b.disabled = true;
    });
    if (wrong) buzz();
    fill(card, explained(q));
    card.classList.add('q-card-answer');
    fill(
      message,
      wrong
        ? [
            'Not quite: the answer is ',
            japanese ? ja(q.answer, 'span') : q.answer,
            `. This ${q.kind === 'kanji' ? 'kanji' : 'one'} comes back at the end.`,
          ]
        : 'Correct.',
    );
    message.dataset.tone = wrong ? 'bad' : 'ok';
    next.hidden = false;
    next.focus({ preventScroll: true });
  }

  const el = h(
    'div',
    { class: 'q-view' },
    card,
    h(
      'div',
      { class: `q-choices${glyphs ? ' q-choices-glyph' : ''}`, role: 'group', 'aria-label': 'Answers' },
      choices,
    ),
    h('div', { class: 'q-feedback' }, message, next),
  );

  return {
    el,
    onKey(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^[1-4]$/.test(event.key)) answer(Number(event.key) - 1);
      else if (event.key === 'Enter' && answered) {
        const target = event.target as Element | null;
        if (!target?.closest?.('button, a')) host.commit(item, wrong);
      }
    },
  };
}
