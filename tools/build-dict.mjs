// Builds the dictionary of the app from JMdict, the Japanese-English dictionary of the EDRDG:
//
//   node tools/build-dict.mjs --download      fetch today's JMdict_e.gz first (about 11 MB)
//   node tools/build-dict.mjs [JMdict_e.gz]   use a file that is already there (default: .cache/jmdict/)
//
// It writes src/assets/data/dict/NN.bin, and src/data/dict-info.json: the date and the number of words for
// the screens that name them, and the unpacked size of each part for the code that loads them. The output is
// committed, so this only runs when the dictionary is to be brought up to date. JMdict is CC BY-SA 4.0; the
// app credits it under Settings, About.
//
// Every entry of JMdict goes in, with every sense. Kakitori 1.x carried 33,501 of them, cut down to four
// senses each. Those come first, in the order they had (tools/dict-base.tsv: the JMdict id of each, and the
// frequency rank 1.x gave it, which JMdict itself does not have). That keeps the links of Kakitori 2.0 to a
// word valid, and the most common words where they were in the results. All other entries follow by id.
//
// The file. A phone cannot hold 220,000 entries as objects (it would take some 170 MB), so the dictionary is
// text that is searched as text, and an entry is only put together when it is shown:
//
//   line 1      JSON: { format, source, date, entries, words, sections: { name: bytes }, labels: { code: text } }
//   after it    the sections, in the order of `sections`. Each has one line per entry.
//
//   index       "<JMdict id> <rank>[c][k]"   c: a common word. k: usually written in kana.
//               The id is written as the difference to the id of the entry before, which is short for
//               the long run of entries that are in the order of their ids. An empty line is an entry of
//               1.x that JMdict no longer has; its line is empty in every section.
//   forms       the ways to write the word with kanji, separated by tabs. A form may end in one mark:
//               \x01 rarely used, \x02 irregular, \x03 outdated, \x04 listed only so that a search finds it.
//   readings    the readings in kana, in the same shape.
//   glosses     one item per sense, separated by tabs: its English glosses joined with "; ".
//   details     one item per sense, separated by tabs: part of speech \x1f tags \x1f note \x1f see also
//               \x1f antonyms. Codes and words are joined with ";", and `labels` says what each code means.
//               Empty fields at the end are left out.
//
// The file is shipped in parts of about 3 MB, cut at line ends, each compressed with gzip. Unpacked and joined
// they are the file. They stay compressed on the device, where they would take 19 MB as text, and are unpacked
// when the dictionary is opened. They are not called .gz because some servers (Vite's among them) announce such
// a file as "Content-Encoding: gzip", and the browser would unpack it before the app does.
// The reader is src/domain/dict-data.ts.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { ROOT } from './root.mjs';

const SOURCE = 'https://www.edrdg.org/pub/Nihongo/JMdict_e.gz';
const CACHE = join(ROOT, '.cache/jmdict/JMdict_e.gz');
const BASE = join(ROOT, 'tools/dict-base.tsv');
const OUT = join(ROOT, 'src/assets/data/dict');
const INFO = join(ROOT, 'src/data/dict-info.json');
const PART_BYTES = 3 * 1024 * 1024;

/** A word counts as common when one of its forms carries one of these priority marks (as on jisho.org). */
const COMMON = new Set(['news1', 'ichi1', 'spec1', 'spec2', 'gai1']);
/** A first sense with one of these marks puts a word behind the ordinary ones. */
const OBSCURE = new Set(['arch', 'obs', 'rare', 'dated', 'hist']);
/** Names of things (JMdict has some, next to the ordinary words). */
const NAMES = new Set(
  'organization company work product surname place person given char ev fict leg myth obj ship doc group creat dei relig serv unclass'.split(
    ' ',
  ),
);

