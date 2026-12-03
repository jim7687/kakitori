import { beforeAll, describe, expect, test } from 'vitest';
import {
  type DictResult,
  dictSearch,
  headword,
  isKanaWord,
  type PreparedDict,
  posText,
  prepareDict,
} from '../../src/domain/dict-search';
import { fixture, loadDictData } from './helpers/data';

const legacy = fixture<{
  size: number;
  queries: [string, DictResult][];
  heads: [number, string, boolean][];
  pos: [string, string][];
  badRanks: number;
}>('dict-search');

// Rōmaji with an "n" that can be read two ways now searches both readings, so these find more than 1.8.3
// did; "hone" and "honya" are also no longer misread.
const IMPROVED = new Set(['hone', 'honya', 'inu', 'one', 'no', 'niwa', "kon'nichiwa", 'konnichiwa', 'kon nichi wa']);

let dict: PreparedDict;
beforeAll(() => {
  dict = prepareDict(loadDictData());
});

describe('word search matches Kakitori 1.8.3', () => {
  test('the dictionary is the same size and every entry has a frequency rank', () => {
    expect(dict.entries).toHaveLength(legacy.size);
    expect(legacy.badRanks).toBe(0);
  });

  test.each(legacy.queries.filter(([q]) => !IMPROVED.has(q)))('%s', (query, old) => {
    const mine = dictSearch(dict, query);
    expect({ total: mine.total, list: mine.list.slice(0, 60) }).toEqual(old);
  });

  test.each(legacy.queries.filter(([q]) => IMPROVED.has(q)))('%s finds at least what 1.8.3 found', (query, old) => {
    const mine = dictSearch(dict, query);
    expect(mine.total).toBeGreaterThanOrEqual(old.total);
    const found = new Set(mine.list);
    for (const i of old.list.slice(0, 10)) expect(found.has(i), `entry ${i}`).toBe(true);
  });

  test('an empty search finds nothing', () => {
    expect(dictSearch(dict, '')).toEqual({ total: 0, list: [] });
    expect(dictSearch(dict, '   ')).toEqual({ total: 0, list: [] });
  });

  test('"honya" finds 本屋 and "hone" finds 骨', () => {
    const words = (q: string) =>
      dictSearch(dict, q)
        .list.slice(0, 20)
        .map((i) => headword(dict.entries[i]!));
    expect(words('honya')).toContain('本屋');
    expect(words('hone')).toContain('骨');
  });

  test('headwords and part-of-speech labels', () => {
    for (const [i, head, kana] of legacy.heads) {
      expect(headword(dict.entries[i]!)).toBe(head);
      expect(isKanaWord(dict.entries[i]!)).toBe(kana);
    }
    for (const [pos, text] of legacy.pos) expect(posText(pos)).toBe(text);
    expect(posText('constructor')).toBe('constructor');
  });
});
