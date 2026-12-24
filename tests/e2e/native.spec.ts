// The things that make a web page feel like an app on a phone, checked on every screen: nothing zooms, the
// page never scrolls or overflows, fields do not pull the view in, Back does what Back does in a native app.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  emptyState,
  expect,
  openApp,
  pastTest,
  ready,
  STEP_BY_STEP,
  seed,
  someProgress,
  test,
  visit,
} from './support/app';

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const scroller = (page: Page) => page.locator('.screen').last();
const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).locator('.tab').filter({ hasText: name });

/** Every screen that can be opened by its address, with something on it. */
const SCREENS = [
  '/',
  '/kana',
  '/kana?s=k',
  '/kana/kana-h-0',
  '/kana/kana-h-0/quiz',
  '/kana/kana-h-13',
  '/kana/kana-h-16',
  '/kanji?tab=jlpt',
  '/kanji?tab=mine',
  '/kanji/level/N5',
  '/set/own1/learn',
  '/set/own1/write',
  '/set/own1/quiz',
  '/set/own1/edit',
  '/set/jlpt-N5-1/write',
  '/learn/own1/0',
  '/learn/own1/done',
  '/dict?t=words',
  '/dict?t=kanji',
  '/dict?q=mizu&t=words',
  '/dict?q=n5&t=kanji',
  // 行く: twelve senses, with remarks, a reference and forms that are rarely used.
  '/word/1578850',
  '/k/%E8%AA%9E',
  '/settings',
  '/settings/about',
  '/settings/licences',
  '/settings/backup',
  '/settings/backup/qr',
  '/settings/backup/paste',
];

