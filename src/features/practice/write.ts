// Writing one character of the session: the prompt, the board, one line of feedback, and the actions.
import { env } from '../../app/actions';
import { type Child, fill, h, ja, plural } from '../../core/dom';
import { type IconName, icon } from '../../core/icons';
import { S } from '../../core/store';
import { hasKatakana, KANA, type KanaInfo, romajiOf as romaji } from '../../data/kana';
import { kanji, kunReadings, onReadings } from '../../data/kanji';
import { refStrokes } from '../../data/strokes';
import { Attempt, attemptText } from '../../domain/attempt';
import { recordRetry } from '../../domain/session';
import { button, note, speakButton } from '../../ui/kit';
import { openSheet } from '../../ui/sheet';
import { kanjiCard, strokeGuide } from '../kanji-card';
import { writingSettings } from '../writing-settings';
import { createBoard, type Tone } from './board';
import type { PracticeHost, PracticeView } from './types';

function action(name: IconName, label: string, onclick: () => void): HTMLButtonElement {
  return h('button', { type: 'button', class: 'w-action', onclick }, icon(name, 22), h('span', {}, label));
}

function kanjiPrompt(c: string, recall: boolean, revealed: boolean): Child[] {
  const k = kanji(c);
  return [
    h('p', { class: 'w-task' }, recall ? 'Recall the following kanji' : 'Trace the following kanji'),
    h(
      'div',
      { class: 'w-main' },
      revealed
        ? ja(c, 'span', { class: 'w-glyph' })
        : ja('？', 'span', { class: 'w-glyph w-glyph-hidden', 'aria-label': 'Hidden' }),
      h(
        'div',
        { class: 'w-text' },
        h('p', { class: 'w-meaning' }, k?.meanings.join(', ') ?? ''),
        k
          ? h(
              'p',
              { class: 'w-reading' },
              h('span', {}, h('small', {}, 'On '), ja(onReadings(k).join('、') || '–')),
              h('span', {}, h('small', {}, 'Kun '), ja(kunReadings(k).join('、') || '–')),
            )
          : null,
      ),
    ),
  ];
}

function kanaPrompt(
  item: string,
  info: KanaInfo,
  chars: string[],
  ci: number,
  strokeCount: number,
  recall: boolean,
  revealed: boolean,
): Child[] {
  const c = chars[ci]!;
  const multi = chars.length > 1;
  const hidden = recall && !revealed;
  const sound = multi ? romaji(c) : info.r;
  return [
    h('p', { class: 'w-task' }, `${recall ? 'Write' : 'Trace'} in ${hasKatakana(item) ? 'Katakana' : 'Hiragana'}`),
    h(
      'div',
      { class: 'w-main' },
      hidden ? h('span', { class: 'w-glyph w-glyph-latin' }, sound) : ja(c, 'span', { class: 'w-glyph' }),
      h(
        'div',
        { class: 'w-text' },
        info.m ? h('p', { class: 'w-meaning' }, info.m) : null,
        hidden ? null : h('p', { class: 'w-reading' }, h('span', {}, sound)),
        multi
          ? h(
              'p',
              { class: 'w-strip' },
              chars.map((x, i) =>
                h(
                  'span',
                  { class: i < ci ? 'done' : i === ci ? 'current' : '' },
                  // In recall the kana appear as they are written.
                  i < ci || !recall || (i === ci && revealed) ? ja(x) : h('span', { 'aria-hidden': 'true' }, '・'),
                  h('small', {}, romaji(x)),
                ),
              ),
            )
          : null,
        h(
          'p',
          { class: 'w-foot' },
          multi ? `${info.r} · character ${ci + 1} of ${chars.length}` : plural(strokeCount, 'stroke'),
        ),
      ),
      speakButton(multi ? item : c),
    ),
  ];
}

function kanaInfo(item: string, info: KanaInfo, c: string, hidden: boolean): HTMLElement {
  const word = [...item].length > 1 && !!info.w;
  return h(
    'article',
    { class: 'kcard' },
    h(
      'div',
      { class: 'kcard-head' },
      hidden ? h('p', { class: 'kcard-glyph kcard-latin' }, romaji(c)) : ja(c, 'p', { class: 'kcard-glyph' }),
      h(
        'div',
        { class: 'kcard-facts' },
        h('p', { class: 'kcard-meaning' }, romaji(c)),
        word ? note('Part of ', hidden ? info.r : [ja(item), ` (${info.r})`], info.m ? `: ${info.m}` : '') : null,
      ),
    ),
    h('h2', {}, 'Stroke order'),
    hidden
      ? note('The strokes are shown once you have written it.')
      : (strokeGuide(c) ?? note('No stroke data for this character.')),
  );
}

