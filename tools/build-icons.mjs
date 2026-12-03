// Draws every icon of the app from one drawing, src/assets/img/mark.svg:
//
//   node tools/build-icons.mjs
//
//   public/icons/icon-192.png, icon-512.png   the mark on a white square, as in Kakitori 1.x
//   public/icons/icon-maskable-512.png        the same at two thirds, inside the area no launcher crops
//   public/apple-touch-icon.png               the iOS Home Screen (iOS rounds the corners itself)
//   public/favicon.png, public/favicon.svg    the browser tab: the mark alone, nothing around its rim
//
// The drawing is a tracing of the 512 px icon of Kakitori 1.x. Every size of that icon was an enlargement of
// a much smaller picture, which is why they all looked out of focus. The tracing was made once, by hand: the
// green channel of the icon (white 書 on red) enlarged four times with a spline filter, blurred by 1.5 px of
// the original to take out the steps of the small picture, cut at the level that keeps the area of the ink,
// and traced with potrace 1.16 (--turdsize 60 --alphamax 1.1 --opttolerance 0.4). The disc is a true circle
// of the same size and colour. Nothing here needs potrace again: change the drawing, then run this.
//
// The PNGs are rendered by the Chromium that Playwright installs (npx playwright install chromium).
import { copyFileSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { ROOT } from './root.mjs';

const MARK = join(ROOT, 'src/assets/img/mark.svg');

/** File, size in pixels, the share of the canvas the drawing takes, and the colour behind it (null: none). */
const ICONS = [
  ['public/icons/icon-192.png', 192, 1, '#fff'],
  ['public/icons/icon-512.png', 512, 1, '#fff'],
  // A launcher may crop a maskable icon to the circle that is 80% as wide as the canvas. At two thirds the
  // whole mark, white rim included, stays inside it.
  ['public/icons/icon-maskable-512.png', 512, 2 / 3, '#fff'],
  ['public/apple-touch-icon.png', 180, 1, '#fff'],
  ['public/favicon.png', 96, 1, null],
];

const drawing = `data:image/svg+xml;base64,${readFileSync(MARK).toString('base64')}`;
const browser = await chromium.launch();
try {
  for (const [file, size, share, background] of ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const side = size * share;
    await page.setContent(
      `<body style="margin:0;height:100vh;display:grid;place-items:center;background:${background ?? 'transparent'}">` +
        `<img src="${drawing}" width="${side}" height="${side}" style="display:block">`,
    );
    await page.screenshot({ path: join(ROOT, file), omitBackground: background === null });
    await page.close();
    console.log(`${file.padEnd(36)} ${size} px  ${(statSync(join(ROOT, file)).size / 1024).toFixed(1)} KB`);
  }
} finally {
  await browser.close();
}
copyFileSync(MARK, join(ROOT, 'public/favicon.svg'));
console.log(`public/favicon.svg                   a copy of the drawing`);
