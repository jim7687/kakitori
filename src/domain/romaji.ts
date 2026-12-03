// Rōmaji typed into the search boxes, converted to hiragana (Hepburn spellings as taught in the app).
import { KANA } from '../data/kana';

const TABLE = new Map<string, string>();
for (const [kana, info] of KANA) {
  // Single hiragana and combinations only. 1.x also let whole words in (inu, ame, umi, hon), which turned
  // "hone" into ほんえ.
  if (!info.w && /^[\u3041-\u3096]+$/.test(kana)) TABLE.set(info.r, kana);
}
TABLE.set('zu', 'ず').set('ji', 'じ').set('du', 'づ').set('di', 'ぢ');

/**
 * Every reasonable hiragana reading of a rōmaji string, most likely first; [] when it is not rōmaji.
 *
 * An "n" before a vowel or "y" is ambiguous: "honya" is ほにゃ or ほんや, "kinen" is きねん or きんえん.
 * The longest-syllable reading comes first and the syllabic-ん readings follow. An apostrophe settles it:
 * "hon'ya" is only ほんや. Other non-letters are ignored.
 */
export function toKanaAll(input: string, limit = 4): string[] {
  const q = input.toLowerCase().replace(/[^a-z']/g, '');
  const out: string[] = [];
  const walk = (i: number, text: string): void => {
    if (out.length >= limit) return;
    if (i >= q.length) {
      if (text && !out.includes(text)) out.push(text);
      return;
    }
    const c = q[i]!;
    if (c === "'") {
      walk(i + 1, text);
    } else if (c === 'n' && q[i + 1] === "'") {
      walk(i + 2, `${text}ん`);
    } else if (c === q[i + 1] && !'aiueon'.includes(c)) {
      // A doubled consonant is a small っ; "nn" is ん followed by an n-row kana.
      walk(i + 1, `${text}っ`);
    } else {
      for (const length of [3, 2, 1]) {
        const kana = TABLE.get(q.slice(i, i + length));
        if (kana) {
          walk(i + length, text + kana);
          if (c === 'n' && length > 1) walk(i + 1, `${text}ん`);
          return;
        }
      }
    }
  };
  walk(0, '');
  return out;
}

/** The most likely hiragana for a rōmaji string, or '' when it is not rōmaji. */
export const toKana = (input: string): string => toKanaAll(input, 1)[0] ?? '';
