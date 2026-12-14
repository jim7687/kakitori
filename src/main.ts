// Start-up: the stored state, the kanji data, then the shell and the first screen.
import './styles/main.css';
import { errorScreen } from './app/errors';
import { tameGestures } from './app/gestures';
import { startPwa } from './app/pwa';
import { refresh, startRouter } from './app/router';
import { ROUTES } from './app/routes';
import { mountShell } from './app/shell';
import { startSync } from './app/sync';
import { applyTheme } from './app/theme';
import { announceRelease } from './app/whats-new';
import { initStore, reloadState, STORAGE_KEY } from './core/store';
import { loadKanji } from './data/kanji';
import { restoreGeneratedSets } from './data/sets';

declare global {
  interface Window {
    /** Set once the app is on screen; the page's own fail-safe checks it. */
    __kkBooted?: boolean;
  }
}

async function boot(): Promise<void> {
  tameGestures();
  startPwa();
  // Progress on the device before this start means someone who was here before (see announceRelease).
  let returning = false;
  try {
    returning = localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    // Storage is blocked: nobody is "returning".
  }
  initStore();
  applyTheme();
  // Ask the browser not to evict the data under storage pressure. It may say no; nothing depends on it.
  navigator.storage?.persist?.().catch(() => {});

  const root = document.getElementById('app');
  if (!root) throw new Error('missing #app');
  await loadKanji();
  restoreGeneratedSets();
  startRouter({ routes: ROUTES, presenter: mountShell(root), errorScreen });
  window.__kkBooted = true;
  document.documentElement.dataset.ready = '';
  // A slow start may have brought the fail-safe panel up; the app is here now.
  document.getElementById('failsafe')?.setAttribute('hidden', '');
  root.hidden = false;
  announceRelease(returning);
  startSync();

  // Another tab (or an installed copy of 1.x) saved: show what is stored now.
  addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    reloadState();
    restoreGeneratedSets();
    applyTheme();
    // A session on screen keeps going with what it has; every other screen is rebuilt from the new state.
    if (document.documentElement.dataset.mode !== 'focus') refresh();
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
}

boot().catch((error: unknown) => {
  console.error(error);
  document.dispatchEvent(new CustomEvent('kk:bootfailed', { detail: error }));
});
