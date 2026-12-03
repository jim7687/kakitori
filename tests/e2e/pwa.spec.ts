// The service worker, tested the way a user meets it: the app saves itself, starts with no connection,
// takes over from Kakitori 1.x at the same address, and moves to a new release only when asked.
import type { BrowserContext, Page } from '@playwright/test';
import { expect, openApp, ready, seed, someProgress, test, visit } from './support/app';
import { BRIDGE, BUILD_NAME, BUILDS, LEGACY } from './support/paths';
import type { Site } from './support/server';

test.use({ serviceWorkers: 'allow' });
// Once in Chromium and once in WebKit (the engine of every iPhone browser); the desktop profile would only
// repeat the first. WebKit is asked on a Mac only: its Linux build, which the publishing workflow uses, has
// not been tried with service workers, and a false alarm there would hold back a release.
test.beforeEach(({ browserName }, testInfo) => {
  test.skip(testInfo.project.name === 'desktop', 'covered by the two phone profiles');
  test.skip(browserName === 'webkit' && process.platform !== 'darwin', 'WebKit service workers are tested on macOS');
});

const build = (page: Page): Promise<string | null> => page.locator('html').getAttribute('data-build');
const cacheNames = (page: Page): Promise<string[]> => page.evaluate(() => caches.keys());

async function cutConnection(context: BrowserContext, site: Site): Promise<void> {
  await context.setOffline(true);
  site.down(true);
}

/** Waits until the worker of Kakitori 2 has everything saved and says so in Settings. */
async function saved(page: Page): Promise<void> {
  await visit(page, '/settings');
  await expect(page.getByText('Works offline')).toBeVisible();
  await visit(page, '/');
  await expect(page.getByText('Works offline')).toHaveCount(0);
}

test('saves itself, says so, and then works with no connection at all', async ({ page, context, site }) => {
  await seed(page, someProgress());
  await openApp(page, site);
  await expect(page.getByText('Ready to work offline.')).toBeVisible();
  await saved(page);

  await cutConnection(context, site);
  await page.reload();
  await ready(page);
  await expect(page.getByText('School words').first()).toBeVisible();

  // A group that was never opened: its stroke data comes from the device.
  await visit(page, '/set/jlpt-N1-40');
  await page.getByRole('button', { name: /^Study \d+ kanji$/ }).click();
  await expect(page.locator('.board .b-tpl path').first()).toBeAttached();
  await page.getByRole('button', { name: /^Close/ }).click();

  // The dictionary and its worker.
  await visit(page, '/dict?t=words');
  await page.getByRole('searchbox').fill('mizu');
  await expect(page.locator('#dict-panel')).toContainText(/\d+ words?/);

  // The stroke-order guide of a kanji page.
  await visit(page, '/k/%E6%B0%B4');
  await expect(page.locator('.steps svg').first()).toBeVisible();

  // Code that is loaded only when it is needed: making and reading QR codes.
  await visit(page, '/settings/backup/qr');
  await expect(page.locator('.qr svg')).toBeVisible();
  // (The browser's stand-in camera: the message appears once the reader's code and the picture are both there.)
  await context.grantPermissions(['camera']);
  await visit(page, '/settings/backup/scan');
  await expect(page.getByText('Point the camera at the QR code on your other device.')).toBeVisible();

  await visit(page, '/settings/licences');
  await expect(page.locator('.legal')).toContainText('Apache License');
});

test('a page inside the app’s address that is not the app is never stored as the app', async ({
  page,
  context,
  site,
}) => {
  await openApp(page, site);
  await saved(page);
  // Kakitori 1.x kept whatever a navigation returned as its start page; opening a file like this broke it.
  await page.goto(`${site.url}THIRD-PARTY-LICENSES.txt`);
  await expect(page.locator('body')).toContainText('third-party licences');
  await page.goto(`${site.url}no-such-page`);

  await cutConnection(context, site);
  await page.goto(site.url);
  await ready(page);
  await page.goto(`${site.url}index.html?source=pwa#/kana`);
  await ready(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Kana');
});

test('takes over from Kakitori 1.x and keeps the progress', async ({ page, context, site }) => {
  site.serve(LEGACY);
  await seed(page, someProgress());
  await page.goto(site.url);
  // The 1.x worker installs, takes control and fills its cache.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect.poll(() => cacheNames(page)).toContain('kakitori-v1.8.3');

  // The release: the same address now serves Kakitori 2.
  site.serve(BUILDS.a);
  await page.reload();
  await ready(page);
  expect(await build(page)).toContain(BUILD_NAME.a);
  await expect(page.getByText('School words').first()).toBeVisible();

  // The new worker replaces the old one without being asked, and the old cache goes with it.
  await expect(page.getByText('Ready to work offline.')).toBeVisible();
  await saved(page);
  const names = await cacheNames(page);
  expect(names.filter((name) => name.startsWith('kakitori-v'))).toEqual([]);
  expect(names.some((name) => name.startsWith('kk2-'))).toBe(true);

  await cutConnection(context, site);
  await page.reload();
  await ready(page);
  expect(await build(page)).toContain(BUILD_NAME.a);
  await expect(page.getByText('School words').first()).toBeVisible();
});

/** The page stored by the 1.x worker (and by the bridge) as the app. */
const storedPage = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const hit = await (await caches.open('kakitori-v1.8.3')).match(new URL('index.html', location.href).href);
    return hit ? hit.text() : '';
  });