/** Waits until the screen at `path` has everything it loads later (strokes, dictionary, QR code). */
async function show(page: Page, path: string): Promise<void> {
  await visit(page, path);
  // A search is answered a moment after the screen is up, and so is what the dictionary suggests.
  if (path.startsWith('/dict?')) await expect(page.locator('#dict-panel .rows li').first()).toBeVisible();
  if (path.startsWith('/word/')) await expect(page.locator('.senses li').first()).toBeVisible();
  await expect(page.locator('.skeleton')).toHaveCount(0);
  await expect(page.locator('[role="status"]').filter({ hasText: /^Loading/ })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

interface Findings {
  /** The page or the screen is wider than the window. */
  overflow: string[];
  /** Elements that a double tap could zoom. */
  zoom: string[];
  /** Fields whose text is under 16px: iOS zooms in when they get focus. */
  fields: string[];
  /** Japanese text that is not marked as Japanese. */
  language: string[];
  /** Controls smaller than a fingertip. */
  targets: string[];
}

function inspect(page: Page, options: { targets: boolean }): Promise<Findings> {
  return page.evaluate(({ targets }) => {
    const name = (el: Element): string =>
      `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.classList.length ? `.${[...el.classList].join('.')}` : ''}`;
    const visible = (el: Element): boolean => {
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    const screen = [...document.querySelectorAll<HTMLElement>('.screen')].pop();
    const findings: Findings = { overflow: [], zoom: [], fields: [], language: [], targets: [] };

    if (document.documentElement.scrollWidth > window.innerWidth) findings.overflow.push('the page');
    if (screen && screen.scrollWidth > screen.clientWidth + 1) {
      // Name what sticks out, so the report says where to look.
      const edge = screen.getBoundingClientRect().right;
      const wide = [...screen.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > edge + 1);
      findings.overflow.push(`the screen: ${[...new Set(wide.map(name))].slice(0, 6).join(', ')}`);
    }

    for (const el of document.querySelectorAll('body *')) {
      const action = getComputedStyle(el).touchAction;
      if (action === 'auto') findings.zoom.push(name(el));
    }

    for (const el of document.querySelectorAll('input, textarea, select')) {
      const type = el.getAttribute('type') ?? '';
      if (['checkbox', 'radio', 'range', 'file', 'hidden'].includes(type) || !visible(el)) continue;
      const size = Number.parseFloat(getComputedStyle(el).fontSize);
      if (size < 16) findings.fields.push(`${name(el)} ${size}px`);
    }

    const japanese = /[぀-ヿ㐀-鿿ｦ-ﾟ]/;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !japanese.test(node.nodeValue ?? '') || parent.closest('script, style')) continue;
      if (parent.closest('[lang]')?.getAttribute('lang') !== 'ja') {
        findings.language.push(`${name(parent)} “${(node.nodeValue ?? '').trim().slice(0, 12)}”`);
      }
    }
    // Text put there by attributes is read too (placeholders).
    for (const el of document.querySelectorAll('[placeholder]')) {
      if (japanese.test(el.getAttribute('placeholder') ?? '') && el.closest('[lang]')?.getAttribute('lang') !== 'ja') {
        findings.language.push(`${name(el)} placeholder`);
      }
    }

    if (targets) {
      const controls =
        'a.tab, .iconbtn, .btn, a.row, button.row, [role="tab"], .seg button, label.check, .ktile, .choice, .w-action, .search-clear, .chipbtn, .more, .toast-action';
      for (const el of document.querySelectorAll(controls)) {
        if (!visible(el) || el.closest('[inert]')) continue;
        const box = el.getBoundingClientRect();
        if (box.width < 43.5 || box.height < 43.5) {
          findings.targets.push(`${name(el)} ${Math.round(box.width)}×${Math.round(box.height)}`);
        }
      }
    }
    for (const key of Object.keys(findings) as (keyof Findings)[]) findings[key] = [...new Set(findings[key])];
    return findings;
  }, options);
}

const NOTHING: Findings = { overflow: [], zoom: [], fields: [], language: [], targets: [] };

test('every screen: no zoom, no overflow, fields of 16px, Japanese marked, targets a finger can hit', async ({
  page,
  site,
  isMobile,
}) => {
  test.slow();
  await seed(page, someProgress());
  await openApp(page, site);
  const report: Record<string, Findings> = {};
  for (const path of SCREENS) {
    await show(page, path);
    const found = await inspect(page, { targets: isMobile });
    if (JSON.stringify(found) !== JSON.stringify(NOTHING)) report[path] = found;
  }
  expect(report).toEqual({});
});

test('writing, quiz and summary screens pass the same checks', async ({ page, site, isMobile }) => {
  await seed(page, someProgress());
  await openApp(page, site, '/set/own1/write');
  const report: Record<string, Findings> = {};
  const check = async (name: string): Promise<void> => {
    const found = await inspect(page, { targets: isMobile });
    if (JSON.stringify(found) !== JSON.stringify(NOTHING)) report[name] = found;
  };

  await page.getByRole('button', { name: /^Study \d+ kanji$/ }).click();
  await expect(page.locator('.board')).toBeVisible();
  // The board itself takes every touch for writing.
  expect(await page.locator('.board').evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');
  await check('writing');
  await page.getByRole('button', { name: 'Info' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check('info sheet');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Writing settings' }).click();
  await check('settings sheet');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /^Close/ }).click();

  await visit(page, '/set/own1/quiz');
  await page
    .getByRole('button', { name: 'Start a new quiz' })
    .or(page.getByRole('button', { name: 'Begin quiz' }))
    .click();
  await expect(page.locator('.choice').first()).toBeVisible();
  await check('quiz question');
  await page.locator('.choice').first().click();
  await check('quiz answer');
  for (let i = 0; i < 200 && !(await page.locator('.seal').count()); i++) {
    if (await page.getByRole('button', { name: 'Next' }).isVisible())
      await page.getByRole('button', { name: 'Next' }).click();
    else await page.locator('.choice').first().click();
  }
  await expect(page.locator('.seal')).toBeVisible();
  await check('summary');
  expect(report).toEqual({});
});

test('nothing sticks out at 320 pixels, also with the largest text', async ({ page, site, isMobile }) => {
  test.skip(!isMobile, 'a phone layout');
  test.slow();
  await page.setViewportSize({ width: 320, height: 568 });
  await seed(page, { ...someProgress(), cfg: { ...STEP_BY_STEP, fs: 3 } });
  await openApp(page, site);
  const report: Record<string, string[]> = {};
  for (const path of SCREENS) {
    await show(page, path);
    const { overflow } = await inspect(page, { targets: false });
    if (overflow.length) report[path] = overflow;
  }
  await visit(page, '/set/own1/write');
  await page.getByRole('button', { name: /^Study \d+ kanji$/ }).click();
  await expect(page.locator('.board')).toBeVisible();
  const writing = await inspect(page, { targets: false });
  if (writing.overflow.length) report.writing = writing.overflow;
  // Even here, the smallest screen with the largest text, the board is big enough to write on and the
  // actions stay on screen.
  const board = await page.locator('.board').boundingBox();
  expect(board?.width ?? 0).toBeGreaterThan(160);
  const actions = await page.locator('.w-actions').boundingBox();
  expect((actions?.y ?? 0) + (actions?.height ?? 0)).toBeLessThanOrEqual(568);
  expect(report).toEqual({});
});

test('the page itself never scrolls: each screen scrolls inside a fixed frame', async ({ page, site, isMobile }) => {
  await seed(page, someProgress());
  await openApp(page, site, '/kanji/level/N1');
  const frame = async () => ({
    page: await page.evaluate(() => [window.scrollY, document.documentElement.scrollHeight - window.innerHeight]),
    bar: (await page.locator('header.bar').boundingBox())?.y,
    tabs: (await page.locator('nav.tabs').boundingBox())?.y,
  });
  const before = await frame();
  expect(before.page).toEqual([0, 0]);

  await scroller(page).evaluate((el) => el.scrollTo(0, 900));
  await expect.poll(() => scroller(page).evaluate((el) => el.scrollTop)).toBe(900);
  expect(await frame()).toEqual(before);

  // A tap on the title, or on the tab that is already open, goes back to the top.
  await title(page).click();
  await expect.poll(() => scroller(page).evaluate((el) => el.scrollTop)).toBe(0);
  await scroller(page).evaluate((el) => el.scrollTo(0, 900));
  await tab(page, 'Kanji').click();
  // (The second tap on a tab leads to its first screen; a third, there, to the top.)
  await expect(title(page)).toContainText(isMobile ? 'Kanji' : 'Kanji');
  expect(await page.evaluate(() => getComputedStyle(document.body).overscrollBehaviorY)).toBe('none');
});

test('the tabs are places, not steps: Back and Forward never move between them', async ({ page, site }) => {
  await seed(page, someProgress());
  await openApp(page, site);
  const entry = () => page.evaluate(() => [history.length, (history.state as { idx?: number } | null)?.idx]);
  const start = await entry();

  for (const name of ['Kana', 'Kanji', 'Dictionary', 'Settings', 'Home', 'Kanji']) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute('aria-current', 'page');
    // No new entry in the history: there is nothing to go back or forward to.
    expect(await entry()).toEqual(start);
  }

  // Deeper inside a tab every step is one Back, with the list where it was left.
  await page.getByRole('tab', { name: 'JLPT levels' }).click();
  await page.getByRole('link', { name: /^N1/ }).click();
  await expect(title(page)).toContainText('JLPT N1');
  const group = page.getByRole('link', { name: /N1 · 20\b/ });
  await group.scrollIntoViewIfNeeded();
  const scrolled = await scroller(page).evaluate((el) => el.scrollTop);
  await group.click();
  await expect(title(page)).toContainText('N1 · 20');
  await page.goBack();
  await expect(title(page)).toContainText('JLPT N1');
  await expect.poll(() => scroller(page).evaluate((el) => el.scrollTop)).toBe(scrolled);
  await page.goForward();
  await expect(title(page)).toContainText('N1 · 20');

  // A tab tapped from in there leaves all of it behind: the tab's first screen stands where the first
  // screen of the old tab stood, and Forward does not bring the left screens back.
  const position = () => page.evaluate(() => (history.state as { idx?: number } | null)?.idx);
  await tab(page, 'Dictionary').click();
  await expect(title(page)).toContainText('Dictionary');
  expect(await position()).toBe(0);
  // (The browser still holds the two entries ahead; going into one comes straight back.)
  await page.goForward();
  await expect(title(page)).toContainText('Dictionary');
  await expect.poll(position).toBe(0);
  await expect(tab(page, 'Dictionary')).toHaveAttribute('aria-current', 'page');
});

test('Back closes a sheet first, and leaves a session without losing it', async ({ page, site }) => {
  await seed(page, someProgress());
  await openApp(page, site, '/kana');
  await page.getByRole('link', { name: /Vowels/ }).click();
  await page.locator('.ktile').first().click();
  const sheet = page.getByRole('dialog', { name: 'About this kana' });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('.steps svg').first()).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(title(page)).toContainText('Vowels');
  // Closing it with its own button leaves the history as it was.
  await page.locator('.ktile').first().click();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  // (The sheet takes its own history entry back; the test must not ask the browser for Back before that.)
  await page.waitForFunction(() => !history.state?.modal);
  await page.goBack();
  await expect(title(page)).toContainText('Kana');

  await visit(page, '/set/own1/write');
  await page.getByRole('button', { name: /^Study \d+ kanji$/ }).click();
  await expect(page.locator('.board')).toBeVisible();
  // The session takes the whole window: no tabs to tap by accident.
  await expect(page.locator('nav.tabs')).toBeHidden();
  await page.goBack();
  await expect(title(page)).toContainText('School words');
  await expect(page.getByText('Session in progress')).toBeVisible();
});

