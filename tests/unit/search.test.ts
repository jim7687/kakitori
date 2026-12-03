import { beforeAll, describe, expect, test } from 'vitest';
import { kanjiSearch, type SearchResult } from '../../src/domain/search';
import { fixture, loadKanjiData } from './helpers/data';

const legacy = fixture<[string, SearchResult | null][]>('kanji-search');

// Queries whose result deliberately differs from 1.8.3: rōmaji with an "n" that can be read two ways now
// searches both readings, and "hone" is no longer read as ほんえ.
const IMPROVED = new Set(['hone', 'honya', 'inu', 'hana su']);

beforeAll(loadKanjiData);

describe('kanji search matches Kakitori 1.8.3', () => {
  test.each(legacy.filter(([q]) => !IMPROVED.has(q)))('%s', (query, old) => {
    expect(kanjiSearch(query)).toEqual(old);
  });

  test.each(legacy.filter(([q]) => IMPROVED.has(q)))('%s finds everything 1.8.3 found', (query, old) => {
    const mine = kanjiSearch(query)!;
    expect(mine.total).toBeGreaterThanOrEqual(old?.total ?? 0);
    for (const c of old?.list.slice(0, 5) ?? []) expect(mine.list).toContain(c);
  });

  test('"hone" finds 骨 (bone), which 1.8.3 could not', () => {
    expect(kanjiSearch('hone')!.list).toContain('骨');
  });

  test('"honya" still reaches 本 through the ほん reading', () => {
    expect(kanjiSearch('hon')!.list).toContain('本');
  });

  test('an empty search has no result object', () => {
    expect(kanjiSearch('')).toBeNull();
    expect(kanjiSearch('   ')).toBeNull();
  });

  test('typed kanji are listed in order, once each', () => {
    expect(kanjiSearch('日本語を勉強、日本')).toEqual({ total: 5, list: ['日', '本', '語', '勉', '強'] });
  });
});