test('1.x on a poor connection, then none: the start-up error explains, and the next start online completes the move', async ({
  page,
  context,
  site,
}) => {
  test.slow();
  site.serve(LEGACY);
  await seed(page, someProgress());
  await page.goto(site.url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect.poll(() => cacheNames(page)).toContain('kakitori-v1.8.3');

  // Kakitori 2 is released. The page takes longer than the 4 seconds the 1.x worker waits, so 1.x is shown
  // from its cache, and the new start page is stored behind its back, without the files it needs.
  site.serve(BUILDS.a);
  site.slow(/^$/, 4500);
  await page.reload();
  await expect(page.locator('html[data-build]')).toHaveCount(0);
  await expect.poll(() => storedPage(page), { timeout: 15_000 }).toContain('data-build=');
  site.slow(null);

  // The next start has no connection: the new page is there, the app is not.
  await cutConnection(context, site);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Kakitori could not start' })).toBeVisible();
  await expect(page.getByText('Your sets and progress are safe on this device.')).toBeVisible();

  // Connected again: the new app arrives, saves itself, and the progress is there.
  site.down(false);
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await ready(page);
  await expect(page.getByText('School words').first()).toBeVisible();
  await saved(page);
});

test('with the bridge worker on the 1.x site, the move to Kakitori 2 is one step', async ({ page, context, site }) => {
  site.serve(LEGACY);
  await seed(page, someProgress());
  await page.goto(site.url);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect.poll(() => cacheNames(page)).toContain('kakitori-v1.8.3');
  const legacyPage = await storedPage(page);
  const asked = site.requests.filter((path) => path === 'index.html').length;

  // The bridge is put on the 1.x site. It takes over at the next start and downloads nothing again.
  site.override('sw.js', BRIDGE);
  await page.evaluate(async () => {
    const changed = new Promise((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
    });
    await (await navigator.serviceWorker.getRegistration())?.update();
    await changed;
  });
  expect(site.requests.filter((path) => path === 'index.html').length).toBe(asked);

  // Kakitori 2 is released, and the first start after it is on the same poor connection as above.
  site.override('sw.js', null);
  site.serve(BUILDS.a);
  site.slow(/^$/, 4500);
  await page.reload();
  await expect(page.locator('html[data-build]')).toHaveCount(0);
  site.slow(null);

  // No connection at the next start: 1.x is still whole, because nothing replaced its page.
  await cutConnection(context, site);
  await page.reload();
  await expect(page.locator('html[data-build]')).toHaveCount(0);
  expect(await storedPage(page)).toBe(legacyPage);

  // Connected again. 1.x keeps running while the new worker saves all of Kakitori 2 and takes over;
  // the start after that is the new app, also with no connection.
  site.down(false);
  await context.setOffline(false);
  await page.reload();
  await expect(page.locator('html[data-build]')).toHaveCount(0);
  await expect.poll(() => cacheNames(page), { timeout: 20_000 }).not.toContain('kakitori-v1.8.3');
  await cutConnection(context, site);
  await page.reload();
  await ready(page);
  expect(await build(page)).toContain(BUILD_NAME.a);
  await expect(page.getByText('School words').first()).toBeVisible();
});

test('a new release waits for the user, then one tap applies it', async ({ page, site }) => {
  await openApp(page, site);
  await saved(page);

  site.serve(BUILDS.b);
  // Any start of the app makes the browser look for a new worker.
  await page.reload();
  await ready(page);
  expect(await build(page)).toContain(BUILD_NAME.a);
  await expect(page.getByText('A new version of Kakitori is ready')).toBeVisible();

  // Still the old release, and it stays that way through another start.
  await page.reload();
  await ready(page);
  expect(await build(page)).toContain(BUILD_NAME.a);
  await expect(page.getByText('A new version of Kakitori is ready')).toBeVisible();

  await page.getByRole('button', { name: 'Restart' }).click();
  await expect.poll(() => build(page)).toContain(BUILD_NAME.b);
  await ready(page);
  await visit(page, '/settings');
  await expect(page.getByText('Works offline')).toBeVisible();
  await expect(page.getByText('Restart to update')).toHaveCount(0);
});

test('a new release shows itself while it downloads, with how far it is', async ({ page, site }) => {
  await openApp(page, site);
  await saved(page);

  // The new release arrives slowly enough to be watched.
  site.serve(BUILDS.b);
  site.slow(/^(assets\/|index\.html)/, 700);
  await page.reload();
  await ready(page);
  const card = page.locator('.update');
  await expect(card).toContainText('Downloading a new version');
  const bar = card.getByRole('progressbar');
  await expect(bar).toBeVisible();
  // The worker says how much has arrived; the bar names the figure and ends at all of it.
  await expect
    .poll(async () => Number(await bar.getAttribute('aria-valuenow')), { timeout: 20_000 })
    .toBeGreaterThan(0);
  site.slow(null);
  await expect(card).toContainText('A new version of Kakitori is ready', { timeout: 20_000 });
  expect(await build(page)).toContain(BUILD_NAME.a);

  // "Later" puts the card away for this start; Settings keeps the offer.
  await card.getByRole('button', { name: 'Later' }).click();
  await expect(card).toBeHidden();
  await visit(page, '/settings');
  await page.getByRole('button', { name: /Restart to update/ }).click();
  await expect.poll(() => build(page)).toContain(BUILD_NAME.b);
});

test('a new release does not interrupt a writing session', async ({ page, site }) => {
  await seed(page, someProgress());
  await openApp(page, site);
  await saved(page);

  await visit(page, '/set/own1/write');
  await page.getByRole('button', { name: /^Study \d+ kanji$/ }).click();
  await expect(page.locator('.board')).toBeVisible();

  site.serve(BUILDS.b);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
  });
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready).waiting !== null);
  // Long enough for the card to have come up if it were going to: it is there, and kept out of sight.
  await page.waitForTimeout(1500);
  await expect(page.getByText('A new version of Kakitori is ready')).toBeHidden();
  expect(await build(page)).toContain(BUILD_NAME.a);

  await page.getByRole('button', { name: /^Close/ }).click();
  await expect(page.getByText('A new version of Kakitori is ready')).toBeVisible();
});

