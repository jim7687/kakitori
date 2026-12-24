// The things around studying: the user's own sets, the dictionary, backups, and what the app does with
// progress that an older version stored.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
  storedState,
  test,
  VERSION,
  visit,
} from './support/app';
import { ROOT } from './support/paths';

const title = (page: Page) => page.getByRole('heading', { level: 1 });
const toast = (page: Page) => page.locator('#toasts');

test('a set of one’s own: create, fill, rename, trim, delete', async ({ page, site }) => {
  await seed(page, emptyState());
  await openApp(page, site, '/kanji?tab=mine');
  await expect(page.getByText('Your notebook is empty.')).toBeVisible();

  // Enter in the name field creates the set and opens it for editing.
  await page.getByRole('textbox', { name: 'New set name' }).fill('Week 1');
  await page.getByRole('textbox', { name: 'New set name' }).press('Enter');
  await expect(title(page)).toContainText('Edit set');

  // Typed or pasted text: kanji are taken, everything else is counted and left out.
  await page.getByRole('textbox', { name: 'Paste kanji' }).fill('日本語、がっこう abc 学校！日');
  await page.getByRole('button', { name: 'Add pasted kanji' }).click();
  await expect(page.locator('.status').last()).toContainText('Added 5 new kanji.');
  await expect(page.locator('.status').last()).toContainText(/Ignored \d+ characters/);
  await expect(page.locator('.kanji-list li')).toHaveCount(5);
  await expect(page.locator('.kanji-list li').first()).toContainText('New');

  await page.getByRole('textbox', { name: 'Set name' }).fill('Week one');
  await page.getByRole('textbox', { name: 'Set name' }).blur();
  await page.getByRole('button', { name: 'Remove 語' }).click();
  await expect(page.locator('.kanji-list li')).toHaveCount(4);
  let state = await storedState(page);
  expect(state.sets).toHaveLength(1);
  expect(state.sets[0]).toMatchObject({ name: 'Week one', kanji: ['日', '本', '学', '校'] });

  // Done leads to the set itself, ready to study; kanji still in the box come along.
  await page.getByRole('textbox', { name: 'Paste kanji' }).fill('先生');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(title(page)).toContainText('Week one');
  await expect(page.getByRole('button', { name: 'Study 6 kanji' })).toBeVisible();
  await expect(toast(page)).toContainText('Added 2 new kanji.');
  // The editor is not behind the set: one step back is the list the set was made in.
  await page.goBack();
  await expect(title(page)).toContainText('Kanji');
  await page.getByRole('link', { name: /Week one/ }).click();

  // Deleting takes two taps on the same button.
  await page.getByRole('link', { name: 'Edit' }).click();
  const remove = page.getByRole('button', { name: 'Delete set' });
  await remove.click();
  await expect(page.getByRole('button', { name: 'Tap again to delete' })).toBeVisible();
  await page.getByRole('button', { name: 'Tap again to delete' }).click();
  await expect(page.getByText('Your notebook is empty.')).toBeVisible();
  state = await storedState(page);
  expect(state.sets).toEqual([]);
});

test('the sample set, and a copy of a JLPT group to edit freely', async ({ page, site }) => {
  await seed(page, emptyState());
  await openApp(page, site);
  await page.getByRole('button', { name: 'Start with a sample set' }).click();
  await expect(title(page)).toContainText('Sample set');
  await expect(page.getByRole('button', { name: 'Study 11 kanji' })).toBeVisible();
  // New kanji: the set suggests meeting them first.
  await expect(page.getByText('New kanji? Meet them one at a time before you practise.')).toBeVisible();

  await visit(page, '/set/jlpt-N5-1/write');
  await page.getByRole('button', { name: 'Copy to Your sets' }).click();
  await expect(title(page)).toContainText('Edit set');
  await expect(page.getByText('Copied. You can edit this set freely.')).toBeVisible();
  const { sets } = await storedState(page);
  expect(sets).toHaveLength(2);
  expect(sets[1].kanji.length).toBeGreaterThan(10);
});

test('“only missed” narrows a session to what went wrong', async ({ page, site }) => {
  await seed(page, someProgress());
  await openApp(page, site, '/set/own1/write');
  // 本 was missed once and is not yet three in a row.
  await page.getByText('Only missed kanji (1)').click();
  await expect(page.getByRole('button', { name: 'Study 1 kanji' })).toBeVisible();
  await page.getByRole('button', { name: 'Study 1 kanji' }).click();
  await expect(page.locator('.w-glyph')).toHaveText('本');
  expect((await storedState(page)).session.queue).toEqual(['本']);
});

