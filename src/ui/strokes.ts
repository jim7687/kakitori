// Pictures of how a character is written: the steps side by side, and the character being drawn.
import { h, svg } from '../core/dom';
import { reducedMotion } from '../core/platform';
import { refStrokes } from '../data/strokes';

const VIEW = '0 0 109 109';

/** One small square per stroke, each adding the next stroke in red. Null when the strokes are unknown. */
export function strokeSteps(c: string): HTMLElement | null {
  const strokes = refStrokes(c);
  if (!strokes.length) return null;
  return h(
    'div',
    { class: 'steps', role: 'img', 'aria-label': `${strokes.length} strokes, shown one step at a time` },
    strokes.map((_, i) =>
      h(
        'span',
        { class: 'step' },
        svg(
          'svg',
          { viewBox: VIEW },
          strokes.slice(0, i + 1).map((s, j) => svg('path', { d: s.d, class: j === i ? 'step-new' : 'step-old' })),
        ),
      ),
    ),
  );
}

export interface StrokeAnimation {
  el: SVGSVGElement;
  /** Draws the character from the first stroke. */
  play(): void;
}

/** The character with numbered strokes that can be played back. Null when the strokes are unknown. */
export function strokeAnimation(c: string): StrokeAnimation | null {
  const strokes = refStrokes(c);
  if (!strokes.length) return null;
  const paths = strokes.map((s) => {
    const p = svg('path', { d: s.d, class: 'anim-stroke' });
    p.style.strokeDasharray = String(s.L);
    return p;
  });
  const el = svg(
    'svg',
    { viewBox: VIEW, class: 'anim', role: 'img', 'aria-label': `Stroke order of ${c}` },
    paths,
    strokes.map((s, i) =>
      svg('text', { x: s.pts[0]![0] - 1.5, y: s.pts[0]![1] - 1.5, class: 'anim-num' }, String(i + 1)),
    ),
  );
  return {
    el,
    play() {
      const still = reducedMotion();
      for (const p of paths) {
        p.style.transition = 'none';
        p.style.strokeDashoffset = still ? '0' : p.style.strokeDasharray;
      }
      if (still) return;
      // Commit the start state before the transitions are set.
      void el.getBoundingClientRect();
      paths.forEach((p, i) => {
        p.style.transition = `stroke-dashoffset .55s ease ${i * 0.65}s`;
        p.style.strokeDashoffset = '0';
      });
    },
  };
}
