// Short messages at the bottom of the screen: "Copied", "Ready to work offline", "A new version is ready".
import { h, mixed } from '../core/dom';

interface ToastOptions {
  /** A button inside the toast. */
  action?: { label: string; run: () => void };
  /** Milliseconds; 0 keeps it until dismissed. */
  duration?: number;
}

export function toast(message: string, options: ToastOptions = {}): () => void {
  const host = document.getElementById('toasts');
  if (!host) return () => {};
  const el = h('div', { class: 'toast' }, h('span', {}, mixed(message)));
  let timer = 0;
  const close = () => {
    clearTimeout(timer);
    el.remove();
  };
  if (options.action) {
    const { label, run } = options.action;
    el.append(
      h(
        'button',
        {
          type: 'button',
          class: 'toast-action',
          onclick: () => {
            close();
            run();
          },
        },
        label,
      ),
    );
  }
  // One message at a time: a newer one replaces the older.
  host.replaceChildren(el);
  const duration = options.duration ?? (options.action ? 0 : 3200);
  if (duration) timer = window.setTimeout(close, duration);
  return close;
}