test('the dictionary: words by rōmaji, kana, kanji and English, and the way back to a search', async ({
  page,
  site,
}) => {
  await seed(page, someProgress());
  await openApp(page, site, '/dict?t=words');
  const box = page.getByRole('searchbox');
  const panel = page.locator('#dict-panel');

  await box.fill('mizu');
  await expect(panel.locator('.rows li').first()).toContainText('水');
  await box.fill('みず');
  await expect(panel.locator('.rows li').first()).toContainText('水');
  // "hone" finds ほね as well as the English word (1.x read it as ほんえ and found neither bone nor book).
  await box.fill('hone');
  await expect(panel.locator('.rows li').first()).toContainText('to hone');
  await expect(panel.locator('.rows li').filter({ hasText: /^ほね骨/ })).toBeVisible();

  // A broad search comes in pages of forty.
  await box.fill('water');
  await expect(panel.locator('.rows li').first()).toContainText('water');
  await expect(panel).toContainText(/Showing 40 of \d+ words\./);
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(panel).toContainText(/Showing 80 of \d+ words\./);
  await expect(panel.locator('.rows li')).toHaveCount(80);

  // Into a word and back: the search, the eighty rows and the place in the list are as they were.
  const row = panel.locator('.rows li').nth(60);
  await row.scrollIntoViewIfNeeded();
  const top = await page
    .locator('.screen')
    .last()
    .evaluate((el) => el.scrollTop);
  await row.locator('a').click();
  await expect(title(page)).toContainText('Word');
  await expect(page.getByRole('heading', { name: 'Meanings' })).toBeVisible();
  await page.goBack();
  await expect(box).toHaveValue('water');
  await expect(panel.locator('.rows li')).toHaveCount(80);
  await expect
    .poll(() =>
      page
        .locator('.screen')
        .last()
        .evaluate((el) => el.scrollTop),
    )
    .toBe(top);

  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(box).toHaveValue('');
  await box.fill('zzzzqq');
  await expect(page.getByText('No words found.')).toBeVisible();
});