/** Parts of speech in the words Kakitori uses. Anything not listed keeps JMdict's own description. */
const POS = {
  n: 'noun',
  'n-pref': 'noun (prefix)',
  'n-suf': 'noun (suffix)',
  pn: 'pronoun',
  num: 'numeral',
  ctr: 'counter',
  vs: 'suru verb',
  'vs-s': 'suru verb (special class)',
  'vs-c': 'su verb (archaic)',
  vz: 'zuru verb',
  vk: 'kuru verb',
  vn: 'irregular nu verb',
  vr: 'irregular ru verb',
  v1: 'ichidan verb',
  v5: 'godan verb',
  v2: 'nidan verb (archaic)',
  v4: 'yodan verb (archaic)',
  'v-unspec': 'verb',
  vt: 'transitive',
  vi: 'intransitive',
  'adj-i': 'i-adjective',
  'adj-na': 'na-adjective',
  'adj-no': 'no-adjective',
  'adj-pn': 'pre-noun adjectival',
  'adj-t': 'taru adjective',
  'adj-f': 'prenominal',
  'adj-ku': 'ku adjective (archaic)',
  'adj-shiku': 'shiku adjective (archaic)',
  'adj-nari': 'nari adjective (archaic)',
  adv: 'adverb',
  'adv-to': 'adverb taking と',
  aux: 'auxiliary',
  'aux-v': 'auxiliary verb',
  'aux-adj': 'auxiliary adjective',
  conj: 'conjunction',
  cop: 'copula',
  exp: 'expression',
  int: 'interjection',
  pref: 'prefix',
  prt: 'particle',
  suf: 'suffix',
  unc: 'unclassified',
};
/** The conjugation row of a godan verb shows in its last kana; one code for the family is enough. */
const posCode = (p) =>
  /^v5/.test(p)
    ? 'v5'
    : /^v2/.test(p)
      ? 'v2'
      : /^v4/.test(p)
        ? 'v4'
        : p === 'v1-s'
          ? 'v1'
          : p === 'vs-i'
            ? 'vs'
            : p === 'adj-ix'
              ? 'adj-i'
              : p;

/** Usage, field and dialect marks whose description in JMdict is longer than a tag should be. */
const TAGS = {
  uk: 'usually written in kana',
  id: 'idiom',
  obs: 'obsolete',
  euph: 'euphemism',
  'on-mim': 'onomatopoeia',
  hon: 'honorific',
  fem: 'female speech',
  male: 'male speech',
  chn: 'children’s language',
  fam: 'familiar',
  vulg: 'vulgar',
  pol: 'polite',
  joc: 'humorous',
  hum: 'humble',
  hist: 'historical term',
  dated: 'dated',
  rare: 'rare',
  form: 'formal',
  poet: 'poetical',
  'net-sl': 'internet slang',
  yoji: 'four-character idiom',
  person: 'person',
  place: 'place name',
  work: 'work of art or literature',
  organization: 'organization',
  surname: 'surname',
  given: 'given name',
  unclass: 'name',
  ksb: 'Kansai dialect',
  tsb: 'Tosa dialect',
  kyb: 'Kyoto dialect',
  ktb: 'Kanto dialect',
  thb: 'Tohoku dialect',
  kyu: 'Kyushu dialect',
  osb: 'Osaka dialect',
  bra: 'Brazilian Japanese',
  hob: 'Hokkaido dialect',
  rkb: 'Ryukyu dialect',
  tsug: 'Tsugaru dialect',
  nab: 'Nagano dialect',
  food: 'food',
  art: 'art',
  elec: 'electricity',
  gardn: 'gardening',
  vet: 'veterinary',
  internet: 'internet',
};

