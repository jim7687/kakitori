// One sentence test: the hiragana sentence stays on screen, and a word opens the usual writing board.
//
// The board still checks the strokes of one character. The word is those characters in order, including
// the hiragana ending. Next records the character; Check word stops early, so a missing ending is not
// marked correct just because the kanji was.
import { back, go } from '../../app/router';
import type { ScreenResult } from '../../app/screen';
import { type Child, fill, h, ja, on } from '../../core/dom';
import { type IconName, icon } from '../../core/icons';
import { S, save } from '../../core/store';
import { dayNumber } from '../../core/time';
import type { SentenceStroke, SentenceTestRun, SentenceWordGrade } from '../../core/types';
import { isKanji } from '../../data/kanji';
import type { SentenceExercise } from '../../data/sentences';
import { loadStrokes, refStrokes, strokesReady } from '../../data/strokes';
import { Attempt, attemptText } from '../../domain/attempt';
import type { Point } from '../../domain/matcher';
import { resample } from '../../domain/matcher';
import {
  type CharInput,
  charactersOf,
  exerciseById,
  finishRun,
  gradeWord,
  HISTORY_LIMIT,
  isWord,
  loadSentenceExamples,
  practiceText,
  runExercises,
  sentenceRecall,
  sentenceTolerance,
  wordKey,
} from '../../domain/sentence';
import { srsUpdate } from '../../domain/srs';
import { bumpStreak, daily } from '../../domain/streak';
import { armed, button, iconButton, note, skeleton } from '../../ui/kit';
import { openSheet } from '../../ui/sheet';
import { kanjiCard, strokeGuide } from '../kanji-card';
import { type Board, createBoard, type Tone } from '../practice/board';
import { writingSettings } from '../writing-settings';
import { wordBlock } from './review';

type WordVisual = 'open' | 'current' | 'draft' | 'ok' | 'bad' | 'skip';

const VISUAL: Record<WordVisual, string> = {
  open: 'not attempted',
  current: 'selected',
  draft: 'in progress',
  ok: 'correct',
  bad: 'incorrect',
  skip: 'skipped',
};

function action(name: IconName, label: string, onclick: () => void): HTMLButtonElement {
  return h('button', { type: 'button', class: 'w-action', onclick }, icon(name, 22), h('span', {}, label));
}

function remember(points: Point[], ok: boolean): SentenceStroke {
  const { pts } = resample(points, 12);
  return { ok, pts: pts.map(([x, y]) => [Math.round(x), Math.round(y)]) };
}

function exerciseAt(run: SentenceTestRun): SentenceExercise | undefined {
  const id = run.q[run.i]?.id;
  if (!id) return undefined;
  return exerciseById(id);
}

function visual(run: SentenceTestRun, exerciseId: string, index: number, current: number | null): WordVisual {
  if (current === index) return 'current';
  const state = run.words[wordKey(exerciseId, index)];
  if (!state) return 'open';
  if (state.status === 'draft') return 'draft';
  if (state.status === 'skipped') return 'skip';
  return state.wordOk ? 'ok' : 'bad';
}

