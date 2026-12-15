import { beforeAll, describe, expect, test } from 'vitest';
import { NOTE_MAX, repairState } from '../../src/core/store';
import { applyBackup, pack, parseFile, snapshotText } from '../../src/domain/backup';
import { mergeSync, syncData } from '../../src/domain/sync';
import { loadKanjiData } from './helpers/data';

beforeAll(loadKanjiData);

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('notes on kanji', () => {
  test('stored as trimmed text on one character, at most NOTE_MAX long; anything else is dropped', () => {
    const s = repairState({
      notes: { 休: '  a person by a tree ', 日: '', 日本: 'two', 本: 7, 木: 'x'.repeat(NOTE_MAX + 9) },
    });
    expect(Object.keys(s.notes ?? {})).toEqual(['休', '木']);
    expect(s.notes?.休).toBe('a person by a tree');
    expect(s.notes?.木).toHaveLength(NOTE_MAX);
    expect(repairState({ notes: { 日: ' ' } }).notes).toBeUndefined();
    expect('notes' in repairState({})).toBe(false);
  });

  test('sync merges them kanji by kanji: notes from both devices stay, a deleted one goes', () => {
    const base = syncData(repairState({ notes: { 休: 'rest', 日: 'sun' } }));
    const local = clone(base);
    local.notes = { 休: 'a person resting by a tree', 日: 'sun', 木: 'tree' };
    const remote = clone(base);
    remote.notes = { 休: 'rest', 本: 'book' };
    expect(mergeSync(base, local, remote).notes).toEqual({ 休: 'a person resting by a tree', 木: 'tree', 本: 'book' });
  });

  test('a backup file carries them and adds them on import; the packed code leaves them out', () => {
    const from = repairState({ notes: { 休: 'rest' } });
    const file = parseFile(snapshotText(from));
    expect(file.notes).toEqual({ 休: 'rest' });
    const into = repairState({ notes: { 日: 'sun' } });
    applyBackup(into, file, () => true);
    expect(into.notes).toEqual({ 日: 'sun', 休: 'rest' });
    expect(JSON.stringify(pack(from, false))).not.toContain('rest');
  });
});