/** The languages loanwords come from (ISO 639-2, as JMdict writes them). */
const LANGUAGES = {
  eng: 'English',
  fre: 'French',
  ger: 'German',
  ita: 'Italian',
  chi: 'Chinese',
  lat: 'Latin',
  por: 'Portuguese',
  spa: 'Spanish',
  kor: 'Korean',
  dut: 'Dutch',
  rus: 'Russian',
  ara: 'Arabic',
  san: 'Sanskrit',
  gre: 'Greek',
  grc: 'Ancient Greek',
  ain: 'Ainu',
  hin: 'Hindi',
  tha: 'Thai',
  tur: 'Turkish',
  haw: 'Hawaiian',
  heb: 'Hebrew',
  swe: 'Swedish',
  vie: 'Vietnamese',
  may: 'Malay',
  hun: 'Hungarian',
  afr: 'Afrikaans',
  per: 'Persian',
  ind: 'Indonesian',
  fin: 'Finnish',
  ukr: 'Ukrainian',
  dan: 'Danish',
  nor: 'Norwegian',
  tib: 'Tibetan',
  mon: 'Mongolian',
  cze: 'Czech',
  mal: 'Malayalam',
  geo: 'Georgian',
  pol: 'Polish',
  khm: 'Khmer',
  urd: 'Urdu',
  rum: 'Romanian',
  yid: 'Yiddish',
  som: 'Somali',
  amh: 'Amharic',
  mao: 'Maori',
  ice: 'Icelandic',
  lit: 'Lithuanian',
  uzb: 'Uzbek',
  epo: 'Esperanto',
  lao: 'Lao',
  tgl: 'Tagalog',
  tah: 'Tahitian',
  alg: 'Algonquian',
  bur: 'Burmese',
  bnt: 'Bantu',
  fil: 'Filipino',
  mnc: 'Manchu',
  bre: 'Breton',
  kur: 'Kurdish',
  tam: 'Tamil',
  glg: 'Galician',
  slv: 'Slovenian',
  scr: 'Croatian',
  swa: 'Swahili',
  est: 'Estonian',
  arm: 'Armenian',
  arn: 'Mapuche',
  bul: 'Bulgarian',
  ben: 'Bengali',
  kaz: 'Kazakh',
  div: 'Dhivehi',
  tgk: 'Tajik',
  alb: 'Albanian',
  aze: 'Azerbaijani',
  tuk: 'Turkmen',
  mlg: 'Malagasy',
  sot: 'Sotho',
  smo: 'Samoan',
  kir: 'Kyrgyz',
  nep: 'Nepali',
};

// --- the source

const args = process.argv.slice(2);
const given = args.find((a) => !a.startsWith('--'));
const file = given ?? CACHE;
if (args.includes('--download')) {
  console.log(`fetching ${SOURCE}`);
  const response = await fetch(SOURCE).catch((e) => {
    console.error(`${SOURCE} could not be fetched: ${e.cause?.message ?? e.message}`);
    process.exit(1);
  });
  if (!response.ok) throw new Error(`${SOURCE}: HTTP ${response.status}`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
}
if (!existsSync(file)) {
  console.error(`${file} is not there. Run with --download, or give the path of a JMdict_e.gz.`);
  process.exit(1);
}

const xml = gunzipSync(readFileSync(file)).toString('utf8');
const date = /JMdict created: (\d{4}-\d{2}-\d{2})/.exec(xml)?.[1];
if (!date) throw new Error('this does not look like JMdict: no "JMdict created" line');

/** What each &code; of the file stands for, in JMdict's own words. */
const described = new Map();
for (const m of xml.matchAll(/<!ENTITY (\S+) "([^"]*)">/g)) described.set(m[1], m[2]);

const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
/** Text of the file as plain text, on one line and without control characters (they are the separators). */
const text = (s) =>
  s
    .replace(/&(lt|gt|amp|quot|apos);/g, (_, name) => NAMED[name])
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is being removed
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
const all = (re, s) => Array.from(s.matchAll(re), (m) => m[1]);

const entries = [];
for (let at = xml.indexOf('<entry>'); at >= 0; at = xml.indexOf('<entry>', at + 1)) {
  const body = xml.slice(at, xml.indexOf('</entry>', at));
  const forms = (tag, name) =>
    all(new RegExp(`<${tag}_ele>([\\s\\S]*?)</${tag}_ele>`, 'g'), body).map((e) => ({
      text: text(new RegExp(`<${name}>([^<]*)</${name}>`).exec(e)[1]),
      info: all(new RegExp(`<${tag}e_inf>&([^;]+);</${tag}e_inf>`, 'g'), e),
      priority: all(new RegExp(`<${tag}e_pri>([^<]*)</${tag}e_pri>`, 'g'), e),
    }));
  entries.push({
    id: Number(/<ent_seq>(\d+)<\/ent_seq>/.exec(body)[1]),
    kanji: forms('k', 'keb'),
    kana: forms('r', 'reb'),
    senses: all(/<sense>([\s\S]*?)<\/sense>/g, body)
      .map((e) => ({
        onlyFor: [...all(/<stagk>([^<]*)<\/stagk>/g, e), ...all(/<stagr>([^<]*)<\/stagr>/g, e)].map(text),
        pos: all(/<pos>&([^;]+);<\/pos>/g, e),
        tags: [
          ...all(/<misc>&([^;]+);<\/misc>/g, e),
          ...all(/<field>&([^;]+);<\/field>/g, e),
          ...all(/<dial>&([^;]+);<\/dial>/g, e),
        ],
        see: all(/<xref>([^<]*)<\/xref>/g, e).map(text),
        antonyms: all(/<ant>([^<]*)<\/ant>/g, e).map(text),
        notes: all(/<s_inf>([^<]*)<\/s_inf>/g, e).map(text),
        from: Array.from(e.matchAll(/<lsource([^>]*?)(?:\/>|>([^<]*)<\/lsource>)/g), (m) => ({
          language: /xml:lang="([^"]+)"/.exec(m[1])?.[1] ?? 'eng',
          coined: /ls_wasei="y"/.test(m[1]),
          partly: /ls_type="part"/.test(m[1]),
          text: text(m[2] ?? ''),
        })),
        glosses: Array.from(e.matchAll(/<gloss([^>]*)>([^<]*)<\/gloss>/g), (m) => {
          const kind = /g_type="([^"]+)"/.exec(m[1])?.[1];
          return (kind === 'lit' ? 'lit. ' : kind === 'fig' ? 'fig. ' : '') + text(m[2]);
        }).filter(Boolean),
      }))
      .filter((sense) => sense.glosses.length),
  });
}
if (entries.length < 150_000) throw new Error(`only ${entries.length} entries: is this the whole JMdict?`);
// The last entry of the file is not a word: it says when the file was made.
const NOT_A_WORD = 9_999_999;

