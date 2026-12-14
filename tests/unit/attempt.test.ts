import { describe, expect, test } from 'vitest';
import { Attempt, attemptText } from '../../src/domain/attempt';

const on = { autoHint: true, autoNext: true, repeatPerfect: false };

describe('writing one character', () => {
  test('a clean character finishes and moves on by itself', () => {
    const a = new Attempt(3);
    a.accept();
    a.accept();
    expect(a.done).toBe(false);
    a.accept();
    expect(a.done).toBe(true);
    expect(a.completion(on)).toEqual({ kind: 'done', mistakes: 0, auto: true });
    expect(a.isBad()).toBe(false);
  });

  test('auto-advance can be switched off', () => {
    const a = new Attempt(1);
    a.accept();
    expect(a.completion({ ...on, autoNext: false })).toEqual({ kind: 'done', mistakes: 0, auto: false });
  });

  test('a missed stroke counts once however often it is missed, and waits for Next', () => {
    const a = new Attempt(2);
    a.reject(on);
    a.reject(on);
    a.accept();
    a.accept();
    expect(a.completion(on)).toEqual({ kind: 'done', mistakes: 1, auto: false });
    expect(a.isBad()).toBe(true);
  });

  test('the hint plays on every third miss of the same stroke', () => {
    const a = new Attempt(2);
    expect([a.reject(on), a.reject(on), a.reject(on), a.reject(on), a.reject(on), a.reject(on)]).toEqual([
      false,
      false,
      true,
      false,
      false,
      true,
    ]);
    a.accept();
    expect([a.reject(on), a.reject(on), a.reject(on)]).toEqual([false, false, true]);
  });

  test('no hint when the setting is off', () => {
    const a = new Attempt(1);
    expect([1, 2, 3, 4].map(() => a.reject({ autoHint: false }))).toEqual([false, false, false, false]);
  });

  test('"mark correct" clears the mistake on the stroke and accepts it', () => {
    const a = new Attempt(2);
    expect(a.markCorrect()).toBe(false);
    a.reject(on);
    expect(a.markCorrect()).toBe(true);
    expect(a.idx).toBe(1);
    expect(a.imperfect).toBe(false);
    a.accept();
    expect(a.completion(on)).toEqual({ kind: 'done', mistakes: 0, auto: true });
    expect(a.markCorrect()).toBe(false);
  });

  test('undo first clears a mistake, then takes strokes back', () => {
    const a = new Attempt(3);
    expect(a.undo()).toBe('none');
    a.accept();
    a.reject(on);
    expect(a.undo()).toBe('cleared');
    expect(a.idx).toBe(1);
    expect(a.fails.size).toBe(0);
    expect(a.undo()).toBe('removed');
    expect(a.idx).toBe(0);
  });

  test('undo after the last stroke reopens the character', () => {
    const a = new Attempt(2);
    a.accept();
    a.accept();
    expect(a.undo()).toBe('removed');
    expect(a.done).toBe(false);
    expect(a.idx).toBe(1);
  });

  test('taking back a stroke also forgets the mistake that was made on it', () => {
    const a = new Attempt(2);
    a.reject(on);
    a.accept();
    expect(a.fails.has(0)).toBe(true);
    a.undo();
    expect(a.fails.size).toBe(0);
    // …but not that something went wrong: "repeat until perfect" still applies.
    expect(a.imperfect).toBe(true);
  });

  test('revealing the answer is a mistake that undo cannot clear', () => {
    const a = new Attempt(1);
    a.reveal();
    a.undo();
    a.accept();
    expect(a.completion(on)).toEqual({ kind: 'done', mistakes: 1, auto: false });
    expect(a.isBad()).toBe(true);
  });

  test('repeat until perfect: write it again, and it still counts as a mistake', () => {
    const repeat = { ...on, repeatPerfect: true };
    const a = new Attempt(1);
    a.reject(repeat);
    a.accept();
    expect(a.completion(repeat)).toEqual({ kind: 'retry' });
    a.restart();
    expect([a.idx, a.done, a.fails.size, a.imperfect]).toEqual([0, false, 0, false]);
    a.accept();
    // Clean this time, but Next is not automatic and the item comes back at the end.
    expect(a.completion(repeat)).toEqual({ kind: 'done', mistakes: 0, auto: false });
    expect(a.isBad()).toBe(true);
  });

  test('a kana word is bad if any of its characters was', () => {
    const a = new Attempt(1);
    a.accept();
    expect(a.isBad(true)).toBe(true);
    expect(a.isBad(false)).toBe(false);
  });

  test('nothing is accepted after the character is complete', () => {
    const a = new Attempt(1);
    a.accept();
    a.accept();
    expect(a.idx).toBe(1);
  });
});

describe('status line', () => {
  test('wording is the same as 1.8.3', () => {
    expect(attemptText.stroke(0, 4)).toBe('Stroke 1 of 4');
    expect(attemptText.hint(2)).toBe('Hint: this is stroke 3.');
    expect(attemptText.finished(0, true, false, false)).toBe('Correct.');
    expect(attemptText.finished(2, true, false, false)).toBe(
      'Finished with mistakes. This kanji will come back at the end.',
    );
    expect(attemptText.finished(0, true, true, true)).toBe(
      'Finished with mistakes. This one will come back at the end.',
    );
    expect(attemptText.finished(0, false, false, true)).toBe('Good. Next character.');
    expect(attemptText.finished(1, false, false, true)).toBe('1 stroke mistake. Tap Next for the next character.');
    expect(attemptText.finished(3, false, false, true)).toBe('3 stroke mistakes. Tap Next for the next character.');
  });

  test('a clean repeat is not called simply correct, because the item still comes back', () => {
    expect(attemptText.finished(0, true, false, false, true)).toBe(
      'Correct this time. This kanji will come back at the end.',
    );
    expect(attemptText.finished(0, true, false, true, true)).toBe(
      'Correct this time. This one will come back at the end.',
    );
    // Inside a word the last character says it all.
    expect(attemptText.finished(0, false, false, true, true)).toBe('Good. Next character.');
  });
});
