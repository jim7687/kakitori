// The "Sync across devices" part of Settings, and the reconnect note on Home.
import {
  connect,
  disconnect,
  lastSynced,
  loadSignIn,
  onSyncChange,
  type SyncStatus,
  signInReady,
  syncAccount,
  syncNow,
  syncOffered,
  syncStatus,
} from '../app/sync';
import { fill, h, svg } from '../core/dom';
import { icon } from '../core/icons';
import { button, note, section, status } from '../ui/kit';

function ago(t: number | null): string {
  if (!t) return 'Not synced yet.';
  const minutes = Math.round((Date.now() - t) / 60_000);
  if (minutes < 1) return 'Synced just now.';
  if (minutes < 60) return `Synced ${minutes} minute${minutes === 1 ? '' : 's'} ago.`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Synced ${hours} hour${hours === 1 ? '' : 's'} ago.`;
  return `Synced on ${new Date(t).toLocaleDateString()}.`;
}

const STATUS: Record<Exclude<SyncStatus, 'off'>, (t: number | null) => string> = {
  syncing: () => 'Syncing…',
  synced: ago,
  reconnect: (t) => `Paused until you reconnect. ${ago(t)} Your progress here is kept and will be merged.`,
  offline: (t) => `You are offline; sync continues when you are connected. ${ago(t)}`,
  error: (t) => `Google Drive could not be reached. Kakitori will try again. ${ago(t)}`,
};

/**
 * A button that signs in. Google's script is fetched only once the user presses it. Browsers open the
 * sign-in window only straight after a tap, so when the script is not here yet the first tap fetches it and
 * the button asks for one more.
 */
function signInButton(text: string, message: HTMLElement): HTMLElement {
  const label = h('span', {}, text);
  return h(
    'button',
    {
      type: 'button',
      class: 'btn btn-google',
      onpointerdown: () => void loadSignIn(),
      onclick: () => {
        if (signInReady()) {
          void attempt(message, connect);
          return;
        }
        message.textContent = 'Connecting to Google…';
        void loadSignIn().then((ok) => {
          if (!ok) {
            message.textContent = 'Google could not be reached. Try again when you are connected.';
            return;
          }
          label.textContent = 'Continue with Google';
          message.textContent = '';
        });
      },
    },
    googleMark(),
    label,
  );
}

/** Google's "G", in its own colours, as Google's sign-in branding asks. */
function googleMark(): SVGSVGElement {
  const path = (fill: string, d: string) => svg('path', { fill, d });
  return svg(
    'svg',
    { class: 'g-mark', viewBox: '0 0 48 48', width: 20, height: 20, 'aria-hidden': 'true' },
    path(
      '#EA4335',
      'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z',
    ),
    path(
      '#4285F4',
      'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z',
    ),
    path(
      '#FBBC05',
      'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z',
    ),
    path(
      '#34A853',
      'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z',
    ),
  );
}

/** Runs `action` from a tap, showing what went wrong in `message`. */
async function attempt(message: HTMLElement, action: () => Promise<void>): Promise<void> {
  message.textContent = '';
  try {
    await action();
  } catch (error) {
    message.textContent = !navigator.onLine
      ? 'You are offline. Try again when you are connected.'
      : error instanceof Error && error.message === 'scope'
        ? 'Google did not let Kakitori into your Drive, so there is nowhere to keep your progress. Sign in again and leave the box for Google Drive ticked.'
        : 'Signing in did not finish. If a window was blocked, allow pop-ups for Kakitori and try again.';
  }
}

export function syncSection(): { el: HTMLElement | null; stop: () => void } {
  if (!syncOffered()) return { el: null, stop: () => {} };
  const body = h('div', { class: 'stackv' });
  const message = status();
  // Rebuilt only when the state or the account changes; the clock only moves the status line on.
  let shown = '';
  let line: HTMLElement | null = null;
  const lineText = (state: ReturnType<typeof syncStatus>): string =>
    state === 'off' ? ago(lastSynced()) : STATUS[state](lastSynced());
  const paint = (): void => {
    const state = syncStatus();
    const account = syncAccount();
    const key = `${state}|${account}`;
    if (key === shown && line) {
      const text = lineText(state);
      if (line.textContent !== text) line.textContent = text;
      return;
    }
    shown = key;
    line = null;
    if (state === 'off' && !account) {
      fill(
        body,
        note(
          'Kakitori works fully without an account. If you like, sign in with Google to keep your sets and progress the same on all your devices.',
        ),
        note(
          'Your data is kept in a hidden folder of your own Google Drive that only Kakitori can open. Kakitori has no server and never sees it. ',
          h('a', { href: 'privacy.html', class: 'link' }, 'Privacy'),
        ),
        h('div', { class: 'btns' }, signInButton('Sign in with Google', message)),
        message,
      );
      return;
    }
    fill(
      body,
      h(
        'div',
        { class: 'row row-static' },
        h('span', { class: 'row-icon' }, icon(state === 'reconnect' ? 'alert' : 'refresh', 22)),
        h(
          'span',
          { class: 'row-main' },
          h('b', {}, account ? `Signed in as ${account}` : 'Signed in with Google'),
          (line = h('small', { role: 'status' }, lineText(state))),
        ),
      ),
      h(
        'div',
        { class: 'btns' },
        state === 'reconnect'
          ? signInButton('Reconnect', message)
          : button('Sync now', {
              icon: 'refresh',
              attrs: state === 'syncing' ? { disabled: true } : {},
              onclick: () => void syncNow(),
            }),
        button('Sign out', { onclick: () => void disconnect() }),
      ),
      note(
        'Signing out stops syncing on this device. Your progress here and the copy in Google Drive both stay. To delete the copy in Drive, open Google Drive’s settings, then Manage apps.',
      ),
      message,
    );
  };
  paint();
  // "Synced 3 minutes ago" moves on while Settings is open.
  const clock = window.setInterval(paint, 60_000);
  const unlisten = onSyncChange(paint);
  return {
    el: section('Sync across devices', body),
    stop: () => {
      window.clearInterval(clock);
      unlisten();
    },
  };
}

/** A note on Home when sync is paused because the user has to reconnect. */
export function reconnectNote(): { el: HTMLElement; stop: () => void } {
  const el = h('div');
  const message = status();
  const paint = (): void => {
    // Google's pass lasts an hour, so needing a tap is normal: Home only mentions it once this device has gone
    // half a day without syncing. Settings always offers it.
    if (syncStatus() !== 'reconnect' || Date.now() - (lastSynced() ?? 0) < 12 * 3_600_000) {
      fill(el);
      return;
    }
    fill(
      el,
      h(
        'div',
        { class: 'note notice' },
        icon('refresh', 18),
        h(
          'div',
          { class: 'stackv' },
          h('span', {}, 'Not synced with Google Drive for a while. Your progress here is safe.'),
          h('div', { class: 'btns' }, signInButton('Sync now', message)),
          message,
        ),
      ),
    );
  };
  paint();
  return { el, stop: onSyncChange(paint) };
}
