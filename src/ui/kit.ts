// The small set of parts every screen is built from.
import { type Attrs, type Child, fill, h, ja } from '../core/dom';
import { type IconName, icon } from '../core/icons';
import { blocked } from '../core/store';

export type Variant = 'default' | 'primary' | 'ghost' | 'danger';

export interface ButtonOptions {
  variant?: Variant;
  icon?: IconName;
  iconEnd?: IconName;
  /** The one main action of a screen: taller, larger text. */
  big?: boolean;
  /** Full width. */
  block?: boolean;
  /** Accessible name when the visible text is not enough. */
  label?: string;
  onclick?: (event: MouseEvent) => void;
  attrs?: Attrs;
}

function buttonClass(o: ButtonOptions): string {
  return [
    'btn',
    o.variant && o.variant !== 'default' ? `btn-${o.variant}` : '',
    o.big ? 'btn-big' : '',
    o.block ? 'btn-block' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function button(text: Child, o: ButtonOptions = {}): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', class: buttonClass(o), 'aria-label': o.label, onclick: o.onclick, ...o.attrs },
    o.icon ? icon(o.icon, 18) : null,
    text,
    o.iconEnd ? icon(o.iconEnd, 18) : null,
  );
}

/** A button that navigates. It is a real link, so it works with the keyboard and "open in new tab". */
export function linkButton(text: Child, path: string, o: ButtonOptions = {}): HTMLAnchorElement {
  return h(
    'a',
    { class: buttonClass(o), href: `#${path}`, 'aria-label': o.label, ...o.attrs },
    o.icon ? icon(o.icon, 18) : null,
    text,
    o.iconEnd ? icon(o.iconEnd, 18) : null,
  );
}

export function iconButton(
  name: IconName,
  label: string,
  onclick: (event: MouseEvent) => void,
  attrs?: Attrs,
): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', class: 'iconbtn', 'aria-label': label, title: label, onclick, ...attrs },
    icon(name, 22),
  );
}

/** A text-style link inside a sentence. */
export function textLink(text: Child, path: string, attrs?: Attrs): HTMLAnchorElement {
  return h('a', { class: 'link', href: `#${path}`, ...attrs }, text);
}

export function externalLink(text: Child, url: string): HTMLAnchorElement {
  return h('a', { class: 'link', href: url, target: '_blank', rel: 'noopener' }, text);
}

export const note = (...children: Child[]): HTMLParagraphElement => h('p', { class: 'note' }, ...children);

/** A status message that screen readers announce when its text changes. */
export const status = (text = ''): HTMLParagraphElement => h('p', { class: 'note status', role: 'status' }, text);

export function section(title: Child, ...children: Child[]): HTMLElement {
  return h('section', { class: 'sec' }, h('h2', {}, title), ...children);
}

/** The square with the first character of a set. */
export const tile = (text: string, cls = ''): HTMLElement =>
  ja(text, 'span', { class: `tile ${cls}`.trim(), 'aria-hidden': 'true' });

export interface RowOptions {
  /** Navigates when given; otherwise pass onclick. */
  path?: string;
  onclick?: (event: MouseEvent) => void;
  lead?: Child;
  title: Child;
  sub?: Child;
  /** Defaults to a chevron. Pass null for nothing. */
  end?: Child;
  attrs?: Attrs;
}

/** A list row: something leading, two lines of text, something trailing. */
export function row(o: RowOptions): HTMLElement {
  const content = [
    o.lead,
    h('span', { class: 'row-main' }, h('b', {}, o.title), o.sub ? h('small', {}, o.sub) : null),
    o.end === undefined ? h('span', { class: 'row-end' }, icon('right', 18)) : o.end,
  ];
  if (o.path !== undefined) return h('a', { class: 'row', href: `#${o.path}`, ...o.attrs }, ...content);
  return h('button', { type: 'button', class: 'row', onclick: o.onclick, ...o.attrs }, ...content);
}

