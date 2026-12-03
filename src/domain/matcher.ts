// Stroke recognition: is the line the user drew the stroke that comes next?
//
// A drawn stroke and the template stroke are both reduced to 24 evenly spaced points on the 109 × 109
// KanjiVG grid, then compared for position, end points, direction and length. Ported unchanged from 1.x.

export type Point = [x: number, y: number];

/** A template stroke: its SVG path, its length, and 24 points along it. */
export interface RefStroke {
  d: string;
  L: number;
  pts: Point[];
}

/** A drawn stroke: 24 points along it and its total length. */
export interface UserStroke {
  pts: Point[];
  T: number;
}

export const SAMPLES = 24;

const dist = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Resamples a polyline to `n` points evenly spaced along its length. */
export function resample(p: readonly Point[], n: number = SAMPLES): UserStroke {
  const first = p[0]!;
  const lengths = [0];
  for (let i = 1; i < p.length; i++) {
    lengths.push(lengths[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]));
  }
  const total = lengths[lengths.length - 1]!;
  if (total < 1e-6) return { pts: Array<Point>(n).fill(first), T: 0 };
  const out: Point[] = [];
  let j = 1;
  for (let i = 0; i < n; i++) {
    const t = (total * i) / (n - 1);
    while (j < p.length - 1 && lengths[j]! < t) j++;
    const a = p[j - 1]!;
    const b = p[j]!;
    const f = (t - lengths[j - 1]!) / (lengths[j]! - lengths[j - 1]! || 1);
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return { pts: out, T: total };
}

/** True when drawn stroke `u` is template stroke `r` within tolerance `k` (board units). */
export function strokeMatches(u: UserStroke, r: RefStroke, k: number): boolean {
  const n = SAMPLES;
  let d = 0;
  for (let i = 0; i < n; i++) d += dist(u.pts[i]!, r.pts[i]!);
  d /= n;
  // Very short strokes (dots) are not judged on length.
  const lengthRatio = r.L < 15 ? 1 : u.T / r.L;
  let sameDirection = true;
  if (r.L >= 18 && u.T >= 6) {
    const a: Point = [r.pts[n - 1]![0] - r.pts[0]![0], r.pts[n - 1]![1] - r.pts[0]![1]];
    const b: Point = [u.pts[n - 1]![0] - u.pts[0]![0], u.pts[n - 1]![1] - u.pts[0]![1]];
    const ma = Math.hypot(a[0], a[1]);
    const mb = Math.hypot(b[0], b[1]);
    if (ma > 8 && mb > 4) sameDirection = (a[0] * b[0] + a[1] * b[1]) / (ma * mb) > 0.5;
  }
  return (
    d <= k &&
    dist(u.pts[0]!, r.pts[0]!) <= k * 1.4 &&
    dist(u.pts[n - 1]!, r.pts[n - 1]!) <= k * 1.5 &&
    sameDirection &&
    lengthRatio > 0.4 &&
    lengthRatio < 2.2
  );
}

export type Verdict =
  | { ok: true }
  | {
      ok: false;
      /** direction: right stroke drawn backwards. later / earlier: a different stroke of this character. */
      reason: 'direction' | 'later' | 'earlier' | 'none';
      message: string;
    };

/** Judges a drawn stroke against stroke `index` of the template `strokes`. */
export function judge(u: UserStroke, strokes: readonly RefStroke[], index: number, k: number): Verdict {
  if (strokeMatches(u, strokes[index]!, k)) return { ok: true };
  if (strokeMatches({ pts: [...u.pts].reverse(), T: u.T }, strokes[index]!, k)) {
    return { ok: false, reason: 'direction', message: 'Wrong direction. Draw this stroke the other way.' };
  }
  for (let j = index + 1; j < strokes.length; j++) {
    if (strokeMatches(u, strokes[j]!, k)) {
      return { ok: false, reason: 'later', message: `That is stroke ${j + 1}. Stroke ${index + 1} comes first.` };
    }
  }
  for (let j = 0; j < index; j++) {
    if (strokeMatches(u, strokes[j]!, k)) {
      return { ok: false, reason: 'earlier', message: `Stroke ${j + 1} is already written.` };
    }
  }
  return { ok: false, reason: 'none', message: 'That stroke doesn’t match the template. Try again.' };
}
