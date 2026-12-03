// Stroke paths (KanjiVG), split into one file per block of 256 code points and loaded for the characters a
// screen is about to show. All blocks are in the offline cache, so this also works without a connection.
import type { Point, RefStroke } from '../domain/matcher';
import { SAMPLES } from '../domain/matcher';

const urls = import.meta.glob<string>('../assets/data/strokes/*.json', {
  query: '?url',
  import: 'default',
  eager: true,
});

const blockUrls = new Map<number, string>();
for (const [path, url] of Object.entries(urls)) {
  const name = path.slice(path.lastIndexOf('/') + 1, -'.json'.length);
  blockUrls.set(Number.parseInt(name, 16), url);
}

const paths = new Map<string, string[]>();
const loading = new Map<number, Promise<void>>();

const blockOf = (c: string): number => c.codePointAt(0)! >> 8;

function loadBlock(block: number): Promise<void> {
  const known = loading.get(block);
  if (known) return known;
  const url = blockUrls.get(block);
  if (!url) return Promise.resolve();
  const p = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`stroke data: HTTP ${r.status}`);
      return r.json() as Promise<Record<string, string[]>>;
    })
    .then((data) => {
      for (const [c, d] of Object.entries(data)) paths.set(c, d);
    })
    .catch((e) => {
      loading.delete(block);
      throw e;
    });
  loading.set(block, p);
  return p;
}

/** Makes sure the strokes of every character in `items` (kanji, kana, kana words) are in memory. */
export function loadStrokes(items: Iterable<string>): Promise<void> {
  const blocks = new Set<number>();
  for (const item of items) for (const c of item) if (!paths.has(c)) blocks.add(blockOf(c));
  if (!blocks.size) return Promise.resolve();
  return Promise.all([...blocks].map(loadBlock)).then(() => undefined);
}

/** True when the strokes for all of `items` are already in memory. */
export function strokesReady(items: Iterable<string>): boolean {
  for (const item of items) for (const c of item) if (!paths.has(c) && blockUrls.has(blockOf(c))) return false;
  return true;
}

/** SVG path data per stroke, in writing order, or undefined when unknown or not loaded. */
export const strokePaths = (c: string): string[] | undefined => paths.get(c);

/** Replaces the stroke data (tests). */
export function setStrokeData(data: Record<string, string[]>): void {
  paths.clear();
  refs.clear();
  for (const [c, d] of Object.entries(data)) paths.set(c, d);
}

// --- reference strokes, sampled with the browser's own path geometry

const SVG_NS = 'http://www.w3.org/2000/svg';
const refs = new Map<string, RefStroke[]>();
let measure: SVGSVGElement | null = null;

/** Template strokes of a loaded character with their lengths and sample points; [] when there are none. */
export function refStrokes(c: string): RefStroke[] {
  const cached = refs.get(c);
  if (cached) return cached;
  const data = paths.get(c);
  if (!data) return [];
  if (!measure?.isConnected) {
    measure = document.createElementNS(SVG_NS, 'svg');
    measure.setAttribute('aria-hidden', 'true');
    measure.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    document.body.append(measure);
  }
  const out = data.map((d): RefStroke => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    measure!.append(path);
    const L = path.getTotalLength();
    const pts: Point[] = [];
    for (let i = 0; i < SAMPLES; i++) {
      const q = path.getPointAtLength((L * i) / (SAMPLES - 1));
      pts.push([q.x, q.y]);
    }
    path.remove();
    return { d, L, pts };
  });
  refs.set(c, out);
  return out;
}
