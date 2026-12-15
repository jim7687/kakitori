// Studying, end to end: strokes drawn on the real board and judged by the real matcher, quizzes answered,
// sessions left and resumed, and what all of that leaves in storage.
import type { Page } from '@playwright/test';
import {
  drawStroke,
  emptyState,
  expect,
  openApp,
  type Point,
  ready,
  STEP_BY_STEP,
  seed,
  someProgress,
  storedState,
  strokePath,
  test,
  visit,
  writeCharacter,
} from './support/app';

const message = (page: Page) => page.locator('.w-msg');
const inked = (page: Page) => page.locator('.board .b-ink path');
const title = (page: Page) => page.getByRole('heading', { level: 1 });

/** A stroke that matches nothing: a short scribble in a corner of the board. */
async function scribble(page: Page): Promise<void> {
  const box = await page.locator('.board svg').boundingBox();
  if (!box) throw new Error('no board');
  const at = (fx: number, fy: number) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy });
  await drawStroke(page, [at(0.93, 0.95), at(0.95, 0.93), at(0.97, 0.95), at(0.95, 0.97)]);
}

test('a writing session from the first stroke to the seal', async ({ page, site }) => {
  await seed(page, emptyState());
  await openApp(page, site, '/kana/kana-h-0');
  await page.getByRole('button', { name: 'Write 5 kana' }).click();

  for (let i = 0; i < 5; i++) {
    await expect(message(page)).toHaveText(/^Stroke 1 of \d$/);
    await writeCharacter(page);
    await expect(message(page)).toHaveText('Correct.');
    await page.getByRole('button', { name: 'Next' }).click();
  }

  await expect(title(page)).toContainText('Session complete');
  await expect(page.locator('.seal')).toBeVisible();
  await expect(page.locator('.stat').filter({ hasText: 'items completed' })).toContainText('5');
  await expect(page.locator('.stat').filter({ hasText: 'mistakes' })).toContainText('0');
  await expect(page.getByText('Everything was correct on the first attempt.')).toBeVisible();

  const state = await storedState(page);
  expect(state.session).toBeNull();
  expect(state.kdone['kana-h-0']).toEqual({ w: 1 });
  expect(state.stats['kana-h-0']).toMatchObject({ sessions: 1, attempts: 5, fails: 0 });
  expect(state.stats['kana-h-0'].k.あ).toEqual([1, 0, 1]);
  expect(state.streak.n).toBe(1);
  expect(state.daily.trace).toBe(5);

  await page.getByRole('button', { name: 'Back to group' }).click();
  await expect(title(page)).toContainText('Vowels');
  await expect(page.getByText('You have finished this writing test.')).toBeVisible();
  // Home counts the day.
  await visit(page, '/');
  await expect(page.locator('.ring-label')).toHaveText('5 / 20');
  await expect(page.locator('.streak-count')).toContainText('1 day streak');
});