test('a reload keeps the place and the way back; a screen opened directly goes up', async ({ page, site }) => {
  await seed(page, someProgress());
  await openApp(page, site);
  await tab(page, 'Kanji').click();
  await page.getByRole('tab', { name: 'JLPT levels' }).click();
  await page.getByRole('link', { name: /^N5/ }).click();
  await page.reload();
  await ready(page);
  await expect(title(page)).toContainText('JLPT N5');
  await page.goBack();
  await expect(title(page)).toContainText('Kanji');

  // Opened from a link or a shortcut: there is nothing behind it, so Back in the bar leads up.
  const fresh = await page.context().newPage();
  await openApp(fresh, site, '/set/own1/write');
  await fresh.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(title(fresh)).toContainText('Kanji');
  await expect(fresh.getByRole('tab', { name: 'Your sets' })).toHaveAttribute('aria-selected', 'true');
});

test('screens slide over each other, and the one leaving cannot be touched', async ({ page, site, isMobile }) => {
  test.skip(!isMobile, 'the phone layout slides; the wide layout fades');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await seed(page, someProgress());
  await openApp(page, site, '/kana');
  await page.getByRole('link', { name: /Vowels/ }).click();
  // Half-way: both are there, the old one inert.
  await expect(page.locator('.screen')).toHaveCount(2);
  expect(
    await page
      .locator('.screen')
      .first()
      .evaluate((el: HTMLElement) => el.inert),
  ).toBe(true);
  await expect(page.locator('.screen')).toHaveCount(1);
  await expect(title(page)).toContainText('Vowels');
});

