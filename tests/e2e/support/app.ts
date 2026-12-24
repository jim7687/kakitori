// What every end-to-end test starts from: a server with the built app, and a few ways to drive the app.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test as base, expect, type Page } from '@playwright/test';
import { BUILDS, ROOT } from './paths';
import { type Site, startSite } from './server';

export const test = base.extend<{ site: Site }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixture names from this pattern.
  site: async ({}, use) => {
    const site = await startSite(BUILDS.a);
    await use(site);
    await site.close();
  },
});

export { expect };

/** Opens the app at one of its addresses ("/", "/kana", …) and waits until it is on screen. */
export async function openApp(page: Page, site: Site, path = '/'): Promise<void> {
  await page.goto(`${site.url}#${path}`);
  await ready(page);
}

export async function ready(page: Page): Promise<void> {
  await page.locator('html[data-ready]').waitFor();
}

/** Goes to another address inside the running app, as a link would. */
export async function visit(page: Page, path: string): Promise<void> {
  await page.evaluate((target) => {
    location.hash = `#${target}`;
  }, path);
}

/** The version being tested, as the app knows it. */
export const VERSION = (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }).version;

/**
 * Stores progress before the app starts, in the shape Kakitori 1.x wrote it. It is written once per browser
 * context, so reloads keep whatever the app has saved since.
 *
 * `device` holds the facts the app keeps about this device apart from the progress. By default it says that
 * this version has run here before, so that "What's new" does not open over every test.
 */
export async function seed(
  page: Page,
  state: unknown,
  device: Record<string, unknown> | null = { version: VERSION },
): Promise<void> {
  await page.context().addInitScript(
    ([json, facts]) => {
      if (localStorage.getItem('e2e.seeded')) return;
      localStorage.setItem('e2e.seeded', '1');
      localStorage.setItem('kakitori', json as string);
      if (facts) localStorage.setItem('kk2.ui', facts);
    },
    [JSON.stringify(state), device ? JSON.stringify(device) : null] as const,
  );
}

// biome-ignore lint/suspicious/noExplicitAny: whatever the app stored, read by tests that know what to expect.
export const storedState = (page: Page): Promise<Record<string, any>> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('kakitori') ?? 'null'));

export interface Point {
  x: number;
  y: number;
}

/** One stroke of the character on the board, as points on the page, in the order it is written. */
export async function strokePath(page: Page, index: number, steps = 14): Promise<Point[]> {
  // The board is there once the stroke data has arrived.
  await page.locator('.board .b-tpl path').first().waitFor({ state: 'attached' });
  return page.evaluate(
    ([i, n]) => {
      const surface = document.querySelector<SVGSVGElement>('.board svg');
      const template = surface?.querySelectorAll<SVGPathElement>('.b-tpl path')[i];
      if (!surface || !template) throw new Error(`no stroke ${i} on the board`);
      // A copy outside the page: in recall mode the template is there but not drawn.
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', template.getAttribute('d') ?? '');
      const rect = surface.getBoundingClientRect();
      const total = path.getTotalLength();
      return Array.from({ length: n + 1 }, (_, k) => {
        const p = path.getPointAtLength((total * k) / n);
        return { x: rect.left + (p.x / 109) * rect.width, y: rect.top + (p.y / 109) * rect.height };
      });
    },
    [index, steps] as const,
  );
}

/** Draws a line through the points with the mouse button held down. */
export async function drawStroke(page: Page, points: Point[]): Promise<void> {
  const [first, ...rest] = points;
  if (!first) return;
  await page.mouse.move(first.x, first.y);
  await page.mouse.down();
  for (const p of rest) await page.mouse.move(p.x, p.y);
  await page.mouse.up();
}

/** Writes the character on the board correctly, stroke by stroke. */
export async function writeCharacter(page: Page): Promise<void> {
  const template = page.locator('.board .b-tpl path');
  await template.first().waitFor({ state: 'attached' });
  const strokes = await template.count();
  for (let i = 0; i < strokes; i++) {
    await drawStroke(page, await strokePath(page, i));
    await expect(page.locator('.board .b-ink path')).toHaveCount(i + 1);
  }
}

/**
 * Settings for tests that write: the light theme, and no moving on by itself after a clean character (the
 * app's default), so that every step is the test's own.
 */
export const STEP_BY_STEP = { theme: 'light', autoNext: false } as const;

/** A stored state with nothing in it, as a first visit leaves it. `extra` is laid over it. */
export function emptyState(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    v: 1,
    sets: [],
    stats: {},
    srs: {},
    seen: {},
    jdone: {},
    kdone: {},
    streak: { d: '', n: 0 },
    daily: { d: '', trace: 0, recall: 0, quiz: 0 },
    // The "support Kakitori" note stays out of the way unless a test asks for it.
    sup: { n: 0, t: 5 },
    last: null,
    session: null,
    cfg: STEP_BY_STEP,
    ...extra,
  };
}

/** A small amount of real-looking progress: one set of the user's own, with results. */
export function someProgress(): Record<string, unknown> {
  return {
    v: 1,
    sets: [{ id: 'own1', name: 'School words', kanji: [...'日本語学校'] }],
    stats: { own1: { sessions: 1, attempts: 12, fails: 2, time: 60000, k: { 日: [3, 0, 3], 本: [3, 1, 2] } } },
    srs: {},
    seen: {},
    jdone: {},
    kdone: {},
    streak: { d: '', n: 0 },
    daily: { d: '', trace: 0, recall: 0, quiz: 0 },
    sup: { n: 0, t: 5 },
    last: 'own1',
    session: null,
    cfg: STEP_BY_STEP,
  };
}

/** One finished sentence test, as the app stores it. */
export const pastTest = {
  id: 'st1',
  t: 1_790_000_000_000,
  setId: 'own1',
  setName: 'School words',
  level: 'N5',
  score: {},
  sentences: [{ id: 'x1', parts: [{ h: 'ひ' }] }],
};
