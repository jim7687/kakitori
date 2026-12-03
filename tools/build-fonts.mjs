// Builds the self-hosted font subsets: src/assets/fonts/*.woff2 and src/styles/fonts.css.
//
//   node tools/build-fonts.mjs
//
// The source fonts are fetched once from the Google Fonts repository at a pinned commit and checked against
// pinned hashes; they stay in .cache/fonts (git-ignored). The output is committed, so a normal build needs
// no network.
//
// Shippori Mincho SemiBold (headings and displayed characters):
//   sm-latin      Latin, digits, punctuation
//   sm-kana       kana, Japanese punctuation, full-width forms
//   sm-n5 … n1    the kanji of each JLPT level
//   sm-x-<block>  every other kanji the font has, one file per block of 256 code points. These are not in
//                 the offline cache up front; the service worker keeps each one after its first use.
// Zen Kaku Gothic New 400/500/700 (interface text): Latin only. Japanese body text uses the platform font.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Blob, Face } from 'harfbuzzjs';
import subsetFont from 'subset-font';
import { ROOT } from './root.mjs';

const COMMIT = 'a3ce071dcb9e6fee84b92523b8064a9eee8742ad';
const SOURCE = `https://raw.githubusercontent.com/google/fonts/${COMMIT}/ofl/`;
const SOURCES = {
  'shipporimincho/ShipporiMincho-SemiBold.ttf': 'bc7925544894a91466449adb73c6d943f50c3e53eb1c74d0673fe2dbafcd4d2d',
  'shipporimincho/OFL.txt': '41fba056279be5f45ff9a99e44b7b53897b42732f5806d8e666e0ab49ac6bd38',
  'zenkakugothicnew/ZenKakuGothicNew-Regular.ttf': 'b840cd07a67d89cacca44249ae49aa99ee7640eb5ce623be8d8983d6aabac801',
  'zenkakugothicnew/ZenKakuGothicNew-Medium.ttf': '651a3f7280b7f36262601ee76d8388a8dc4372dcc67aff025a608939a562b525',
  'zenkakugothicnew/ZenKakuGothicNew-Bold.ttf': '0081cedabc4921982fcd061f845a005664ac7fb642af2dd34b4007bc63ccd235',
  'zenkakugothicnew/OFL.txt': '0fac78a235c98d640cb06332eb5362c211d86fa03c011df438c35005d22ad2c7',
};

const CACHE = join(ROOT, '.cache/fonts');
const OUT = join(ROOT, 'src/assets/fonts');
const CSS = join(ROOT, 'src/styles/fonts.css');
// The licence texts go into the app's THIRD-PARTY-LICENSES.txt (tools/build-licenses.mjs).
const LICENSES = join(ROOT, 'tools/licenses');

async function source(path) {
  const file = join(CACHE, path.replace('/', '-'));
  if (!existsSync(file)) {
    mkdirSync(CACHE, { recursive: true });
    const response = await fetch(SOURCE + path);
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const data = readFileSync(file);
  const hash = createHash('sha256').update(data).digest('hex');
  if (hash !== SOURCES[path]) throw new Error(`${path}: unexpected content (sha256 ${hash})`);
  return data;
}

/** Code points a font has a glyph for. */
function coverage(font) {
  const blob = new Blob(font);
  const face = new Face(blob, 0);
  const set = new Set(face.collectUnicodes());
  face.destroy?.();
  blob.destroy?.();
  return set;
}

const hex = (n) => n.toString(16).toUpperCase().padStart(4, '0');

/** "U+4E00-4E03, U+4E07" from a list of code points. */
function unicodeRange(codePoints) {
  const sorted = [...new Set(codePoints)].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(j > i ? `U+${hex(sorted[i])}-${hex(sorted[j])}` : `U+${hex(sorted[i])}`);
    i = j;
  }
  return parts.join(', ');
}

const span = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

const LATIN = [
  ...span(0x20, 0x7e),
  ...span(0xa0, 0xff),
  // ā ē ī ō ū for rōmaji, œ, dashes, quotes, bullets, ellipsis, primes, arrows, minus
  ...[0x100, 0x101, 0x112, 0x113, 0x12a, 0x12b, 0x14c, 0x14d, 0x16a, 0x16b, 0x152, 0x153],
  ...span(0x2010, 0x2015),
  ...span(0x2018, 0x201e),
  ...[0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2032, 0x2033, 0x2039, 0x203a, 0x20ac, 0x2122, 0x2212],
  ...span(0x2190, 0x2193),
];
const KANA = [
  ...span(0x3000, 0x303f),
  ...span(0x3041, 0x3096),
  ...span(0x3099, 0x30ff),
  ...span(0x31f0, 0x31ff),
  ...span(0xff00, 0xffef),
];
const isIdeograph = (cp) =>
  (cp >= 0x3400 && cp <= 0x4dbf) ||
  (cp >= 0x4e00 && cp <= 0x9fff) ||
  (cp >= 0xf900 && cp <= 0xfaff) ||
  (cp >= 0x20000 && cp <= 0x3ffff);

const text = (codePoints) => String.fromCodePoint(...codePoints);

async function subset(font, codePoints, features) {
  return subsetFont(font, text(codePoints), {
    targetFormat: 'woff2',
    keepFeatures: features,
    noLayoutClosure: true,
    noHinting: true,
  });
}

// ------------------------------------------------------------------------------------------------ build

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
mkdirSync(LICENSES, { recursive: true });

const faces = [];
let total = 0;
let precached = 0;
function emit(name, data, face, options = {}) {
  writeFileSync(join(OUT, `${name}.woff2`), data);
  total += data.length;
  if (!options.onDemand) precached += data.length;
  faces.push({ name, ...face });
  return data.length;
}

