// Reads the dictionary the app ships (src/assets/data/dict/NN.bin), for the tools that check it or need to
// know what is in it. tools/build-dict.mjs writes the file and describes its layout.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { ROOT } from './root.mjs';

export const DICT_DIR = join(ROOT, 'src/assets/data/dict');

/**
 * @returns {{ header: { format: number, date: string, entries: number, words: number,
 *   sections: Record<string, number>, labels: Record<string, string> }, parts: string[], bytes: number,
 *   sections: Record<'index' | 'forms' | 'readings' | 'glosses' | 'details', string[]> }}
 *   the header, and every section as its lines (one per entry)
 */
export function readDict() {
  const parts = readdirSync(DICT_DIR)
    .filter((name) => name.endsWith('.bin'))
    .sort();
  const file = Buffer.concat(parts.map((name) => gunzipSync(readFileSync(join(DICT_DIR, name)))));
  const end = file.indexOf(10);
  const header = JSON.parse(file.subarray(0, end).toString('utf8'));
  let at = end + 1;
  const sections = {};
  for (const [name, bytes] of Object.entries(header.sections)) {
    if (file[at + bytes - 1] !== 10) throw new Error(`dictionary: the ${name} section does not end with a line end`);
    sections[name] = file
      .subarray(at, at + bytes - 1)
      .toString('utf8')
      .split('\n');
    at += bytes;
  }
  if (at !== file.length) throw new Error('dictionary: the file is not as long as its header says');
  return { header, parts, bytes: file.length, sections };
}
