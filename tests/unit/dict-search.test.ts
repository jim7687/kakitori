import { gzipSync } from 'node:zlib';
import { beforeAll, describe, expect, test } from 'vitest';
import info from '../../src/data/dict-info.json';
import { toHiragana } from '../../src/data/kana';
import {
  type Dict,
  dictWord,
  headword,
  indexOfId,
  indexOfLink,
  isKanaWord,
  labelText,
  openDict,
  unpackPart,
} from '../../src/domain/dict-data';
import { dictSearch, wordsWith } from '../../src/domain/dict-search';
import { toKanaAll } from '../../src/domain/romaji';
import {
  type DictRow,
  fixture,
  formsOf,
  legacyRow,
  loadDictFile,
  loadDictParts,
  loadLegacyWords,
  packDict,
  unpackDict,
} from './helpers/data';

const legacy = fixture<{
  size: number;
  queries: [string, { total: number; list: number[] }][];
  heads: [number, string, boolean][];
  pos: [string, string][];
  badRanks: number;
}>('dict-search');

/** The labels 1.8.3 had for its parts of speech. */
const LEGACY_LABELS = {
  n: 'noun',
  'n-no': 'noun (+の)',
  vs: 'suru verb',
  v1: 'ichidan verb',
  v5: 'godan verb',
  vt: 'transitive',
  vi: 'intransitive',
  'adj-i': 'i-adjective',
  'adj-na': 'na-adjective',
  'adj-no': 'no-adjective',
  'adj-f': 'prenominal',
  adv: 'adverb',
  prt: 'particle',
  conj: 'conjunction',
  int: 'interjection',
  exp: 'expression',
  pn: 'pronoun',
  ctr: 'counter',
  pref: 'prefix',
  suf: 'suffix',
  aux: 'auxiliary',
  num: 'numeral',
  'n-adv': 'adverbial noun',
  'n-t': 'temporal noun',
  cop: 'copula',
};

// Rōmaji with an "n" that can be read two ways now searches both readings, so these find more than 1.8.3
// did; "hone" and "honya" are also no longer misread.
const IMPROVED = new Set(['hone', 'honya', 'inu', 'one', 'no', 'niwa', "kon'nichiwa", 'konnichiwa', 'kon nichi wa']);

const found = (dict: Dict, query: string, most = 60): { total: number; list: number[] } => {
  const result = dictSearch(dict, query);
  return { total: result.total, list: Array.from(result.list.subarray(0, most)) };
};
const heads = (dict: Dict, query: string, most = 20): string[] =>
  found(dict, query, most).list.map((i) => headword(dictWord(dict, i)!));

describe('on the dictionary of Kakitori 1.8.3, word search gives the answers of 1.8.3', () => {
  let dict: Dict;
  beforeAll(() => {
    dict = openDict(packDict(loadLegacyWords().map(legacyRow), LEGACY_LABELS));
  });

  test('the dictionary is the same size and every entry has a frequency rank', () => {
    expect(dict.count).toBe(legacy.size);
    expect(dict.words).toBe(legacy.size);
    expect(legacy.badRanks).toBe(0);
  });

  test.each(legacy.queries.filter(([q]) => !IMPROVED.has(q)))('%s', (query, old) => {
    expect(found(dict, query)).toEqual(old);
  });

  test.each(legacy.queries.filter(([q]) => IMPROVED.has(q)))('%s finds at least what 1.8.3 found', (query, old) => {
    const mine = dictSearch(dict, query);
    expect(mine.total).toBeGreaterThanOrEqual(old.total);
    const all = new Set(mine.list);
    for (const i of old.list.slice(0, 10)) expect(all.has(i), `entry ${i}`).toBe(true);
  });

  test('an empty search finds nothing', () => {
    expect(found(dict, '')).toEqual({ total: 0, list: [] });
    expect(found(dict, '   ')).toEqual({ total: 0, list: [] });
  });

  test('"honya" finds 本屋 and "hone" finds 骨', () => {
    expect(heads(dict, 'honya')).toContain('本屋');
    expect(heads(dict, 'hone')).toContain('骨');
  });

  test('headwords and part-of-speech labels', () => {
    for (const [i, head, kana] of legacy.heads) {
      const word = dictWord(dict, i)!;
      expect(headword(word)).toBe(head);
      expect(isKanaWord(word)).toBe(kana);
    }
    for (const [pos, text] of legacy.pos) expect(labelText(LEGACY_LABELS, pos)).toBe(text);
    expect(labelText(LEGACY_LABELS, 'constructor')).toBe('constructor');
  });
});