export const rows = (...items: Child[]): HTMLUListElement =>
  h(
    'ul',
    { class: 'rows' },
    ...items
      .flat(3)
      .filter(Boolean)
      .map((item) => h('li', {}, item as Child)),
  );

export type Progress = 'none' | 'started' | 'done';

const PROGRESS_LABEL: Record<Progress, string> = { none: 'Not started', started: 'Started', done: 'Completed' };

/** The square in front of a group: empty, dashed while in progress, filled with a tick when done. */
export function progressBox(state: Progress, label = PROGRESS_LABEL[state]): HTMLElement {
  return h(
    'span',
    { class: `box box-${state}`, role: 'img', 'aria-label': label },
    state === 'done' ? icon('check', 16) : null,
  );
}

/** "New", "Learning" or "Mastered" with its coloured square. */
export function statusChip(state: 'new' | 'learning' | 'mastered'): HTMLElement {
  return h('span', { class: `chip chip-${state}` }, state[0]!.toUpperCase() + state.slice(1));
}

export function progressBar(fraction: number, label?: string): HTMLElement {
  const pct = Math.round(100 * Math.min(1, Math.max(0, fraction)));
  return h(
    'div',
    {
      class: 'pbar',
      role: 'progressbar',
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': pct,
      'aria-label': label ?? 'Progress',
    },
    h('i', { style: { transform: `scaleX(${pct / 100})` } }),
  );
}

export function stat(value: string | number, label: string): HTMLElement {
  return h('div', { class: 'stat' }, h('b', {}, String(value)), h('span', {}, label));
}

/** The red seal on a finished session. */
export const seal = (): HTMLElement => ja('済', 'span', { class: 'seal', role: 'img', 'aria-label': 'Done' });

/** Shown wherever progress is at stake when the browser will not store anything. */
export function storageWarning(): HTMLElement | null {
  if (!blocked) return null;
  return h(
    'p',
    { class: 'note warn', role: 'alert' },
    icon('alert', 18),
    h(
      'span',
      {},
      'Storage is blocked in this browser, so your sets and progress will be lost when you close the tab. Open Kakitori in a normal (non-private) window.',
    ),
  );
}

/** A two-step button for things that cannot be undone: the first tap arms it, the second does it. */
export function armed(text: string, confirmText: string, run: () => void, o: ButtonOptions = {}): HTMLButtonElement {
  let timer = 0;
  const el = button(text, {
    ...o,
    onclick: () => {
      if (el.dataset.armed) {
        clearTimeout(timer);
        run();
        return;
      }
      el.dataset.armed = '1';
      el.lastChild!.textContent = confirmText;
      timer = window.setTimeout(() => {
        delete el.dataset.armed;
        el.lastChild!.textContent = text;
      }, 3000);
    },
  });
  return el;
}

/** One choice out of a few, all visible: theme, mode, strictness. */
export function segmented<T extends string | number>(
  label: string,
  options: readonly (readonly [value: T, text: Child])[],
  value: T,
  onchange: (value: T) => void,
): HTMLElement {
  const buttons: HTMLButtonElement[] = [];
  for (const [v, text] of options) {
    const b = h(
      'button',
      {
        type: 'button',
        'aria-pressed': String(v === value),
        onclick: () => {
          for (const other of buttons) other.setAttribute('aria-pressed', String(other === b));
          onchange(v);
        },
      },
      text,
    );
    buttons.push(b);
  }
  return h('div', { class: 'seg', role: 'group', 'aria-label': label }, buttons);
}

export interface TabsHandle<T extends string> {
  el: HTMLElement;
  select(id: T): void;
}

