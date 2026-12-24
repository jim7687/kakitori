// The dictionary as it is shipped and as it is held in memory. No DOM here: this runs in the dictionary
// worker and in the tests.
//
// JMdict has some 220,000 entries. As objects they would take well over 100 MB, which a phone does not
// have to spare, so the dictionary stays what the file is: columns of text with one line per entry. A search
// looks through the text (src/domain/dict-search.ts), and an entry is put together only when it is shown.
// tools/build-dict.mjs writes the file and describes its layout.

/** One way to write or read a word. */
export interface WordForm {
  text: string;
  /** What JMdict says about this form, if anything. */
  mark: '' | 'rare' | 'irregular' | 'outdated';
}

export interface WordSense {
  /** "godan verb, intransitive" */
  pos: string;
  /** "usually written in kana, colloquial" */
  tags: string;
  /** The English glosses, joined with "; ". */
  gloss: string;
  /** A remark of the dictionary about this sense: "usu. as 〜ている", "from German “Arbeit”". */
  note: string;
  /** Words the dictionary points to from here. */
  see: string[];
  antonyms: string[];
}

export interface Word {
  /** The JMdict id: what a link to the word carries, and what stays the same when the dictionary is rebuilt. */
  id: number;
  /** Where the word is in the dictionary. Search results are lists of these. */
  index: number;
  /** Written forms with kanji. None for a word that only exists in kana. */
  forms: WordForm[];
  readings: WordForm[];
  senses: WordSense[];
  common: boolean;
  /** Usually written in kana: the reading is the headword. */
  kana: boolean;
}

/** The first line of the file. */
interface Header {
  format: number;
  date: string;
  entries: number;
  words: number;
  sections: Record<string, number>;
  labels: Record<string, string>;
}

export interface Dict {
  /** Lines in every section; some are empty (entries that JMdict dropped keep their place). */
  count: number;
  /** Entries that are words. */
  words: number;
  /** The day JMdict was exported. */
  date: string;
  /** What each code for a part of speech, a field or a usage means. */
  labels: Record<string, string>;
  ids: Uint32Array;
  /** Frequency rank: lower is more common. */
  rank: Uint8Array;
  /** Bit 0: a common word. Bit 1: usually written in kana. */
  flags: Uint8Array;
  /** Length of the first written form (or reading): shorter words come first among equal matches. */
  head: Uint8Array;
  // Searched as text. `…At[i]` is where line i starts; there is one more than there are lines.
  forms: string;
  formAt: Uint32Array;
  /** The readings with katakana turned into hiragana. */
  kana: string;
  kanaAt: Uint32Array;
  /** The glosses in lower case. */
  english: string;
  englishAt: Uint32Array;
  // Only read when a word is shown, so these stay bytes.
  readings: Uint8Array;
  readingAt: Uint32Array;
  glosses: Uint8Array;
  glossAt: Uint32Array;
  details: Uint8Array;
  detailAt: Uint32Array;
  /** Working space of a search, kept between searches. */
  score: Uint16Array;
  mask: Uint32Array | null;
  /** Entries in the order of their ids, made when an id is first looked up. */
  byId: Uint32Array | null;
}

const COMMON = 1;
const KANA = 2;
/** Form marks, by the control character that follows the form in the file. 4 is "only for searching". */
const MARKS = ['', 'rare', 'irregular', 'outdated'] as const;
const SEARCH_ONLY = 4;
/** A search packs a position into 20 bits (src/domain/dict-search.ts). */
export const MAX_ENTRIES = 1 << 20;

const problem = (what: string): Error => new Error(`dictionary: ${what}`);

function lineStarts(count: number, find: (from: number) => number, length: number): Uint32Array {
  const at = new Uint32Array(count + 1);
  let pos = 0;
  for (let i = 0; i < count; i++) {
    at[i] = pos;
    const end = find(pos);
    if (end < 0) throw problem('a section has too few lines');
    pos = end + 1;
  }
  if (pos !== length) throw problem('a section has too many lines');
  at[count] = pos;
  return at;
}
const textLines = (text: string, count: number): Uint32Array =>
  lineStarts(count, (from) => text.indexOf('\n', from), text.length);
