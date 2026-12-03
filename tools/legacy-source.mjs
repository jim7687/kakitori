// Reads Kakitori 1.8.3, the single-file app that 2.x was ported from. It is no longer in the tree; it is
// read from the commit that released it, so these tools need a clone with history (not a shallow one).
import { execFileSync } from 'node:child_process';
import { ROOT } from './root.mjs';

export { ROOT };
export const LEGACY_COMMIT = 'b0f251beaa291af43529807ec0b60f37515aa4cb';

/** @param {'index.html' | 'sw.js' | 'manifest.webmanifest'} name */
export function legacyFile(name) {
  return execFileSync('git', ['show', `${LEGACY_COMMIT}:${name}`], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Text content of `<script id="…">` in the legacy page. */
export function legacyScript(html, id) {
  const open = html.indexOf(`id="${id}"`);
  if (open < 0) throw new Error(`legacy script #${id} not found`);
  const start = html.indexOf('>', open) + 1;
  const end = html.indexOf('</script>', start);
  return html.slice(start, end);
}

/** The app's own script: the last `<script>` without attributes. */
export function legacyAppScript(html) {
  const start = html.lastIndexOf('<script>') + '<script>'.length;
  return html.slice(start, html.indexOf('</script>', start));
}
