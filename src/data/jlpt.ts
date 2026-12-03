// Built-in JLPT groups. Their ids (jlpt-N5-1 …) are stored in users' progress, so the way a level is cut
// into groups is part of the storage schema. Do not change the arithmetic.
import type { Level, StudySet } from '../core/types';
import lists from './jlpt-lists.json';

export const LEVELS: readonly { level: Level; jp: string; en: string }[] = [
  { level: 'N5', jp: '初級', en: 'Beginner' },
  { level: 'N4', jp: '初中級', en: 'Elementary' },
  { level: 'N3', jp: '中級', en: 'Intermediate' },
  { level: 'N2', jp: '中上級', en: 'Upper-intermediate' },
  { level: 'N1', jp: '上級', en: 'Advanced' },
];

/** Groups of about 15 kanji per level, most common first. */
export const JLPT: Record<Level, StudySet[]> = { N5: [], N4: [], N3: [], N2: [], N1: [] };
/** JLPT groups by id. */
export const JLPT_SETS = new Map<string, StudySet>();
/** The level of each JLPT kanji. */
export const LEVEL_OF = new Map<string, Level>();

for (const { level } of LEVELS) {
  const all = [...(lists as Record<Level, string>)[level]];
  const groups = Math.ceil(all.length / 15);
  const base = Math.floor(all.length / groups);
  const extra = all.length % groups;
  let offset = 0;
  for (let i = 0; i < groups; i++) {
    const size = base + (i < extra ? 1 : 0);
    const set: StudySet = {
      id: `jlpt-${level}-${i + 1}`,
      name: `${level} · ${String(i + 1).padStart(2, '0')}`,
      kanji: all.slice(offset, offset + size),
      jlpt: level,
      g: i,
      ro: true,
    };
    offset += size;
    JLPT[level].push(set);
    JLPT_SETS.set(set.id, set);
    for (const c of set.kanji) LEVEL_OF.set(c, level);
  }
}

export const isLevel = (x: string): x is Level => LEVELS.some((l) => l.level === x);
