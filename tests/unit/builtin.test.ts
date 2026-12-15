import { describe, expect, test } from 'vitest';
import type { Level, Script, StudySet } from '../../src/core/types';
import { JLPT, JLPT_SETS, LEVEL_OF, LEVELS } from '../../src/data/jlpt';
import { KANA, KANA_LIST, KANA_SECTIONS, KANA_SETS } from '../../src/data/kana';
import { nextGroup, nextLabel } from '../../src/data/sets';
import { fixture } from './helpers/data';

interface Plain {
  id: string;
  name: string;
  kanji: string[];
  g: number;
}
const legacy = fixture<{
  jlpt: Record<Level, Plain[]>;
  kana: Record<Script, Plain[]>;
  sections: Record<Script, { title: string; jp: string; ids: string[] }[]>;
  info: Record<string, { r: string; m?: string; w?: 1 }>;
  levelCount: number;
}>('builtin');

const plain = (s: StudySet): Plain => ({ id: s.id, name: s.name, kanji: s.kanji, g: s.g! });

// The ids of built-in groups are stored in users' progress (jdone, kdone, stats, session, last).
describe('built-in groups match Kakitori 1.8.3', () => {
  test('JLPT groups: same ids, names and kanji', () => {
    for (const { level } of LEVELS) expect(JLPT[level].map(plain)).toEqual(legacy.jlpt[level]);
    expect(JLPT_SETS.size).toBe(151);
    expect(LEVELS.map((l) => JLPT[l.level].length)).toEqual([6, 12, 25, 25, 83]);
    expect(LEVEL_OF.size).toBe(legacy.levelCount);
  });

  test('kana groups: same ids, names and items', () => {
    expect(KANA_LIST.h.map(plain)).toEqual(legacy.kana.h);
    expect(KANA_LIST.k.map(plain)).toEqual(legacy.kana.k);
    expect([KANA_LIST.h.length, KANA_LIST.k.length]).toEqual([19, 18]);
    expect(KANA_SETS.size).toBe(37);
  });

  test('kana sections', () => {
    for (const script of ['h', 'k'] as const) {
      expect(KANA_SECTIONS[script].map((s) => ({ title: s.title, jp: s.jp, ids: s.sets.map((x) => x.id) }))).toEqual(
        legacy.sections[script],
      );
    }
  });

  test('kana table: rōmaji, meanings and word flags', () => {
    expect(Object.fromEntries(KANA)).toEqual(legacy.info);
    expect([...KANA.keys()]).toEqual(Object.keys(legacy.info));
  });

  test('every built-in group is read-only and knows its place', () => {
    for (const set of [...JLPT_SETS.values(), ...KANA_SETS.values()]) {
      expect(set.ro).toBe(true);
      expect(set.kanji.length).toBeGreaterThan(0);
    }
  });
});

describe('the next group', () => {
  test('goes through a level, then on to the first group of the next level; N1 ends', () => {
    const n5 = JLPT.N5;
    expect(nextGroup(n5[0])?.id).toBe(n5[1]?.id);
    const last = n5.at(-1);
    expect(nextGroup(last)?.id).toBe(JLPT.N4[0]?.id);
    expect(nextLabel(last as StudySet, JLPT.N4[0] as StudySet)).toMatch(/^On to JLPT N4/);
    expect(nextGroup(JLPT.N1.at(-1))).toBeUndefined();
  });

  test('after the last hiragana group comes the first katakana group; katakana ends', () => {
    const last = KANA_LIST.h.at(-1);
    expect(nextGroup(last)?.id).toBe(KANA_LIST.k[0]?.id);
    expect(nextLabel(last as StudySet, KANA_LIST.k[0] as StudySet)).toMatch(/^On to katakana/);
    expect(nextGroup(KANA_LIST.k.at(-1))).toBeUndefined();
  });
});
