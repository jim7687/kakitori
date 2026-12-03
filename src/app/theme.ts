// Theme and text size. The same values are applied by a small inline script in index.html before first
// paint; this module keeps them in step while the app runs.
import { S } from '../core/store';

/** Page background per theme; also the colour of the browser and status bars. */
export const THEME_COLOR = { light: '#f4eee1', dark: '#181512' } as const;

const TEXT_SCALE = [0.9375, 1, 1.125, 1.25, 1.4];

export function applyTheme(): void {
  const root = document.documentElement;
  const theme = S.cfg.theme;
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.dataset.theme = theme;
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  metas.forEach((meta) => {
    const dark = meta.media.includes('dark');
    meta.content = theme === 'auto' ? THEME_COLOR[dark ? 'dark' : 'light'] : THEME_COLOR[theme];
  });
  root.style.setProperty('--fs', String(TEXT_SCALE[(S.cfg.fs ?? 0) + 1] ?? 1));
}
