// Building DOM without a framework. Text always goes in as text nodes, never as markup.

export type Child = Node | string | number | boolean | null | undefined | Child[];
export type Attrs = Record<string, unknown>;

/** Set as properties; everything else becomes an attribute. */
const PROPERTIES = new Set(['value', 'checked', 'disabled', 'hidden', 'selected', 'indeterminate', 'htmlFor', 'open']);

function setAttrs(el: Element, attrs: Attrs): void {
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.setAttribute('class', String(value));
    else if (key === 'dataset') Object.assign((el as HTMLElement).dataset, value);
    else if (key === 'style' && typeof value === 'object') {
      for (const [prop, v] of Object.entries(value as Record<string, string>)) {
        (el as HTMLElement).style.setProperty(prop, v);
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2), value as EventListener);
    } else if (PROPERTIES.has(key)) (el as unknown as Record<string, unknown>)[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
}

function append(el: Element | DocumentFragment, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false || child === true) continue;
    if (Array.isArray(child)) append(el, child);
    else el.append(child instanceof Node ? child : String(child));
  }
}

/** h('button', { class: 'btn', onclick: fn }, 'Label') */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) setAttrs(el, attrs);
  append(el, children);
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...children: Child[]
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) setAttrs(el, attrs);
  append(el, children);
  return el;
}

/**
 * Japanese text. The lang attribute makes the browser choose Japanese glyph shapes, also where the
 * device language would otherwise pick Chinese ones for the same code points.
 */
export function ja<K extends keyof HTMLElementTagNameMap = 'span'>(
  text: Child,
  tag?: K,
  attrs?: Attrs | null,
): HTMLElementTagNameMap[K] {
  return h((tag ?? 'span') as K, { lang: 'ja', ...attrs }, text);
}

const JAPANESE_RUN = /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]+/g;

/**
 * English text that may have Japanese in it, like the dictionary's "noun (+の)": the Japanese parts come
 * back marked as Japanese, so they are drawn and read out as such.
 */
export function mixed(text: string): Child[] {
  const out: Child[] = [];
  let at = 0;
  for (const match of text.matchAll(JAPANESE_RUN)) {
    if (match.index > at) out.push(text.slice(at, match.index));
    out.push(ja(match[0]));
    at = match.index + match[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

/**
 * The parts of a one-line summary ("ニチ、ジツ · N5 · 4 strokes"), with a dot between those that are there.
 * A part given as text stays on one line, so a count is never parted from its unit. Where the summary runs
 * over a line, the dot stays at the end of the line before; it never starts a line.
 */
export function dotted(...parts: (Child | false | null | undefined)[]): Child[] {
  const out: Child[] = [];
  for (const part of parts) {
    if (part === false || part === null || part === undefined || part === '') continue;
    if (out.length) out.push('\u00a0· ');
    out.push(typeof part === 'string' ? h('span', { class: 'nw' }, part) : part);
  }
  return out;
}

export function fragment(...children: Child[]): DocumentFragment {
  const f = document.createDocumentFragment();
  append(f, children);
  return f;
}

/** Replaces everything inside `el`. */
export function fill(el: Element, ...children: Child[]): void {
  el.replaceChildren(fragment(...children));
}

/** addEventListener that returns its own undo. */
export function on<K extends keyof WindowEventMap>(
  target: Window,
  type: K,
  handler: (event: WindowEventMap[K]) => void,
  options?: AddEventListenerOptions,
): () => void;
export function on<K extends keyof DocumentEventMap>(
  target: Document,
  type: K,
  handler: (event: DocumentEventMap[K]) => void,
  options?: AddEventListenerOptions,
): () => void;
export function on<K extends keyof HTMLElementEventMap>(
  target: Element,
  type: K,
  handler: (event: HTMLElementEventMap[K]) => void,
  options?: AddEventListenerOptions,
): () => void;
export function on(
  target: EventTarget,
  type: string,
  handler: (event: never) => void,
  options?: AddEventListenerOptions,
): () => void {
  target.addEventListener(type, handler as EventListener, options);
  return () => target.removeEventListener(type, handler as EventListener, options);
}

/** "1 kanji", "2 kanji": for nouns that take an s. */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