// --- one entry as its five lines

/** Every way any word is written; a reference "A・B" is the word "A・B" if there is one, else A read as B. */
const written = new Set(entries.flatMap((e) => [...e.kanji, ...e.kana].map((f) => f.text)));
function referred(reference) {
  let parts = reference.split('・');
  if (parts.length > 1 && /^\d+$/.test(parts.at(-1))) parts = parts.slice(0, -1); // "…・2": the second sense
  for (let n = parts.length; n > 1; n--) {
    const word = parts.slice(0, n).join('・');
    if (written.has(word)) return word;
  }
  return parts[0];
}

const MARK = [
  [/^s[Kk]$/, '\x04'],
  [/^o[Kk]$/, '\x03'],
  [/^(i[Kk]|io)$/, '\x02'],
  [/^r[Kk]$/, '\x01'],
];
const mark = (form) => MARK.find(([re]) => form.info.some((i) => re.test(i)))?.[1] ?? '';
/** Forms that are shown first, those that only help a search last. */
const column = (forms) =>
  [...forms.filter((f) => mark(f) !== '\x04'), ...forms.filter((f) => mark(f) === '\x04')]
    .map((f) => f.text + mark(f))
    .join('\t');

const used = new Set();
const codes = (list) => {
  const unique = [...new Set(list)];
  for (const code of unique) used.add(code);
  return unique.join(';');
};

function origin(sense) {
  return sense.from
    .map(
      (f) =>
        `${f.coined ? 'Japanese coinage from' : f.partly ? 'partly from' : 'from'} ${LANGUAGES[f.language] ?? f.language}` +
        (f.text ? ` “${f.text}”` : ''),
    )
    .join(', ');
}

function detail(sense) {
  const note = [sense.onlyFor.length ? `only for ${sense.onlyFor.join('、')}` : '', ...sense.notes, origin(sense)]
    .filter(Boolean)
    .join(' · ');
  const fields = [
    codes(sense.pos.map(posCode)),
    codes(sense.tags),
    note,
    [...new Set(sense.see.map(referred))].join(';'),
    [...new Set(sense.antonyms.map(referred))].join(';'),
  ];
  while (fields.length && !fields.at(-1)) fields.pop();
  return fields.join('\x1f');
}

