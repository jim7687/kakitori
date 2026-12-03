// Touches the browser would answer in ways an app must not: a double tap that zooms the page, and, once the
// app is installed, a pinch.
//
// The stylesheet already says `touch-action: manipulation` on everything, which is the documented way to
// turn double-tap zoom off. iOS does not always keep to it (it has zoomed on text, on parts of a fixed
// layout and inside dialogs across several releases), so the second tap of a quick pair is also taken away
// from the browser here, and handed back to the page as an ordinary click.
import { isStandalone } from '../core/platform';

const FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
/** Two taps this close in time and place are what the browser reads as a double tap. */
const PAIR_MS = 400;
const PAIR_PX = 44;
/** A touch that travels further than this is a scroll or a stroke, not a tap. */
const TAP_SLOP_PX = 10;
const TAP_MS = 500;

export function tameGestures(): void {
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let moved = false;
  let lastTime = 0;
  let lastX = 0;
  let lastY = 0;

  document.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0];
      if (event.touches.length !== 1 || !touch) {
        // A second finger: whatever this is, it is not a tap.
        moved = true;
        return;
      }
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = event.timeStamp;
      moved = false;
    },
    { passive: true },
  );
  document.addEventListener(
    'touchmove',
    (event) => {
      const touch = event.touches[0];
      if (!touch) return;
      if (Math.abs(touch.clientX - startX) > TAP_SLOP_PX || Math.abs(touch.clientY - startY) > TAP_SLOP_PX)
        moved = true;
    },
    { passive: true },
  );
  document.addEventListener(
    'touchend',
    (event) => {
      const touch = event.changedTouches[0];
      if (!touch || event.touches.length) return;
      if (moved || event.timeStamp - startTime > TAP_MS) {
        lastTime = 0;
        return;
      }
      const second =
        event.timeStamp - lastTime < PAIR_MS &&
        Math.abs(touch.clientX - lastX) < PAIR_PX &&
        Math.abs(touch.clientY - lastY) < PAIR_PX;
      lastTime = event.timeStamp;
      lastX = touch.clientX;
      lastY = touch.clientY;
      if (!second || !event.cancelable) return;
      const target = event.target instanceof Element ? event.target : null;
      // In a field the second tap selects a word; that is the system's and stays.
      if (!target || target.closest(FIELD)) return;
      // No default: no zoom. The click the browser would have sent goes with it, so it is sent from here.
      event.preventDefault();
      if (target.closest('.board, :disabled, [aria-disabled="true"]')) return;
      target.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          composed: true,
          view: window,
          clientX: touch.clientX,
          clientY: touch.clientY,
        }),
      );
    },
    { passive: false },
  );

  // Installed, the app is its own window: no pinch either. (In a browser tab pinch stays, for people who
  // need the page larger than the text-size setting goes.)
  if (isStandalone()) {
    for (const type of ['gesturestart', 'gesturechange'] as const) {
      document.addEventListener(type, (event) => event.preventDefault(), { passive: false });
    }
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (viewport && !/maximum-scale/.test(viewport.content)) viewport.content += ', maximum-scale=1';
  }
}
