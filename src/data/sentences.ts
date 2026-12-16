// Sentence exercises for the sentence kanji test.
//
// Each sentence is hiragana split on explicit tokens. A word token says which kanji it is written with
// and which kana stay kana. The app never guesses a word boundary or a reading: homophones (あつい →
// 暑い / 熱い / 厚い) are only safe when the sentence itself decides, and here the written form is fixed.
//
// To add a sentence, append one object. Keep the comment in ordinary Japanese so a later reader can
// check it. Parts must join to the reading and to the written form, and each word needs a short English
// gloss (tests/unit/sentence.test.ts checks). Use only kanji you are sure of. A kanji with no JLPT level
// is still usable when it is in the learner's set.

import type { Level } from '../core/types';

/** One kanji plus the hiragana it covers, or a run of kana (okurigana, or kana inside the word). */
export interface SentencePart {
  /** One kanji. Omit for kana. */
  k?: string;
  /** Hiragana this part stands for. */
  h: string;
}

export type SentenceToken =
  | { kind: 'text'; h: string }
  | {
      kind: 'word';
      h: string;
      w: string;
      parts: SentencePart[] /** Short English gloss for this sentence. */;
      m: string;
    };

export interface SentenceExercise {
  id: string;
  /** JLPT of the hardest kanji, as a hint for people extending the list. Scoring uses the app's own lists. */
  note?: Level;
  tokens: SentenceToken[];
  /** The English translation of the whole sentence, when there is one (the example sentences have it). */
  en?: string;
  /** The sentence as it is normally written, kanji and all (the example sentences have it). */
  ja?: string;
}

function word(parts: SentencePart[], m: string): SentenceToken {
  return {
    kind: 'word',
    m,
    h: parts.map((p) => p.h).join(''),
    w: parts.map((p) => p.k ?? p.h).join(''),
    parts,
  };
}

function text(h: string): SentenceToken {
  return { kind: 'text', h };
}

const k = (kanji: string, h: string): SentencePart => ({ k: kanji, h });
const a = (h: string): SentencePart => ({ h });

