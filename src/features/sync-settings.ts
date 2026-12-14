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
import { fill, h } from '../core/dom';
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
function signInButton(text: string, message: HTMLElement, variant: 'primary' | 'default' = 'primary'): HTMLElement {
  const btn = button(text, {
    variant,
    attrs: { onpointerdown: () => void loadSignIn() },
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
        btn.textContent = 'Continue with Google';
        message.textContent = '';
      });
    },
  });
  return btn;
}
/** Runs `action` from a tap, showing what went wrong in `message`. */
async function attempt(message: HTMLElement, action: () => Promise<void>): Promise<void> {
  message.textContent = '';
  try {
    await action();
  } catch {
    message.textContent = navigator.onLine
      ? 'Signing in did not finish. If a window was blocked, allow pop-ups for Kakitori and try again.'
      : 'You are offline. Try again when you are connected.';
  }
}

export function syncSection(): { el: HTMLElement | null; stop: () => void } {
  if (!syncOffered()) return { el: null, stop: () => {} };
  const body = h('div', { class: 'stackv' });
  const message = status();
  const paint = (): void => {
    const state = syncStatus();
    const account = syncAccount();
    if (state === 'off' && !account) {
      fill(
        body,
        note(
          'Kakitori works fully without an account. If you like, sign in with Google to keep your sets and progress the same on all your devices.',
        ),
        note(
          'Your data is kept in a hidden folder of your own Google Drive that only Kakitori can open. Kakitori has no server and never sees it. ',
          h('a', { href: 'privacy.html' }, 'Privacy'),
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
          h('small', { role: 'status' }, state === 'off' ? ago(lastSynced()) : STATUS[state](lastSynced())),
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
    if (syncStatus() !== 'reconnect') {
      fill(el);
      return;
    }
    fill(
      el,
      h(
        'div',
        { class: 'note notice', role: 'status' },
        icon('refresh', 18),
        h(
          'div',
          { class: 'stackv' },
          h('span', {}, 'Sync with Google Drive is paused. Your progress here is safe.'),
          h('div', { class: 'btns' }, signInButton('Reconnect', message, 'default')),
          message,
        ),
      ),
    );
  };
  paint();
  return { el, stop: onSyncChange(paint) };
}