const byteLines = (bytes: Uint8Array, count: number): Uint32Array =>
  lineStarts(count, (from) => bytes.indexOf(10, from), bytes.length);

/** Katakana to hiragana over a long text, without a function call per character. */
function hiragana(text: string): string {
  const codes = new Uint16Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    codes[i] = c >= 0x30a1 && c <= 0x30f6 ? c - 96 : c;
  }
  return new TextDecoder('utf-16le', { ignoreBOM: true }).decode(codes);
}

/**
 * The index section: "<id, as the difference to the id before> <rank>[c][k]" per entry; an empty line is an
 * entry that is gone.
 */
function readIndex(bytes: Uint8Array, dict: Pick<Dict, 'ids' | 'rank' | 'flags'>, count: number): void {
  const DIGIT = (c: number | undefined): c is number => c !== undefined && c >= 48 && c <= 57;
  let p = 0;
  let id = 0;
  for (let i = 0; i < count; i++) {
    let c = bytes[p];
    if (c === 10) {
      p++;
      continue;
    }
    let sign = 1;
    if (c === 45) {
      sign = -1;
      c = bytes[++p];
    }
    let n = 0;
    for (; DIGIT(c); c = bytes[++p]) n = n * 10 + (c - 48);
    id += sign * n;
    if (c !== 32 || id <= 0) throw problem(`line ${i + 1} of the index is not an entry`);
    c = bytes[++p];
    let rank = 0;
    for (; DIGIT(c); c = bytes[++p]) rank = rank * 10 + (c - 48);
    let flags = 0;
    for (; c !== 10 && c !== undefined; c = bytes[++p]) {
      if (c === 99) flags |= COMMON;
      else if (c === 107) flags |= KANA;
    }
    dict.ids[i] = id;
    dict.rank[i] = Math.min(rank, 127);
    dict.flags[i] = flags;
    p++;
  }
  if (p !== bytes.length) throw problem('the index does not have one line per entry');
}

/** Length of the first item of a line, or 0 when there is none or it is only there for searching. */
export function firstLength(text: string, from: number): number {
  let end = from;
  while (text.charCodeAt(end) >= 32) end++;
  return text.charCodeAt(end) === SEARCH_ONLY ? 0 : end - from;
}

/**
 * Unpacks one part of the file (gzip, as it is shipped) straight into its place, telling `arrived` about every
 * piece. The unpacked sizes are known beforehand, so the file is never held twice.
 */
export async function unpackPart(
  packed: ReadableStream<Uint8Array<ArrayBuffer>>,
  into: Uint8Array,
  arrived: (bytes: number) => void = () => {},
): Promise<void> {
  const reader = packed.pipeThrough(new DecompressionStream('gzip')).getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > into.length) throw problem('a part is longer than it should be');
    into.set(value, at);
    at += value.length;
    arrived(value.length);
  }
  if (at !== into.length) throw problem('a part is shorter than it should be');
}

/** Opens the dictionary file (its parts unpacked and joined in order). */
export function openDict(file: Uint8Array): Dict {
  const decoder = new TextDecoder();
  const headerEnd = file.indexOf(10);
  if (headerEnd < 0) throw problem('no header');
  let header: Header;
  try {
    header = JSON.parse(decoder.decode(file.subarray(0, headerEnd))) as Header;
  } catch {
    throw problem('the header cannot be read');
  }
  if (header.format !== 1) throw problem(`format ${header.format} is not known to this version`);
  const count = header.entries;
  if (!Number.isInteger(count) || count < 0 || count >= MAX_ENTRIES) throw problem('an impossible number of entries');

  let at = headerEnd + 1;
  const section = (name: string): Uint8Array => {
    const size = header.sections[name];
    if (typeof size !== 'number' || at + size > file.length) throw problem(`the ${name} section is missing`);
    const bytes = file.subarray(at, at + size);
    at += size;
    return bytes;
  };
  const index = section('index');
  const forms = decoder.decode(section('forms'));
  const readings = section('readings');
  const glosses = section('glosses');
  const details = section('details');
  if (at !== file.length) throw problem('the file is longer than its header says');

  const kana = hiragana(decoder.decode(readings));
  const english = decoder.decode(glosses).toLowerCase();
  const dict: Dict = {
    count,
    words: header.words,
    date: header.date,
    labels: header.labels ?? {},
    ids: new Uint32Array(count),
    rank: new Uint8Array(count),
    flags: new Uint8Array(count),
    head: new Uint8Array(count),
    forms,
    formAt: textLines(forms, count),
    kana,
    kanaAt: textLines(kana, count),
    english,
    englishAt: textLines(english, count),
    readings,
    readingAt: byteLines(readings, count),
    glosses,
    glossAt: byteLines(glosses, count),
    details,
    detailAt: byteLines(details, count),
    score: new Uint16Array(count),
    mask: null,
    byId: null,
  };
  readIndex(index, dict, count);
  for (let i = 0; i < count; i++) {
    const length = firstLength(forms, dict.formAt[i]!) || firstLength(kana, dict.kanaAt[i]!);
    dict.head[i] = Math.min(length, 255);
  }
  return dict;
}

