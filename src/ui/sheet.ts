// A sheet that comes up from the bottom on phones and sits in the middle on wide windows.
// It is a real <dialog>: focus stays inside, Escape closes it, and so does Back.
import { pushModal } from '../app/router';
import { type Child, h, mixed } from '../core/dom';
import { icon } from '../core/icons';

export interface Sheet {
  el: HTMLDialogElement;
  body: HTMLElement;
  close(): void;
}

export interface SheetOptions {
  title: string;
  content: Child;
  onClose?: () => void;
  cls?: string;
  /**
   * False for a sheet that opens by itself, not from a tap. Such a sheet gets no history entry: browsers
   * skip entries made without a user gesture, and Back would then leave the screen underneath as well.
   */
  history?: boolean;
}

export function openSheet(options: SheetOptions): Sheet {
  const body = h('div', { class: 'sheet-body' }, options.content);
  const closeButton = h(
    'button',
    { type: 'button', class: 'iconbtn', 'aria-label': 'Close', onclick: () => el.close() },
    icon('x', 22),
  );
  const heading = h('h2', { class: 'sheet-title', tabindex: '-1' }, mixed(options.title));
  const el = h(
    'dialog',
    {
      class: `sheet ${options.cls ?? ''}`.trim(),
      'aria-label': options.title,
      onclick: (event: MouseEvent) => {
        // A click on the backdrop lands on the dialog element itself.
        if (event.target === el) el.close();
      },
    },
    h('div', { class: 'sheet-box' }, h('header', { class: 'sheet-head' }, heading, closeButton), body),
  );
  document.body.append(el);
  // Called from a tap, so the history entry counts as a user step and Back comes here first.
  const release = options.history === false ? null : pushModal(() => el.close());
  el.addEventListener('close', () => {
    release?.();
    el.remove();
    options.onClose?.();
  });
  el.showModal();
  heading.focus({ preventScroll: true });
  return { el, body, close: () => el.close() };
}