function rank(entry) {
  const marks = [...entry.kanji, ...entry.kana].flatMap((f) => f.priority);
  const news = Math.min(...marks.filter((m) => m.startsWith('nf')).map((m) => Number(m.slice(2))));
  // nf01 … nf48 are slices of 500 words of a newspaper frequency list. In the ranks of 1.x, words of nf01
  // have a median of 24 and those of nf48 a median of 48; a new word with such a mark is put among them.
  if (Number.isFinite(news)) return Math.round(24 + (news - 1) * 0.52);
  if (marks.some((m) => COMMON.has(m))) return 40;
  if (marks.length) return 45;
  const first = entry.senses[0]?.tags ?? [];
  if (first.some((t) => OBSCURE.has(t))) return 96;
  if (first.some((t) => NAMES.has(t))) return 93;
  // 1.x kept the words its frequency list knew well; their ranks end at 88. Everything else comes after.
  return 90;
}

function lines(entry, givenRank) {
  const common = [...entry.kanji, ...entry.kana].some((f) => f.priority.some((m) => COMMON.has(m)));
  const kana = entry.senses[0]?.tags.includes('uk');
  return [
    `${entry.id} ${givenRank ?? rank(entry)}${common ? 'c' : ''}${kana ? 'k' : ''}`,
    column(entry.kanji),
    column(entry.kana),
    entry.senses.map((sense) => sense.glosses.join('; ')).join('\t'),
    entry.senses.map(detail).join('\t'),
  ];
}

// --- the order: the words of 1.x where they were, then the rest

const byId = new Map(entries.map((e) => [e.id, e]));
const placed = new Set();
const SECTIONS = ['index', 'forms', 'readings', 'glosses', 'details'];
const columns = SECTIONS.map(() => []);
const push = (five) => {
  for (const [n, line] of five.entries()) columns[n].push(line);
};
let gone = 0;
for (const row of readFileSync(BASE, 'utf8').trimEnd().split('\n')) {
  const [id, givenRank] = row.split('\t').map(Number);
  const entry = byId.get(id);
  if (!entry || placed.has(id) || !entry.senses.length) {
    gone++;
    push(['', '', '', '', '']);
    continue;
  }
  placed.add(id);
  push(lines(entry, givenRank));
}
const kept = placed.size;
for (const entry of entries.toSorted((a, b) => a.id - b.id)) {
  if (placed.has(entry.id) || !entry.senses.length || entry.id >= NOT_A_WORD) continue;
  placed.add(entry.id);
  push(lines(entry));
}
// Ids as differences.
let before = 0;
columns[0] = columns[0].map((line) => {
  if (!line) return line;
  const cut = line.indexOf(' ');
  const id = Number(line.slice(0, cut));
  const short = `${id - before}${line.slice(cut)}`;
  before = id;
  return short;
});

// --- the file, and its parts

const labels = {};
for (const code of [...used].sort()) labels[code] = POS[code] ?? TAGS[code] ?? described.get(code) ?? code;
const sections = columns.map((column) => Buffer.from(`${column.join('\n')}\n`));
const header = Buffer.from(
  `${JSON.stringify({
    format: 1,
    source: 'JMdict',
    date,
    entries: columns[0].length,
    words: placed.size,
    sections: Object.fromEntries(SECTIONS.map((name, n) => [name, sections[n].length])),
    labels,
  })}\n`,
);
const whole = Buffer.concat([header, ...sections]);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const count = Math.ceil(whole.length / PART_BYTES);
const parts = [];
let from = 0;
let zipped = 0;
for (let n = 0; n < count; n++) {
  // Cut after the line that crosses the mark.
  const to = n === count - 1 ? whole.length : whole.indexOf(10, Math.round(((n + 1) * whole.length) / count)) + 1;
  const part = whole.subarray(from, to);
  const packed = gzipSync(part, { level: 9 });
  writeFileSync(join(OUT, `${String(n).padStart(2, '0')}.bin`), packed);
  zipped += packed.length;
  parts.push(part.length);
  from = to;
}

writeFileSync(INFO, `${JSON.stringify({ date, words: placed.size, parts }, null, 2)}\n`);

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
console.log(
  [
    `JMdict of ${date}: ${entries.length - 1} entries`,
    `words      ${placed.size} (${kept} of them where Kakitori 1.x had them; ${gone} of 1.x are gone from JMdict)`,
    ...SECTIONS.map((name, n) => `${name.padEnd(10)} ${mb(sections[n].length)}`),
    `labels     ${Object.keys(labels).length}`,
    `in all     ${mb(whole.length)} in ${readdirSync(OUT).length} parts, ${mb(zipped)} compressed`,
  ].join('\n'),
);
