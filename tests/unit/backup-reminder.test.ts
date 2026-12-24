import { expect, test } from 'vitest';
import { backupDue, type CopyFacts, sessionsDone } from '../../src/domain/backup-reminder';

const DAY = 86_400_000;
const now = 1_000 * DAY;
const due = (facts: Partial<CopyFacts>): boolean =>
  backupDue({ now, sessions: 10, backup: null, synced: null, later: 0, ...facts });

test('sessions of writing and quizzes count together', () => {
  const stats = { a: { sessions: 3 }, 'a|quiz': { sessions: 2 } };
  expect(sessionsDone(stats as never)).toBe(5);
  expect(sessionsDone({})).toBe(0);
});

test('without any copy, the reminder waits for practice worth keeping', () => {
  expect(due({ sessions: 9 })).toBe(false);
  expect(due({ sessions: 10 })).toBe(true);
});

test('after a backup it takes both time and new practice', () => {
  const backup = { at: now - 14 * DAY, sessions: 40 };
  expect(due({ backup, sessions: 50 })).toBe(true);
  expect(due({ backup, sessions: 49 })).toBe(false);
  expect(due({ backup: { ...backup, at: now - 13 * DAY }, sessions: 90 })).toBe(false);
});

test('a recent sync is a copy; one long ago is not', () => {
  expect(due({ synced: now - DAY })).toBe(false);
  expect(due({ synced: now - 14 * DAY })).toBe(true);
});

test('"Not now" holds until its time is up', () => {
  expect(due({ later: now + 1 })).toBe(false);
  expect(due({ later: now })).toBe(true);
});
