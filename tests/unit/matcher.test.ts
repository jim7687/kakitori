import { describe, expect, test } from 'vitest';
import {
  judge,
  missHint,
  type Point,
  type RefStroke,
  resample,
  strokeFoldsBack,
  strokeMatches,
} from '../../src/domain/matcher';
import { fixture } from './helpers/data';

interface Case {
  ch: string;
  i: number;
  name: string;
  raw: Point[];
  rs: { pts: Point[]; T: number };
  verdict: { ok?: 1; msg?: string }[];
}
const legacy = fixture<{ refs: Record<string, RefStroke[]>; cases: Case[] }>('matcher');
const TOLERANCES = [12, 17, 24];

describe('stroke matching is identical to Kakitori 1.8.3', () => {
  test(`resampling: ${legacy.cases.length} strokes`, () => {
    for (const c of legacy.cases) expect(resample(c.raw), `${c.ch} stroke ${c.i + 1} ${c.name}`).toEqual(c.rs);
  });

  test('verdicts and messages at every strictness', () => {
    let accepted = 0;
    for (const c of legacy.cases) {
      const u = resample(c.raw);
      TOLERANCES.forEach((k, n) => {
        const mine = judge(u, legacy.refs[c.ch]!, c.i, k);
        const old = c.verdict[n]!;
        const label = `${c.ch} stroke ${c.i + 1} ${c.name} at ${k}`;
        expect(mine.ok, label).toBe(!!old.ok);
        // A stroke that matches nothing now gets a hint instead of 1.8.3's one message (README).
        if (!mine.ok && mine.reason === 'none')
          expect(mine.message, label).toBe(missHint(u, legacy.refs[c.ch]![c.i]!, k));
        else if (!mine.ok) expect(mine.message, label).toBe(old.msg);
        else accepted++;
      });
    }
    // The fixture exercises both outcomes.
    expect(accepted).toBeGreaterThan(100);
    expect(accepted).toBeLessThan(legacy.cases.length * 3 - 100);
  });

  test('every kind of rejection is covered', () => {
    const reasons = new Set<string>();
    for (const c of legacy.cases) {
      const v = judge(resample(c.raw), legacy.refs[c.ch]!, c.i, 17);
      if (!v.ok) reasons.add(v.reason);
    }
    expect([...reasons].sort()).toEqual(['direction', 'earlier', 'later', 'none']);
  });
});

describe('matcher rules', () => {
  const line = (x0: number, y0: number, x1: number, y1: number): Point[] =>
    Array.from({ length: 24 }, (_, i) => [x0 + ((x1 - x0) * i) / 23, y0 + ((y1 - y0) * i) / 23] as Point);
  const ref = (pts: Point[]): RefStroke => ({
    d: '',
    pts,
    L: Math.hypot(pts[23]![0] - pts[0]![0], pts[23]![1] - pts[0]![1]),
  });

  test('a single point is a zero-length stroke at that point', () => {
    const u = resample([[10, 10]]);
    expect(u.T).toBe(0);
    expect(u.pts).toHaveLength(24);
    expect(u.pts[23]).toEqual([10, 10]);
  });

  test('a stroke half as long as the template still passes, a third does not', () => {
    const r = ref(line(20, 50, 80, 50));
    expect(strokeMatches(resample(line(35, 50, 65, 50)), r, 17)).toBe(true);
    expect(strokeMatches(resample(line(40, 50, 60, 50)), r, 17)).toBe(false);
  });

  test('dots are not judged on length or direction', () => {
    const r = ref(line(50, 50, 56, 56));
    expect(strokeMatches(resample(line(56, 56, 50, 50)), r, 17)).toBe(true);
    expect(strokeMatches(resample(line(48, 48, 70, 70)), r, 24)).toBe(true);
  });

  test('order mistakes name the stroke that was drawn', () => {
    const strokes = [ref(line(20, 20, 80, 20)), ref(line(20, 55, 80, 55)), ref(line(20, 90, 80, 90))];
    expect(judge(resample(line(20, 90, 80, 90)), strokes, 0, 17)).toMatchObject({
      ok: false,
      reason: 'later',
      message: 'That is stroke 3. Stroke 1 comes first.',
    });
    expect(judge(resample(line(20, 20, 80, 20)), strokes, 2, 17)).toMatchObject({
      ok: false,
      reason: 'earlier',
      message: 'Stroke 1 is already written.',
    });
    expect(judge(resample(line(80, 55, 20, 55)), strokes, 1, 17)).toMatchObject({ ok: false, reason: 'direction' });
  });

  test('a stroke that loops, like ま, is given more room than a straight one', () => {
    const hook = (): Point[] => {
      const pts: Point[] = [];
      for (let i = 0; i < 12; i++) pts.push([40, 10 + i * 5]);
      for (let i = 1; i <= 10; i++) {
        const a = Math.PI * (0.2 - (i / 10) * 1.35);
        pts.push([40 + Math.cos(a) * 18, 65 + Math.sin(a) * 16]);
      }
      const last = pts.at(-1)!;
      for (let i = 1; i <= 8; i++) pts.push([last[0] + i * 3, last[1] + i * 2]);
      return pts;
    };
    expect(strokeFoldsBack(ref(line(20, 20, 80, 80)))).toBe(false);
    const sampled = resample(hook());
    const loop: RefStroke = { d: '', pts: sampled.pts, L: sampled.T };
    expect(strokeFoldsBack(loop)).toBe(true);
    const shifted = resample(hook().map(([x, y], i) => (i > 16 ? [x + 46, y + 12] : [x, y])));
    expect(strokeMatches(shifted, loop, 24)).toBe(false);
    expect(strokeMatches(shifted, loop, 24, true)).toBe(true);
    expect(strokeMatches(resample(line(10, 20, 100, 24)), loop, 24, true)).toBe(false);
  });
});