test('mistakes: the message, undo, the hint after three misses, mark correct, and the item comes back', async ({
  page,
  site,
}) => {
  await seed(page, emptyState());
  await openApp(page, site, '/kana/kana-h-0');
  await page.getByRole('button', { name: 'Write 5 kana' }).click();
  await expect(message(page)).toHaveText('Stroke 1 of 3');

  // A stroke in the wrong place is turned down and says why.
  await scribble(page);
  await expect(message(page)).toHaveAttribute('data-tone', 'bad');
  await expect(message(page)).not.toHaveText(/^Stroke/);
  await expect(inked(page)).toHaveCount(0);

  // Undo takes the mistake back: written cleanly from here, the character counts as correct.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(message(page)).toHaveText('Stroke 1 of 3');
  await writeCharacter(page);
  await expect(message(page)).toHaveText('Correct.');
  await page.getByRole('button', { name: 'Next' }).click();

  // Three misses on one stroke: the stroke is played.
  await expect(message(page)).toHaveText('Stroke 1 of 2');
  for (let i = 0; i < 2; i++) {
    await scribble(page);
    await expect(message(page)).toHaveAttribute('data-tone', 'bad');
    await expect(page.locator('.board .b-live .ink-bad')).toHaveCount(0);
  }
  await scribble(page);
  await expect(message(page)).toHaveText('Hint: this is stroke 1.');
  await expect(page.locator('.board .b-anim path')).toHaveCount(1);

  // "Mark correct" accepts the stroke as written and forgives the misses on it.
  await page.getByRole('button', { name: 'Accept my stroke' }).click();
  await expect(inked(page)).toHaveCount(1);
  await expect(message(page)).toHaveText('Stroke 2 of 2');
  // A miss on the last stroke stays: the character is finished with a mistake.
  await scribble(page);
  await drawStroke(page, await strokePath(page, 1));
  await expect(message(page)).toHaveText('Finished with mistakes. This one will come back at the end.');
  await page.getByRole('button', { name: 'Next' }).click();

  for (let i = 0; i < 3; i++) {
    await writeCharacter(page);
    await page.getByRole('button', { name: 'Next' }).click();
  }
  // The round of repeats: い again.
  await expect(page.locator('.w-glyph')).toHaveText('い');
  await writeCharacter(page);
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(title(page)).toContainText('Session complete');
  await expect(page.locator('.stat').filter({ hasText: 'writing attempts' })).toContainText('6');
  await expect(page.locator('.stat').filter({ hasText: 'mistakes' })).toContainText('1');
  await expect(page.locator('.stat').filter({ hasText: 'additional rounds' })).toContainText('1');
  await expect(page.locator('.worst li')).toHaveCount(1);
  await expect(page.locator('.worst li')).toContainText('い');
  const state = await storedState(page);
  expect(state.stats['kana-h-0']).toMatchObject({ sessions: 1, attempts: 6, fails: 1 });
  // Finished is finished: the group is ticked, mistakes or not (as in 1.x).
  expect(state.kdone['kana-h-0']).toEqual({ w: 1 });
});

