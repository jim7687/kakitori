// How a checked word is shown again: the form it should have had, what counted, and the strokes.
import { type Child, h, ja, svg } from '../../core/dom';
import type { SentenceCharGrade, SentenceWordGrade } from '../../core/types';
import { note, textLink } from '../../ui/kit';

function inkBox(ch: SentenceCharGrade): HTMLElement | null {
  if (!ch.ink?.length) return null;
  return h(
    'figure',
    { class: 'st-inkfig' },
    svg(
      'svg',
      { class: 'st-ink', viewBox: '0 0 109 109', role: 'img', 'aria-label': `Handwriting for ${ch.c}` },
      ch.ink.map((stroke) =>
        svg('polyline', {
          class: stroke.ok ? '' : 'bad',
          points: stroke.pts.map((p) => p.join(',')).join(' '),
        }),
      ),
    ),
    ja(ch.c, 'figcaption'),
  );
}

export function wordBlock(grade: SentenceWordGrade, extra?: Child): HTMLElement {
  const kanji = grade.chars.filter((ch) => ch.kind === 'kanji');
  return h(
    'div',
    { class: 'st-review' },
    h('p', { class: 'st-form' }, ja(grade.h), ' → ', ja(grade.expected)),
    grade.status === 'skipped'
      ? note('Skipped. The kanji in this word count as unanswered.')
      : note(
          grade.wordOk ? 'The whole word is written correctly.' : 'You wrote ',
          grade.wordOk ? null : ja(grade.shown),
        ),
    grade.okuriganaMiss ? note('The hiragana after the kanji does not match, so the word is not fully correct.') : null,
    kanji.map((ch) =>
      note(
        ja(ch.c),
        ch.result === 'correct'
          ? ' recognised.'
          : ch.result === 'unanswered'
            ? ' unanswered.'
            : ' not written correctly.',
        ch.cat === 'set' ? ' Counted with this set.' : ch.cat === 'prior' ? ' Counted with earlier JLPT kanji.' : '',
      ),
    ),
    grade.status === 'answered' && kanji.some((ch) => ch.result === 'incorrect')
      ? note(
          'Not added to your set. Open ',
          kanji
            .filter((ch) => ch.result === 'incorrect')
            .map((ch, i, all) => [
              i ? (i === all.length - 1 ? ' or ' : ', ') : null,
              textLink(ja(ch.c), `/k/${encodeURIComponent(ch.c)}`),
            ]),
          ' to practise the character on its own.',
        )
      : null,
    h('div', { class: 'st-inks' }, grade.chars.map(inkBox)),
    extra ?? null,
  );
}
