// Built-in kana groups. Their ids (kana-h-0 … kana-k-17) are stored in users' progress, so the order in
// which groups are created here is part of the storage schema. Do not reorder.
import type { Script, StudySet } from '../core/types';

export interface KanaInfo {
  /** Rōmaji. */
  r: string;
  /** English meaning, for words. */
  m?: string;
  /** Set for words. */
  w?: 1;
}

export interface KanaSection {
  title: string;
  jp: string;
  sets: StudySet[];
}

const ROMAJI =
  'a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa wo n ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po'.split(
    ' ',
  );
const HIRAGANA = [
  ...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ',
];
const COMBOS =
  'きゃ kya きゅ kyu きょ kyo しゃ sha しゅ shu しょ sho ちゃ cha ちゅ chu ちょ cho にゃ nya にゅ nyu にょ nyo ひゃ hya ひゅ hyu ひょ hyo みゃ mya みゅ myu みょ myo りゃ rya りゅ ryu りょ ryo ぎゃ gya ぎゅ gyu ぎょ gyo じゃ ja じゅ ju じょ jo びゃ bya びゅ byu びょ byo ぴゃ pya ぴゅ pyu ぴょ pyo'.split(
    ' ',
  );

const WORDS: Record<Script, [name: string, list: string][]> = {
  h: [
    [
      'Words 1 · First words',
      'ねこ neko cat|いぬ inu dog|はな hana flower|やま yama mountain|かわ kawa river|あめ ame rain|そら sora sky|うみ umi sea|みず mizu water|くち kuchi mouth|みみ mimi ear|ほん hon book',
    ],
    [
      'Words 2 · Everyday',
      'さかな sakana fish|くるま kuruma car|たまご tamago egg|ことば kotoba word|ごはん gohan rice; meal|でんわ denwa telephone|つくえ tsukue desk|さくら sakura cherry blossom|ひかり hikari light|からだ karada body',
    ],
    [
      'Words 3 · Greetings',
      'ありがとう arigatō thank you|こんにちは konnichiwa hello|おはよう ohayō good morning|さようなら sayōnara goodbye|すみません sumimasen excuse me; sorry|おやすみ oyasumi good night|いただきます itadakimasu thanks for the meal (before eating)|ごちそうさま gochisōsama thanks for the meal (after eating)',
    ],
  ],
  k: [
    [
      'Words 1 · First loanwords',
      'パン pan bread|バス basu bus|ペン pen pen|テレビ terebi television|ホテル hoteru hotel|カメラ kamera camera|ピアノ piano piano|トマト tomato tomato|ゲーム gēmu game|ケーキ kēki cake',
    ],
    [
      'Words 2 · Everyday loanwords',
      'コーヒー kōhī coffee|ジュース jūsu juice|アイス aisu ice cream|ノート nōto notebook|タクシー takushī taxi|レストラン resutoran restaurant|スマホ sumaho smartphone|パソコン pasokon computer|ニュース nyūsu news|シャツ shatsu shirt',
    ],
  ],
};

const ROWS: [name: string, from: number, to: number][] = [
  ['Vowels', 0, 5],
  ['K row', 5, 10],
  ['S row', 10, 15],
  ['T row', 15, 20],
  ['N row', 20, 25],
  ['H row', 25, 30],
  ['M row', 30, 35],
  ['Y row', 35, 38],
  ['R row', 38, 43],
  ['W row and n', 43, 46],
  ['Ten-ten · G and Z', 46, 56],
  ['Ten-ten · D and B', 56, 66],
  ['Maru · P', 66, 71],
];

/** Hiragana (ぁ–ゖ) to katakana; other characters are unchanged. */
export const toKatakana = (text: string): string =>
  text.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));

/** Katakana (ァ–ヶ) to hiragana; other characters are unchanged. */
export const toHiragana = (text: string): string =>
  text.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));

/** Every kana, combination and kana word that can be studied, keyed by its text. */
export const KANA = new Map<string, KanaInfo>();
/** Kana groups by id. */
export const KANA_SETS = new Map<string, StudySet>();
/** Kana groups in order, per script. */
export const KANA_LIST: Record<Script, StudySet[]> = { h: [], k: [] };
/** The same groups arranged in the four sections shown on the Kana screen. */
export const KANA_SECTIONS: Record<Script, KanaSection[]> = { h: [], k: [] };

for (const script of ['h', 'k'] as const) {
  const convert = script === 'k' ? toKatakana : (x: string) => x;
  const sections: KanaSection[] = [
    { title: 'Basic kana', jp: '基本', sets: [] },
    { title: 'Ten-ten and maru', jp: '濁点・半濁点', sets: [] },
    { title: 'Combinations', jp: '拗音', sets: [] },
    { title: 'Basic words', jp: '単語', sets: [] },
  ];
  const list = KANA_LIST[script];
  const add = (section: number, name: string, items: string[]) => {
    const set: StudySet = {
      id: `kana-${script}-${list.length}`,
      name,
      kanji: items,
      kana: script,
      g: list.length,
      ro: true,
    };
    list.push(set);
    KANA_SETS.set(set.id, set);
    sections[section]!.sets.push(set);
  };

  ROWS.forEach(([name, from, to], i) => {
    const items: string[] = [];
    for (let j = from; j < to; j++) {
      const c = convert(HIRAGANA[j]!);
      KANA.set(c, { r: ROMAJI[j]! });
      items.push(c);
    }
    add(i < 10 ? 0 : 1, name, items);
  });

  const combos: string[] = [];
  for (let i = 0; i < COMBOS.length; i += 2) {
    const c = convert(COMBOS[i]!);
    KANA.set(c, { r: COMBOS[i + 1]! });
    combos.push(c);
  }
  add(2, 'K, S, Ch and N', combos.slice(0, 12));
  add(2, 'H, M and R', combos.slice(12, 21));
  add(2, 'G, J, B and P', combos.slice(21));

  for (const [name, line] of WORDS[script]) {
    const items = line.split('|').map((entry) => {
      const [word, romaji, ...meaning] = entry.split(' ') as [string, string, ...string[]];
      KANA.set(word, { r: romaji, m: meaning.join(' '), w: 1 });
      return word;
    });
    add(3, name, items);
  }
  KANA_SECTIONS[script] = sections;
}

export const isKana = (item: string): boolean => KANA.has(item);

/** Rōmaji of one kana; small kana and the long-vowel mark have none and stand for themselves. */
export const romajiOf = (c: string): string => KANA.get(c)?.r ?? c;

/** True for katakana text (used to choose "Katakana" or "Hiragana" in prompts). */
export const hasKatakana = (text: string): boolean => /[ァ-ヺ]/.test(text);