test('installed, pinch zoom is off too', async ({ page, site }) => {
  await seed(page, someProgress());
  await openApp(page, site);
  // The installed display mode cannot be switched on from here, so the rule itself is read from the page.
  const rule = await page.evaluate(() => {
    for (const sheet of document.styleSheets) {
      for (const media of sheet.cssRules) {
        if (!(media instanceof CSSMediaRule) || !media.conditionText.includes('display-mode: standalone')) continue;
        for (const inner of media.cssRules) {
          if (inner instanceof CSSStyleRule && inner.selectorText === 'body *') return inner.style.touchAction;
        }
      }
    }
    return null;
  });
  expect(rule).toBe('pan-x pan-y');
  // In the browser the viewport still allows zooming, for people who need it.
  const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
  expect(viewport).not.toMatch(/user-scalable|maximum-scale/);
});

test('on an iPhone the system’s bars get their colour from strips along the edges, renewed with the theme', async ({
  page,
  site,
}, testInfo) => {
  await seed(page, { ...someProgress(), cfg: { ...STEP_BY_STEP, theme: 'light' } });
  await openApp(page, site, '/settings');
  const strips = () =>
    page.locator('.edge-tint').evaluateAll((list) =>
      list.map((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          edge: el.classList.contains('edge-tint-top') ? 'top' : 'bottom',
          shown: style.display !== 'none',
          fixed: style.position === 'fixed',
          wide: box.width === window.innerWidth,
          deep: box.height,
          away: el.classList.contains('edge-tint-top') ? box.top : window.innerHeight - box.bottom,
          color: style.backgroundColor,
          touchable: style.pointerEvents !== 'none',
        };
      }),
    );
  if (testInfo.project.name !== 'iphone') {
    // Only iOS reads the page for the colour of its bars; elsewhere the strips take no part.
    expect((await strips()).map((s) => s.shown)).toEqual([false, false]);
    return;
  }
  // What iOS 26 and later ask of the element they take the colour from: fixed along the edge, as wide as the
  // window, and deep enough: more than 10px to be read by its background colour, at least 6px to be seen at all.
  const light = await strips();
  expect(light.map((s) => s.edge)).toEqual(['top', 'bottom']);
  for (const strip of light) {
    expect(strip).toMatchObject({ shown: true, fixed: true, wide: true, away: 0, touchable: false });
    expect(strip.color).toBe('rgb(244, 238, 225)');
  }
  expect(light[0]!.deep).toBeGreaterThan(10);
  expect(light[1]!.deep).toBeGreaterThanOrEqual(6);
  // Nothing of the app is under them: the strips lie in the empty margins of the top bar and the tabs.
  const covered = await page.evaluate(() => {
    const [top, bottom] = [...document.querySelectorAll('.edge-tint')].map((el) => el.getBoundingClientRect());
    const hits: string[] = [];
    for (const el of document.querySelectorAll('.bar svg, .bar h1 > *, .tab svg, .tab span')) {
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      if (box.top < top!.bottom || box.bottom > bottom!.top) hits.push(`${el.tagName} ${el.textContent ?? ''}`);
    }
    return hits;
  });
  expect(covered).toEqual([]);

  // A change of theme: iOS keeps the element it has chosen, so the strips are new ones, in the new colour.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('.edge-tint')) el.setAttribute('data-from-start', '');
  });
  await page.getByRole('button', { name: 'Dark' }).click();
  await expect.poll(async () => (await strips()).map((s) => s.color)).toEqual(['rgb(24, 21, 18)', 'rgb(24, 21, 18)']);
  expect(await page.locator('.edge-tint[data-from-start]').count()).toBe(0);
  expect((await strips()).map((s) => s.edge)).toEqual(['top', 'bottom']);
  // Twice in a row, quickly: still one pair, in the colour of the theme that was chosen last.
  await page.getByRole('button', { name: 'Light' }).click();
  await page.getByRole('button', { name: 'Dark' }).click();
  await page.getByRole('button', { name: 'Light' }).click();
  await expect
    .poll(async () => (await strips()).map((s) => s.color))
    .toEqual(['rgb(244, 238, 225)', 'rgb(244, 238, 225)']);
});

