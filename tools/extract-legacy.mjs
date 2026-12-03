// One-time extraction of the data that v1.8.3 carried inline in index.html.
// Output is committed, so this only needs to run again if the legacy data changes.
//
// The kanji, the JLPT lists and the strokes are still the data of the app. The dictionary of 1.8.3 is kept
// for the tests only (the app ships the whole of JMdict, tools/build-dict.mjs), and the pictures of 1.8.3
// were replaced by a drawing (tools/build-icons.mjs).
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
const dictBytes = write(join(ROOT, 'tests/fixtures/legacy/dict.json'), dictText);

const paths = Object.values(sk).reduce((n, p) => n + p.length, 0);
console.log(
  [
    `kanji      ${kanji.length} entries, ${kanjiBytes} bytes`,
    `jlpt       ${Object.entries(jl)
      .map(([l, s]) => `${l} ${[...s].length}`)
      .join(', ')}`,
    `strokes    ${Object.keys(sk).length} characters, ${paths} paths, ${blocks.size} files, ${strokeBytes} bytes`,
    `dictionary ${dict.length} entries, ${dictBytes} bytes (for the tests)`,
  ].join('\n'),
);