export function writingView(host: PracticeHost, item: string, ci = 0, earlier = false): PracticeView {
  const { rt } = host;
  const chars = [...item];
  const c = chars[ci] ?? item;
  const last = ci >= chars.length - 1;
  const kana = KANA.get(item);
  const recall = rt.mode === 'recall';
  const strokes = refStrokes(c);
  const attempt = new Attempt(strokes.length);
  // A character without stroke data cannot be written: it counts as done.
  if (!strokes.length) attempt.done = true;
  let disposed = false;
  let went = false;
  let timer = 0;

  const message = h('p', { class: 'w-msg', role: 'status' });
  const say = (text: string, tone: Tone = 'neutral'): void => {
    message.textContent = text;
    message.dataset.tone = tone;
  };
  const nextLabel = h('span', {}, 'Next');
  const next = button(nextLabel, { variant: 'primary', iconEnd: 'right', onclick: () => goNext() });
  next.classList.add('w-next');
  // These two are about the stroke that comes next. When there is none, Next takes their place in the row,
  // where the thumb already is.
  const hint = recall ? action('eye', 'Reveal', () => reveal()) : action('hint', 'Hint', () => board.playHint());
  // Overrules the checker after it rejected a stroke; it is not a way past a stroke that was never written.
  const mark = action('check', 'Accept my stroke', () => {
    if (attempt.fails.has(attempt.idx)) board.markCorrect();
    else say('Write the stroke first. If it is rejected and you are sure it was right, tap this to accept it.');
  });
  const offerNext = (offer: boolean): void => {
    next.hidden = !offer;
    hint.hidden = offer;
    mark.hidden = offer;
  };
  offerNext(false);

  const prompt = h('div', { class: 'w-prompt' });
  const revealed = (): boolean => !recall || attempt.done;
  const renderPrompt = (): void =>
    fill(
      prompt,
      kana ? kanaPrompt(item, kana, chars, ci, strokes.length, recall, revealed()) : kanjiPrompt(c, recall, revealed()),
    );

  const board = createBoard({ strokes, attempt, recall, say, progress });

  function goNext(): void {
    if (went || disposed || !attempt.done) return;
    went = true;
    const bad = attempt.isBad(earlier);
    if (last) host.commit(item, bad);
    else host.show(writingView(host, item, ci + 1, bad));
  }

  function retry(): void {
    recordRetry(S, rt, item, env());
    offerNext(false);
    say(attemptText.retry, 'bad');
    board.clear(() => {
      attempt.restart();
      board.update();
      if (recall) renderPrompt();
    });
  }

  function progress(): void {
    clearTimeout(timer);
    board.update();
    if (!attempt.done) {
      offerNext(false);
      say(attemptText.stroke(attempt.idx, strokes.length));
    } else {
      const result = attempt.completion({ autoNext: S.cfg.autoNext, repeatPerfect: S.cfg.repeatPerfect });
      if (result.kind === 'retry') {
        retry();
        return;
      }
      const flawed = result.mistakes > 0 || (last && earlier);
      say(attemptText.finished(result.mistakes, last, earlier, !!kana, attempt.repeated), flawed ? 'bad' : 'ok');
      nextLabel.textContent = last ? 'Next' : 'Next character';
      offerNext(!result.auto);
      if (result.auto) {
        timer = window.setTimeout(
          () => {
            if (attempt.done && !attempt.fails.size) goNext();
          },
          last ? 700 : 450,
        );
      } else next.focus({ preventScroll: true });
    }
    if (recall) renderPrompt();
  }

  const reveal = (): void => {
    // Once the character is written, looking at the strokes again costs nothing.
    if (!attempt.done) {
      attempt.reveal();
      say(attemptText.revealed, 'bad');
    }
    board.playAll();
  };

  const openInfo = (): void => {
    openSheet({
      title: kana ? 'About this kana' : 'About this kanji',
      content: kana
        ? kanaInfo(item, kana, c, !revealed())
        : kanjiCard(c, { hidden: !revealed(), allMeanings: true, note: true }),
    });
  };

  const el = h(
    'div',
    { class: `w-view${kana ? ' w-view-kana' : ''}` },
    prompt,
    h(
      'div',
      { class: 'w-stage' },
      h('div', { class: 'w-boardbox' }, board.el),
      h('div', { class: 'w-feedback' }, message),
    ),
    h(
      'div',
      { class: 'w-actions' },
      action('undo', 'Undo', () => board.undo()),
      hint,
      mark,
      next,
      action('info', 'Info', openInfo),
    ),
  );

  renderPrompt();
  progress();

  return {
    el,
    onKey(event) {
      if (event.key === 'z' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        board.undo();
      } else if (event.key === 'Enter' && !next.hidden) {
        const target = event.target as Element | null;
        if (!target?.closest?.('button, a, input, textarea, select')) goNext();
      }
    },
    settings() {
      openSheet({ title: 'Writing settings', content: writingSettings(recall, () => board.applyConfig()) });
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      board.dispose();
    },
  };
}