test('the theme reaches the browser’s own bars, and the text size the whole app', async ({ page, site }) => {
  await seed(page, { ...someProgress(), cfg: { ...STEP_BY_STEP, theme: 'dark', fs: 2 } });
  await openApp(page, site, '/settings');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(24, 21, 18)');
  const bars = () =>
    page.locator('meta[name="theme-color"]').evaluateAll((list) => list.map((m) => (m as HTMLMetaElement).content));
  // A theme chosen in the app is the only one the browser is told about, whatever the system says.
  expect(await bars()).toEqual(['#181512']);
  expect(await page.locator('meta[name="color-scheme"]').getAttribute('content')).toBe('dark');
  await expect(page.locator('html')).toHaveCSS('font-size', '20px');

  await page.getByRole('button', { name: 'Light' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await bars()).toEqual(['#f4eee1']);
  // "Auto" hands the choice back to the system, with a colour for each of its two looks.
  await page.getByRole('button', { name: 'Auto' }).click();
  expect(await bars()).toEqual(['#f4eee1', '#181512']);
  await page.getByRole('button', { name: 'Light' }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(244, 238, 225)');
  await page.getByRole('slider', { name: 'Text size' }).fill('0');
  await expect(page.locator('html')).toHaveCSS('font-size', '16px');
  // Both are in place before the first paint of the next start.
  await page.reload();
  expect(await page.locator('html').getAttribute('data-theme')).toBe('light');
});

test('controls are not text: nothing selects on a long press, but what is worth copying does', async ({
  page,
  site,
}) => {
  await seed(page, someProgress());
  await openApp(page, site, '/k/%E8%AA%9E');
  // "auto" takes the answer from the parent, so the first element up the tree that says something decides.
  const select = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => {
        for (let at: Element | null = el; at; at = at.parentElement) {
          const style = getComputedStyle(at);
          const value = style.userSelect || style.webkitUserSelect;
          if (value && value !== 'auto') return value;
        }
        return 'auto';
      });
  expect(await select('nav.tabs .tab')).toBe('none');
  expect(await select('.bar-title')).toBe('none');
  expect(await select('.kcard-glyph')).toBe('text');
  expect(await select('.kcard-meaning')).toBe('text');
});

test('the keyboard: focus lands on the new screen, Escape leads up, arrows move between tabs', async ({
  page,
  site,
  isMobile,
}) => {
  test.skip(isMobile, 'a hardware keyboard');
  await seed(page, someProgress());
  await openApp(page, site, '/kanji?tab=jlpt');
  await page.getByRole('link', { name: /^N5/ }).click();
  await expect(title(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(title(page)).toContainText('Kanji');

  await page.getByRole('tab', { name: 'JLPT levels' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Your sets' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Your sets' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('link', { name: /School words/ })).toBeVisible();

  // A sheet keeps the focus inside and gives it back.
  await visit(page, '/kana/kana-h-0');
  const tile = page.locator('.ktile').first();
  await tile.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(tile).toBeFocused();
});

for (const theme of ['light', 'dark'] as const) {
  test(`accessibility checks pass on every screen (${theme})`, async ({ page, site }) => {
    test.slow();
    await seed(page, { ...someProgress(), cfg: { ...STEP_BY_STEP, theme } });
    await openApp(page, site);
    const report: Record<string, string[]> = {};
    const check = async (name: string): Promise<void> => {
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const found = result.violations.map(
        (v) =>
          `${v.id}: ${v.nodes
            .map((n) => `${n.target.join(' ')} (${n.failureSummary?.split('\n')[1]?.trim() ?? ''})`)
            .slice(0, 4)
            .join('; ')}`,
      );
      if (found.length) report[name] = found;
    };
    for (const path of SCREENS) {
      await show(page, path);
      await check(path);
    }
    await visit(page, '/set/own1/write');
    await page.getByRole('button', { name: /^Study \d+ kanji$/ }).click();
    await expect(page.locator('.board')).toBeVisible();
    await check('writing');
    await page.getByRole('button', { name: 'Info' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await check('info sheet');
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: /^Close/ }).click();
    await visit(page, '/set/own1/quiz');
    await page.getByRole('button', { name: 'Begin quiz' }).click();
    await expect(page.locator('.choice').first()).toBeVisible();
    await check('quiz question');
    await page.locator('.choice').first().click();
    await check('quiz answer');
    expect(report).toEqual({});
  });
}

test('a first visit explains itself', async ({ page, site }) => {
  await seed(page, emptyState());
  await openApp(page, site);
  await expect(page.getByText('Welcome to Kakitori.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Where would you like to start?' })).toBeVisible();
  await page.getByRole('link', { name: /Hiragana/ }).click();
  await expect(title(page)).toContainText('Vowels');
});

test('Install on an iPhone shows the three taps, and takes the progress along', async ({ page, site }, testInfo) => {
  test.skip(testInfo.project.name !== 'iphone', 'an iPhone browser');
  await seed(page, { ...someProgress(), shist: [pastTest] });
  await openApp(page, site);
  const card = page.locator('.install');
  await expect(card).toContainText('Install Kakitori');
  await card.getByRole('button', { name: 'Install' }).click();
  const sheet = page.getByRole('dialog', { name: 'Install Kakitori' });
  // The installed app starts empty on iOS, so the first step is to take the progress along.
  await expect(sheet.getByRole('button', { name: 'Copy backup code' })).toBeVisible();
  await expect(sheet).toContainText('Past sentence tests are not in the code');
  await expect(sheet.getByRole('img', { name: 'the Share button' })).toBeVisible();
  await expect(sheet).toContainText('Add to Home Screen');
  await sheet.getByRole('button', { name: 'Close' }).click();

  // "Not now" is remembered.
  await card.getByRole('button', { name: 'Not now' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await ready(page);
  await expect(page.locator('.greet-title')).toBeVisible();
  await expect(card).toHaveCount(0);
  // Settings still has it.
  await visit(page, '/settings');
  await page.getByRole('button', { name: /Install Kakitori/ }).click();
  await expect(sheet).toBeVisible();
});

test('Install where the browser can do it: one tap, the browser’s own dialog', async ({ page, site, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium offers to install');
  await seed(page, someProgress());
  await openApp(page, site);
  // Nothing is offered until the browser says it is ready to install.
  await expect(page.locator('.install')).toHaveCount(0);
  await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {
        document.documentElement.dataset.prompted = '';
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(event);
  });
  await page.locator('.install').getByRole('button', { name: 'Install' }).click();
  await expect(page.locator('html[data-prompted]')).toHaveCount(1);
  await expect(page.locator('#toasts')).toContainText('Kakitori is installed.');
  await expect(page.locator('.install')).toHaveCount(0);
});

test('a slider is held anywhere along its length, and a finger passing over it does not move it', async ({
  page,
  site,
}) => {
  await seed(page, someProgress());
  await openApp(page, site, '/settings');
  const control = page.locator('.slider').first();
  const input = page.getByRole('slider', { name: 'Text size' });
  await control.scrollIntoViewIfNeeded();
  const box = await control.boundingBox();
  if (!box) throw new Error('no slider');
  const y = box.y + box.height / 2;
  const touch = (type: string, x: number, at = y): Promise<void> =>
    control.evaluate(
      (el, [kind, clientX, clientY]) => {
        el.dispatchEvent(
          new PointerEvent(kind as string, {
            bubbles: true,
            cancelable: true,
            pointerId: 5,
            pointerType: 'touch',
            isPrimary: true,
            button: 0,
            clientX: clientX as number,
            clientY: clientY as number,
          }),
        );
      },
      [type, x, at] as const,
    );
  await expect(input).toHaveValue('0');

  // A tap near the far end, nowhere near the knob: the value goes there.
  await touch('pointerdown', box.x + box.width - 6);
  await touch('pointerup', box.x + box.width - 6);
  await expect(input).toHaveValue('3');
  await expect(page.locator('html')).toHaveCSS('font-size', '22.4px');

  // A drag that starts on the bare track.
  const now = await control.boundingBox();
  if (!now) throw new Error('no slider');
  const mid = now.y + now.height / 2;
  await touch('pointerdown', now.x + now.width * 0.9, mid);
  await touch('pointermove', now.x + now.width * 0.5, mid);
  await touch('pointermove', now.x + 4, mid);
  await touch('pointerup', now.x + 4, mid);
  await expect(input).toHaveValue('-1');

  // A finger that lands on it and moves down the page is scrolling: nothing changes.
  const still = await control.boundingBox();
  if (!still) throw new Error('no slider');
  const row = still.y + still.height / 2;
  await touch('pointerdown', still.x + still.width * 0.7, row);
  await touch('pointermove', still.x + still.width * 0.7 + 2, row + 30);
  await control.evaluate((el) => {
    el.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 5, pointerType: 'touch' }));
  });
  await expect(input).toHaveValue('-1');

  // The keyboard still drives the real control.
  await input.focus();
  await page.keyboard.press('ArrowRight');
  await expect(input).toHaveValue('0');
});

test('a quick second tap is kept from the browser, so it cannot zoom, and still counts as a tap', async ({
  page,
  site,
  isMobile,
  browserName,
}) => {
  // (WebKit as Playwright builds it cannot make touch events by hand; the rule is the same code there.)
  test.skip(!isMobile || browserName !== 'chromium', 'a touch screen whose touches a test can make');
  await seed(page, someProgress());
  await openApp(page, site, '/settings');
  const label = page.locator('label.check').filter({ hasText: 'Repeat until perfect' });
  await label.scrollIntoViewIfNeeded();
  const box = await label.boundingBox();
  if (!box) throw new Error('no checkbox');
  const tap = (): Promise<boolean> =>
    label.evaluate(
      (el, [x, y]) => {
        const touch = new Touch({ identifier: 1, target: el, clientX: x as number, clientY: y as number });
        el.dispatchEvent(
          new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [touch], changedTouches: [touch] }),
        );
        const end = new TouchEvent('touchend', {
          bubbles: true,
          cancelable: true,
          touches: [],
          changedTouches: [touch],
        });
        el.dispatchEvent(end);
        return end.defaultPrevented;
      },
      [box.x + 40, box.y + box.height / 2] as const,
    );
  const checked = () => label.locator('input').isChecked();
  expect(await checked()).toBe(false);
  // The first tap is the browser's to answer (here nothing answers, the events are made by hand).
  expect(await tap()).toBe(false);
  expect(await checked()).toBe(false);
  // The second, right after and in the same place, is what would zoom: it is taken away, and clicked for.
  expect(await tap()).toBe(true);
  expect(await checked()).toBe(true);
  // Text fields keep the system's double tap (it selects a word).
  await visit(page, '/dict');
  const field = page.getByRole('searchbox');
  const taken = await field.evaluate((el) => {
    const touch = new Touch({ identifier: 2, target: el, clientX: 60, clientY: 60 });
    const results: boolean[] = [];
    for (let i = 0; i < 2; i++) {
      el.dispatchEvent(
        new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [touch], changedTouches: [touch] }),
      );
      const end = new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], changedTouches: [touch] });
      el.dispatchEvent(end);
      results.push(end.defaultPrevented);
    }
    return results;
  });
  expect(taken).toEqual([false, false]);
});