test('another tab is told to reload when a release was applied elsewhere', async ({ page, context, site }) => {
  await openApp(page, site);
  await saved(page);
  const other = await context.newPage();
  await openApp(other, site);

  site.serve(BUILDS.b);
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect.poll(() => build(page)).toContain(BUILD_NAME.b);

  await expect(other.getByText('Kakitori was updated')).toBeVisible();
  expect(await build(other)).toContain(BUILD_NAME.a);
  await other.getByRole('button', { name: 'Restart' }).click();
  await expect.poll(() => build(other)).toContain(BUILD_NAME.b);
});

test('a download that fails is reported, and trying again finishes it', async ({ page, site }) => {
  // One of the stroke files does not arrive, so the install cannot complete.
  site.failing(/^assets\/9[0-9a-f]-[^/]+\.json$/);
  await openApp(page, site, '/settings');
  await expect(page.getByText('Not saved for offline use yet')).toBeVisible();

  site.failing(null);
  await page.getByText('Not saved for offline use yet').click();
  await expect(page.getByText('Works offline')).toBeVisible();
});

test('a page of another release is never stored as this release', async ({ page, site }) => {
  // A release caught half-way: the worker and the files are new, the page still served is the old one.
  site.serve(BUILDS.b);
  site.override('index.html', BUILDS.a);
  await page.goto(site.url);
  await expect(page.getByRole('heading', { name: 'Kakitori could not start' })).toBeVisible();

  // The worker asks for the page, sees that it is not its own, and gives up for now.
  await expect.poll(() => site.requests.filter((path) => path === 'index.html').length).toBeGreaterThan(0);
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration()) === undefined))
    .toBe(true);
  expect(await cacheNames(page).then((names) => names.filter((name) => name.includes('precache')))).toHaveLength(1);
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();

  // The release completes; trying again starts the new app, which then saves itself.
  site.override('index.html', null);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => build(page)).toContain(BUILD_NAME.b);
  await ready(page);
  await saved(page);
});

test('“Try again” on the start-up error brings in a release that is waiting', async ({ page, site }) => {
  await openApp(page, site);
  await saved(page);

  // The installed release turns out to be broken: its code fails as soon as it runs.
  await page.evaluate(async () => {
    const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? '';
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        if (new URL(request.url).pathname !== new URL(entry).pathname) continue;
        const headers = { 'content-type': 'text/javascript' };
        await cache.put(request, new Response('throw new Error("broken release")', { headers }));
      }
    }
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Kakitori could not start' })).toBeVisible();

  // The fix is released; it installs and waits its turn.
  site.serve(BUILDS.b);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
  });
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => build(page)).toContain(BUILD_NAME.b);
  await ready(page);
});
