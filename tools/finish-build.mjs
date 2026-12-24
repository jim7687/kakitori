// After `vite build`, the last two steps of a build (run by `npm run build`):
//
// 1. Writes the size of every precached file into the service worker, which uses them to tell the pages how
//    far a download is (src/sw.ts).
// 2. Checks that the service worker precaches the whole app, so that it really works offline, and prints
//    what a first visit downloads.
//
//   node tools/finish-build.mjs [folder of the build, default dist]
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from './root.mjs';

const dist = resolve(process.argv[2] ?? join(ROOT, 'dist'));

/** Files that are in dist on purpose without being precached. Keep in step with vite.config.ts. */
const NOT_PRECACHED = [/^sw\.js$/, /(^|\/)sm-x-[^/]+\.woff2$/, /^splash\//];

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [relative(dist, path).split(sep).join('/')];
  });
}

const problems = [];
let worker = '';
try {
  worker = readFileSync(join(dist, 'sw.js'), 'utf8');
} catch {
  problems.push('dist/sw.js is missing');
}

const precached = new Set([...worker.matchAll(/["']?url["']?\s*:\s*["']([^"']+)["']/g)].map((m) => m[1]));
const files = walk(dist);

// --- 1. the sizes
const SIZES_TOKEN = /(["'`])__KK_PRECACHE_SIZES__\1/;
if (SIZES_TOKEN.test(worker)) {
  const sizes = {};
  for (const url of precached) if (files.includes(url)) sizes[url] = statSync(join(dist, url)).size;
  worker = worker.replace(SIZES_TOKEN, () => JSON.stringify(JSON.stringify(sizes)));
  writeFileSync(join(dist, 'sw.js'), worker);
} else if (worker && !worker.includes('index.html\\":')) {
  // (Run a second time on the same build, the sizes are already there.)
  problems.push('sw.js has no place for the file sizes (__KK_PRECACHE_SIZES__)');
}

// --- 2. the checks
const expected = files.filter((file) => !NOT_PRECACHED.some((pattern) => pattern.test(file)));

for (const file of expected) if (!precached.has(file)) problems.push(`not precached: ${file}`);
for (const url of precached) if (!files.includes(url)) problems.push(`precached but not in dist: ${url}`);
if (!precached.has('index.html')) problems.push('index.html is not in the precache');
if (worker.includes('__BUILD_ID__')) problems.push('the build id was not written into sw.js');
// The worker stores index.html only if the page names the worker's own build.
let page = '';
try {
  page = readFileSync(join(dist, 'index.html'), 'utf8');
} catch {
  problems.push('dist/index.html is missing');
}
const build = /<html[^>]*\sdata-build="([^"%]+)"/.exec(page)?.[1];
if (!build) problems.push('index.html does not name its build in <html data-build>');
else if (!worker.includes(JSON.stringify(build)))
  problems.push(`sw.js was not built as ${build}, the build of index.html`);
if (worker.includes('__WB_MANIFEST')) problems.push('the precache manifest was not injected into sw.js');

const size = (list) => {
  let raw = 0;
  let gzip = 0;
  for (const file of list) {
    const bytes = readFileSync(join(dist, file));
    raw += bytes.length;
    // Fonts, images and the dictionary are compressed already; the server sends them as they are.
    gzip += /\.(woff2|png|bin)$/.test(file) ? bytes.length : gzipSync(bytes, { level: 9 }).length;
  }
  return { raw, gzip };
};
const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

const shell = files.filter((f) => f === 'index.html' || /^assets\/index-[^/]+\.(js|css)$/.test(f));
const all = size(expected);
const first = size(shell);
console.log(`precache: ${expected.length} files, ${mb(all.raw)} (${mb(all.gzip)} gzipped)`);
console.log(`shell (index.html + entry script + styles): ${kb(first.raw)} (${kb(first.gzip)} gzipped)`);
console.log(`index.html: ${kb(statSync(join(dist, 'index.html')).size)}`);

if (problems.length) {
  console.error(`\nprecache check failed:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('precache check passed');
