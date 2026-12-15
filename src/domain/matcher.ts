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

/**
 * The stroke turns back on itself, as the loop of ま, す or ほ does. A hand rarely lands that curl on the
 * same spot as the template, so a sentence test gives those strokes more room.
 */
export function strokeFoldsBack(r: RefStroke): boolean {
  // A smooth loop never snaps between two samples, so the turn is added up along the stroke.
  let turn = 0;
  const pts = r.pts;
  for (let i = 2; i < pts.length; i++) {
    const ax = pts[i - 1]![0] - pts[i - 2]![0];
    const ay = pts[i - 1]![1] - pts[i - 2]![1];
    const bx = pts[i]![0] - pts[i - 1]![0];
    const by = pts[i]![1] - pts[i - 1]![1];
    const ma = Math.hypot(ax, ay);
    const mb = Math.hypot(bx, by);
    if (ma < 0.6 || mb < 0.6) continue;
    turn += Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  }
  return Math.abs(turn) > Math.PI * 0.9;
}

/** True when drawn stroke `u` is template stroke `r` within tolerance `k` (board units). */
export function strokeMatches(u: UserStroke, r: RefStroke, k: number, easeLoops = false): boolean {
  const n = SAMPLES;
  // Extra room only when the template curls and the drawing does too. A straight line still has to fit.
  const loop = easeLoops && strokeFoldsBack(r) && strokeFoldsBack({ d: '', pts: u.pts, L: u.T });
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
    if (ma > 8 && mb > 4) sameDirection = (a[0] * b[0] + a[1] * b[1]) / (ma * mb) > (loop ? -0.2 : 0.5);
  }
  const shape = loop ? k * 1.45 : k;
  const start = loop ? k * 2.4 : k * 1.4;
  const end = loop ? k * 2.8 : k * 1.5;
  const short = loop ? 0.28 : 0.4;
  const long = loop ? 3.2 : 2.2;
  return (
    d <= shape &&
    dist(u.pts[0]!, r.pts[0]!) <= start &&
    dist(u.pts[n - 1]!, r.pts[n - 1]!) <= end &&
    sameDirection &&
    lengthRatio > short &&
    lengthRatio < long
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
export function judge(
  u: UserStroke,
  strokes: readonly RefStroke[],
  index: number,
  k: number,
  easeLoops = false,
): Verdict {
  if (strokeMatches(u, strokes[index]!, k, easeLoops)) return { ok: true };
  if (strokeMatches({ pts: [...u.pts].reverse(), T: u.T }, strokes[index]!, k, easeLoops)) {
    return { ok: false, reason: 'direction', message: 'Wrong direction. Draw this stroke the other way.' };
  }
  for (let j = index + 1; j < strokes.length; j++) {
    if (strokeMatches(u, strokes[j]!, k, easeLoops)) {
      return { ok: false, reason: 'later', message: `That is stroke ${j + 1}. Stroke ${index + 1} comes first.` };
    }
  }
  for (let j = 0; j < index; j++) {
    if (strokeMatches(u, strokes[j]!, k, easeLoops)) {
      return { ok: false, reason: 'earlier', message: `Stroke ${j + 1} is already written.` };
    }
  }
  return { ok: false, reason: 'none', message: missHint(u, strokes[index]!, k) };
}

/** Where a point is off by, in words: "higher and further left". Empty when it is close enough. */
function offBy(from: Point, to: Point, room: number): string {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const parts: string[] = [];
  if (Math.abs(dy) > room * 0.7) parts.push(dy < 0 ? 'higher' : 'lower');
  if (Math.abs(dx) > room * 0.7) parts.push(dx < 0 ? 'further left' : 'further right');
  return parts.join(' and ');
}

/**
 * Says what is wrong with a stroke that matches no stroke of the character: too short, too long, started or
 * ended in the wrong place, or the right place with the wrong shape. Uses the same limits as strokeMatches.
 */
export function missHint(u: UserStroke, r: RefStroke, k: number): string {
  const n = SAMPLES;
  const ratio = r.L < 15 ? 1 : u.T / r.L;
  if (ratio <= 0.4) return 'Keep going: this stroke is longer. Try again.';
  if (ratio >= 2.2) return 'Too long: this stroke is shorter. Try again.';
  if (dist(u.pts[0]!, r.pts[0]!) > k * 1.4) {
    const where = offBy(u.pts[0]!, r.pts[0]!, k);
    if (where) return `Start ${where}. Try again.`;
  }
  if (dist(u.pts[n - 1]!, r.pts[n - 1]!) > k * 1.5) {
    const where = offBy(u.pts[n - 1]!, r.pts[n - 1]!, k);
    if (where) return `End ${where}. Try again.`;
  }
  return 'Close, but the shape is off. Try again.';
}
