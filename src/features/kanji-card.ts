// Everything about one kanji on a card: readings, how it is written, example words. Shown in Learn, on
// the kanji's dictionary page, and (partly hidden) in the Info sheet while writing from memory.
import { type Child, h, ja, mixed, plural } from '../core/dom';
import { S } from '../core/store';
import { LEVEL_OF } from '../data/jlpt';
import { type KanjiInfo, kanji, kunReadings, onReadings } from '../data/kanji';
import { loadStrokes, strokesReady } from '../data/strokes';
import { splitReading } from '../domain/readings';
import { button, note, readingList, skeleton, speakButton } from '../ui/kit';
import { strokeAnimation, strokeSteps } from '../ui/strokes';

/** Stroke by stroke, then the whole character being written. Null when there is no stroke data. */
export function strokeGuide(c: string): HTMLElement | null {
  const steps = strokeSteps(c);
  const animation = strokeAnimation(c);
  if (!steps || !animation) return null;
  const stage = h('div', { class: 'anim-box', hidden: true }, animation.el);
  return h(
    'div',
    { class: 'guide' },
    steps,
    h(
      'div',
      { class: 'btns' },
      button('Watch it written', {
        icon: 'play',
        onclick: () => {
          stage.hidden = false;
          animation.play();
        },
      }),
    ),
    stage,
  );
}

/** The stroke guide, loading the stroke data first when it is not in memory yet. */
export function strokeGuideLater(c: string): HTMLElement {
  const box = h('div', {});
  const paint = (): void => box.replaceChildren(strokeGuide(c) ?? note('No stroke data for this character.'));
  if (strokesReady([c])) paint();
  else {
    box.append(skeleton(2));
    loadStrokes([c]).then(paint, () => box.replaceChildren(note('The stroke data could not be loaded.')));
  }
  return box;
}

/** "ニチ、ジツ" with a "+N" for the rest, or a dash. */
function readingRow(label: string, readings: string[]): HTMLElement {
  return h('div', { class: 'reading' }, h('dt', {}, label), h('dd', {}, readingList(readings)));
}

function exampleWords(k: KanjiInfo, hidden: boolean): Child {
  if (!k.words.length) return note('No common example words found for this kanji.');
  return h(
    'ul',
    { class: 'words' },
    k.words.map(([word, reading, gloss]) => {
      const parts = hidden ? null : splitReading(reading, k);
      return h(
        'li',
        {},
        h(
          'span',
          { class: 'word-text' },
          // Until the kanji is written, it is a blank in every word.
          ja(hidden ? word.split(k.c).join('○') : word, 'b'),
          ' ',
          ja(parts ? [parts[0], h('mark', { class: 'hl' }, parts[1]), parts[2]] : reading, 'span', {
            class: 'word-reading',
          }),
          h('span', { class: 'word-gloss' }, mixed(gloss)),
        ),
        speakButton(reading),
      );
    }),
  );
}

export interface KanjiCardOptions {
  /** Recall, before the answer: the character, its stroke count and its strokes stay hidden. */
  hidden?: boolean;
  /** Every meaning; the default is the first three. */
  allMeanings?: boolean;
  /** Show the learner's own note on it, once the kanji is not hidden. */
  note?: boolean;
}

export function kanjiCard(c: string, options: KanjiCardOptions = {}): HTMLElement {
  const k = kanji(c);
  if (!k) return h('article', { class: 'kcard' }, note('This kanji is not in the data.'));
  const hidden = !!options.hidden;
  const level = LEVEL_OF.get(c);
  const meanings = options.allMeanings ? k.meanings : k.meanings.slice(0, 3);
  return h(
    'article',
    { class: 'kcard' },
    h(
      'div',
      { class: 'kcard-head' },
      hidden
        ? ja('？', 'p', { class: 'kcard-glyph kcard-hidden', 'aria-label': 'Hidden until you have written it' })
        : ja(c, 'p', { class: 'kcard-glyph' }),
      h(
        'div',
        { class: 'kcard-facts' },
        h('p', { class: 'kcard-meaning' }, meanings.join(', ')),
        h('dl', { class: 'readings' }, readingRow('On’yomi', onReadings(k)), readingRow('Kun’yomi', kunReadings(k))),
        note((level ? `JLPT ${level} · ` : '') + (hidden ? 'Strokes: ？' : plural(k.strokes, 'stroke'))),
      ),
    ),
    !hidden && options.note && S.notes?.[c]
      ? h('p', { class: 'kcard-note' }, h('b', {}, 'Your note: '), mixed(S.notes[c]))
      : null,
    hidden ? null : [h('h2', {}, 'Stroke order'), strokeGuideLater(c)],
    h('h2', {}, 'Example words'),
    exampleWords(k, hidden),
  );
}
