// Theme and text size. The same values are applied by a small inline script in index.html before first
// paint; this module keeps them in step while the app runs, and keeps the browser's and the system's own
// bars (status bar, address bar, the bar under an installed app) in the colour of the page.
import { isIOS } from '../core/platform';
import { S } from '../core/store';

/** Page background per theme; also the colour of the browser and status bars. */
export const THEME_COLOR = { light: '#f4eee1', dark: '#181512' } as const;

const TEXT_SCALE = [0.9375, 1, 1.125, 1.25, 1.4];

const systemDark = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

/** What the bars were last told, so that nothing is rebuilt when nothing changed. */
let barsShown = '';
/** The frame in which new edge strips are due. */
let pending = 0;

/**
 * Tells everything outside the page which colour the app is.
 *
 * - `theme-color`: Chrome on Android and in an installed app, Safari up to iOS 18. The elements are put in
 *   anew instead of edited, because not every browser looks again when only the attribute changes.
 * - `color-scheme`: the browser's own surfaces (scroll bars, the canvas behind the page).
 * - iOS 26 and later ignore `theme-color` and colour their bars from the page itself: from an element that
 *   is fixed along an edge of the window (index.html has two strips for this, and says what such an
 *   element has to be like). The element they have chosen they keep, and they are not known to look at its
 *   colour again, so with every change of theme the strips are taken out and new ones are put in.
 */
function syncBars(): void {
  const theme = S.cfg.theme;
  const scheme = theme === 'auto' ? (systemDark() ? 'dark' : 'light') : theme;
  const key = `${theme}:${scheme}`;
  if (key === barsShown) return;
  const first = barsShown === '';
  barsShown = key;

  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.remove();
  const add = (content: string, media?: string): void => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = content;
    if (media) meta.media = media;
    document.head.append(meta);
  };
  if (theme === 'auto') {
    add(THEME_COLOR.light, '(prefers-color-scheme: light)');
    add(THEME_COLOR.dark, '(prefers-color-scheme: dark)');
  } else add(THEME_COLOR[theme]);

  const schemes = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (schemes) schemes.content = theme === 'auto' ? 'light dark' : theme;

  // At the start the strips of index.html are in place and have the right colour already.
  if (first || !isIOS()) return;
  for (const strip of document.querySelectorAll('.edge-tint')) strip.remove();
  // Two frames later: one rendering has to go by without them, or iOS does not let go of the old ones.
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => {
    pending = requestAnimationFrame(() => {
      for (const strip of document.querySelectorAll('.edge-tint')) strip.remove();
      for (const edge of ['bottom', 'top']) {
        const strip = document.createElement('div');
        strip.className = `edge-tint edge-tint-${edge}`;
        strip.setAttribute('aria-hidden', 'true');
        document.body.prepend(strip);
      }
    });
  });
}

export function applyTheme(): void {
  const root = document.documentElement;
  const theme = S.cfg.theme;
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.dataset.theme = theme;
  root.style.setProperty('--fs', String(TEXT_SCALE[(S.cfg.fs ?? 0) + 1] ?? 1));
  syncBars();
}
