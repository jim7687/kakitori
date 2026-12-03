// Kakitori as an installed app: what the service worker has saved, new versions, and adding the app to the
// home screen. The worker itself is registered by index.html, so that it happens even if this code fails;
// index.html reports the outcome with a "kk:sw" event.
import { isIOS, isStandalone } from '../core/platform';
import { THEME_COLOR } from './theme';
import { toast } from './toast';

/**
 * unsupported: no service workers here. pending: the worker is being installed. failed: it could not be
 * installed (a file did not arrive, or the browser refused). ready: the app is saved on the device.
 */
export type OfflineState = 'unsupported' | 'pending' | 'failed' | 'ready';
/**
 * installed: this is the installed app. prompt: the browser will install it when asked (Android, desktop
 * Chromium). ios: it is installed by hand from the Share menu. embedded: a browser inside another app, which
 * cannot install anything. manual: the browser may have an install command of its own, or none.
 */
export type InstallState = 'installed' | 'prompt' | 'ios' | 'embedded' | 'manual';
export type IosBrowser = 'safari' | 'chrome' | 'firefox' | 'edge';
export type UpdateCheck = 'unsupported' | 'offline' | 'current' | 'found';
/**
 * A new version, from its first byte to the restart. downloading: the worker is saving its files.
 * ready: all of it is on the device and waits for the user. applying: the page is being handed over.
 */
export type UpdatePhase = 'none' | 'downloading' | 'ready' | 'applying';

/** How much of a download has arrived, in bytes. */
export interface Progress {
  done: number;
  total: number;
}

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** What the worker tells its pages. */
interface WorkerMessage {
  /**
   * ACTIVE: this worker has just taken over. STATE: the answer to our question which build it is.
   * PROGRESS: how far a worker that is being installed has come with its files.
   */
  type?: 'ACTIVE' | 'STATE' | 'PROGRESS';
  build?: string;
  /** The first Kakitori 2 worker on this device (also when it replaces the 1.x worker). */
  fresh?: boolean;
  done?: number;
  total?: number;
}

const WORKER = './sw.js';

// The development server has no worker to offer (index.html does not register one there either).
const supported = !import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

let offline: OfflineState = supported ? 'pending' : 'unsupported';
let registration: ServiceWorkerRegistration | null = null;
let waiting: ServiceWorker | null = null;
/** A newer build has taken over (from another tab) while this page still runs the older one. */
let stale = false;
let reloadAsked = false;
/** A newer worker is saving its files while this page runs under an older one. */
let downloading = false;
let download: Progress | null = null;
/** "Later": the card about the new version stays away until the app is started again. */
let postponed = false;
let installPrompt: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const listener of listeners) listener();
};

/** Calls `listener` whenever something here changes. Returns the function that stops it. */
export function onPwaChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const offlineState = (): OfflineState => offline;
export const updateReady = (): boolean => waiting !== null || stale;

export function updatePhase(): UpdatePhase {
  if (reloadAsked) return 'applying';
  if (updateReady()) return 'ready';
  return downloading ? 'downloading' : 'none';
}

/** Another window took the new version; this one only has to start again. */
export const updatedElsewhere = (): boolean => stale;

/** How far the worker that is being installed has come. Null when it has not said. */
export const downloadProgress = (): Progress | null => download;

export const updatePostponed = (): boolean => postponed;

/** "Later" on the card about a new version. Settings still offers it. */
export function postponeUpdate(): void {
  postponed = true;
  emit();
}

const inSession = (): boolean => document.documentElement.dataset.mode === 'focus';

/** Switches to the new version. The page reloads; call it only from a tap, never during a session. */
export function applyUpdate(): void {
  if (stale || !waiting) {
    location.reload();
    return;
  }
  reloadAsked = true;
  emit();
  waiting.postMessage({ type: 'SKIP_WAITING' });
  // The worker answers with ACTIVE; if that never arrives, reload anyway.
  window.setTimeout(() => location.reload(), 4000);
}

function onMessage(event: MessageEvent): void {
  const data = event.data as WorkerMessage | null;
  if (data?.type === 'PROGRESS') {
    if (typeof data.done === 'number' && typeof data.total === 'number' && data.total > 0) {
      download = { done: Math.min(data.done, data.total), total: data.total };
      emit();
    }
    return;
  }
  if (data?.type !== 'STATE' && data?.type !== 'ACTIVE') return;
  offline = 'ready';
  if (data.build !== __BUILD_ID__) {
    // The worker in charge belongs to another release than this page: every start from now on is that
    // release, and only this page is left behind.
    if (reloadAsked) {
      location.reload();
      return;
    }
    stale = true;
    waiting = null;
    downloading = false;
  } else if (data.type === 'ACTIVE' && data.fresh && !inSession()) {
    toast('Ready to work offline.');
  }
  emit();
}

function failed(): void {
  if (offline !== 'pending') return;
  offline = 'failed';
  emit();
}