test('after an update, what is new is shown once; someone new is not told', async ({ page, site, browser }) => {
  // This device ran 2.0.0 before.
  await seed(page, someProgress(), { version: '2.0.0' });
  await openApp(page, site);
  // 2.0.0 is behind more than one release, so the sheet lists each of them.
  const sheet = page.getByRole('dialog', { name: 'What’s new' });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('Version 2.1.1');
  await expect(sheet).toContainText('Version 2.1.0');
  await expect(sheet.locator('.news li').first()).toBeVisible();
  await sheet.getByRole('button', { name: 'Got it' }).click();
  await expect(sheet).toHaveCount(0);
  await page.reload();
  await ready(page);
  await page.waitForTimeout(900);
  await expect(sheet).toHaveCount(0);
  // The list stays in Settings.
  await visit(page, '/settings');
  await page.getByRole('button', { name: /What’s new/ }).click();
  await expect(page.getByRole('dialog', { name: 'What’s new' })).toContainText('Version 2.0.0');

  // A first visit: nothing to compare with.
  const other = await browser.newContext({ ...test.info().project.use, serviceWorkers: 'block' });
  try {
    const fresh = await other.newPage();
    await openApp(fresh, site);
    await fresh.waitForTimeout(900);
    await expect(fresh.getByRole('dialog')).toHaveCount(0);
  } finally {
    await other.close();
  }
});

test('a tablet held sideways gets the wide layout with targets for a finger', async ({ browser, site }, testInfo) => {
  test.skip(testInfo.project.name !== 'android', 'one touch tablet is enough');
  // The side rail appears from 1000px; on a touch screen its entries still have to be fingertip-sized.
  const context = await browser.newContext({
    viewport: { width: 1180, height: 820 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    await seed(page, someProgress());
    await openApp(page, site);
    await expect(page.locator('nav.tabs .rail-brand')).toBeVisible();
    const report: Record<string, string[]> = {};
    for (const path of [
      '/',
      '/kana/kana-h-0',
      '/set/own1/write',
      '/k/%E7%94%9F',
      '/dict?q=mizu&t=words',
      '/settings',
    ]) {
      await show(page, path);
      const { targets, overflow } = await inspect(page, { targets: true });
      if (targets.length || overflow.length) report[path] = [...targets, ...overflow];
    }
    expect(report).toEqual({});
  } finally {
    await context.close();
  }
});