test('the dictionary starts from what is being studied', async ({ page, site }) => {
  // 本 was written wrongly; the other kanji of the set have not been practised yet.
  await seed(page, someProgress());
  await openApp(page, site, '/dict?t=kanji');
  const panel = page.locator('#dict-panel');
  const rows = panel.locator('.rows li');

  await expect(panel.getByRole('heading', { name: 'From your studies' })).toBeVisible();
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText('本');
  await expect(rows.first()).toContainText('Missed lately');
  await expect(rows.nth(1)).toContainText('日');
  await expect(rows.nth(1)).toContainText('Next in your set');
  await rows.first().locator('a').click();
  await expect(page.locator('.kcard-glyph')).toHaveText('本');
  await page.goBack();

  // Words written with those kanji, from the dictionary itself. Each leads to its word.
  await page.getByRole('tab', { name: 'Words' }).click();
  await expect(panel.getByRole('heading', { name: 'Words with kanji you are studying' })).toBeVisible();
  await expect(rows).toHaveCount(6);
  const heads = await rows.locator('.wrow-head b').allTextContents();
  for (const head of heads) expect(head).toMatch(/[日本語学校]/);
  expect(new Set(heads).size).toBe(6);
  await rows.first().locator('a').click();
  await expect(title(page)).toContainText('Word');
  await expect(page.locator('.word-main')).toHaveText(heads[0]!);
  await page.goBack();

  // A search takes their place, and an empty box brings them back.
  const box = page.getByRole('searchbox');
  await box.fill('mizu');
  await expect(rows.first()).toContainText('水');
  await expect(panel.getByRole('heading')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(panel.getByRole('heading', { name: 'Words with kanji you are studying' })).toBeVisible();
  await expect(rows).toHaveCount(6);
});

test('the dictionary suggests nothing to someone who has not studied anything yet', async ({ page, site }) => {
  await seed(page, emptyState());
  await openApp(page, site, '/dict?t=words');
  const panel = page.locator('#dict-panel');
  const box = page.getByRole('searchbox');
  await expect(panel).toContainText(/more than \d{3},000 words/);
  // Once the dictionary has answered a search it is loaded; there is still nothing it would offer.
  await box.fill('mizu');
  await expect(panel.locator('.rows li').first()).toContainText('水');
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(panel).toContainText(/more than \d{3},000 words/);
  await expect(panel.locator('.rows')).toHaveCount(0);
  await expect(panel.getByRole('heading')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Kanji' }).click();
  await expect(panel).toContainText('Find single kanji');
  await expect(panel.locator('.rows')).toHaveCount(0);
  await expect(panel.getByRole('heading')).toHaveCount(0);
});

test('the first time over a poor connection, the dictionary says how far it is', async ({ page, site }) => {
  await seed(page, emptyState());
  // Three of its seven parts arrive at once; the other four take their time.
  site.slow(/assets\/0[3-6]-[^/]*\.bin$/, 1500);
  await openApp(page, site, '/dict?t=words');
  await page.getByRole('searchbox').fill('mizu');
  const status = page.locator('#dict-panel [role=status]');
  // Somewhere between nothing and all of it.
  await expect(status).toContainText(/Loading the dictionary… [1-9]\d?%/);
  await expect(page.locator('#dict-panel .rows li').first()).toContainText('水');
  site.slow(null);
});

test('the dictionary is the whole of JMdict: rare words, every sense, and where each sense leads', async ({
  page,
  site,
}) => {
  await seed(page, someProgress());
  await openApp(page, site, '/dict?t=words');
  const box = page.getByRole('searchbox');
  const panel = page.locator('#dict-panel');

  // Words Kakitori 1.x did not have.
  for (const [query, word] of [
    ['komorebi', '木漏れ日'],
    ['一期一会', '一期一会'],
    ['forest bathing', '森林浴'],
  ] as const) {
    await box.fill(query);
    await expect(panel.locator('.rows li').first().locator('.wrow-head b')).toHaveText(word);
  }

  // 行く by its JMdict id: all of its senses, each with what the dictionary says about it.
  await visit(page, '/word/1578850');
  await expect(page.locator('.word-main')).toHaveText('行く');
  await expect(page.getByText('Common word')).toBeVisible();
  await expect(page.getByText('Also written or read:')).toContainText('往く (rare)');
  const senses = page.locator('.senses > li');
  expect(await senses.count()).toBeGreaterThan(8);
  await expect(senses.first()).toContainText('godan verb, intransitive');
  await expect(senses.first()).toContainText('to go');
  // The part of speech is said once for senses that share it.
  await expect(senses.nth(1)).not.toContainText('godan verb');
  await expect(page.locator('.senses')).toContainText('usually written in kana');
  await expect(page.getByRole('heading', { name: 'Kanji in this word' })).toBeVisible();

  // "See also" is a search for that word.
  await senses.first().getByRole('link', { name: '来る' }).click();
  await expect(box).toHaveValue('来る');
  await expect(page.getByRole('tab', { name: 'Words' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel.locator('.rows li').first().locator('.wrow-head b')).toHaveText('来る');
  await page.goBack();
  await expect(page.locator('.word-main')).toHaveText('行く');

  // A link of Kakitori 2.0 named the place of a word in the dictionary; the word is still there.
  await visit(page, '/word/9789');
  await expect(page.locator('.word-main')).toHaveText('食べる');
  // A place that holds no word, and an id that no word has.
  await visit(page, '/word/102');
  await expect(page.getByText('This word is not in the dictionary.')).toBeVisible();
  await visit(page, '/word/1000001');
  await expect(page.getByText('This word is not in the dictionary.')).toBeVisible();
});

test('the dictionary: kanji by level, stroke count and list; a kanji page leads on', async ({ page, site }) => {
  await seed(page, someProgress());
  await openApp(page, site, '/dict?t=kanji');
  const box = page.getByRole('searchbox');
  const panel = page.locator('#dict-panel');

  await box.fill('n4');
  await expect(panel.locator('.status')).toContainText(/kanji/);
  await expect(panel.locator('.rows li').first()).toBeVisible();
  await box.fill('8 strokes');
  await expect(panel.locator('.rows li').first()).toContainText('8 strokes');
  await box.fill('水,火');
  await expect(panel.locator('.rows li')).toHaveCount(2);
  await box.fill('fire');
  await expect(panel.locator('.rows li').first()).toContainText('火');

  await panel.locator('.rows li a').first().click();
  await expect(title(page)).toContainText('Kanji');
  await expect(page.locator('.kcard-glyph')).toHaveText('火');
  await expect(page.getByText('You have not practised this kanji yet.')).toBeVisible();

  // Into one of the user's sets, through a sheet.
  await page.getByRole('button', { name: 'Add to set' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /School words/ })
    .click();
  await expect(toast(page)).toContainText('Added 火 to School words.');
  expect((await storedState(page)).sets[0].kanji).toContain('火');

  // Words that use it.
  await page.getByRole('link', { name: /Words with/ }).click();
  await expect(page.getByRole('searchbox')).toHaveValue('火');
  await expect(page.getByRole('tab', { name: 'Words' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#dict-panel .rows li').first()).toBeVisible();
  await page.goBack();

  // And straight to writing it: a session of one, that ends back on this page.
  await page.getByRole('button', { name: 'Write it' }).click();
  await expect(page.locator('.board')).toBeVisible();
  expect((await storedState(page)).session).toMatchObject({ id: 'lookup', queue: ['火'] });
  await page.getByRole('button', { name: /^Close/ }).click();
  await expect(page.locator('.kcard-glyph')).toHaveText('火');
});

test('a backup code carries progress, notes and the daily goal to another device', async ({ page, site, browser }) => {
  const progress = someProgress();
  await seed(page, {
    ...progress,
    notes: { 日: 'the sun' },
    cfg: { ...(progress.cfg as Record<string, unknown>), goal: 50 },
  });
  await openApp(page, site, '/settings/backup');
  await page.getByRole('button', { name: /Copy backup code/ }).click();
  const code = await page.locator('textarea.code').inputValue();
  expect(code).toMatch(/^KK3[01]\./);

  // Another device: a new browser with nothing in it.
  const other = await browser.newContext({ ...test.info().project.use, serviceWorkers: 'block' });
  try {
    const device = await other.newPage();
    await seed(device, emptyState({ sets: [{ id: 'mine', name: 'Already here', kanji: ['山'] }] }));
    await openApp(device, site, '/settings/backup/paste');
    await device.getByRole('button', { name: 'Continue' }).click();
    await expect(device.getByText('Paste a code first.')).toBeVisible();
    await device.locator('textarea.code').fill('KK30.not-a-code');
    await device.getByRole('button', { name: 'Continue' }).click();
    await expect(device.getByText(/not a valid Kakitori backup/)).toBeVisible();

    await device.locator('textarea.code').fill(code);
    await device.getByRole('button', { name: 'Continue' }).click();
    await expect(device.getByRole('heading', { name: 'Import this backup?' })).toBeVisible();
    await expect(device.locator('.stat').first()).toHaveText('1set');
    await device.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(toast(device)).toContainText('Imported 1 set and your progress.');
    await expect(title(device)).toContainText('Backup and transfer');

    const state = await storedState(device);
    // What was on the device stays; what the backup brings is added.
    expect(state.sets.map((s: { name: string }) => s.name).sort()).toEqual(['Already here', 'School words']);
    expect(state.stats.own1).toMatchObject({ sessions: 1, attempts: 12, fails: 2 });
    expect(state.stats.own1.k).toEqual({ 日: [3, 0, 3], 本: [3, 1, 2] });
    expect(state.notes).toEqual({ 日: 'the sun' });
    expect(state.cfg.goal).toBe(50);
    // Back from the confirmation does not offer the import again.
    await device.goBack();
    await expect(device.getByRole('heading', { name: 'Import this backup?' })).toHaveCount(0);
  } finally {
    await other.close();
  }
});

test('a backup file is saved, and opens again', async ({ page, site, isMobile }) => {
  test.skip(isMobile, 'on a phone the file goes to the share sheet, which a test cannot drive');
  await seed(page, someProgress());
  await openApp(page, site, '/settings/backup');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Save backup file/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^kakitori-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await file.path();
  const saved = JSON.parse(readFileSync(path, 'utf8'));
  expect(saved.sets[0]).toMatchObject({ id: 'own1', name: 'School words' });

  // Wipe the progress, then bring it back from the file.
  await page.evaluate(() => localStorage.removeItem('kakitori'));
  await page.reload();
  await ready(page);
  expect((await storedState(page))?.sets ?? []).toEqual([]);
  await page.locator('input[type="file"]').setInputFiles(path);
  await expect(page.getByRole('heading', { name: 'Import this backup?' })).toBeVisible();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(toast(page)).toContainText('Imported 1 set and your progress.');
  expect((await storedState(page)).sets[0]).toMatchObject({ id: 'own1', name: 'School words' });

  // A file that is something else is turned away with a reason.
  await page.locator('input[type="file"]').setInputFiles({
    name: 'holiday.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"photos": 12}'),
  });
  await expect(page.getByText('That file isn’t a Kakitori backup.')).toBeVisible();
});

test('the QR code carries all it can, or the essentials, or says it is too much', async ({ page, site }) => {
  const lists = JSON.parse(readFileSync(join(ROOT, 'src/data/jlpt-lists.json'), 'utf8')) as Record<string, string>;
  const pool = [...(lists.N3 ?? ''), ...(lists.N2 ?? ''), ...(lists.N1 ?? '')];
  const show = async (state: Record<string, unknown>): Promise<void> => {
    await page.evaluate((next) => localStorage.setItem('kakitori', JSON.stringify(next)), state);
    await page.reload();
    await ready(page);
  };

  await seed(page, someProgress());
  await openApp(page, site, '/settings/backup/qr');
  await expect(page.locator('.qr svg')).toBeVisible();
  await expect(page.getByText(/carries your sets, results, review schedule, streak, notes and settings/)).toBeVisible();
  await expect(page.getByText(/Past sentence tests/)).toHaveCount(0);

  // Past sentence tests are never in a code, and every place that offers one says so.
  await show({ ...someProgress(), shist: [pastTest] });
  await expect(page.getByText(/Past sentence tests are not in the code/)).toBeVisible();
  await visit(page, '/settings/backup');
  await page.getByRole('button', { name: /Copy backup code/ }).click();
  await expect(page.getByText(/Past sentence tests are not in the code/)).toBeVisible();
  await visit(page, '/settings/backup/qr');

  // Detailed results for hundreds of kanji do not fit; the sets and the schedule still do.
  const results = Object.fromEntries(pool.slice(0, 400).map((c, i) => [c, [i + 3, i % 3, i % 4]]));
  await show(
    emptyState({
      sets: [{ id: 'a', name: 'Chapter 1', kanji: pool.slice(0, 20) }],
      stats: { a: { sessions: 9, attempts: 400, fails: 31, time: 9e6, k: results } },
    }),
  );
  await expect(page.locator('.qr svg')).toBeVisible();
  await expect(page.getByText(/Your detailed results and settings did not fit/)).toBeVisible();

  // Dozens of large sets are too much for any QR code a phone camera can read.
  const sets = Array.from({ length: 30 }, (_, i) => ({
    id: `s${i}`,
    name: `Chapter ${i + 1}`,
    kanji: pool.slice(i * 40, i * 40 + 40),
  }));
  await show(emptyState({ sets }));
  await expect(page.getByRole('heading', { name: 'Too large for a QR code' })).toBeVisible();
  await expect(page.locator('.qr svg')).toHaveCount(0);
});

test('progress stored by 1.x is read as it is, and nothing the app does not know is thrown away', async ({
  page,
  site,
}) => {
  const day = Math.floor(Date.now() / 86400000);
  const legacy = {
    v: 1,
    sets: [{ id: 'k3x9', name: '第一課', kanji: ['日', '本'], colour: 'red' }],
    // Results from very old builds have two numbers per item instead of three.
    stats: { k3x9: { sessions: 4, attempts: 20, fails: 3, time: 120000, k: { 日: [10, 1], 本: [10, 2, 1] } } },
    srs: { 日: [2, day + 3, 0] },
    seen: { 日: true, 本: day },
    jdone: { 'jlpt-N5-1': 1 },
    kdone: { 'kana-h-0': { w: 1, q: 1 } },
    streak: { d: '', n: 0 },
    daily: { d: '', trace: 0, recall: 0, quiz: 0 },
    sup: { n: 1, t: 4 },
    last: 'k3x9',
    session: null,
    cfg: { theme: 'light', op: 0.4, tpl: true, hint: false, tol: 24, mode: 'recall', autoNext: false },
    // Something a newer or older version might keep here.
    experiments: { handwriting: 'v2' },
  };
  await seed(page, legacy);
  await openApp(page, site);
  await expect(page.getByText('第一課').first()).toBeVisible();
  await visit(page, '/set/k3x9/write');
  await expect(page.getByRole('button', { name: 'Recall' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.stat').filter({ hasText: 'sessions' })).toContainText('4');
  await visit(page, '/kanji/level/N5');
  await expect(page.getByRole('img', { name: 'Completed', exact: true })).toHaveCount(1);
  await visit(page, '/kana');
  await expect(page.getByRole('img', { name: 'Completed', exact: true })).toHaveCount(1);

  // Any change saves the whole state: what was there must still be there.
  await visit(page, '/settings');
  await page.getByRole('button', { name: 'Lenient' }).click();
  await page.getByRole('button', { name: 'Strict' }).click();
  const state = await storedState(page);
  expect(state.experiments).toEqual({ handwriting: 'v2' });
  expect(state.sets[0]).toMatchObject({ id: 'k3x9', name: '第一課', kanji: ['日', '本'], colour: 'red' });
  expect(state.stats.k3x9.k.日.slice(0, 2)).toEqual([10, 1]);
  expect(state.srs.日).toEqual([2, day + 3, 0]);
  expect(state.sup).toEqual({ n: 1, t: 4 });
  expect(state.cfg).toMatchObject({ op: 0.4, hint: false, tol: 12, mode: 'recall' });
  expect(state.v).toBe(1);
});

test('unreadable stored progress is set aside, not overwritten', async ({ page, site, isMobile }) => {
  const broken = '{"v":1,"sets":[{"id":"a","name":"Half a file';
  await page.context().addInitScript((text) => {
    if (localStorage.getItem('e2e.seeded')) return;
    localStorage.setItem('e2e.seeded', '1');
    localStorage.setItem('kakitori', text);
  }, broken);
  await openApp(page, site, '/settings');
  await expect(page.getByText(/could not be read, so Kakitori started empty/)).toBeVisible();

  // The first save does not destroy what was there: it was moved to a key of its own.
  await page.getByRole('button', { name: 'Dark' }).click();
  const kept = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith('kakitori.corrupt.'))
      .map((key) => localStorage.getItem(key)),
  );
  expect(kept).toEqual([broken]);
  if (!isMobile) {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save the unreadable data' }).click();
    expect(readFileSync(await (await download).path(), 'utf8')).toBe(broken);
  }
});

test('settings stay where they are while they change', async ({ page, site }) => {
  await seed(page, { ...someProgress(), cfg: { ...STEP_BY_STEP } });
  await openApp(page, site, '/settings');
  const screen = page.locator('.screen').last();
  await page.getByText('Repeat until perfect').scrollIntoViewIfNeeded();
  const top = await screen.evaluate((el) => el.scrollTop);
  await page.getByText('Repeat until perfect').click();
  await page.getByText('Animated hint after 3 misses on a stroke').click();
  // 1.x rebuilt the page on every tick of a box and jumped to the top.
  expect(await screen.evaluate((el) => el.scrollTop)).toBe(top);
  expect((await storedState(page)).cfg).toMatchObject({ repeatPerfect: true, autoHint: false });

  await visit(page, '/settings/about');
  await expect(page.getByText(/^Version \d+\.\d+\.\d+ · build /)).toBeVisible();
  await expect(page.getByRole('link', { name: 'KanjiVG' })).toHaveAttribute('href', 'https://kanjivg.tagaini.net/');
  await page.getByRole('link', { name: /Third-party licences/ }).click();
  await expect(page.locator('.legal')).toContainText('SIL OPEN FONT LICENSE');
});

test('when the browser refuses to store anything, the app still runs and says what that means', async ({
  page,
  site,
}) => {
  // Safari with all website data blocked: touching localStorage at all throws.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      },
    });
  });
  await openApp(page, site);
  await expect(page.getByText(/Storage is blocked in this browser/).first()).toBeVisible();
  // Studying works for as long as the tab stays open.
  await visit(page, '/kana/kana-h-0');
  await expect(page.getByText(/Storage is blocked in this browser/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Write 5 kana' }).click();
  await expect(page.locator('.board')).toBeVisible();
  await visit(page, '/settings');
  await expect(title(page)).toContainText('Settings');
});

test('starting a sentence test shows the beta notice first', async ({ page, site }) => {
  await openApp(page, site, '/set/jlpt-N5-1/sentences');
  await page.getByRole('button', { name: /^Start \d+ sentences?$/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Sentence tests are in beta' });
  await expect(sheet).toContainText(
    'This feature is still being tested and is available as a beta. Sentences or readings may be wrong, and the app may not work correctly.',
  );
  await expect(page).toHaveURL(/\/set\/jlpt-N5-1\/sentences/);
  await sheet.getByRole('button', { name: 'Start' }).click();
  await expect(page).toHaveURL(/#\/sentence$/);
  await expect(page.locator('.st-overview, .st-line, .w-view').first()).toBeVisible();
});

test('reset progress waits three seconds, then starts over', async ({ page, site }) => {
  await openApp(page, site, '/');
  await page.evaluate(
    ([json, version]) => {
      localStorage.setItem('kakitori', json);
      localStorage.setItem('kk2.ui', JSON.stringify({ version }));
      localStorage.setItem('kakitori.corrupt.9', 'broken');
    },
    [JSON.stringify(someProgress()), VERSION] as const,
  );
  await page.reload();
  await ready(page);
  await expect(page.getByText('Good to see you again.')).toBeVisible();
  await visit(page, '/settings');
  await page.clock.install();
  await page.getByRole('button', { name: 'Reset progress' }).click();
  const sheet = page.getByRole('dialog', { name: 'Warning' });
  await expect(sheet).toContainText(
    'This will delete all of your progress and cannot be undone. Do you want to proceed?',
  );
  const proceed = sheet.getByRole('button', { name: /Proceed/ });
  await expect(proceed).toBeDisabled();
  await expect(proceed).toHaveText('Proceed (3)');
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await expect(sheet).toBeHidden();
  expect((await storedState(page)).sets).toHaveLength(1);

  await page.getByRole('button', { name: 'Reset progress' }).click();
  await expect(proceed).toBeDisabled();
  await page.clock.fastForward(1000);
  await expect(proceed).toHaveText('Proceed (2)');
  await page.clock.fastForward(2000);
  await expect(proceed).toBeEnabled();
  await expect(proceed).toHaveText('Proceed');
  await page.clock.resume();
  await proceed.click();
  await ready(page);
  await expect(page.getByText('Welcome to Kakitori.')).toBeVisible();
  const left = await page.evaluate(() => ({
    progress: localStorage.getItem('kakitori'),
    ui: localStorage.getItem('kk2.ui'),
    corrupt: Object.keys(localStorage).filter((key) => key.startsWith('kakitori.corrupt.')),
  }));
  expect(left.progress).toBeNull();
  expect(left.corrupt).toEqual([]);
  // A first visit records the version it started on, and nothing else.
  expect(JSON.parse(left.ui ?? '{}')).toEqual({ version: VERSION });
});

test('Home suggests a backup file once there is much to lose, and “Not now” is remembered', async ({ page, site }) => {
  const state = someProgress() as { stats: { own1: { sessions: number } } };
  state.stats.own1.sessions = 12;
  // The install card is put away: only one card asks for something at a time (the last step checks that).
  await seed(page, state, { version: VERSION, installLater: Date.now() + 86_400_000 });
  await openApp(page, site);
  const card = page.locator('.card', { hasText: 'Keep a copy of your progress' });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Not now' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await ready(page);
  await expect(page.locator('.greet-title')).toBeVisible();
  await expect(card).toHaveCount(0);

  // Two weeks later it is back; saving the file settles it, and Backup and transfer knows the date.
  const forget = (name: string) =>
    page.evaluate((key) => {
      const facts = JSON.parse(localStorage.getItem('kk2.ui') ?? '{}');
      delete facts[key];
      localStorage.setItem('kk2.ui', JSON.stringify(facts));
    }, name);
  await forget('backupLater');
  await page.reload();
  const download = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Save backup file' }).click();
  expect((await download).suggestedFilename()).toMatch(/^kakitori-backup-.*\.json$/);
  await expect(card).toHaveCount(0);
  await page.reload();
  await ready(page);
  await expect(page.locator('.greet-title')).toBeVisible();
  await expect(card).toHaveCount(0);
  await visit(page, '/settings/backup');
  await expect(page.getByText(/^Last backup file: \d+ \w+ \d{4}\.$/)).toBeVisible();
});

test('the backup suggestion waits while the install card shows', async ({ page, site }, testInfo) => {
  test.skip(testInfo.project.name !== 'iphone', 'the browser that always offers the install card');
  const state = someProgress() as { stats: { own1: { sessions: number } } };
  state.stats.own1.sessions = 12;
  await seed(page, state);
  await openApp(page, site);
  await expect(page.getByText('Install Kakitori')).toBeVisible();
  await expect(page.getByText('Keep a copy of your progress')).toHaveCount(0);
});