export function sentencePlayScreen(): ScreenResult {
  const found = S.stest;
  if (!found) return { redirect: '/' };
  const run: SentenceTestRun = found;
  const home = `/set/${encodeURIComponent(run.setId)}/sentences`;
  const setKanji = new Set(run.kanji);
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  let current: number | null = null;
  let peek: number | null = null;
  let moveTimer = 0;
  let board: Board | null = null;
  let onKey: ((event: KeyboardEvent) => void) | undefined;
  let disposed = false;

  const label = h('p', { class: 'p-label' });
  const count = h('p', { class: 'p-count' });
  const fillBar = h('i', {});
  const meter = h(
    'div',
    { class: 'p-meter', role: 'progressbar', 'aria-label': 'Sentence test progress', 'aria-valuemin': 0 },
    fillBar,
  );
  const line = h('div', { class: 'st-line', lang: 'ja' });
  // Read out when it changes: the meaning of the word that was just chosen.
  const gloss = h('p', { class: 'st-gloss', 'aria-live': 'polite' });
  // The whole sentence in English. It gives the context that decides a homophone, and shows no kanji.
  const english = h('p', { class: 'st-en' });
  const body = h('div', { class: 'p-body' });
  const closeBtn = iconButton('x', 'Close. The test is saved.', () => back(home));
  const backBtn = iconButton('left', 'Back to the sentence', () => showOverview());
  backBtn.hidden = true;
  const settingsBtn = iconButton('sliders', 'Writing settings', () => {
    openSheet({
      title: 'Writing settings',
      content: writingSettings(true, () => board?.applyConfig()),
    });
  });

  const paintBar = (): void => {
    label.textContent = `${run.setName} · Sentences`;
    const total = run.q.length;
    count.textContent = `${run.i + 1} of ${total}`;
    count.setAttribute('aria-label', `Sentence ${run.i + 1} of ${total}`);
    meter.setAttribute('aria-valuemax', String(total));
    meter.setAttribute('aria-valuenow', String(run.i));
    fillBar.style.transform = `scaleX(${total ? run.i / total : 0})`;
  };

  // Every step rebuilds the screen, and the focused button goes with it. A keyboard or screen-reader user would
  // land back at the top of the page; this puts them on what the step is about instead. Only when the focus was
  // lost that way: the focus on the screen itself after arriving, or in a sheet, stays where it is.
  const land = (target: HTMLElement | null | undefined): void => {
    const active = document.activeElement;
    if (!target || (active && active !== document.body)) return;
    if (!target.matches('button, a, [tabindex]')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
  };
  const nextWord = (): HTMLElement | null =>
    line.querySelector<HTMLElement>('.st-word[data-state="open"], .st-word[data-state="draft"]');

  const dropBoard = (): void => {
    window.clearTimeout(moveTimer);
    board?.dispose();
    board = null;
    onKey = undefined;
  };

  function meaningAt(index: number | null): string {
    if (index === null) return '';
    const token = exerciseAt(run)?.tokens[index];
    return isWord(token) ? token.m : '';
  }

  const targetsOf = (): number[] => run.q[run.i]?.targets ?? [];

  function paintLine(exercise: SentenceExercise): void {
    const targets = new Set(targetsOf());
    const parts: Child[] = exercise.tokens.map((token, index) => {
      if (!isWord(token) || !targets.has(index)) return h('span', { class: 'st-static' }, ja(token.h));
      const word = token;
      const state = visual(run, exercise.id, index, current ?? peek);
      return h(
        'button',
        {
          type: 'button',
          class: 'st-word',
          'data-state': state,
          'aria-pressed': state === 'current' ? 'true' : 'false',
          'aria-label': `${word.h}, ${VISUAL[state]}`,
          onpointerenter: (event: PointerEvent) => {
            if (event.pointerType === 'mouse') gloss.textContent = word.m;
          },
          onpointerleave: (event: PointerEvent) => {
            if (event.pointerType === 'mouse') gloss.textContent = meaningAt(current ?? peek);
          },
          onfocus: () => {
            gloss.textContent = word.m;
          },
          onclick: () => chooseWord(index),
        },
        ja(word.h),
      );
    });
    fill(line, parts);
  }

  function chrome(writing: boolean): void {
    closeBtn.hidden = writing;
    backBtn.hidden = !writing;
  }

  function showOverview(): void {
    dropBoard();
    current = null;
    chrome(false);
    const exercise = exerciseAt(run);
    paintBar();
    if (!exercise) {
      fill(
        body,
        h(
          'div',
          { class: 'st-overview' },
          h('div', { class: 'st-hero' }, note('This sentence is no longer in the app.')),
          h('div', { class: 'st-foot' }, nav()),
        ),
      );
      return;
    }
    if (peek !== null && !targetsOf().includes(peek)) peek = null;
    gloss.textContent = meaningAt(peek);
    english.textContent = exercise.en ?? '';
    paintLine(exercise);
    const targets = targetsOf();
    const done = targets.filter((index) => {
      const state = run.words[wordKey(exercise.id, index)];
      return state && state.status !== 'draft';
    }).length;
    fill(
      body,
      h(
        'div',
        { class: 'st-overview' },
        h(
          'div',
          { class: 'st-hero' },
          line,
          exercise.en ? english : null,
          gloss,
          peekActions(exercise),
          note('Point at a word to see what it means, then write it. Skip a word and you can come back to it.'),
          note(`${done} of ${targets.length} words checked on this sentence.`),
        ),
        h('div', { class: 'st-foot' }, nav()),
      ),
    );
    land(
      body.querySelector<HTMLElement>('.st-word-actions .btn-primary') ??
        nextWord() ??
        body.querySelector('.st-foot .btn-primary'),
    );
  }

  function peekActions(exercise: SentenceExercise): Child {
    if (peek === null) return null;
    const token = exercise.tokens[peek];
    if (!isWord(token)) return null;
    const state = run.words[wordKey(exercise.id, peek)];
    if (state && state.status !== 'draft') return null;
    const index = peek;
    return h(
      'div',
      { class: 'btns st-word-actions' },
      button('Write', { variant: 'primary', onclick: () => showWriter(exercise, index) }),
      button('Skip word', {
        onclick: () => {
          peek = null;
          showOverview();
        },
      }),
    );
  }

  function nav(): HTMLElement {
    const last = run.i >= run.q.length - 1;
    return h(
      'div',
      { class: 'btns' },
      run.i > 0 ? button('Previous sentence', { onclick: () => move(-1) }) : null,
      last ? null : button('Next sentence', { variant: 'primary', iconEnd: 'right', onclick: () => move(1) }),
      armed('End test', 'Tap again to end', finish, { variant: last ? 'primary' : 'default' }),
    );
  }

  function move(by: number): void {
    const next = run.i + by;
    if (next < 0 || next >= run.q.length) return;
    run.i = next;
    peek = null;
    save();
    showOverview();
  }

  function finish(): void {
    const record = finishRun(run, runExercises(run), Date.now());
    const rest = (S.shist ?? []).filter((item) => item.id !== record.id);
    S.shist = [record, ...rest].slice(0, HISTORY_LIMIT);
    // Writing a word from memory is recall: it moves the review schedule and counts for today and the streak.
    const recalled = sentenceRecall(record);
    const written = Object.keys(recalled).length;
    if (written) {
      srsUpdate(S.srs, recalled, dayNumber(), isKanji);
      daily(S).recall += written;
      bumpStreak(S);
    }
    delete S.stest;
    save();
    go(`/sentence/done/${encodeURIComponent(record.id)}`, { replace: true });
  }

  function chooseWord(index: number): void {
    const exercise = exerciseAt(run);
    const token = exercise?.tokens[index];
    if (!exercise || !isWord(token)) return;
    const key = wordKey(exercise.id, index);
    const state = run.words[key];
    if (state?.status === 'skipped') {
      delete run.words[key];
      save();
      showWriter(exercise, index);
      return;
    }
    if (state && state.status !== 'draft') {
      peek = null;
      showGrade(exercise, index, state);
      return;
    }
    // A pointer with hover already showed the meaning, so the click can start writing.
    // A tap shows the meaning first, and the next tap on the same word starts writing.
    if (state?.status === 'draft' || finePointer || peek === index) {
      showWriter(exercise, index);
      return;
    }
    peek = index;
    showOverview();
  }

  function showGrade(exercise: SentenceExercise, index: number, grade: SentenceWordGrade): void {
    dropBoard();
    current = null;
    chrome(false);
    paintLine(exercise);
    fill(
      body,
      h(
        'div',
        { class: 'st-scroll stackv' },
        line,
        wordBlock(grade),
        h(
          'div',
          { class: 'btns' },
          button('Back to the sentence', { variant: 'primary', onclick: showOverview }),
          button('Try again', {
            onclick: () => {
              delete run.words[wordKey(exercise.id, index)];
              save();
              showWriter(exercise, index);
            },
          }),
        ),
      ),
    );
    land(body.querySelector<HTMLElement>('.st-review'));
  }

  function showWriter(exercise: SentenceExercise, index: number): void {
    const token = exercise.tokens[index];
    if (!isWord(token)) return;
    const word = token;
    dropBoard();
    current = index;
    chrome(true);
    gloss.textContent = word.m;
    paintLine(exercise);
    // The character stays hidden. Tracing it would show the answer.
    const written = charactersOf(word.parts);
    const key = wordKey(exercise.id, index);
    const draft = run.words[key];
    const doneChars = draft?.status === 'draft' ? draft.chars : [];
    const at = doneChars.length;
    if (at >= written.length) {
      run.words[key] = gradeWord(word, { status: 'answered', chars: doneChars }, setKanji, run.level);
      save();
      showGrade(exercise, index, run.words[key] as SentenceWordGrade);
      return;
    }
    const ch = written[at]!;
    const strokes = refStrokes(ch.c);
    if (!strokes.length) {
      commit(exercise, index, { ok: true });
      return;
    }

    const attempt = new Attempt(strokes.length);
    const ink: SentenceStroke[] = [];
    let strokeMisses = 0;
    let revealed = false;
    let went = false;
    const message = h('p', { class: 'w-msg', role: 'status' });
    const say = (text: string, tone: Tone = 'neutral'): void => {
      message.textContent = text;
      message.dataset.tone = tone;
    };
    const revealBtn = action('eye', 'Reveal', () => reveal());
    const skipBtn = action('x', 'Skip', () => skipChar());
    const next = button('Next', { variant: 'primary', iconEnd: 'right', onclick: () => advance() });
    next.classList.add('w-next');
    next.hidden = true;
    const offerNext = (offer: boolean): void => {
      next.hidden = !offer;
      revealBtn.hidden = offer;
      skipBtn.hidden = offer;
    };

    const strip = h('p', { class: 'w-strip' });
    const paintStrip = (): void => {
      fill(
        strip,
        doneChars.map((mark, i) =>
          h('span', { class: mark.ok ? 'done' : '' }, mark.ok ? ja(written[i]!.c) : h('span', {}, '□')),
        ),
        h('span', { class: 'current' }, revealed || attempt.done ? ja(ch.c) : '？'),
      );
    };

    board = createBoard({
      strokes,
      attempt,
      recall: true,
      tolerance: () => sentenceTolerance(S.cfg.tol),
      easeLoops: true,
      say,
      drawn(points, ok) {
        if (!ok) strokeMisses++;
        ink.push(remember(points, ok));
        if (ink.length > 8) ink.shift();
      },
      progress() {
        board?.update();
        paintStrip();
        if (revealed || !attempt.done) {
          if (!revealed) {
            offerNext(false);
            say(attemptText.stroke(attempt.idx, strokes.length));
          }
          return;
        }
        say('Good.', 'ok');
        offerNext(true);
        moveTimer = window.setTimeout(() => advance(), 420);
      },
    });

    function reveal(): void {
      if (!revealed && !attempt.done) {
        revealed = true;
        attempt.reveal();
        say(attemptText.revealed, 'bad');
        offerNext(true);
        paintStrip();
      }
      board?.playAll();
    }

    const mark = (): CharInput => ({
      ok: false,
      ink: ink.slice(),
      ...(ch.kind === 'kanji' && strokeMisses ? { misses: strokeMisses } : {}),
    });

    function skipChar(): void {
      if (went) return;
      went = true;
      window.clearTimeout(moveTimer);
      commit(exercise, index, mark());
    }

    function advance(): void {
      if (went || (!attempt.done && !revealed)) return;
      went = true;
      window.clearTimeout(moveTimer);
      commit(exercise, index, { ...mark(), ok: attempt.done && !revealed });
    }

    function checkEarly(): void {
      if (!doneChars.length && !strokeMisses) return;
      window.clearTimeout(moveTimer);
      const chars = [...doneChars];
      if (ch.kind === 'kanji' && strokeMisses) chars.push({ ok: false, misses: strokeMisses });
      run.words[key] = gradeWord(word, { status: 'answered', chars }, setKanji, run.level);
      save();
      peek = null;
      showOverview();
    }

    function skipWord(): void {
      window.clearTimeout(moveTimer);
      // Not now: keep any characters already accepted, and leave the word open.
      if (doneChars.length) run.words[key] = { status: 'draft', chars: doneChars };
      else delete run.words[key];
      save();
      peek = null;
      showOverview();
    }

    const openInfo = (): void => {
      const shown = revealed || attempt.done;
      openSheet({
        title: ch.kind === 'kanji' ? 'About this kanji' : 'About this kana',
        content:
          ch.kind === 'kanji'
            ? kanjiCard(ch.c, { hidden: !shown, allMeanings: true, note: true })
            : h(
                'article',
                { class: 'kcard' },
                shown
                  ? ja(ch.c, 'p', { class: 'kcard-glyph' })
                  : note('The character stays hidden until you have written it or revealed it.'),
                shown ? strokeGuide(ch.c) : null,
              ),
      });
    };

    onKey = (event) => {
      if (event.key === 'z' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        board?.undo();
      } else if (event.key === 'Enter' && !next.hidden) {
        const target = event.target as Element | null;
        if (!target?.closest?.('button, a, input, textarea, select')) advance();
      }
    };

    fill(
      body,
      h(
        'div',
        { class: 'w-view st-writer' },
        h(
          'div',
          { class: 'w-prompt' },
          line,
          h('p', { class: 'w-task' }, 'Write the whole word, including the hiragana that stays hiragana.'),
          h('div', { class: 'st-head' }, h('p', { class: 'st-read' }, ja(word.h)), gloss),
          h(
            'div',
            { class: 'st-tools' },
            strip,
            h(
              'div',
              { class: 'btns st-word-actions' },
              button('Check word', { onclick: checkEarly, attrs: doneChars.length ? undefined : { disabled: true } }),
              button('Skip word', { onclick: skipWord }),
            ),
          ),
        ),
        h(
          'div',
          { class: 'w-stage' },
          h('div', { class: 'w-boardbox' }, board.el),
          h('div', { class: 'w-feedback' }, message),
        ),
        h(
          'div',
          { class: 'w-actions' },
          action('undo', 'Undo', () => board?.undo()),
          revealBtn,
          skipBtn,
          next,
          action('info', 'Info', openInfo),
        ),
      ),
    );
    paintStrip();
    board.update();
    say(attemptText.stroke(0, strokes.length));
    land(body.querySelector<HTMLElement>('.w-task'));
  }

  function commit(exercise: SentenceExercise, index: number, mark: CharInput): void {
    const token = exercise.tokens[index];
    if (!isWord(token)) return;
    const key = wordKey(exercise.id, index);
    const prev = run.words[key];
    const chars = prev?.status === 'draft' ? [...prev.chars, mark] : [mark];
    const written = charactersOf(token.parts);
    if (chars.length >= written.length) {
      run.words[key] = gradeWord(token, { status: 'answered', chars }, setKanji, run.level);
      save();
      peek = null;
      showOverview();
      return;
    }
    run.words[key] = { status: 'draft', chars };
    save();
    showWriter(exercise, index);
  }

  function start(): void {
    paintBar();
    void loadSentenceExamples().then(
      () => {
        if (!disposed) openWithStrokes();
      },
      () => {
        if (disposed) return;
        fill(
          body,
          h(
            'div',
            { class: 'p-error' },
            note('The example sentences could not be loaded. Check your connection and try again.'),
            button('Try again', { variant: 'primary', icon: 'refresh', onclick: start }),
          ),
        );
      },
    );
  }

  function openWithStrokes(): void {
    const text = practiceText(run, runExercises(run));
    if (!text || strokesReady([text])) {
      showOverview();
      return;
    }
    fill(body, skeleton(4));
    loadStrokes([text]).then(
      () => {
        if (!disposed) showOverview();
      },
      () => {
        if (disposed) return;
        fill(
          body,
          h(
            'div',
            { class: 'p-error' },
            note('The stroke data could not be loaded. Check your connection and try again.'),
            button('Try again', { variant: 'primary', icon: 'refresh', onclick: start }),
          ),
        );
      },
    );
  }

  const offVisibility = on(document, 'visibilitychange', () => {
    if (document.hidden && S.stest?.id === run.id) save();
  });
  start();

  return {
    el: h(
      'div',
      { class: 'practice' },
      h('header', { class: 'p-bar' }, closeBtn, backBtn, h('div', { class: 'p-where' }, label, count), settingsBtn),
      meter,
      body,
    ),
    title: 'Sentence test',
    tab: 'kanji',
    up: home,
    mode: 'focus',
    onKey: (event) => onKey?.(event),
    dispose() {
      disposed = true;
      offVisibility();
      dropBoard();
      if (S.stest?.id === run.id) save();
    },
  };
}
