import { beforeAll, describe, expect, test } from 'vitest';
import { dateKey, dayNumber, dayString, formatDuration } from '../../src/core/time';
import { extractKanji, kanji, kunReadings, kunSummary, onReadings, readingLine } from '../../src/data/kanji';
import { itemLabel } from '../../src/data/sets';
import { quizReading } from '../../src/domain/quiz';
import { splitReading } from '../../src/domain/readings';
import { fixture, loadKanjiData } from './helpers/data';

const legacy = fixture<{
  readings: [string, { on: string[]; kun: string[]; kunS: string; line: string; label?: string }][];
  fmt: [number, string][];
  extract: [string, { out: string[]; skip: number }][];
  quizReading: [string, string][];
  highlight: [string, string, (string | { hl: string })[]][];
  time: { dayNo: number; dkey0: string; dkeyMinus1: string; dkeyPlus40: string; today: string };
}>('display');

const T0 = new Date(Date.UTC(2026, 11, 3, 10, 0, 0));

beforeAll(loadKanjiData);

describe('text shown for kanji matches Kakitori 1.8.3', () => {
  test.each(legacy.readings)('readings of %s', (c, old) => {
    const k = kanji(c)!;
    expect(onReadings(k)).toEqual(old.on);
    expect(kunReadings(k)).toEqual(old.kun);
    expect(kunSummary(k)).toBe(old.kunS);
    expect(readingLine(k)).toBe(old.line);
    // 1.8.3 showed nothing for the few kanji without a recorded meaning.
    expect(itemLabel(c)).toBe(old.label ?? '');
  });

  test('quiz reading lines', () => {
    for (const [c, text] of legacy.quizReading) expect(quizReading(c)).toBe(text);
  });

  test('durations', () => {
    for (const [ms, text] of legacy.fmt) expect(formatDuration(ms)).toBe(text);
  });

  test('kanji are picked out of pasted text', () => {
    for (const [text, result] of legacy.extract) expect(extractKanji(text)).toEqual(result);
  });

  test.each(legacy.highlight)('the reading of %s inside %s', (c, reading, old) => {
    const parts = splitReading(reading, kanji(c)!);
    const expected = old.length === 1 ? null : [old[0], (old[1] as { hl: string }).hl, old[2]];
    expect(parts).toEqual(expected);
  });

  test('labels for kana and kana words', () => {
    expect(itemLabel('あ')).toBe('a');
    expect(itemLabel('ねこ')).toBe('cat');
    expect(itemLabel('?')).toBe('');
  });
});

describe('day arithmetic matches Kakitori 1.8.3 (recorded in UTC)', () => {
  test('the test run is in UTC', () => {
    expect(new Date().getTimezoneOffset()).toBe(0);
  });

  test('day number, date keys and the "today" key', () => {
    expect(dayNumber(T0)).toBe(legacy.time.dayNo);
    expect(dateKey(0, T0)).toBe(legacy.time.dkey0);
    expect(dateKey(-1, T0)).toBe(legacy.time.dkeyMinus1);
    expect(dateKey(40, T0)).toBe(legacy.time.dkeyPlus40);
    expect(dayString(T0)).toBe(legacy.time.today);
  });
});