// --- the rules, on a dictionary small enough to read

const row = (id: number, forms: string, readings: string, glosses: string, more: Partial<DictRow> = {}): DictRow => ({
  id,
  rank: 50,
  common: false,
  kana: false,
  forms,
  readings,
  glosses,
  details: glosses
    .split('\t')
    .map(() => 'n')
    .join('\t'),
  ...more,
});

describe('the rules of word search', () => {
  const rows = [
    row(1000010, '食べる\t喰べる\x04', 'たべる', 'to eat\tto live on (e.g. a salary); to live off', {
      details: 'v1;vt\tv1;vt',
    }),
    row(1000020, '食べ物', 'たべもの', 'food'),
    row(1000030, '', 'コーヒー\tコーヒ\x04', 'coffee', { details: 'n\x1fuk\x1ffrom Dutch “koffie”' }),
    row(0, '', '', ''),
    row(1000050, '行く\t往く\x01', 'いく\tゆく\tイク\x04', 'to go; to move (towards)\tto proceed', {
      details: 'v5;vi\x1f\x1f\x1f来る\tv5;vi\x1fuk;col\x1fonly for ゆく\x1f\x1f止まる;来る',
      rank: 16,
      common: true,
    }),
    row(1000060, '今日は', 'こんにちは', 'hello; good day', { kana: true, common: true, rank: 29 }),
    row(1000070, '魚', 'さかな\tうお', 'fish\tfishing; angling'),
    row(1000080, '金魚', 'きんぎょ', 'goldfish (Carassius auratus)'),
    row(1000090, '凝と\x04', 'じっと\tじーっと', 'motionlessly; fixedly'),
    row(1000100, '走る', 'はしる', 'to run\tto run (of a vehicle); to drive'),
    row(1000040, '逃げる', 'にげる', 'to run away; to escape'),
  ];
  const dict = openDict(packDict(rows, { v1: 'ichidan verb', vt: 'transitive', v5: 'godan verb', vi: 'intransitive' }));
  const ids = (query: string): number[] => found(dict, query).list.map((i) => dict.ids[i]!);

  test('a written form: the whole of it, its start, a part of it', () => {
    expect(ids('食べる')).toEqual([1000010]);
    // Both start with it and are as long: the order of the dictionary decides.
    expect(ids('食べ')).toEqual([1000010, 1000020]);
    expect(ids('魚')).toEqual([1000070, 1000080]);
  });

  test('a form that is listed only for searching is found and not shown', () => {
    expect(ids('喰べる')).toEqual([1000010]);
    expect(ids('こーひ')).toEqual([1000030]);
    const word = dictWord(dict, 0)!;
    expect(word.forms).toEqual([{ text: '食べる', mark: '' }]);
    expect(dictWord(dict, 2)!.readings).toEqual([{ text: 'コーヒー', mark: '' }]);
    // A word whose kanji are only there for searching is a word in kana.
    const still = dictWord(dict, 8)!;
    expect(still.forms).toEqual([]);
    expect(headword(still)).toBe('じっと');
    expect(isKanaWord(still)).toBe(true);
  });

  test('the mark of a form does not get in the way of matching all of it', () => {
    // 往く is followed by its mark in the file; it is still the whole form.
    expect(dictSearch(dict, '往く').total).toBe(1);
    expect(dict.score[4]).toBe(1000);
    expect(dictWord(dict, 4)!.forms).toEqual([
      { text: '行く', mark: '' },
      { text: '往く', mark: 'rare' },
    ]);
  });

  test('kana in either script, and rōmaji', () => {
    expect(ids('コーヒー')).toEqual([1000030]);
    expect(ids('こーひー')).toEqual([1000030]);
    expect(ids('タベル')).toEqual([1000010]);
    expect(ids('taberu')).toEqual([1000010]);
    expect(ids('tabe')).toEqual([1000010, 1000020]);
    // Rōmaji matches a reading from its start only.
    expect(ids('beru')).toEqual([]);
    expect(ids('konnichiwa')).toEqual([1000060]);
  });

  test('English: a whole gloss beats a whole word, which beats a part of one', () => {
    // "fish" is the first sense of 魚; "goldfish" only contains it.
    expect(ids('fish')).toEqual([1000070, 1000080]);
    dictSearch(dict, 'fish');
    expect([dict.score[6], dict.score[7]]).toEqual([900, 250]);
    // "to eat" without "to", and "to live on (…)" without what is in brackets.
    dictSearch(dict, 'eat');
    expect(dict.score[0]).toBe(900);
    dictSearch(dict, 'live on');
    expect(dict.score[0]).toBe(800);
    dictSearch(dict, 'live');
    expect(dict.score[0]).toBe(500);
    dictSearch(dict, 'salary');
    expect(dict.score[0]).toBe(500);
    dictSearch(dict, 'sal');
    expect(dict.score[0]).toBe(250);
    // The query with its "to" is the gloss itself.
    dictSearch(dict, 'to eat');
    expect(dict.score[0]).toBe(900);
    dictSearch(dict, 'TO  Eat');
    expect(dict.score[0]).toBe(900);
  });

  test('every word of the query has to be there, in any order and in any sense', () => {
    expect(ids('run away')).toEqual([1000040]);
    expect(ids('away run')).toEqual([1000040]);
    expect(ids('vehicle run')).toEqual([1000100]);
    expect(ids('run vehicle escape')).toEqual([]);
    // A word that ends a gloss does not carry the ";" that follows it in the file.
    expect(ids('hello;')).toEqual([]);
    expect(ids('hello; good')).toEqual([]);
  });

  test('the more common word comes first, then the shorter one', () => {
    const tie = openDict(
      packDict([
        row(1000010, '長い長い', 'ながいながい', 'long', { rank: 30 }),
        row(1000020, '長', 'なが', 'long', { rank: 30 }),
        row(1000030, '永い', 'ながい', 'long', { rank: 20 }),
        row(1000040, '長々', 'ながなが', 'long', { rank: 30 }),
      ]),
    );
    expect(found(tie, 'long').list).toEqual([2, 1, 3, 0]);
  });

  test('a query with a control character in it finds nothing instead of matching the separators', () => {
    expect(ids('\x04')).toEqual([]);
    expect(ids('食べる\x04')).toEqual([]);
    expect(ids('eat\x1f')).toEqual([]);
    expect(found(dict, '\t')).toEqual({ total: 0, list: [] });
  });

  test('a word is put together with everything the dictionary says about it', () => {
    const go = dictWord(dict, 4)!;
    expect(go).toMatchObject({ id: 1000050, index: 4, common: true, kana: false });
    expect(go.readings.map((r) => r.text)).toEqual(['いく', 'ゆく']);
    expect(go.senses).toEqual([
      {
        pos: 'godan verb, intransitive',
        tags: '',
        gloss: 'to go; to move (towards)',
        note: '',
        see: ['来る'],
        antonyms: [],
      },
      {
        pos: 'godan verb, intransitive',
        tags: 'uk, col',
        gloss: 'to proceed',
        note: 'only for ゆく',
        see: [],
        antonyms: ['止まる', '来る'],
      },
    ]);
    expect(headword(dictWord(dict, 5)!)).toBe('こんにちは');
  });

  test('a place whose entry is gone holds no word and is never found', () => {
    expect(dictWord(dict, 3)).toBeNull();
    expect(dictWord(dict, -1)).toBeNull();
    expect(dictWord(dict, rows.length)).toBeNull();
    expect(dict.words).toBe(rows.length - 1);
    for (const query of ['a', 'い', 'e']) expect(found(dict, query).list).not.toContain(3);
  });

  test('a link carries the id of the word; a link of Kakitori 2.0 carried its place', () => {
    expect(indexOfId(dict, 1000040)).toBe(10);
    expect(indexOfId(dict, 1000050)).toBe(4);
    expect(indexOfId(dict, 1000055)).toBe(-1);
    expect(indexOfId(dict, 0)).toBe(-1);
    expect(indexOfLink(dict, 1000100)).toBe(9);
    expect(indexOfLink(dict, 4)).toBe(4);
  });

  test('words for a kanji: common ones whose headword is written with it', () => {
    const more = openDict(
      packDict([
        row(1000010, '学校', 'がっこう', 'school', { common: true, rank: 20 }),
        row(1000020, '学ぶ', 'まなぶ', 'to learn', { common: true, rank: 30 }),
        row(1000030, '大学', 'だいがく', 'university', { common: true, rank: 25 }),
        row(1000040, '学', 'がく', 'learning', { rank: 10 }),
        row(1000050, '此処\t此所\x01', 'ここ', 'here', { common: true, kana: true, rank: 5 }),
        row(1000060, '先生', 'せんせい', 'teacher', { common: true, rank: 22 }),
        row(1000070, '生る\x04', 'なる', 'to bear fruit', { common: true, rank: 1 }),
      ]),
    );
    // One for each kanji in turn, the most common first; then the next of each.
    expect(wordsWith(more, ['学', '生'], 10)).toEqual([0, 5, 2, 1]);
    expect(wordsWith(more, ['学', '生'], 2)).toEqual([0, 5]);
    // Not common, usually in kana, or the kanji only in a form that is not shown: no suggestion.
    expect(wordsWith(more, ['処', '所'], 10)).toEqual([]);
    expect(wordsWith(more, [], 10)).toEqual([]);
    // 学校 is the best word for 学 and for 校; it is offered once, and 校 has no other.
    expect(wordsWith(more, ['校', '学'], 10)).toEqual([0, 2, 1]);
  });

  test('a file that is not a dictionary is refused, not misread', () => {
    const file = packDict(rows);
    expect(() => openDict(file.subarray(0, file.length - 10))).toThrow(/dictionary/);
    expect(() => openDict(new Uint8Array([1, 2, 3]))).toThrow(/dictionary/);
    expect(() => openDict(new TextEncoder().encode('{"format":2}\n'))).toThrow(/format 2/);
    const longer = new Uint8Array(file.length + 1);
    longer.set(file);
    longer[file.length] = 10;
    expect(() => openDict(longer)).toThrow(/dictionary/);
  });
});

