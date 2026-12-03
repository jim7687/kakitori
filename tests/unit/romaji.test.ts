import { describe, expect, test } from 'vitest';
import { toKana, toKanaAll } from '../../src/domain/romaji';
import { fixture } from './helpers/data';

const legacy = fixture<[string, string][]>('romaji');

// Inputs where 2.0 deliberately differs from 1.8.3.
const FIXED: Record<string, string> = {
  // 1.8.3 had the words inu, ame, umi and hon in its syllable table, so "hone" became ほんえ.
  hone: 'ほね',
  // …which also made "honya" come out as ほんや by accident. It is now the second reading (see below).
  honya: 'ほにゃ',
  // An apostrophe after n used to be dropped, giving こにゃ.
  "kon'ya": 'こんや',
};

describe('rōmaji to kana', () => {
  test.each(legacy)('%s', (input, old) => {
    expect(toKana(input)).toBe(FIXED[input] ?? old);
  });

  test('n before a vowel or y gives both readings, longest syllable first', () => {
    expect(toKanaAll('honya')).toEqual(['ほにゃ', 'ほんや']);
    expect(toKanaAll('kinen')).toEqual(['きねん', 'きんえん']);
    expect(toKanaAll('hone')).toEqual(['ほね', 'ほんえ']);
    expect(toKanaAll('taberu')).toEqual(['たべる']);
  });

  test('an apostrophe settles the reading', () => {
    expect(toKanaAll("kin'en")).toEqual(['きんえん']);
    expect(toKanaAll("hon'ya")).toEqual(['ほんや']);
  });

  test('text that is not rōmaji gives nothing', () => {
    expect(toKanaAll('water')).toEqual([]);
    expect(toKanaAll('')).toEqual([]);
    expect(toKana('q')).toBe('');
  });

  test('the number of readings is capped', () => {
    expect(toKanaAll('nanananana').length).toBeLessThanOrEqual(4);
  });
});
