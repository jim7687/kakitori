// Builds the launch images iOS shows while an installed Kakitori starts: public/splash/*.png, and the block
// of <link> tags in index.html that tells each device which image is its own.
//
//   node tools/build-splash.mjs
//
// iOS uses a launch image only when its pixel size is exactly that of the screen, so there is one per screen
// size, in every orientation the device can start in, light and dark. Without one the app starts on a white
// flash, also in dark mode.
//
// Each image is the plain page colour and nothing else. The app opens on that same colour, so the start reads
// as one step, which is what a launch screen is for. It also makes the files tiny (a single palette entry).
// Android builds its own launch screen from the manifest.
//
// A new iPhone or iPad with a new screen size: add it to the table and run this again. Until then the app
// draws the image for it at run time (src/app/pwa.ts), so nothing breaks.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { ROOT } from './root.mjs';

/** Screen sizes in CSS pixels, portrait, and the device pixel ratio. */
const PHONES = [
  [320, 568, 2], // SE (1st generation)
  [375, 667, 2], // 8, SE (2nd and 3rd generation)
  [414, 736, 3], // 8 Plus
  [375, 812, 3], // X, XS, 11 Pro, 12 mini, 13 mini
  [414, 896, 2], // XR, 11
  [414, 896, 3], // XS Max, 11 Pro Max
  [390, 844, 3], // 12, 13, 14, 16e
  [428, 926, 3], // 12 Pro Max, 13 Pro Max, 14 Plus
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16
  [430, 932, 3], // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  [402, 874, 3], // 16 Pro, 17, 17 Pro
  [440, 956, 3], // 16 Pro Max, 17 Pro Max
  [420, 912, 3], // Air
];
const TABLETS = [
  [768, 1024, 2], // iPad 9.7", mini (up to 5th generation)
  [744, 1133, 2], // mini (6th generation and later)
  [810, 1080, 2], // iPad 10.2"
  [820, 1180, 2], // iPad 10.9", Air 11"
  [834, 1112, 2], // Air 10.5", Pro 10.5"
  [834, 1194, 2], // Pro 11" (to 4th generation)
  [834, 1210, 2], // Pro 11" (M4 and later)
  [1024, 1366, 2], // Pro 12.9", Air 13"
  [1032, 1376, 2], // Pro 13" (M4 and later)
];

const INDEX = join(ROOT, 'index.html');
const OUT = join(ROOT, 'public/splash');
const START = '<!-- splash:start';
const END = '<!-- splash:end -->';

/** The page colour of each theme, read from the stylesheet so that the two cannot drift apart. */
function pageColors() {
  const css = readFileSync(join(ROOT, 'src/styles/tokens.css'), 'utf8');
  const light = /:root\s*\{[^}]*?--bg:\s*(#[0-9a-f]{6})/i.exec(css)?.[1];
  const dark = /prefers-color-scheme:\s*dark[^}]*?--bg:\s*(#[0-9a-f]{6})/i.exec(css)?.[1];
  if (!light || !dark) throw new Error('could not read --bg from src/styles/tokens.css');
  return { light, dark };
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

/** A PNG of one colour: 8-bit palette with a single entry, so every pixel is the byte 0. */
function flatPng(width, height, color) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 3, 0, 0, 0], 8); // bit depth 8, colour type 3 (palette), deflate, no filter, not interlaced
  const palette = Buffer.from(color.slice(1), 'hex');
  // Each row: one filter byte (0, none) and `width` palette indexes (0).
  const pixels = deflateSync(Buffer.alloc(height * (width + 1)), { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('PLTE', palette),
    chunk('IDAT', pixels),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const colors = pageColors();
const links = [];
const files = new Map();

function add(width, height, ratio, orientation) {
  const [w, h] = orientation === 'portrait' ? [width, height] : [height, width];
  for (const scheme of ['light', 'dark']) {
    const name = `${w * ratio}x${h * ratio}-${scheme}.png`;
    files.set(name, [w * ratio, h * ratio, colors[scheme]]);
    // device-width and device-height are those of the upright device, whichever way it is held.
    const media =
      `screen and (device-width: ${width}px) and (device-height: ${height}px)` +
      ` and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: ${orientation})` +
      ` and (prefers-color-scheme: ${scheme})`;
    links.push(`<link rel="apple-touch-startup-image" media="${media}" href="./splash/${name}" />`);
  }
}

// The iPhone's Home Screen does not turn, so an iPhone always starts upright. An iPad starts either way.
for (const [width, height, ratio] of PHONES) add(width, height, ratio, 'portrait');
for (const [width, height, ratio] of TABLETS) {
  add(width, height, ratio, 'portrait');
  add(width, height, ratio, 'landscape');
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const [name, [w, h, color]] of files) {
  const png = flatPng(w, h, color);
  bytes += png.length;
  writeFileSync(join(OUT, name), png);
}

const html = readFileSync(INDEX, 'utf8');
const from = html.indexOf(START);
const to = html.indexOf(END);
if (from < 0 || to < from) throw new Error(`index.html has no "${START} … ${END}" block`);
const indent = /[ \t]*$/.exec(html.slice(0, from))?.[0] ?? '';
const block = [
  `${START} (written by tools/build-splash.mjs: iOS launch images, one per screen size) -->`,
  ...links,
  END,
].join(`\n${indent}`);
writeFileSync(INDEX, html.slice(0, from) + block + html.slice(to + END.length));

console.log(`${files.size} launch images, ${(bytes / 1024).toFixed(1)} KB in all; ${links.length} links in index.html`);