function track(reg: ServiceWorkerRegistration): void {
  if (registration === reg) return;
  registration = reg;
  // Only a Kakitori 2 worker answers; the 1.x worker it may still be replacing stays silent.
  reg.active?.postMessage({ type: 'STATE' });
  const watch = (worker: ServiceWorker | null): void => {
    if (!worker) return;
    const check = (): void => {
      const update = !!navigator.serviceWorker.controller;
      if (worker.state === 'installing' && update && !downloading) {
        downloading = true;
        download = null;
        emit();
        return;
      }
      if (worker.state === 'redundant') {
        // The install did not complete (a file could not be fetched). Whatever was running still is.
        if (downloading) {
          downloading = false;
          download = null;
          emit();
        }
        failed();
        return;
      }
      if (worker.state !== 'installed' || !update) return;
      // A worker that takes over on its own (the first one after 1.x) is only "installed" for a moment.
      window.setTimeout(() => {
        downloading = false;
        if (reg.waiting === worker) waiting = worker;
        emit();
      }, 1000);
    };
    worker.addEventListener('statechange', check);
    check();
  };
  watch(reg.waiting);
  watch(reg.installing);
  reg.addEventListener('updatefound', () => watch(reg.installing));
}

/** Tries again to save the app on the device. Files that already arrived are not fetched again. */
export async function retryOffline(): Promise<void> {
  if (!supported || offline !== 'failed') return;
  offline = 'pending';
  emit();
  try {
    const reg = await navigator.serviceWorker.register(WORKER, { scope: './' });
    track(reg);
    // A registration that still has the 1.x worker does not fetch the script again on its own.
    if (!reg.installing && !reg.waiting) await reg.update();
  } catch {
    failed();
  }
}

/** Asks the server whether there is a newer version. */
export async function checkForUpdate(): Promise<UpdateCheck> {
  if (!supported || !registration) return 'unsupported';
  if (updateReady()) return 'found';
  try {
    await registration.update();
  } catch {
    return 'offline';
  }
  return registration.installing || registration.waiting ? 'found' : 'current';
}

const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent || '';

/** Browsers inside other apps (Instagram, Facebook, LINE, the Google app …): they cannot install anything. */
const embedded = /\b(FBAN|FBAV|FB_IAB|Instagram|Line|MicroMessenger|TikTok|Twitter|Snapchat|GSA)\b/i.test(agent);

/** Which browser on an iPhone or iPad; they keep "Add to Home Screen" in different places. */
export function iosBrowser(): IosBrowser {
  if (/CriOS/.test(agent)) return 'chrome';
  if (/FxiOS/.test(agent)) return 'firefox';
  if (/EdgiOS/.test(agent)) return 'edge';
  return 'safari';
}

export function installState(): InstallState {
  if (isStandalone()) return 'installed';
  if (embedded) return 'embedded';
  if (installPrompt) return 'prompt';
  return isIOS() ? 'ios' : 'manual';
}

/** Opens the browser's own install dialog. True when the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const event = installPrompt;
  if (!event) return false;
  installPrompt = null;
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    return outcome === 'accepted';
  } catch {
    return false;
  } finally {
    emit();
  }
}

/**
 * iOS shows a launch image only when one matches its screen exactly. index.html lists the screens that were
 * known when it was written (tools/build-splash.mjs); for any other screen the same plain page is drawn here.
 * iOS reads these links at the moment the app is added to the Home Screen, so only the browser needs them.
 */
function launchImages(): void {
  if (!isIOS() || isStandalone()) return;
  const size = (link: HTMLLinkElement): string =>
    link.media.replace(/ and \((?:orientation|prefers-color-scheme): [a-z]+\)/g, '');
  const listed = document.querySelectorAll<HTMLLinkElement>('link[rel="apple-touch-startup-image"]');
  if ([...listed].some((link) => matchMedia(size(link)).matches)) return;
  const ratio = devicePixelRatio || 1;
  const short = Math.round(Math.min(screen.width, screen.height) * ratio);
  const long = Math.round(Math.max(screen.width, screen.height) * ratio);
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return;
  for (const [orientation, width, height] of [
    ['portrait', short, long],
    ['landscape', long, short],
  ] as const) {
    canvas.width = width;
    canvas.height = height;
    for (const scheme of ['light', 'dark'] as const) {
      context.fillStyle = THEME_COLOR[scheme];
      context.fillRect(0, 0, width, height);
      const link = document.createElement('link');
      link.rel = 'apple-touch-startup-image';
      link.media = `(orientation: ${orientation}) and (prefers-color-scheme: ${scheme})`;
      link.href = canvas.toDataURL('image/png');
      document.head.append(link);
    }
  }
  // Give the memory back at once; iOS keeps a tight budget for canvases.
  canvas.width = canvas.height = 0;
}

/** Call once, early: the install event can arrive before the app has drawn anything. */
export function startPwa(): void {
  addEventListener('beforeinstallprompt', (event) => {
    // Keep the browser's own banner away; Settings offers the same thing when the user wants it.
    event.preventDefault();
    installPrompt = event as InstallPromptEvent;
    emit();
  });
  addEventListener('appinstalled', () => {
    installPrompt = null;
    emit();
  });
  // Not needed for the first screen, and a large canvas is slow to encode.
  window.setTimeout(launchImages, 3000);
  if (!supported) return;
  navigator.serviceWorker.addEventListener('message', onMessage);
  document.addEventListener('kk:sw', (event) => {
    const reg = (event as CustomEvent<ServiceWorkerRegistration | null>).detail;
    if (reg) track(reg);
    else failed();
  });
  // In case the event was missed: an active worker shows up here as well.
  navigator.serviceWorker.ready.then(track, () => {});
  addEventListener('online', () => void retryOffline());
}