export const SENTENCES: readonly SentenceExercise[] = [
  // 私は日本人です。
  {
    id: 'watashi-nihonjin',
    note: 'N4',
    tokens: [
      word([k('私', 'わたし')], 'I'),
      text('は'),
      word([k('日', 'に'), k('本', 'ほん'), k('人', 'じん')], 'a Japanese person'),
      text('です。'),
    ],
  },
  // 今は三時です。
  {
    id: 'ima-sanji',
    note: 'N5',
    tokens: [
      word([k('今', 'いま')], 'now'),
      text('は'),
      word([k('三', 'さん'), k('時', 'じ')], 'three o’clock'),
      text('です。'),
    ],
  },
  // 毎日学校へ行きます。
  {
    id: 'mainichi-gakkou',
    note: 'N5',
    tokens: [
      word([k('毎', 'まい'), k('日', 'にち')], 'every day'),
      word([k('学', 'がっ'), k('校', 'こう')], 'school'),
      text('へ'),
      word([k('行', 'い'), a('きます')], 'go'),
      text('。'),
    ],
  },
  // 今日は雨です。
  {
    id: 'kyou-ame',
    note: 'N5',
    tokens: [
      word([k('今', 'きょ'), k('日', 'う')], 'today'),
      text('は'),
      word([k('雨', 'あめ')], 'rain'),
      text('です。'),
    ],
  },
  // 先生は本を読みます。
  {
    id: 'sensei-hon',
    note: 'N5',
    tokens: [
      word([k('先', 'せん'), k('生', 'せい')], 'teacher'),
      text('は'),
      word([k('本', 'ほん')], 'book'),
      text('を'),
      word([k('読', 'よ'), a('みます')], 'read'),
      text('。'),
    ],
  },
  // 朝ごはんを食べてから学校へ行きます。
  {
    id: 'asa-gakkou',
    note: 'N4',
    tokens: [
      word([k('朝', 'あさ')], 'morning'),
      text('ごはんを'),
      word([k('食', 'た'), a('べて')], 'eat'),
      text('から'),
      word([k('学', 'がっ'), k('校', 'こう')], 'school'),
      text('へ'),
      word([k('行', 'い'), a('きます')], 'go'),
      text('。'),
    ],
  },
  // この水を飲みます。
  {
    id: 'mizu-nomu',
    note: 'N4',
    tokens: [
      text('この'),
      word([k('水', 'みず')], 'water'),
      text('を'),
      word([k('飲', 'の'), a('みます')], 'drink'),
      text('。'),
    ],
  },
  // 電車で会社へ行きます。
  {
    id: 'densha-kaisha',
    note: 'N4',
    tokens: [
      word([k('電', 'でん'), k('車', 'しゃ')], 'train'),
      text('で'),
      word([k('会', 'かい'), k('社', 'しゃ')], 'company'),
      text('へ'),
      word([k('行', 'い'), a('きます')], 'go'),
      text('。'),
    ],
  },
  // 明日友だちに会います。
  {
    id: 'ashita-tomodachi',
    note: 'N4',
    tokens: [
      word([k('明', 'あ'), k('日', 'した')], 'tomorrow'),
      word([k('友', 'とも'), a('だち')], 'friend'),
      text('に'),
      word([k('会', 'あ'), a('います')], 'meet'),
      text('。'),
    ],
  },
  // 母は店で魚を買いました。
  {
    id: 'haha-sakana',
    note: 'N4',
    tokens: [
      word([k('母', 'はは')], 'mother'),
      text('は'),
      word([k('店', 'みせ')], 'shop'),
      text('で'),
      word([k('魚', 'さかな')], 'fish'),
      text('を'),
      word([k('買', 'か'), a('いました')], 'bought'),
      text('。'),
    ],
  },
  // 学生が図書館へ行きます。
  {
    id: 'gakusei-toshokan',
    note: 'N4',
    tokens: [
      word([k('学', 'がく'), k('生', 'せい')], 'student'),
      text('が'),
      word([k('図', 'と'), k('書', 'しょ'), k('館', 'かん')], 'library'),
      text('へ'),
      word([k('行', 'い'), a('きます')], 'go'),
      text('。'),
    ],
  },
  // 今日は映画を見ました。
  {
    id: 'kyou-eiga',
    note: 'N4',
    tokens: [
      word([k('今', 'きょ'), k('日', 'う')], 'today'),
      text('は'),
      word([k('映', 'えい'), k('画', 'が')], 'film'),
      text('を'),
      word([k('見', 'み'), a('ました')], 'saw'),
      text('。'),
    ],
  },
  // 夏休みに海へ行きました。
  {
    id: 'natsu-umi',
    note: 'N4',
    tokens: [
      word([k('夏', 'なつ'), k('休', 'やす'), a('み')], 'summer holiday'),
      text('に'),
      word([k('海', 'うみ')], 'sea'),
      text('へ'),
      word([k('行', 'い'), a('きました')], 'went'),
      text('。'),
    ],
  },
  // 私の家は駅の近くです。
  {
    id: 'ie-eki',
    note: 'N4',
    tokens: [
      word([k('私', 'わたし')], 'I'),
      text('の'),
      word([k('家', 'いえ')], 'home'),
      text('は'),
      word([k('駅', 'えき')], 'station'),
      text('の'),
      word([k('近', 'ちか'), a('く')], 'nearby'),
      text('です。'),
    ],
  },
  // 毎日日本語を勉強します。
  {
    id: 'mainichi-benkyou',
    note: 'N4',
    tokens: [
      word([k('毎', 'まい'), k('日', 'にち')], 'every day'),
      word([k('日', 'に'), k('本', 'ほん'), k('語', 'ご')], 'Japanese'),
      text('を'),
      word([k('勉', 'べん'), k('強', 'きょう'), a('します')], 'study'),
      text('。'),
    ],
  },
  // 何時に学校へ行きますか。
  {
    id: 'nanji-gakkou',
    note: 'N5',
    tokens: [
      word([k('何', 'なん'), k('時', 'じ')], 'what time'),
      text('に'),
      word([k('学', 'がっ'), k('校', 'こう')], 'school'),
      text('へ'),
      word([k('行', 'い'), a('きます')], 'go'),
      text('か。'),
    ],
  },
  // 東の山は高いです。
  {
    id: 'higashi-yama',
    note: 'N5',
    tokens: [
      word([k('東', 'ひがし')], 'east'),
      text('の'),
      word([k('山', 'やま')], 'mountain'),
      text('は'),
      word([k('高', 'たか'), a('い')], 'high'),
      text('です。'),
    ],
  },
  // この車は新しいです。
  {
    id: 'kuruma-atarashii',
    note: 'N4',
    tokens: [
      text('この'),
      word([k('車', 'くるま')], 'car'),
      text('は'),
      word([k('新', 'あたら'), a('しい')], 'new'),
      text('です。'),
    ],
  },
  // この本を五百円で買いました。
  {
    id: 'hon-gohyakuen',
    note: 'N4',
    tokens: [
      text('この'),
      word([k('本', 'ほん')], 'book'),
      text('を'),
      word([k('五', 'ご'), k('百', 'ひゃく'), k('円', 'えん')], '500 yen'),
      text('で'),
      word([k('買', 'か'), a('いました')], 'bought'),
      text('。'),
    ],
  },
  // 先週友だちに会いました。
  {
    id: 'senshuu-tomodachi',
    note: 'N4',
    tokens: [
      word([k('先', 'せん'), k('週', 'しゅう')], 'last week'),
      word([k('友', 'とも'), a('だち')], 'friend'),
      text('に'),
      word([k('会', 'あ'), a('いました')], 'met'),
      text('。'),
    ],
  },
  // この本は面白いです。
  {
    id: 'hon-omoshiroi',
    note: 'N3',
    tokens: [
      text('この'),
      word([k('本', 'ほん')], 'book'),
      text('は'),
      word([k('面', 'おも'), k('白', 'しろ'), a('い')], 'interesting'),
      text('です。'),
    ],
  },
  // 今日は学校へ行きません。
  {
    id: 'kyou-ikimasen',
    note: 'N5',
    tokens: [
      word([k('今', 'きょ'), k('日', 'う')], 'today'),
      text('は'),
      word([k('学', 'がっ'), k('校', 'こう')], 'school'),
      text('へ'),
      word([k('行', 'い'), a('きません')], 'do not go'),
      text('。'),
    ],
  },
  // 会社は新しい人を雇いました。
  {
    id: 'kaisha-yatoi',
    note: 'N2',
    tokens: [
      word([k('会', 'かい'), k('社', 'しゃ')], 'company'),
      text('は'),
      word([k('新', 'あたら'), a('しい')], 'new'),
      word([k('人', 'ひと')], 'person'),
      text('を'),
      word([k('雇', 'やと'), a('いました')], 'hired'),
      text('。'),
    ],
  },
  // 夫と妻は毎日働きます。
  {
    id: 'fuufu-hataraku',
    note: 'N3',
    tokens: [
      word([k('夫', 'おっと')], 'husband'),
      text('と'),
      word([k('妻', 'つま')], 'wife'),
      text('は'),
      word([k('毎', 'まい'), k('日', 'にち')], 'every day'),
      word([k('働', 'はたら'), a('きます')], 'work'),
      text('。'),
    ],
  },
  // 日本の産業は今も続いています。
  {
    id: 'sangyou-tsuzuku',
    note: 'N3',
    tokens: [
      word([k('日', 'に'), k('本', 'ほん')], 'Japan'),
      text('の'),
      word([k('産', 'さん'), k('業', 'ぎょう')], 'industry'),
      text('は'),
      word([k('今', 'いま')], 'now'),
      text('も'),
      word([k('続', 'つづ'), a('いています')], 'continues'),
      text('。'),
    ],
  },
  // 学歴を書きました。
  {
    id: 'gakureki-kaita',
    note: 'N2',
    tokens: [
      word([k('学', 'がく'), k('歴', 'れき')], 'educational background'),
      text('を'),
      word([k('書', 'か'), a('きました')], 'wrote'),
      text('。'),
    ],
  },
  // 書類を順に見ました。
  {
    id: 'shorui-jun',
    note: 'N3',
    tokens: [
      word([k('書', 'しょ'), k('類', 'るい')], 'documents'),
      text('を'),
      word([k('順', 'じゅん')], 'order'),
      text('に'),
      word([k('見', 'み'), a('ました')], 'looked at'),
      text('。'),
    ],
  },
  // 理想の家です。
  {
    id: 'risou-ie',
    note: 'N4',
    tokens: [
      word([k('理', 'り'), k('想', 'そう')], 'ideal'),
      text('の'),
      word([k('家', 'いえ')], 'home'),
      text('です。'),
    ],
  },
  // 小児の数が減りました。
  {
    id: 'shouni-heru',
    note: 'N2',
    tokens: [
      word([k('小', 'しょう'), k('児', 'に')], 'infants'),
      text('の'),
      word([k('数', 'かず')], 'number'),
      text('が'),
      word([k('減', 'へ'), a('りました')], 'decreased'),
      text('。'),
    ],
  },
  // 気温が低いです。
  {
    id: 'kion-hikui',
    note: 'N2',
    tokens: [
      word([k('気', 'き'), k('温', 'おん')], 'temperature'),
      text('が'),
      word([k('低', 'ひく'), a('い')], 'low'),
      text('です。'),
    ],
  },
  // 月末に給料が入ります。
  {
    id: 'getsumatsu-kyuuryou',
    note: 'N3',
    tokens: [
      word([k('月', 'げつ'), k('末', 'まつ')], 'end of the month'),
      text('に'),
      word([k('給', 'きゅう'), k('料', 'りょう')], 'wages'),
      text('が'),
      word([k('入', 'はい'), a('ります')], 'come in'),
      text('。'),
    ],
  },
  // 太陽が昇りました。
  {
    id: 'taiyou-noboru',
    note: 'N3',
    tokens: [
      word([k('太', 'たい'), k('陽', 'よう')], 'the sun'),
      text('が'),
      word([k('昇', 'のぼ'), a('りました')], 'rose'),
      text('。'),
    ],
  },
  // 労働時間を減らします。
  {
    id: 'roudou-herasu',
    note: 'N3',
    tokens: [
      word([k('労', 'ろう'), k('働', 'どう')], 'labour'),
      word([k('時', 'じ'), k('間', 'かん')], 'hours'),
      text('を'),
      word([k('減', 'へ'), a('らします')], 'reduce'),
      text('。'),
    ],
  },
  // 名前を加えました。
  {
    id: 'namae-kuwaeru',
    note: 'N3',
    tokens: [
      word([k('名', 'な'), k('前', 'まえ')], 'name'),
      text('を'),
      word([k('加', 'くわ'), a('えました')], 'added'),
      text('。'),
    ],
  },
  // 努力を続けてください。
  {
    id: 'doryoku-tsuzukeru',
    note: 'N3',
    tokens: [
      word([k('努', 'ど'), k('力', 'りょく')], 'effort'),
      text('を'),
      word([k('続', 'つづ'), a('けてください')], 'please continue'),
      text('。'),
    ],
  },
  // 彼は否と言いました。
  {
    id: 'ina-to-iu',
    note: 'N3',
    tokens: [
      word([k('彼', 'かれ')], 'he'),
      text('は'),
      word([k('否', 'いな')], 'no'),
      text('と'),
      word([k('言', 'い'), a('いました')], 'said'),
      text('。'),
    ],
  },
  // 公立の学校へ行きます。
  {
    id: 'kouritsu-gakkou',
    note: 'N4',
    tokens: [
      word([k('公', 'こう'), k('立', 'りつ')], 'public'),
      text('の'),
      word([k('学', 'がっ'), k('校', 'こう')], 'school'),
      text('へ'),
      word([k('行', 'い'), a('きます')], 'go'),
      text('。'),
    ],
  },
  // 会社は損をしました。
  {
    id: 'kaisha-son',
    note: 'N2',
    tokens: [
      word([k('会', 'かい'), k('社', 'しゃ')], 'company'),
      text('は'),
      word([k('損', 'そん')], 'a loss'),
      text('をしました。'),
    ],
  },
  // 格安の店で買いました。
  {
    id: 'kakuyasu-mise',
    note: 'N4',
    tokens: [
      word([k('格', 'かく'), k('安', 'やす')], 'bargain'),
      text('の'),
      word([k('店', 'みせ')], 'shop'),
      text('で'),
      word([k('買', 'か'), a('いました')], 'bought'),
      text('。'),
    ],
  },
  // 彼は既に出発しました。
  {
    id: 'sude-shuppatsu',
    note: 'N1',
    tokens: [
      word([k('彼', 'かれ')], 'he'),
      text('は'),
      word([k('既', 'すで'), a('に')], 'already'),
      word([k('出', 'しゅつ'), k('発', 'ぱつ'), a('しました')], 'departed'),
      text('。'),
    ],
  },
  // 種類が多いです。
  {
    id: 'shurui-ooi',
    note: 'N3',
    tokens: [
      word([k('種', 'しゅ'), k('類', 'るい')], 'kinds'),
      text('が'),
      word([k('多', 'おお'), a('い')], 'many'),
      text('です。'),
    ],
  },
  // 力を合わせて働きました。
  {
    id: 'chikara-awaseru',
    note: 'N4',
    tokens: [
      word([k('力', 'ちから')], 'strength'),
      text('を'),
      word([k('合', 'あ'), a('わせて')], 'pooling'),
      word([k('働', 'はたら'), a('きました')], 'worked'),
      text('。'),
    ],
  },
  // 共通の考えです。
  {
    id: 'kyoutsuu-kangae',
    note: 'N4',
    tokens: [
      word([k('共', 'きょう'), k('通', 'つう')], 'shared'),
      text('の'),
      word([k('考', 'かんが'), a('え')], 'idea'),
      text('です。'),
    ],
  },
  // 企業は計画を進めます。
  {
    id: 'kigyou-keikaku',
    note: 'N1',
    tokens: [
      word([k('企', 'き'), k('業', 'ぎょう')], 'enterprise'),
      text('は'),
      word([k('計', 'けい'), k('画', 'かく')], 'plan'),
      text('を'),
      word([k('進', 'すす'), a('めます')], 'carry forward'),
      text('。'),
    ],
  },
  // 収入が減りました。
  {
    id: 'shuunyuu-heru',
    note: 'N3',
    tokens: [
      word([k('収', 'しゅう'), k('入', 'にゅう')], 'income'),
      text('が'),
      word([k('減', 'へ'), a('りました')], 'decreased'),
      text('。'),
    ],
  },
  // その際に駅で会いました。
  {
    id: 'sai-eki',
    note: 'N3',
    tokens: [
      text('その'),
      word([k('際', 'さい')], 'occasion'),
      text('に'),
      word([k('駅', 'えき')], 'station'),
      text('で'),
      word([k('会', 'あ'), a('いました')], 'met'),
      text('。'),
    ],
  },
];
