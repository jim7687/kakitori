// One-time extraction of the data that v1.8.3 carried inline in index.html.
// Output is committed, so this only needs to run again if the legacy data changes.
//
//   node tools/extract-legacy.mjs
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { legacyFile, legacyScript, ROOT } from './legacy-source.mjs';

const html = legacyFile('index.html');
const dataDir = join(ROOT, 'src/assets/data');
const strokesDir = join(dataDir, 'strokes');
rmSync(strokesDir, { recursive: true, force: true });
mkdirSync(strokesDir, { recursive: true });

const write = (path, text) => {
  writeFileSync(path, text);
  return Buffer.byteLength(text);
};

// --- kanji: {"一":[null,[meanings],[on],[kun],strokes,[[word,reading,gloss]…]]} -> ordered rows without the null.
// Key order is kept: search ties are broken by it.
const kd = JSON.parse(legacyScript(html, 'kd'));
const kanji = Object.entries(kd).map(([c, d]) => {
  if (d[0] !== null) throw new Error(`unexpected first field for ${c}`);
  return [c, d[1], d[2], d[3], d[4], d[5] ?? []];
});
const kanjiBytes = write(join(dataDir, 'kanji.json'), JSON.stringify(kanji));

// --- JLPT lists: {"N5":"日一国…"}; small and needed at boot, so it is bundled with the code.
const jl = JSON.parse(legacyScript(html, 'jl'));
write(join(ROOT, 'src/data/jlpt-lists.json'), `${JSON.stringify(jl, null, 1)}\n`);

// --- strokes: {"一":["M11,54.2…"]} -> one file per block of 256 code points.
const sk = JSON.parse(legacyScript(html, 'sk'));
const blocks = new Map();
for (const [c, paths] of Object.entries(sk)) {
  const block = c.codePointAt(0) >> 8;
  if (!blocks.has(block)) blocks.set(block, {});
  blocks.get(block)[c] = paths;
}
let strokeBytes = 0;
for (const [block, chars] of blocks) {
  strokeBytes += write(join(strokesDir, `${block.toString(16)}.json`), JSON.stringify(chars));
}

// --- dictionary: base64url(deflate-raw(JSON)); entry order is kept, results are identified by index.
const b64 = legacyScript(html, 'dict-data').trim().replace(/-/g, '+').replace(/_/g, '/');
const dictText = inflateRawSync(Buffer.from(b64, 'base64')).toString('utf8');
const dict = JSON.parse(dictText);
const dictBytes = write(join(dataDir, 'dict.json'), dictText);

// --- images that were data URIs
const dataUri = (re, what) => {
  const m = html.match(re);
  if (!m) throw new Error(`${what} not found`);
  return Buffer.from(m[1], 'base64');
};
writeFileSync(
  join(ROOT, 'public/favicon.png'),
  dataUri(/<link rel="icon"[^>]*href="data:image\/png;base64,([^"]+)"/, 'favicon'),
);
writeFileSync(
  join(ROOT, 'public/apple-touch-icon.png'),
  dataUri(/<link rel="apple-touch-icon"[^>]*href="data:image\/png;base64,([^"]+)"/, 'apple-touch-icon'),
);
mkdirSync(join(ROOT, 'src/assets/img'), { recursive: true });
writeFileSync(
  join(ROOT, 'src/assets/img/mark.png'),
  dataUri(/\.logo:before\{[^}]*url\(data:image\/png;base64,([^)]+)\)/, 'logo mark'),
);

const paths = Object.values(sk).reduce((n, p) => n + p.length, 0);
console.log(
  [
    `kanji      ${kanji.length} entries, ${kanjiBytes} bytes`,
    `jlpt       ${Object.entries(jl)
      .map(([l, s]) => `${l} ${[...s].length}`)
      .join(', ')}`,
    `strokes    ${Object.keys(sk).length} characters, ${paths} paths, ${blocks.size} files, ${strokeBytes} bytes`,
    `dictionary ${dict.length} entries, ${dictBytes} bytes`,
  ].join('\n'),
);