test('recall mode hides the answer; revealing it is a mistake', async ({ page, site }) => {
  await seed(page, emptyState({ cfg: { ...STEP_BY_STEP, mode: 'recall' } }));
  await openApp(page, site, '/kana/kana-h-0');
  await expect(page.getByRole('button', { name: 'Recall' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Write 5 kana' }).click();

  await expect(page.locator('.board')).toHaveClass(/hide-tpl/);
  await expect(page.locator('.board .b-tpl')).toBeHidden();
  await expect(page.locator('.w-glyph')).toHaveText('a');
  await expect(page.locator('.w-view')).not.toContainText('あ');

  // Written from memory: the kana appears once it is done.
  await writeCharacter(page);
  await expect(message(page)).toHaveText('Correct.');
  await expect(page.locator('.w-glyph')).toHaveText('あ');
  await page.getByRole('button', { name: 'Next' }).click();

  await page.getByRole('button', { name: 'Reveal' }).click();
  await expect(message(page)).toHaveText('Revealed. This counts as a mistake.');
  await writeCharacter(page);
  await expect(message(page)).toHaveText('Finished with mistakes. This one will come back at the end.');
});

test('a session survives a reload and closing; it is resumed from Home or discarded from the set', async ({
  page,
  site,
}) => {
  await seed(page, emptyState());
  await openApp(page, site, '/kana/kana-h-0');
  await page.getByRole('button', { name: 'Write 5 kana' }).click();
  await writeCharacter(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.w-glyph')).toHaveText('い');
  await drawStroke(page, await strokePath(page, 0));

  await page.reload();
  await ready(page);
  await expect(page.locator('.w-glyph')).toHaveText('い');
  await expect(message(page)).toHaveText('Stroke 1 of 2');

  // Closing asks nothing: the session is kept.
  await page.getByRole('button', { name: /^Close/ }).click();
  await expect(title(page)).toContainText('Vowels');
  await expect(page.getByText('Session in progress')).toBeVisible();
  await expect(page.getByText('Writing · attempt 2 of 5')).toBeVisible();

  await visit(page, '/');
  await expect(page.getByRole('heading', { name: 'Continue studying' })).toBeVisible();
  await page.getByRole('link', { name: 'Continue' }).click();
  await expect(page.locator('.w-glyph')).toHaveText('い');

  await page.goBack();
  await visit(page, '/kana/kana-h-0');
  // Discarding throws away what was written, so it takes a second tap.
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.getByRole('button', { name: 'Tap again to discard' }).click();
  await expect(page.getByText('Session in progress')).toHaveCount(0);
  expect((await storedState(page)).session).toBeNull();
});

test('writing settings apply to the board at once', async ({ page, site }) => {
  await seed(page, emptyState());
  await openApp(page, site, '/kana/kana-h-0');
  await page.getByRole('button', { name: 'Write 5 kana' }).click();
  await expect(page.locator('.board .b-tpl')).toBeVisible();

  await page.getByRole('button', { name: 'Writing settings' }).click();
  const sheet = page.getByRole('dialog', { name: 'Writing settings' });
  await sheet.getByText('Show template and numbers').click();
  await expect(page.locator('.board')).toHaveClass(/hide-tpl/);
  await sheet.getByText('Highlight current stroke and direction').click();
  await expect(page.locator('.board')).toHaveClass(/hide-hint/);
  await sheet.getByRole('button', { name: 'Lenient' }).click();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);

  const { cfg } = await storedState(page);
  expect(cfg).toMatchObject({ tpl: false, hint: false, tol: 24 });
  // The board is still there and still takes strokes.
  await writeCharacter(page);
  await expect(message(page)).toHaveText('Correct.');
});

test('the keyboard: Enter moves on, Ctrl+Z takes a stroke back', async ({ page, site, isMobile }) => {
  test.skip(isMobile, 'a hardware keyboard');
  await seed(page, emptyState());
  await openApp(page, site, '/kana/kana-h-0');
  await page.getByRole('button', { name: 'Write 5 kana' }).click();
  await drawStroke(page, await strokePath(page, 0));
  await expect(inked(page)).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(inked(page)).toHaveCount(0);
  await writeCharacter(page);
  await expect(message(page)).toHaveText('Correct.');
  await page.keyboard.press('Enter');
  await expect(page.locator('.w-glyph')).toHaveText('い');
});

test('auto-advance and repeat until perfect', async ({ page, site }) => {
  await seed(page, emptyState({ cfg: { theme: 'light', autoNext: true, repeatPerfect: true } }));
  await openApp(page, site, '/kana/kana-h-0');
  await page.getByRole('button', { name: 'Write 5 kana' }).click();

  // No mistakes: the next character arrives by itself.
  await writeCharacter(page);
  await expect(page.locator('.w-glyph')).toHaveText('い');

  // With a mistake, the same character is cleared and written again.
  await scribble(page);
  await drawStroke(page, await strokePath(page, 0));
  await drawStroke(page, await strokePath(page, 1));
  await expect(message(page)).toHaveText('Finished with mistakes. Try this character again.');
  await expect(inked(page)).toHaveCount(0);
  await expect(page.locator('.w-glyph')).toHaveText('い');
  await writeCharacter(page);
  // The repeat was clean, but the character still counts as a mistake: it says so and waits for Next.
  await expect(message(page)).toHaveText('Correct this time. This one will come back at the end.');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.w-glyph')).toHaveText('う');
});

test('a word is written one kana at a time', async ({ page, site }) => {
  await seed(page, emptyState());
  await openApp(page, site, '/kana/kana-h-16');
  await page.getByRole('button', { name: 'Write 12 words' }).click();

  await expect(page.locator('.w-meaning')).toHaveText('cat');
  await expect(page.locator('.w-foot')).toHaveText('neko · character 1 of 2');
  await writeCharacter(page);
  await expect(message(page)).toHaveText('Good. Next character.');
  await page.getByRole('button', { name: 'Next character' }).click();
  await expect(page.locator('.w-foot')).toHaveText('neko · character 2 of 2');
  await writeCharacter(page);
  await expect(message(page)).toHaveText('Correct.');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('.w-meaning')).toHaveText('dog');
});

test('a kana quiz: a wrong answer comes back at the end, the keys 1 to 4 answer', async ({ page, site, isMobile }) => {
  await seed(page, emptyState({ cfg: { ...STEP_BY_STEP, kdir: 'k2r' } }));
  await openApp(page, site, '/kana/kana-h-0/quiz');
  await page.getByRole('button', { name: 'Begin quiz' }).click();

  const sound: Record<string, string> = { あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o' };
  const choice = (text: string) => page.locator('.choice').filter({ has: page.getByText(text, { exact: true }) });
  const asked = async (): Promise<string> => ((await page.locator('.q-big').first().textContent()) ?? '').trim();

  // The first one wrong, on purpose.
  const first = await asked();
  const offered = await page.locator('.choice .choice-text').allTextContents();
  const wrong = offered.find((label) => label !== sound[first]);
  await choice(wrong ?? '').click();
  await expect(page.locator('.q-msg')).toHaveText(
    `Not quite: the answer is ${sound[first]}. This one comes back at the end.`,
  );
  await expect(choice(sound[first] ?? '')).toHaveAttribute('data-state', 'ok');
  await page.getByRole('button', { name: 'Next' }).click();

  for (let i = 0; i < 5; i++) {
    const kana = await asked();
    if (isMobile) await choice(sound[kana] ?? '').click();
    else {
      const labels = await page.locator('.choice .choice-text').allTextContents();
      await page.keyboard.press(String(labels.indexOf(sound[kana] ?? '') + 1));
    }
    await expect(page.locator('.q-msg')).toHaveText('Correct.');
    await page.getByRole('button', { name: 'Next' }).click();
  }

  await expect(title(page)).toContainText('Session complete');
  await expect(page.locator('.stat').filter({ hasText: 'answers' })).toContainText('6');
  await expect(page.locator('.stat').filter({ hasText: 'mistakes' })).toContainText('1');
  const state = await storedState(page);
  expect(state.stats['kana-h-0|quiz']).toMatchObject({ sessions: 1, attempts: 6, fails: 1 });
});

test('a kanji quiz can be finished by trial and error', async ({ page, site }) => {
  await seed(page, someProgress());
  await openApp(page, site, '/set/own1/quiz');
  await page.getByRole('button', { name: 'Begin quiz' }).click();
  // Without knowing the answers: pick the first choice until the session ends. Wrong ones come back.
  for (let i = 0; i < 200; i++) {
    if (await page.locator('.seal').count()) break;
    await page.locator('.choice').first().click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(title(page)).toContainText('Session complete');
  await expect(page.locator('.stat').filter({ hasText: 'kanji completed' })).toContainText('5');
  expect((await storedState(page)).stats['own1|quiz'].sessions).toBe(1);
});

test('learning a set card by card', async ({ page, site, isMobile }) => {
  await seed(page, someProgress());
  await openApp(page, site, '/set/own1/learn');
  await expect(page.getByText('0 of 5 kanji introduced.')).toBeVisible();
  await page.getByRole('link', { name: 'Start learning' }).click();

  await expect(page.getByText('Kanji 1 of 5')).toBeVisible();
  await expect(page.locator('.kcard-glyph')).toHaveText('日');
  await expect(page.locator('.steps svg').first()).toBeVisible();
  await page.getByRole('button', { name: 'Watch it written' }).click();

  if (!isMobile) {
    await page.keyboard.press('ArrowRight');
    await expect(page.getByText('Kanji 2 of 5')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByText('Kanji 1 of 5')).toBeVisible();
  }
  for (let i = 1; i < 5; i++) {
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText(`Kanji ${i + 1} of 5`)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { name: 'You have met these kanji' })).toBeVisible();

  // The cards replaced each other, so Back does not walk through all five.
  await page.getByRole('button', { name: 'Review the list' }).click();
  await expect(page.getByText('5 of 5 kanji introduced.')).toBeVisible();
  await expect(page.locator('.tick-on').filter({ hasText: 'Introduced' })).toHaveCount(5);
  expect(Object.keys((await storedState(page)).seen).sort()).toEqual([...'日本語学校'].sort());
});

test('review: kanji that are due are written from memory, at most twelve', async ({ page, site }) => {
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
  const due = [...'一二三四五六七八九十百千万円'];
  const state = emptyState({ srs: Object.fromEntries(due.map((c) => [c, [1, day - 1, 0]])) });
  await seed(page, state);
  await openApp(page, site);
  await expect(page.getByText('14 kanji are due.')).toBeVisible();
  await page.getByRole('button', { name: 'Start review' }).click();

  await expect(page.locator('.board')).toHaveClass(/hide-tpl/);
  await expect(page.locator('.w-task')).toHaveText('Recall the following kanji');
  const session = (await storedState(page)).session;
  expect(session).toMatchObject({ id: 'review', kind: 'study', mode: 'recall' });
  expect(session.queue).toHaveLength(12);

  await writeCharacter(page);
  await expect(message(page)).toHaveText('Correct.');
  // Leaving a review leads back to Home.
  await page.getByRole('button', { name: /^Close/ }).click();
  await expect(page.getByRole('heading', { name: 'Continue studying' })).toBeVisible();
});

test('finishing a JLPT group ticks it and offers the next one', async ({ page, site }) => {
  // Every kanji of the first N5 group, written from its own stroke data: the matcher has to accept them all.
  test.slow();
  await seed(page, emptyState());
  await openApp(page, site, '/set/jlpt-N5-1/write');
  await page.getByRole('button', { name: /^Study \d+ kanji$/ }).click();
  const total = (await storedState(page)).session.queue.length;
  for (let i = 0; i < total; i++) {
    await writeCharacter(page);
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(title(page)).toContainText('Session complete');
  expect((await storedState(page)).jdone['jlpt-N5-1']).toBe(1);

  await page.getByRole('button', { name: /^Next group/ }).click();
  await expect(page.locator('.board')).toBeVisible();
  expect((await storedState(page)).session.id).toBe('jlpt-N5-2');
  await page.getByRole('button', { name: /^Close/ }).click();
  await visit(page, '/kanji/level/N5');
  await expect(page.getByRole('img', { name: 'Completed', exact: true })).toHaveCount(1);
  await expect(page.getByRole('img', { name: 'Started', exact: true })).toHaveCount(1);
});

test('the note about supporting the app appears now and then, and Back still means Back', async ({ page, site }) => {
  await seed(page, emptyState({ sup: { n: 2, t: 3 } }));
  await openApp(page, site, '/kana');
  await page.getByRole('link', { name: /Vowels/ }).click();
  await page.getByRole('button', { name: 'Write 5 kana' }).click();
  for (let i = 0; i < 5; i++) {
    await writeCharacter(page);
    await page.getByRole('button', { name: 'Next' }).click();
  }
  const sheet = page.getByRole('dialog', { name: 'Enjoying Kakitori?' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Maybe later' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(title(page)).toContainText('Session complete');
  // One step back from the summary is the group, not the session that is over.
  await page.goBack();
  await expect(title(page)).toContainText('Vowels');
  await page.goBack();
  await expect(title(page)).toContainText('Kana');
});

test.describe('pointer input', () => {
  interface Pointer {
    pointerId: number;
    pointerType: 'touch' | 'pen' | 'mouse';
    isPrimary: boolean;
  }
  type Step = [type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', at: Point, pointer: Pointer];

  /** Sends pointer events straight to the board, for the kinds of pointer a mouse cannot be. */
  async function pointers(page: Page, steps: Step[]): Promise<void> {
    await page.evaluate((list) => {
      const surface = document.querySelector('.board svg');
      if (!surface) throw new Error('no board');
      for (const [type, at, pointer] of list) {
        surface.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: at.x,
            clientY: at.y,
            button: 0,
            ...pointer,
          }),
        );
      }
    }, steps);
  }
  const moves = (points: Point[], pointer: Pointer): Step[] => points.map((p) => ['pointermove', p, pointer]);
  const along = (points: Point[], pointer: Pointer, end: 'pointerup' | 'pointercancel' = 'pointerup'): Step[] => [
    ['pointerdown', points[0]!, pointer],
    ...moves(points.slice(1), pointer),
    [end, points[points.length - 1]!, pointer],
  ];

  test.beforeEach(async ({ page, site }) => {
    await seed(page, emptyState());
    await openApp(page, site, '/kana/kana-h-0');
    await page.getByRole('button', { name: 'Write 5 kana' }).click();
    await expect(message(page)).toHaveText('Stroke 1 of 3');
  });

  test('a finger writes', async ({ page }) => {
    const touch: Pointer = { pointerId: 11, pointerType: 'touch', isPrimary: true };
    await pointers(page, along(await strokePath(page, 0), touch));
    await expect(inked(page)).toHaveCount(1);
    await expect(message(page)).toHaveText('Stroke 2 of 3');
  });

  test('a stroke the system takes away is not a mistake', async ({ page }) => {
    const touch: Pointer = { pointerId: 11, pointerType: 'touch', isPrimary: true };
    const stroke = await strokePath(page, 0);
    // Half a stroke, then the system cancels it (a gesture, a call, a palm).
    await pointers(page, along(stroke.slice(0, 6), touch, 'pointercancel'));
    await expect(message(page)).toHaveText('Stroke 1 of 3');
    await expect(page.locator('.board .b-live > *')).toHaveCount(0);
    // The character can still be finished with no mistake on record.
    await writeCharacter(page);
    await expect(message(page)).toHaveText('Correct.');
  });

  test('a second finger does not end or judge the stroke of the first', async ({ page }) => {
    const first: Pointer = { pointerId: 11, pointerType: 'touch', isPrimary: true };
    const second: Pointer = { pointerId: 12, pointerType: 'touch', isPrimary: false };
    const stroke = await strokePath(page, 0);
    const elsewhere = { x: stroke[0]!.x + 40, y: stroke[0]!.y + 60 };
    await pointers(page, [
      ['pointerdown', stroke[0]!, first],
      ...moves(stroke.slice(1, 7), first),
      // The other finger touches and lifts while the first is still writing.
      ['pointerdown', elsewhere, second],
      ['pointerup', elsewhere, second],
    ]);
    await expect(message(page)).toHaveText('Stroke 1 of 3');
    await expect(page.locator('.board .b-live > *')).toHaveCount(1);
    await pointers(page, [...moves(stroke.slice(7), first), ['pointerup', stroke[stroke.length - 1]!, first]]);
    await expect(inked(page)).toHaveCount(1);
    await expect(message(page)).toHaveText('Stroke 2 of 3');
  });

  test('a resting palm is ignored while a stylus is in use', async ({ page }) => {
    const pen: Pointer = { pointerId: 21, pointerType: 'pen', isPrimary: true };
    const palm: Pointer = { pointerId: 22, pointerType: 'touch', isPrimary: true };
    await pointers(page, along(await strokePath(page, 0), pen));
    await expect(inked(page)).toHaveCount(1);
    // The palm lands on the board: no line, no verdict.
    const box = await page.locator('.board svg').boundingBox();
    const at = { x: (box?.x ?? 0) + 20, y: (box?.y ?? 0) + (box?.height ?? 0) - 20 };
    await pointers(page, [
      ['pointerdown', at, palm],
      ['pointermove', { x: at.x + 30, y: at.y - 5 }, palm],
      ['pointerup', { x: at.x + 30, y: at.y - 5 }, palm],
    ]);
    await expect(message(page)).toHaveText('Stroke 2 of 3');
    await expect(page.locator('.board .b-live > *')).toHaveCount(0);
    await pointers(page, along(await strokePath(page, 1), pen));
    await expect(inked(page)).toHaveCount(2);
  });
});

test('someone new is asked for support after the first whole set; saying "I already support" makes it rare', async ({
  page,
  site,
}) => {
  // No counter yet: a first visit.
  const state = emptyState();
  delete state.sup;
  await seed(page, state);
  await openApp(page, site, '/kana/kana-h-0');
  await page.getByRole('button', { name: 'Write 5 kana' }).click();
  for (let i = 0; i < 5; i++) {
    await writeCharacter(page);
    await page.getByRole('button', { name: 'Next' }).click();
  }
  const sheet = page.getByRole('dialog', { name: 'Enjoying Kakitori?' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Support Kakitori' })).toHaveAttribute(
    'href',
    'https://ko-fi.com/jim7687',
  );
  await sheet.getByRole('button', { name: 'I already support Kakitori' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('#toasts')).toContainText('Thank you!');
  const after = await storedState(page);
  expect(after.cfg.supporter).toBe(true);
  expect(after.sup.t).toBeGreaterThanOrEqual(10);
  expect(after.sup.t).toBeLessThanOrEqual(15);

  // The switch in Settings says the same, and can take it back.
  await visit(page, '/settings/about');
  const box = page.getByRole('checkbox', { name: /I support Kakitori/ });
  await expect(box).toBeChecked();
  await page.locator('label.check').filter({ hasText: 'I support Kakitori' }).click();
  expect((await storedState(page)).cfg.supporter).toBe(false);
  expect((await storedState(page)).sup.t).toBeLessThanOrEqual(5);
});

test('the link from the Ko-fi thank-you message marks a supporter', async ({ page, site }) => {
  await seed(page, emptyState());
  await openApp(page, site, '/thanks');
  await expect(page.getByRole('heading', { name: 'Thank you!' })).toBeVisible();
  expect((await storedState(page)).cfg.supporter).toBe(true);
  await page.getByRole('link', { name: 'Back to studying' }).click();
  await expect(page.locator('.greet-title')).toBeVisible();
});
