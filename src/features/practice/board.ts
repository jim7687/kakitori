// The writing board: draws the template and the ink, turns pointer input into strokes, and asks the
// matcher whether each stroke is the one that comes next. Counting mistakes is left to Attempt.
import { h, svg } from '../../core/dom';
import { buzz, reducedMotion } from '../../core/platform';
import { S } from '../../core/store';
import { type Attempt, attemptText } from '../../domain/attempt';
import { judge, type Point, type RefStroke, resample } from '../../domain/matcher';

/** For this long after a stylus touched the board, fingers and palms are ignored. */
const PALM_REJECTION_MS = 8000;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Shared by every board of the session: the stylus may lift between two characters. */
let lastPen = 0;

export type Tone = 'neutral' | 'ok' | 'bad';

export interface BoardOptions {
  strokes: readonly RefStroke[];
  attempt: Attempt;
  /** Recall mode: nothing is shown on the board. */
  recall: boolean;
  /** Text for the line under the board. */
  say(text: string, tone?: Tone): void;
  /** A stroke was accepted, marked correct or taken back. */
  progress(): void;
  /** The learner finished a stroke. Sentence tests keep the line so a result can show it again. */
  drawn?(points: Point[], ok: boolean): void;
  /** Strictness for this board. Defaults to the writing setting. Read when the stroke ends. */
  tolerance?(): number;
  /** Give a looping stroke, such as ま, す or ほ, more room than a straight one. */
  easeLoops?: boolean;
}

export interface Board {
  el: HTMLElement;
  /** Re-reads template, highlight and opacity from the settings. */
  applyConfig(): void;
  /** Redraws the highlighted stroke after the attempt moved. */
  update(): void;
  markCorrect(): void;
  undo(): void;
  /** Plays every stroke in order. */
  playAll(): void;
  /** Plays the stroke that comes next. */
  playHint(): void;
  /** Fades the ink out and hands back an empty board, for "repeat until perfect". */
  clear(done: () => void): void;
  /** True right after clear(), until the next touch. */
  cleared: boolean;
  dispose(): void;
}