/** Underlined tabs. The caller swaps the panel in onselect. */
export function tabs<T extends string>(
  label: string,
  items: readonly (readonly [id: T, text: string, jp?: string])[],
  current: T,
  onselect: (id: T) => void,
  panelId?: string,
): TabsHandle<T> {
  let selected = current;
  const buttons = new Map<T, HTMLButtonElement>();
  const paint = () => {
    for (const [id, b] of buttons) {
      b.setAttribute('aria-selected', String(id === selected));
      b.tabIndex = id === selected ? 0 : -1;
    }
  };
  const choose = (id: T, focus = false) => {
    if (id === selected) return;
    selected = id;
    paint();
    if (focus) buttons.get(id)!.focus();
    onselect(id);
  };
  const el = h(
    'div',
    {
      class: 'tabsbar',
      role: 'tablist',
      'aria-label': label,
      onkeydown: (event: KeyboardEvent) => {
        const ids = items.map((i) => i[0]);
        const at = ids.indexOf(selected);
        const to =
          event.key === 'ArrowRight'
            ? ids[(at + 1) % ids.length]
            : event.key === 'ArrowLeft'
              ? ids[(at - 1 + ids.length) % ids.length]
              : event.key === 'Home'
                ? ids[0]
                : event.key === 'End'
                  ? ids[ids.length - 1]
                  : undefined;
        if (to === undefined) return;
        event.preventDefault();
        choose(to, true);
      },
    },
    items.map(([id, text, jp]) => {
      // data-text reserves the width of the bold label, so selecting a tab does not move its neighbours.
      const b = h(
        'button',
        {
          type: 'button',
          role: 'tab',
          'aria-controls': panelId,
          'data-text': jp ? `${text} ${jp}` : text,
          onclick: () => choose(id),
        },
        h('span', {}, text, jp ? [' ', ja(jp, 'span', { class: 'jp' })] : null),
      );
      buttons.set(id, b);
      return b;
    }),
  );
  paint();
  return {
    el,
    select(id) {
      selected = id;
      paint();
    },
  };
}

/** A checkbox with its label; the whole row is the target. */
export function checkbox(
  text: Child,
  checked: boolean,
  onchange: (checked: boolean) => void,
  sub?: Child,
): HTMLLabelElement {
  return h(
    'label',
    { class: 'check' },
    h('input', {
      type: 'checkbox',
      checked,
      onchange: (event: Event) => onchange((event.target as HTMLInputElement).checked),
    }),
    h('span', { class: 'check-box', 'aria-hidden': 'true' }, icon('check', 14)),
    h('span', { class: 'check-text' }, text, sub ? h('small', {}, sub) : null),
  );
}

/** Placeholder lines while data loads. */
export function skeleton(lines = 3): HTMLElement {
  return h(
    'div',
    { class: 'skeleton', 'aria-hidden': 'true' },
    Array.from({ length: lines }, () => h('span', {})),
  );
}

/** An empty list that says what belongs here and how to start. */
export function emptyState(title: string, text: string, ...actions: Child[]): HTMLElement {
  return h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, title), note(text), ...actions);
}

/** Readings: the first three, and a small "+N" that shows the rest in place. */
export function readingList(all: string[]): HTMLElement {
  // Each reading stays whole, with the comma that follows it: a line never ends inside "い(かす)".
  const whole = (list: string[]): Child[] =>
    list.map((reading, i) => h('span', { class: 'nw' }, i < list.length - 1 ? `${reading}、` : reading));
  const el = ja(all.length ? whole(all.slice(0, 3)) : '–', 'span', all.length ? null : { class: 'mu' });
  if (all.length > 3) {
    el.append(
      ' ',
      h(
        'button',
        {
          type: 'button',
          class: 'more',
          lang: 'en',
          'aria-label': `Show all ${all.length} readings`,
          onclick: () => fill(el, whole(all)),
        },
        h('span', {}, `+${all.length - 3}`),
      ),
    );
  }
  return el;
}

// --- speech

export const canSpeak = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window;

export function speak(text: string): void {
  if (!canSpeak()) return;
  try {
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    utterance.rate = 0.85;
    speechSynthesis.speak(utterance);
  } catch {
    // No voice available: stay silent.
  }
}

export function speakButton(reading: string): HTMLElement | null {
  if (!canSpeak()) return null;
  return h(
    'button',
    { type: 'button', class: 'iconbtn iconbtn-s', 'aria-label': `Play ${reading}`, onclick: () => speak(reading) },
    icon('volume', 18),
  );
}