/** "v1;vt" -> "ichidan verb, transitive". A code without a label is shown as it is. */
export const labelText = (labels: Record<string, string>, codes: string): string =>
  codes
    .split(';')
    .map((code) => (Object.hasOwn(labels, code) ? labels[code] : code))
    .filter(Boolean)
    .join(', ');

/** The forms of one line that are shown: those listed only so that a search finds them are left out. */
function shown(line: string): WordForm[] {
  const out: WordForm[] = [];
  if (!line) return out;
  for (const item of line.split('\t')) {
    const last = item.charCodeAt(item.length - 1);
    if (last === SEARCH_ONLY) continue;
    if (last < 32) out.push({ text: item.slice(0, -1), mark: MARKS[last] ?? '' });
    else out.push({ text: item, mark: '' });
  }
  return out;
}

const words = (list: string | undefined): string[] => (list ? list.split(';') : []);

/** Puts one entry together. Null for a position that holds no word. */
export function dictWord(dict: Dict, index: number): Word | null {
  if (!Number.isInteger(index) || index < 0 || index >= dict.count || !dict.ids[index]) return null;
  const decoder = new TextDecoder();
  const line = (bytes: Uint8Array, at: Uint32Array): string =>
    decoder.decode(bytes.subarray(at[index]!, at[index + 1]! - 1));
  const glosses = line(dict.glosses, dict.glossAt).split('\t');
  const details = line(dict.details, dict.detailAt).split('\t');
  const flags = dict.flags[index]!;
  return {
    id: dict.ids[index]!,
    index,
    forms: shown(dict.forms.slice(dict.formAt[index]!, dict.formAt[index + 1]! - 1)),
    readings: shown(line(dict.readings, dict.readingAt)),
    senses: glosses.map((gloss, n) => {
      const [pos = '', tags = '', note = '', see, antonyms] = (details[n] ?? '').split('\x1f');
      return {
        pos: labelText(dict.labels, pos),
        tags: labelText(dict.labels, tags),
        gloss,
        note,
        see: words(see),
        antonyms: words(antonyms),
      };
    }),
    common: (flags & COMMON) !== 0,
    kana: (flags & KANA) !== 0,
  };
}

/** Where the word with this JMdict id is, or -1. */
export function indexOfId(dict: Dict, id: number): number {
  if (!Number.isInteger(id) || id <= 0) return -1;
  const { ids } = dict;
  dict.byId ??= Uint32Array.from(ids.keys()).sort((a, b) => ids[a]! - ids[b]!);
  const order = dict.byId;
  let low = 0;
  let high = order.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const found = ids[order[middle]!]!;
    if (found === id) return order[middle]!;
    if (found < id) low = middle + 1;
    else high = middle - 1;
  }
  return -1;
}

/**
 * A link to a word carries its JMdict id. Kakitori 2.0 linked to the position instead; those positions still
 * hold the same words, and no id is that small.
 */
export const indexOfLink = (dict: Dict, link: number): number => (link < 1_000_000 ? link : indexOfId(dict, link));

/** True when the word is shown in kana: it has no kanji form, or is usually written without one. */
export const isKanaWord = (word: Word): boolean => word.kana || !word.forms.length;
/** The form shown as the headword. */
export const headword = (word: Word): string => (isKanaWord(word) ? word.readings[0]?.text : word.forms[0]?.text) ?? '';