export function createBoard(o: BoardOptions): Board {
  const { strokes, attempt } = o;
  const group = (cls: string): SVGGElement => svg('g', { class: cls });
  const guide = group('b-guide');
  const template = group('b-tpl');
  const numbers = group('b-num');
  // Bottom to top: the highlighted stroke, accepted ink, the start dot and arrow, the line being drawn.
  const current = group('b-cur');
  const ink = group('b-ink');
  const marks = group('b-mark');
  const live = group('b-live');
  const anim = group('b-anim');
  guide.append(svg('path', { d: 'M54.5 2V107M2 54.5H107' }));
  strokes.forEach((s, i) => {
    template.append(svg('path', { d: s.d }));
    numbers.append(svg('text', { x: s.pts[0]![0] - 3, y: s.pts[0]![1] - 1.5 }, String(i + 1)));
  });
  const surface = svg(
    'svg',
    {
      viewBox: '0 0 109 109',
      role: 'img',
      'aria-label': 'Writing area. Draw each stroke with a finger, a stylus or the mouse.',
    },
    guide,
    template,
    numbers,
    current,
    ink,
    marks,
    live,
    anim,
  );
  const el = h('div', { class: 'board' }, surface);
  const accepted: SVGPathElement[] = [];
  let disposed = false;

  const board: Board = {
    el,
    cleared: false,
    applyConfig() {
      const c = S.cfg;
      el.classList.toggle('hide-tpl', o.recall || !c.tpl);
      el.classList.toggle('hide-hint', o.recall || !c.hint);
      el.style.setProperty('--op', String(c.op));
    },
    update() {
      current.replaceChildren();
      marks.replaceChildren();
      // A number has done its job once its stroke is written.
      Array.from(numbers.children).forEach((n, i) => {
        (n as SVGElement).style.display = i < attempt.idx ? 'none' : '';
      });
      const s = strokes[attempt.idx];
      if (!s) return;
      current.append(svg('path', { d: s.d }));
      marks.append(svg('circle', { cx: s.pts[0]![0], cy: s.pts[0]![1], r: 2.6 }));
      if (s.L >= 8) {
        // An arrow head at the end of the stroke, pointing the way the last stretch runs.
        const b = s.pts[23]!;
        const a = s.pts[19]!;
        const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const c = Math.cos(angle);
        const n = Math.sin(angle);
        const F = 5.5;
        const W = 4.6;
        const B = 3;
        marks.append(
          svg('polygon', {
            points: `${b[0] + c * F},${b[1] + n * F} ${b[0] + n * W - c * B},${b[1] - c * W - n * B} ${b[0] - n * W - c * B},${b[1] + c * W - n * B}`,
          }),
        );
      }
    },
    markCorrect() {
      const s = strokes[attempt.idx];
      if (!s || !attempt.markCorrect()) return;
      removeRejected();
      addInk(s);
      o.progress();
    },
    undo() {
      removeRejected();
      if (attempt.undo() === 'removed') accepted.pop()?.remove();
      o.progress();
    },
    playAll() {
      void play(strokes, 250, 7, 700, 800);
    },
    playHint() {
      const s = strokes[attempt.idx];
      if (!s) return;
      o.say(attemptText.hint(attempt.idx));
      void play([s], 350, 8, 900, 1000);
    },
    clear(done) {
      const finish = (): void => {
        if (disposed) return;
        ink.replaceChildren();
        ink.style.transition = '';
        ink.style.opacity = '';
        accepted.length = 0;
        board.cleared = true;
        done();
      };
      if (reducedMotion()) finish();
      else {
        ink.style.transition = 'opacity .9s ease';
        ink.style.opacity = '0';
        setTimeout(finish, 930);
      }
    },
    dispose() {
      disposed = true;
      token++;
      cancelAnimationFrame(frame);
    },
  };

  function addInk(s: RefStroke): void {
    const path = svg('path', { d: s.d, class: 'ink-ok' });
    ink.append(path);
    accepted.push(path);
  }

  function removeRejected(): void {
    for (const line of live.querySelectorAll('.ink-bad')) line.remove();
  }

  // --- stroke animations (hint, order, reveal)

  let token = 0;
  async function play(
    list: readonly RefStroke[],
    base: number,
    perUnit: number,
    max: number,
    hold: number,
  ): Promise<void> {
    const mine = ++token;
    anim.replaceChildren();
    const still = reducedMotion();
    for (const s of list) {
      if (mine !== token) return;
      const path = svg('path', { d: s.d, pathLength: 1 });
      path.style.strokeDasharray = '1';
      anim.append(path);
      // Without motion each stroke still appears in its turn, whole, so the order can be followed.
      if (still) {
        await sleep(450);
        continue;
      }
      await path
        .animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
          duration: Math.min(max, base + s.L * perUnit),
          fill: 'forwards',
        })
        .finished.catch(() => {});
    }
    await sleep(still ? hold + 1000 : hold);
    if (mine === token) anim.replaceChildren();
  }

  // --- pointer input

  let active: { id: number; type: string; points: Point[]; line: SVGPolylineElement; rect: DOMRect } | null = null;
  let frame = 0;
  let dirty = false;

  const toBoard = (rect: DOMRect, x: number, y: number): Point => [
    ((x - rect.left) / rect.width) * 109,
    ((y - rect.top) / rect.height) * 109,
  ];

  function redraw(): void {
    frame = 0;
    if (!active || !dirty) return;
    dirty = false;
    active.line.setAttribute('points', active.points.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' '));
  }

  function discard(): void {
    if (!active) return;
    active.line.remove();
    active = null;
  }

  surface.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'pen') lastPen = Date.now();
    if (attempt.done || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if (board.cleared) {
      board.cleared = false;
      o.say(attemptText.stroke(attempt.idx, strokes.length));
    }
    // A palm resting on the screen while writing with a stylus.
    if (event.pointerType === 'touch' && Date.now() - lastPen < PALM_REJECTION_MS) return;
    if (active) {
      // One stroke at a time. A stylus may take over from a finger or palm that got there first. A new
      // first contact of the same kind means the end of the old stroke was never reported: drop it.
      const takeover = event.pointerType === 'pen' && active.type === 'touch';
      const stale = event.pointerId === active.id || (event.isPrimary && event.pointerType === active.type);
      if (takeover || stale) discard();
      else return;
    }
    event.preventDefault();
    try {
      surface.setPointerCapture(event.pointerId);
    } catch {
      // The pointer is already gone; the stroke ends on the next event.
    }
    const rect = surface.getBoundingClientRect();
    const p = toBoard(rect, event.clientX, event.clientY);
    const line = svg('polyline', { class: 'ink-live' });
    live.append(line);
    // The second point makes a tap a very short stroke, so dots can be judged.
    active = { id: event.pointerId, type: event.pointerType, points: [p, [p[0] + 0.01, p[1]]], line, rect };
    dirty = true;
    redraw();
  });

  surface.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'pen') lastPen = Date.now();
    if (!active || event.pointerId !== active.id) return;
    // The browser may bundle several positions into one event; take them all for a smoother line.
    const events = event.getCoalescedEvents?.() ?? [];
    for (const e of events.length ? events : [event]) active.points.push(toBoard(active.rect, e.clientX, e.clientY));
    dirty = true;
    frame ||= requestAnimationFrame(redraw);
  });

  surface.addEventListener('pointerup', (event) => {
    if (!active || event.pointerId !== active.id) return;
    const { points, line } = active;
    active = null;
    const index = attempt.idx;
    const template = strokes[index];
    if (!template) {
      line.remove();
      return;
    }
    const verdict = judge(resample(points), strokes, index, o.tolerance?.() ?? S.cfg.tol, o.easeLoops === true);
    if (verdict.ok) {
      line.remove();
      addInk(template);
      attempt.accept();
      o.drawn?.(points, true);
      o.progress();
      return;
    }
    o.drawn?.(points, false);
    line.setAttribute('points', points.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' '));
    line.setAttribute('class', 'ink-bad');
    setTimeout(() => line.remove(), 700);
    buzz();
    o.say(verdict.message, 'bad');
    if (attempt.reject({ autoHint: S.cfg.autoHint })) board.playHint();
  });

  // The system took the pointer away (a gesture, an incoming call, a palm): the stroke never happened.
  const cancel = (event: PointerEvent): void => {
    if (active && event.pointerId === active.id) discard();
  };
  surface.addEventListener('pointercancel', cancel);
  surface.addEventListener('lostpointercapture', cancel);

  // Keeps iOS from starting a back swipe, the text loupe or Scribble on the board. Needs passive: false.
  const block = (event: Event): void => {
    if (event.cancelable) event.preventDefault();
  };
  el.addEventListener('touchstart', block, { passive: false });
  el.addEventListener('touchmove', block, { passive: false });
  el.addEventListener('contextmenu', block);
  el.addEventListener('dragstart', block);

  board.applyConfig();
  board.update();
  return board;
}