// --- Zen Kaku Gothic New: Latin only
for (const [weight, file] of [
  [400, 'Regular'],
  [500, 'Medium'],
  [700, 'Bold'],
]) {
  const font = await source(`zenkakugothicnew/ZenKakuGothicNew-${file}.ttf`);
  const has = coverage(font);
  const cps = LATIN.filter((cp) => has.has(cp));
  const size = emit(`zk-${weight}`, await subset(font, cps, ['kern', 'liga', 'ccmp', 'locl', 'mark', 'mkmk']), {
    family: 'Zen Kaku Gothic New',
    weight,
    range: unicodeRange(cps),
  });
  console.log(`zk-${weight}`.padEnd(12), String(cps.length).padStart(5), 'glyphs', String(size).padStart(8), 'B');
}

// --- Shippori Mincho SemiBold
const mincho = await source('shipporimincho/ShipporiMincho-SemiBold.ttf');
const has = coverage(mincho);
const minchoFace = (name, cps, range, options) => {
  const face = { family: 'Shippori Mincho', weight: 600, range: range ?? unicodeRange(cps) };
  return subset(
    mincho,
    cps,
    name === 'sm-latin' ? ['kern', 'liga', 'ccmp', 'locl', 'mark', 'mkmk'] : ['ccmp', 'locl'],
  ).then((data) => {
    const size = emit(name, data, face, options);
    if (!options?.quiet)
      console.log(name.padEnd(12), String(cps.length).padStart(5), 'glyphs', String(size).padStart(8), 'B');
    return size;
  });
};

const jlpt = JSON.parse(readFileSync(join(ROOT, 'src/data/jlpt-lists.json'), 'utf8'));
const jlptAll = new Set();
const missing = [];
const levels = [];
for (const level of ['N1', 'N2', 'N3', 'N4', 'N5']) {
  const cps = [...jlpt[level]].map((c) => c.codePointAt(0));
  for (const cp of cps) {
    jlptAll.add(cp);
    if (!has.has(cp)) missing.push(String.fromCodePoint(cp));
  }
  levels.push([level, cps.filter((cp) => has.has(cp))]);
}
if (missing.length) console.warn(`not in Shippori Mincho (platform font is used): ${missing.join(' ')}`);

// Every other kanji the app can show (kanji data, example words, dictionary headwords), in files of two
// blocks each. A file's unicode-range is the whole span it sits in; these rules come first in the CSS, so
// the JLPT faces below are tried before them and a JLPT kanji never causes one of these to be fetched.
const kanjiData = JSON.parse(readFileSync(join(ROOT, 'src/assets/data/kanji.json'), 'utf8'));
const dictData = JSON.parse(readFileSync(join(ROOT, 'src/assets/data/dict.json'), 'utf8'));
const wanted = new Set();
const want = (word) => {
  for (const c of word) {
    const cp = c.codePointAt(0);
    if (isIdeograph(cp)) wanted.add(cp);
  }
};
for (const row of kanjiData) {
  want(row[0]);
  for (const word of row[5]) want(word[0]);
}
for (const entry of dictData) for (const form of entry[0]) want(form);

const SPAN_BITS = 9;
const spans = new Map();
const noGlyph = [];
for (const cp of wanted) {
  if (jlptAll.has(cp)) continue;
  if (!has.has(cp)) {
    noGlyph.push(String.fromCodePoint(cp));
    continue;
  }
  const key = cp >> SPAN_BITS;
  if (!spans.has(key)) spans.set(key, []);
  spans.get(key).push(cp);
}
let extraGlyphs = 0;
let extraBytes = 0;
for (const [key, cps] of [...spans].sort((a, b) => a[0] - b[0])) {
  const from = key << SPAN_BITS;
  extraGlyphs += cps.length;
  extraBytes += await minchoFace(
    `sm-x-${(from >> 8).toString(16)}`,
    cps,
    `U+${hex(from)}-${hex(from + (1 << SPAN_BITS) - 1)}`,
    {
      onDemand: true,
      quiet: true,
    },
  );
}
console.log(
  `sm-x-* (${spans.size} files)`.padEnd(12),
  String(extraGlyphs).padStart(5),
  'glyphs',
  String(extraBytes).padStart(8),
  'B  on demand',
);
if (noGlyph.length)
  console.log(
    `shown with the platform font (no glyph in Shippori Mincho): ${noGlyph.length} ${noGlyph.slice(0, 60).join('')}`,
  );

await minchoFace(
  'sm-latin',
  LATIN.filter((cp) => has.has(cp)),
);
await minchoFace(
  'sm-kana',
  KANA.filter((cp) => has.has(cp)),
);
for (const [level, cps] of levels) await minchoFace(`sm-${level.toLowerCase()}`, cps);

// --- CSS
const css = [
  '/* Generated by tools/build-fonts.mjs. Do not edit: change the tool and run `npm run fonts`. */',
  ...faces.map(
    (f) =>
      `@font-face{font-family:"${f.family}";font-style:normal;font-weight:${f.weight};font-display:swap;` +
      `src:url("../assets/fonts/${f.name}.woff2") format("woff2");unicode-range:${f.range}}`,
  ),
  '',
].join('\n');
writeFileSync(CSS, css);

writeFileSync(join(LICENSES, 'OFL-ShipporiMincho.txt'), await source('shipporimincho/OFL.txt'));
writeFileSync(join(LICENSES, 'OFL-ZenKakuGothicNew.txt'), await source('zenkakugothicnew/OFL.txt'));

console.log(
  `${readdirSync(OUT).length} files, ${(total / 1024).toFixed(0)} KB in all, ${(precached / 1024).toFixed(0)} KB precached`,
);
console.log(`fonts.css ${(css.length / 1024).toFixed(1)} KB`);