// --- the dictionary the app ships

/** An entry as 1.8.3 held it: lists of text. */
interface Plain {
  forms: string[];
  /** Readings in hiragana. */
  kana: string[];
  /** Per sense, its glosses in lower case. */
  glosses: string[][];
  /** All glosses of the entry in one text. */
  text: string;
  rank: number;
  /** Length of the form that is shown first. */
  length: number;
}

function plain(row: DictRow): Plain | null {
  if (!row.id) return null;
  const forms = formsOf(row.forms);
  const kana = formsOf(row.readings).map(toHiragana);
  const glosses = row.glosses.split('\t').map((sense) => sense.toLowerCase().split('; '));
  const shown = row.forms && !row.forms.split('\t')[0]!.endsWith('\x04') ? forms[0]! : kana[0]!;
  return {
    forms,
    kana,
    glosses,
    text: glosses.map((g) => g.join(' ')).join('\t'),
    rank: row.rank,
    length: shown.length,
  };
}

/** How 1.8.3 searched: every entry in turn, as objects. Slow and plain, which is what a second opinion is for. */
function oneByOne(entries: (Plain | null)[], query: string): { total: number; list: number[] } {
  const q = query.trim();
  if (!q) return { total: 0, list: [] };
  const japanese = /[぀-ヿ一-鿿々ー]/.test(q);
  const lq = q.toLowerCase().replace(/\s+/g, ' ');
  const hq = toHiragana(q.replace(/\s+/g, ''));
  const typed = !japanese && /^[a-z' -]+$/i.test(q) ? toKanaAll(q.replace(/[ -]/g, '')) : [];
  const kanas = typed.flatMap((kana) => [kana, ...(kana.endsWith('わ') ? [`${kana.slice(0, -1)}は`] : [])]);
  const words = lq.split(' ');
  const wholeWord =
    !japanese && lq.length > 1 ? new RegExp(`(^|[^a-z])${lq.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z])`) : null;
  const results: [score: number, rank: number, length: number, index: number][] = [];
  entries.forEach((entry, i) => {
    if (!entry) return;
    const { forms, kana: rl, glosses: gs, text } = entry;
    let s = 0;
    if (japanese) {
      if (forms.includes(q) || rl.includes(hq)) s = 1000;
      else if (forms.some((k) => k.startsWith(q)) || rl.some((r) => r.startsWith(hq))) s = 700;
      else if (forms.some((k) => k.includes(q)) || rl.some((r) => r.includes(hq))) s = 400;
    } else {
      if (kanas.some((k) => rl.includes(k))) s = 850;
      else if (kanas.some((k) => rl.some((r) => r.startsWith(k)))) s = 450;
      if (words.every((w) => text.includes(w))) {
        let m = 250;
        gs.forEach((glosses, n) => {
          for (const g of glosses) {
            const bare = g.replace(/^to /, '').replace(/ \(.*$/, '');
            if (bare === lq || g === lq) m = Math.max(m, n ? 800 : 900);
            else if (wholeWord?.test(g)) m = Math.max(m, n ? 500 : 600);
          }
        });
        s = Math.max(s, m);
      }
    }
    if (s) results.push([s, entry.rank, entry.length, i]);
  });
  results.sort((x, y) => y[0] - x[0] || x[1] - y[1] || x[2] - y[2]);
  return { total: results.length, list: results.map((x) => x[3]) };
}

describe('unpacking a part', () => {
  const text = new Uint8Array(Buffer.from('水\tみず\n'.repeat(20_000)));
  const stream = (bytes: Uint8Array) => new Blob([new Uint8Array(bytes)]).stream();

  test('puts it in its place and reports every byte', async () => {
    const file = new Uint8Array(text.length + 2);
    let reported = 0;
    await unpackPart(stream(gzipSync(text)), file.subarray(1, -1), (bytes) => {
      reported += bytes;
    });
    expect(Buffer.from(file.subarray(1, -1)).equals(text)).toBe(true);
    expect([file[0], file.at(-1)]).toEqual([0, 0]);
    expect(reported).toBe(text.length);
  });

  test('refuses a part that is not whole or not the one expected', async () => {
    const packed = gzipSync(text);
    const damaged = Uint8Array.from(packed);
    damaged[damaged.length - 6]! ^= 0xff; // in the checksum
    await expect(unpackPart(stream(packed), new Uint8Array(text.length - 1))).rejects.toThrow('longer');
    await expect(unpackPart(stream(packed), new Uint8Array(text.length + 1))).rejects.toThrow('shorter');
    await expect(unpackPart(stream(packed.subarray(0, -20)), new Uint8Array(text.length))).rejects.toThrow();
    await expect(unpackPart(stream(damaged), new Uint8Array(text.length))).rejects.toThrow();
    await expect(unpackPart(stream(text), new Uint8Array(text.length))).rejects.toThrow();
  });
});

describe('the dictionary the app ships', () => {
  let file: Uint8Array;
  let dict: Dict;
  let rows: DictRow[];
  beforeAll(() => {
    file = loadDictFile();
    dict = openDict(file);
    rows = unpackDict(file);
  });

  test('unpacks in the app to the sizes the app expects', async () => {
    const parts = loadDictParts();
    expect(parts.length).toBe(info.parts.length);
    const unpacked = new Uint8Array(info.parts.reduce((sum, size) => sum + size, 0));
    let from = 0;
    for (const [n, part] of parts.entries()) {
      const to = from + info.parts[n]!;
      await unpackPart(new Blob([part]).stream(), unpacked.subarray(from, to));
      from = to;
    }
    expect(Buffer.from(unpacked).equals(file)).toBe(true);
  });

  test('is the whole of JMdict', () => {
    expect(dict.words).toBeGreaterThan(215_000);
    expect(dict.count).toBe(rows.length);
    expect(rows.filter((r) => r.id).length).toBe(dict.words);
    expect(dict.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Every entry can be read, and has what a word needs.
    for (let i = 0; i < dict.count; i += 97) {
      const word = dictWord(dict, i);
      if (!word) continue;
      expect(word.readings.length, `readings of ${i}`).toBeGreaterThan(0);
      expect(word.senses.length, `senses of ${i}`).toBeGreaterThan(0);
      expect(headword(word)).not.toBe('');
      for (const sense of word.senses) expect(sense.gloss).not.toBe('');
    }
  });

  test('every code for a part of speech or a usage has a label', () => {
    const codes = new Set<string>();
    for (const r of rows) {
      for (const sense of r.details ? r.details.split('\t') : []) {
        const [pos = '', tags = ''] = sense.split('\x1f');
        for (const code of `${pos};${tags}`.split(';')) if (code) codes.add(code);
      }
    }
    expect([...codes].filter((code) => !Object.hasOwn(dict.labels, code))).toEqual([]);
  });

  test('the words of Kakitori 1.x are where they were, so that links of 2.0 still lead to them', () => {
    const old = loadLegacyWords();
    let gone = 0;
    const strangers: number[] = [];
    old.forEach((word, i) => {
      const r = rows[i]!;
      if (!r.id) {
        gone++;
        return;
      }
      const now = new Set([...formsOf(r.forms), ...formsOf(r.readings)]);
      if (![...word[0], ...word[1]].some((form) => now.has(form))) strangers.push(i);
    });
    // Entries JMdict has merged into others or dropped since.
    expect(gone).toBeLessThanOrEqual(40);
    expect(strangers).toEqual([]);
    expect(headword(dictWord(dict, 9789)!)).toBe('食べる');
    expect(indexOfLink(dict, 9789)).toBe(9789);
    expect(indexOfLink(dict, dictWord(dict, 9789)!.id)).toBe(9789);
  });

  test('entries are whole: every sense, with what the dictionary says about it', () => {
    const [index] = dictSearch(dict, '行く').list;
    const go = dictWord(dict, index!)!;
    expect(headword(go)).toBe('行く');
    expect(go.common).toBe(true);
    expect(go.senses.length).toBeGreaterThan(8);
    expect(go.senses[0]!.pos).toBe('godan verb, intransitive');
    expect(go.senses[0]!.see).toContain('来る');
    expect(go.senses.some((sense) => sense.tags.includes('usually written in kana'))).toBe(true);
    const coffee = dictWord(dict, dictSearch(dict, 'コーヒー').list[0]!)!;
    expect(headword(coffee)).toBe('コーヒー');
    expect(coffee.senses[0]!.note).toContain('Dutch');
  });

  test('the first answers are the words one would expect', () => {
    expect(heads(dict, 'taberu', 1)).toEqual(['食べる']);
    expect(heads(dict, 'to eat', 3)).toContain('食べる');
    expect(heads(dict, 'water', 3)).toContain('水');
    expect(heads(dict, 'neko', 3)).toContain('猫');
    expect(heads(dict, 'がっこう', 1)).toEqual(['学校']);
    expect(heads(dict, 'konnichiwa', 1)).toEqual(['こんにちは']);
  });

  test('any word is found by how it is written and by how it is read', () => {
    for (let i = 5; i < dict.count; i += 1009) {
      const word = dictWord(dict, i);
      if (!word) continue;
      for (const form of [word.forms[0]?.text, word.readings[0]!.text]) {
        // Only what the search takes for Japanese is looked up as a written form.
        if (!form || !/[぀-ヿ一-鿿]/.test(form) || /\s/.test(form)) continue;
        expect(dictSearch(dict, form).list.includes(i), `${form} (entry ${i})`).toBe(true);
        expect(dict.score[i], `${form} (entry ${i})`).toBe(1000);
      }
    }
  });

  test('searching the text gives the same answers as going through the entries one by one', () => {
    // A sixth of the dictionary, with the entries of 1.x and the rare ones alike: one by one is slow.
    const sample = rows.filter((_, i) => i % 6 === 0);
    const small = openDict(packDict(sample, dict.labels));
    const entries = sample.map(plain);
    const queries = [
      ...['water', 'eat', 'to eat', 'a', 'to', 'the', 'of the', 'run', 'to run', 'run away', 'big dog', 'in', 'e.g.'],
      ...['esp. of', "one's", 'eat (', 'eat;', 'fish; ', '(polite)', 'c++', 'what?', '1', '10', 'CD', 't-shirt', 'usu'],
      ...['たべる', 'タベル', 'taberu', 'kawa', 'ka', 'n', 'iku', 'yuku', 'kon nichi wa', 'ko-hi-', 'inu', 'hon'],
      ...[
        'ん',
        'の',
        'ひと',
        '日',
        '日本',
        '食べ',
        '々',
        'ー',
        '行',
        'する',
        'ジ',
        'ｃｄ',
        'é',
        'ō',
        'lit.',
        'fig. to',
      ],
    ];
    for (const query of queries) {
      const mine = dictSearch(small, query);
      const theirs = oneByOne(entries, query);
      expect(mine.total, `number of answers for "${query}"`).toBe(theirs.total);
      expect(Array.from(mine.list.subarray(0, 300)), `answers for "${query}"`).toEqual(theirs.list.slice(0, 300));
    }
  }, 60_000);

  test('suggestions for kanji are common words written with them', () => {
    const suggested = wordsWith(dict, ['食', '学', '水'], 6).map((i) => dictWord(dict, i)!);
    expect(suggested).toHaveLength(6);
    for (const word of suggested) {
      expect(word.common).toBe(true);
      expect(headword(word)).toMatch(/[食学水]/);
    }
    // One for each kanji before a second for any of them.
    expect(suggested.slice(0, 3).map((word) => headword(word).match(/[食学水]/)![0])).toEqual(['食', '学', '水']);
  });
});
