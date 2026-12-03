// Records how Kakitori 1.8.3 behaves, as golden fixtures for the unit tests of the TypeScript port.
//
// It loads the legacy single-file app in headless Chromium with a fixed clock, a fixed time zone (UTC) and a
// seeded Math.random, calls its own functions, and writes what they return to tests/fixtures/legacy/.
//
//   node tools/gen-fixtures.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { legacyFile, ROOT } from './legacy-source.mjs';

const OUT = join(ROOT, 'tests/fixtures/legacy');
mkdirSync(OUT, { recursive: true });
const write = (name, data, compact = false) =>
  writeFileSync(join(OUT, name), `${compact ? JSON.stringify(data) : JSON.stringify(data, null, 1)}\n`);

/** 2026-12-03 10:00:00 UTC */
const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
const DAY = 86_400_000;

const html = legacyFile('index.html');
const server = createServer((req, res) => {
  if (req.url === '/' || req.url === '/index.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  } else {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ timezoneId: 'UTC', locale: 'en-US', reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.addInitScript((t0) => {
    // Fixed clock: only "now" is replaced; timers keep running.
    const RealDate = Date;
    let now = t0;
    class FixedDate extends RealDate {
      constructor(...args) {
        if (args.length) super(...args);
        else super(now);
      }
      static now() {
        return now;
      }
    }
    window.Date = FixedDate;
    window.__setNow = (ms) => {
      now = ms;
    };
    // Seeded random numbers (mulberry32), so shuffles and picks can be replayed in the tests.
    let a = 1;
    window.__seed = (n) => {
      a = n | 0;
    };
    Math.random = () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, T0);
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('#app .stage'));

  // Helpers that live in the page, next to the legacy globals.
  await page.evaluate(() => {
    window.__clone = (x) => JSON.parse(JSON.stringify(x));
    window.__setState = (st) => {
      for (const k of Object.keys(S)) delete S[k];
      Object.assign(S, { v: 1, sets: [], stats: {}, cfg: {}, session: null }, window.__clone(st));
      S.v = 1;
      S.cfg = {
        theme: 'auto',
        op: 0.3,
        tpl: true,
        hint: true,
        tol: 17,
        mode: 'trace',
        shuffle: false,
        missed: false,
        autoHint: true,
        autoNext: true,
        repeatPerfect: false,
        kdir: 'mix',
        ...S.cfg,
      };
      S.jdone = S.jdone || {};
      S.kdone = S.kdone || {};
      S.srs = S.srs || {};
      S.seen = S.seen || {};
      delete JLS.review;
      delete JLS.lookup;
      CUR = null;
    };
  });

  // ---------------------------------------------------------------- built-in sets
  write(
    'builtin.json',
    await page.evaluate(() => {
      const plain = (st) => ({ id: st.id, name: st.name, kanji: st.kanji, g: st.g });
      return {
        jlpt: Object.fromEntries(Object.entries(JL).map(([L, groups]) => [L, groups.map(plain)])),
        kana: { h: KL.h.map(plain), k: KL.k.map(plain) },
        sections: Object.fromEntries(
          ['h', 'k'].map((sc) => [
            sc,
            KL[sc].secs.map(([title, jp, sets]) => ({ title, jp, ids: sets.map((s) => s.id) })),
          ]),
        ),
        info: KI,
        levelCount: Object.keys(kLvl).length,
      };
    }),
  );

  // ---------------------------------------------------------------- romaji
  // biome-ignore format: one line per group reads better than one line per item
  const romaji = [
    'a', 'ka', 'kya', 'shi', 'chi', 'tsu', 'fu', 'ji', 'zu', 'du', 'di', 'n', 'nn', 'kana', 'kanji', 'konnichiwa',
    'taberu', 'gakkou', 'kitte', 'zasshi', 'matcha', 'shinbun', 'tenki', 'kinen', 'ryokou', 'kyou', 'ohayou',
    'arigatou', 'nihongo', 'sakana', 'neko', 'mizu', 'yama', 'kuchi', 'wo', 'x', 'la', 'thank', 'water', 'q', '',
    'Ta Be Ru', 'ko-hi', "kon'ya", 'sensei', 'gakusei', 'jisho', 'chotto', 'happa', 'onna', 'annai', 'hyaku',
    'byouki', 'pyon', 'ryuu', 'mya', 'nya', 'ja', 'ju', 'jo', 'sha', 'shu', 'sho', 'cha', 'chu', 'cho',
    // 1.8.3 let four words into the syllable table; these are the inputs it gets wrong.
    'inu', 'ame', 'umi', 'hon', 'hone', 'honya', 'amea', 'inui', 'umie', 'honki',
  ];
  write('romaji.json', await page.evaluate((list) => list.map((q) => [q, toKana(q)]), romaji));

  // ---------------------------------------------------------------- kanji search
  // biome-ignore format: one line per group reads better than one line per item
  const kanjiQueries = [
    'water', 'Water', 'fire', 'one', 'eat', 'to eat', 'day', 'sun', 'person', 'big', 'small', 'wat', 'at',
    'みず', 'ミズ', 'mizu', 'にち', 'ひと', 'たべる', 'taberu', 'kou', 'shou', 'sei', 'hi', 'a', 'i',
    '日', '日本語', '日本語を勉強', '食べ物', '鬱', '𠮟', 'あ', 'ア',
    'n5', 'N4', 'n3', 'n2', 'n1', 'n6', '1 stroke', '8 strokes', '8strokes', '12 stroke', '30 strokes', '99 strokes',
    'water, fire', 'water、fire', '日, water, n5', ', ,', 'mountain,river,tree,forest', 'zzzz', 'the', 'radical',
    'hone', 'honya', 'inu', 'ame', 'umi', 'hon', 'kiku', 'hana su', 'sun day',
  ];
  write('kanji-search.json', await page.evaluate((list) => list.map((q) => [q, doSearch(q)]), kanjiQueries));

  // ---------------------------------------------------------------- dictionary search
  // biome-ignore format: one line per group reads better than one line per item
  const dictQueries = [
    'water', 'to eat', 'eat', 'thank you', 'たべる', 'タベル', 'taberu', 'konnichiwa', '食べ物', '食べ', '勉強',
    '日本', '日', 'cat', 'dog', 'a', 'of the', 'big dog', 'run', 'to run', 'school', 'gakkou', 'sensei',
    'ありがとう', 'arigatou', 'こんにちは', 'kon nichi wa', "kon'nichiwa", 'ko-hi-', 'コーヒー', 'coffee', 'zzzzqq',
    'c++', 'what?', '(polite)', 'hone', 'inu', 'ame', 'umi', 'hon', 'honya', 'hito', 'ひと', '人', '々', 'ー',
    'Eat', '  eat  ', 'eat  food', 'one', '1', 'no', 'wa', 'kawa', 'niwa',
  ];
  write(
    'dict-search.json',
    await page.evaluate(async (list) => {
      const a = await loadDict();
      return {
        size: a.length,
        queries: list.map((q) => {
          const r = dictSearch(a, q);
          return [q, { total: r.total, list: r.list.slice(0, 60) }];
        }),
        heads: [0, 1, 2, 10, 100, 1000, 5000, 20000, 33500].map((i) => [i, wHead(a[i]), !a[i][0].length || !!a[i][4]]),
        pos: ['n', 'v1;vt', 'adj-i', 'n;vs', 'exp', 'unknown', '', 'v5;vi', 'n-no;adj-na'].map((p) => [p, posTxt(p)]),
        badRanks: a.filter((e) => typeof e[3] !== 'number').length,
      };
    }, dictQueries),
  );

  // ---------------------------------------------------------------- stroke matching
  const matcherChars = ['一', '人', '口', '書', 'あ', 'ア', '鬱', '𠮟'];
  write(
    'matcher.json',
    await page.evaluate((chars) => {
      // Deterministic jitter, independent of Math.random.
      let s = 12345;
      const rnd = () => {
        s = (s * 1103515245 + 12345) & 0x7fffffff;
        return s / 0x7fffffff;
      };
      const round = (pts) => pts.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
      const refs = {};
      const cases = [];
      for (const ch of chars) {
        const R = ref(ch);
        refs[ch] = R.map((r) => ({ d: r.d, L: r.L, pts: r.pts }));
        R.forEach((r, i) => {
          const variants = {
            exact: r.pts,
            jitter: r.pts.map((p) => [p[0] + (rnd() - 0.5) * 6, p[1] + (rnd() - 0.5) * 6]),
            sloppy: r.pts.map((p) => [p[0] + (rnd() - 0.5) * 22, p[1] + (rnd() - 0.5) * 22]),
            reversed: [...r.pts].reverse(),
            shifted: r.pts.map((p) => [p[0] + 14, p[1] - 9]),
            far: r.pts.map((p) => [p[0] + 40, p[1] + 40]),
            short: r.pts.slice(0, 7),
            long: r.pts.map((p) => [
              r.pts[0][0] + (p[0] - r.pts[0][0]) * 2.6,
              r.pts[0][1] + (p[1] - r.pts[0][1]) * 2.6,
            ]),
            dot: [r.pts[0], [r.pts[0][0] + 0.01, r.pts[0][1]]],
            sparse: [r.pts[0], r.pts[11], r.pts[23]],
          };
          if (R.length > 1) variants.other = R[(i + 1) % R.length].pts;
          // Keep the fixture small: every variant for the first three strokes, a few for the rest.
          const names = i < 3 ? Object.keys(variants) : ['jitter', 'reversed', 'other'].filter((n) => variants[n]);
          for (const name of names) {
            const raw = round(variants[name]);
            const u = rs(raw, 24);
            cases.push({
              ch,
              i,
              name,
              raw,
              rs: u,
              verdict: [12, 17, 24].map((k) => judge(u, R, i, k)),
            });
          }
        });
      }
      return { refs, cases };
    }, matcherChars),
    true,
  );

  // ---------------------------------------------------------------- display helpers
  write(
    'display.json',
    await page.evaluate(() => {
      const sample = ['一', '日', '人', '食', '生', '行', '書', '語', '下', '上', '鬱', '𠮟', '桼', '剝', '々'].filter(
        (c) => KD[c],
      );
      return {
        readings: sample.map((c) => [
          c,
          { on: onR(KD[c]), kun: kunR(KD[c]), kunS: kunS(KD[c]), line: rdLine(c), label: kLabel(c) },
        ]),
        fmt: [0, 499, 500, 1000, 59_499, 59_500, 60_000, 61_000, 3_599_000, 7_325_000].map((ms) => [ms, fmt(ms)]),
        extract: ['日本語学校先生時間勉強', 'abc 日 本\n語!', '', 'ひらがな', '日日日', '𠮟る'].map((t) => [
          t,
          extract(t),
        ]),
        quizReading: sample.map((c) => {
          const e = KD[c];
          return [c, `${e[2][0] || '–'} / ${(e[3][0] || '–').replace(/-/g, '').replace(/\./g, '・')}`];
        }),
        highlight: [
          ['一', 'ひとり'],
          ['一', 'いっぽん'],
          ['日', 'にほん'],
          ['日', 'きょう'],
          ['食', 'たべもの'],
          ['学', 'がっこう'],
          ['本', 'さんぼん'],
          ['百', 'さんびゃく'],
          ['発', 'はっぴょう'],
          ['人', 'ひとびと'],
        ].map(([c, rd]) => [c, rd, hlRead(rd, KD[c]).map((x) => (typeof x === 'string' ? x : { hl: x.textContent }))]),
        time: { dayNo: dayNo(), dkey0: dkey(), dkeyMinus1: dkey(-1), dkeyPlus40: dkey(40), today: today() },
      };
    }),
  );

  // ---------------------------------------------------------------- quiz questions
  write(
    'quiz.json',
    await page.evaluate(() => {
      const scrape = () => ({
        prompt: document.querySelector('.fit .card').firstElementChild.textContent,
        note: [...document.querySelectorAll('.fit .card .note')].map((n) => n.textContent),
        options: [...document.querySelectorAll('.fit .choice')].map((b) => b.textContent),
      });
      const out = { kanji: [], kana: [] };
      // biome-ignore format: one line per group reads better than one line per item
      const kanjiCases = [
        ['jlpt-N5-1', 0], ['jlpt-N5-1', 3], ['jlpt-N5-6', 2], ['jlpt-N1-83', 1], ['jlpt-N3-10', 7], ['jlpt-N2-25', 4],
      ];
      let seed = 100;
      for (const [id, i] of kanjiCases) {
        for (let n = 0; n < 4; n++) {
          window.__setState({});
          const st = findSet(id);
          window.__seed(++seed);
          qCard({
            kind: 'quiz',
            id,
            queue: [...st.kanji],
            i,
            fails: 0,
            per: {},
            active: 0,
            mode: 'trace',
            pool: st.kanji,
            sid: `${id}|quiz`,
            last: Date.now(),
          });
          out.kanji.push({ seed, id, item: st.kanji[i], pool: st.kanji, ...scrape() });
        }
      }
      // A tiny pool forces distractors from the whole kanji table.
      window.__setState({ sets: [{ id: 'tiny', name: 'Tiny', kanji: ['日', '本'] }] });
      for (let n = 0; n < 4; n++) {
        window.__seed(++seed);
        qCard({
          kind: 'quiz',
          id: 'tiny',
          queue: ['日', '本'],
          i: n % 2,
          fails: 0,
          per: {},
          active: 0,
          mode: 'trace',
          pool: ['日', '本'],
          sid: 'tiny|quiz',
          last: Date.now(),
        });
        out.kanji.push({ seed, id: 'tiny', item: ['日', '本'][n % 2], pool: ['日', '本'], ...scrape() });
      }
      // biome-ignore format: one line per group reads better than one line per item
      const kanaCases = [
        ['kana-h-0', 0], ['kana-h-9', 2], ['kana-h-12', 1], ['kana-h-13', 5], ['kana-h-16', 3], ['kana-h-18', 0],
        ['kana-k-0', 4], ['kana-k-14', 2], ['kana-k-16', 1], ['kana-k-17', 9],
      ];
      for (const [id, i] of kanaCases) {
        for (const kdir of ['mix', 'k2r', 'r2k']) {
          window.__setState({ cfg: { kdir } });
          const st = findSet(id);
          window.__seed(++seed);
          qKana({
            kind: 'quiz',
            id,
            queue: [...st.kanji],
            i,
            fails: 0,
            per: {},
            active: 0,
            mode: 'trace',
            pool: st.kanji,
            sid: `${id}|quiz`,
            last: Date.now(),
          });
          out.kana.push({ seed, id, kdir, item: st.kanji[i], pool: st.kanji, script: st.kana, ...scrape() });
        }
      }
      return out;
    }),
  );

  // ---------------------------------------------------------------- sessions
  const setNow = (ms) => page.evaluate((t) => window.__setNow(t), ms);
  const summaryOf = () =>
    page.evaluate(() => ({
      stats: [...document.querySelectorAll('.stage .grid .stat')].map((s) => [
        s.querySelector('b').textContent,
        s.querySelector('span').textContent,
      ]),
      worst: [...document.querySelectorAll('.stage li.row')].map((li) => [
        li.querySelector('.k').textContent,
        li.querySelector('small').textContent,
      ]),
      buttons: [...document.querySelectorAll('.stage .bar button')].map((b) => b.textContent),
    }));

  const own = { id: 'own1', name: 'My set', kanji: ['日', '本', '語'] };
  const scenarios = [
    {
      name: 'clean trace session on a JLPT group',
      state: {},
      ops: [['begin', 'jlpt-N5-1', 'study'], ...Array(14).fill(['commit', false, 4000])],
    },
    {
      name: 'mistakes come back at the end and reset the run',
      state: { sets: [own] },
      ops: [
        ['begin', 'own1', 'study'],
        ['commit', true, 5000],
        ['commit', false, 3000],
        ['commit', true, 400_000],
        ['commit', false, 2000],
        ['commit', true, 2000],
        ['commit', false, 1000],
      ],
    },
    {
      name: 'recall mode counts under recall; second day extends the streak',
      state: {
        sets: [own],
        cfg: { mode: 'recall' },
        streak: { d: '2026-12-02', n: 4 },
        daily: { d: 'Wed Dec 02 2026', trace: 5, recall: 1, quiz: 2 },
        stats: {
          own1: { sessions: 2, attempts: 7, fails: 1, time: 60000, k: { 日: [3, 1, 1], 本: [2, 0, 2], 語: [2, 0] } },
        },
        srs: { 日: [1, 20790, 1], 本: [2, 20800, 0], 語: [5, 20780, 0] },
        sup: { n: 1, t: 3 },
      },
      ops: [
        ['begin', 'own1', 'study'],
        ['commit', false, 1000],
        ['commit', false, 1000],
        ['commit', false, 1000],
      ],
    },
    {
      name: 'quiz session writes |quiz stats, quiz counter and the JLPT tick',
      state: { streak: { d: '2026-12-03', n: 2 }, sup: { n: 2, t: 3 } },
      ops: [['begin', 'jlpt-N5-6', 'quiz'], ['commit', true, 2000], ...Array(13).fill(['commit', false, 1500])],
    },
    {
      name: 'kana writing test and quiz set the two ticks',
      state: {},
      ops: [
        ['begin', 'kana-h-0', 'study'],
        ...Array(5).fill(['commit', false, 1000]),
        ['begin', 'kana-h-0', 'quiz'],
        ['commit', true, 1000],
        ...Array(5).fill(['commit', false, 1000]),
      ],
    },
    {
      name: 'kana words are items, not characters',
      state: {},
      ops: [['begin', 'kana-h-16', 'study'], ['commit', true, 1000], ...Array(12).fill(['commit', false, 1000])],
    },
    {
      name: 'shuffle and only-missed pick the queue',
      state: {
        sets: [{ id: 'own2', name: 'Ten', kanji: [...'一二三四五六七八九十'] }],
        cfg: { shuffle: true, missed: true },
        stats: {
          own2: {
            sessions: 1,
            attempts: 12,
            fails: 4,
            time: 1000,
            k: { 一: [1, 0, 1], 二: [2, 1, 1], 三: [3, 2, 0], 四: [1, 0, 1], 五: [2, 1, 3] },
          },
          'own2|quiz': { sessions: 1, attempts: 3, fails: 2, time: 500, k: { 二: [1, 1, 0], 九: [2, 1, 2] } },
        },
      },
      seed: 7,
      ops: [
        ['begin', 'own2', 'study'],
        ['commit', false, 1000],
        ['commit', false, 1000],
        ['commit', false, 1000],
      ],
    },
    {
      name: 'shuffle of a whole set',
      state: { sets: [{ id: 'own2', name: 'Ten', kanji: [...'一二三四五六七八九十'] }], cfg: { shuffle: true } },
      seed: 99,
      ops: [['begin', 'own2', 'quiz'], ...Array(10).fill(['commit', false, 500])],
    },
    {
      name: 'repeat until perfect adds retries',
      state: { sets: [own], cfg: { repeatPerfect: true } },
      ops: [
        ['begin', 'own1', 'study'],
        ['retry', 3000],
        ['retry', 3000],
        ['commit', true, 3000],
        ['commit', false, 1000],
        ['commit', false, 1000],
        ['commit', false, 1000],
      ],
    },
    {
      name: 'review takes due kanji, lowest box first, always recall',
      state: {
        cfg: { mode: 'trace' },
        srs: {
          日: [2, 20790, 0],
          本: [0, 20789, 3],
          語: [0, 20780, 2],
          学: [5, 20788, 0],
          校: [1, 20792, 0],
          先: [3, 20700, 1],
          生: [0, 20789, 0],
          時: [1, 20787, 0],
          間: [1, 20790, 0],
          勉: [4, 20786, 0],
          強: [2, 20785, 0],
          山: [0, 20790, 0],
          川: [3, 20784, 0],
          田: [0, 20789, 0],
          人: [5, 20783, 2],
        },
      },
      ops: [['review'], ['commit', true, 1000], ['finish', 1000]],
    },
    {
      name: 'lookup practice of one kanji',
      state: { sets: [own] },
      ops: [
        ['lookup', '鬱'],
        ['commit', true, 1000],
        ['commit', false, 1000],
      ],
    },
    {
      name: 'resume continues a stored session',
      state: {
        sets: [own],
        session: {
          kind: 'study',
          id: 'own1',
          queue: ['日', '本', '語', '日'],
          i: 2,
          fails: 1,
          per: { 日: [1, 1, 0], 本: [1, 0, 1] },
          active: 9000,
          mode: 'recall',
        },
      },
      ops: [
        ['begin', 'own1', 'study', true],
        ['commit', false, 2000],
        ['commit', false, 2000],
      ],
    },
    {
      name: 'support note counter wraps',
      state: { sets: [own], sup: { n: 4, t: 5 } },
      seed: 3,
      ops: [
        ['begin', 'own1', 'quiz'],
        ['commit', false, 100],
        ['commit', false, 100],
        ['commit', false, 100],
      ],
    },
    {
      name: 'streak restarts after a gap',
      state: { sets: [own], streak: { d: '2026-11-30', n: 9 } },
      ops: [
        ['begin', 'own1', 'study'],
        ['commit', false, 100],
        ['commit', false, 100],
        ['commit', false, 100],
      ],
    },
  ];

  const sessions = [];
  for (const sc of scenarios) {
    let now = T0;
    await setNow(now);
    await page.evaluate(
      ([state, seed]) => {
        window.__setState(state);
        window.__seed(seed);
      },
      [sc.state, sc.seed ?? 1],
    );
    const initial = await page.evaluate(() => window.__clone(S));
    const steps = [];
    const queue = [...sc.ops];
    while (queue.length) {
      const [op, a, b, c] = queue.shift();
      if (op === 'finish') {
        // Answer correctly until the session ends.
        if (steps.at(-1)?.cur) queue.unshift(['commit', false, a], ['finish', a]);
        continue;
      }
      if (op === 'commit' || op === 'retry') {
        now += op === 'commit' ? b : a;
        await setNow(now);
      }
      const result = await page.evaluate(
        ([op, a, b, c]) => {
          if (op === 'begin') begin(a, b, c);
          else if (op === 'review') startReview();
          else if (op === 'lookup') {
            JLS.lookup = { id: 'lookup', name: 'Practice', kanji: [a], ro: true };
            begin('lookup', 'study');
          } else if (op === 'commit') commit(CUR, CUR.queue[CUR.i], a);
          else if (op === 'retry') recordWritingRetry(CUR, CUR.queue[CUR.i]);
          return {
            state: window.__clone(S),
            cur: CUR
              ? { queue: [...CUR.queue], i: CUR.i, mode: CUR.mode, sid: CUR.sid ?? null, pool: [...CUR.pool] }
              : null,
          };
        },
        [op, a, b, c],
      );
      const step = { op: [op, a, b, c].filter((x) => x !== undefined), now, ...result };
      if (!result.cur && op === 'commit') step.summary = await summaryOf();
      steps.push(step);
    }
    sessions.push({ name: sc.name, seed: sc.seed ?? 1, initial, steps });
  }
  write('sessions.json', { t0: T0, sessions }, true);

  // ---------------------------------------------------------------- srs, missed, status
  await setNow(T0);
  write(
    'srs.json',
    await page.evaluate(() => {
      const out = { today: dayNo(), due: [], missed: [], status: [] };
      // biome-ignore format: one line per group reads better than one line per item
      const tables = [
        {},
        { 日: [0, 20790, 0] },
        { 日: [2, 20791, 0], 本: [2, 20790, 0], 語: [0, 20792, 0], 学: [1, 20791, 5], 校: [0, 20791, 0], zz: [0, 1, 0], constructor: [0, 1, 0] },
      ];
      for (const srs of tables) {
        window.__setState({ srs });
        const all = Object.keys(S.srs).filter((c) => KD[c]).length;
        out.due.push({
          srs,
          due: srsDue(),
          all,
          weak: Object.entries(S.srs).filter(([c, e]) => KD[c] && e[2] >= 2).length,
        });
      }
      const stats = {
        a: {
          sessions: 1,
          attempts: 9,
          fails: 5,
          time: 1,
          k: { 日: [3, 2, 0], 本: [2, 1, 3], 語: [1, 0, 1], 学: [3, 2] },
        },
        'a|quiz': { sessions: 1, attempts: 4, fails: 3, time: 1, k: { 日: [1, 1, 2], 校: [2, 2, 0], 語: [1, 0, 3] } },
      };
      const set = { id: 'a', name: 'A', kanji: ['日', '本', '語', '学', '校', '先'] };
      window.__setState({ sets: [set], stats });
      out.missed.push({ stats, set, missed: missedOf(findSet('a')) });
      for (const c of set.kanji) out.status.push([c, kStat('a', c).className.replace('stt ', '')]);
      return out;
    }),
  );

  // ---------------------------------------------------------------- backups
  const rich = {
    sets: [
      { id: 'm1abc', name: 'First', kanji: ['日', '本', '語'] },
      { id: 'm2xyz', name: '𠮟 and friends', kanji: ['𠮟', '鬱', '一'] },
      { id: 'empty', name: 'Empty', kanji: [] },
    ],
    stats: {
      m1abc: { sessions: 3, attempts: 12, fails: 2, time: 65432, k: { 日: [5, 1, 3], 本: [4, 1, 0], 語: [3, 0, 3] } },
      'm1abc|quiz': {
        sessions: 1,
        attempts: 3,
        fails: 0,
        time: 2222,
        k: { 日: [1, 0, 1], 本: [1, 0, 1], 語: [1, 0, 1] },
      },
      'jlpt-N5-1': { sessions: 1, attempts: 14, fails: 1, time: 99999, k: { 日: [2, 1, 1], 一: [1, 0, 1] } },
      review: { sessions: 2, attempts: 5, fails: 0, time: 4000, k: { 𠮟: [2, 0, 2] } },
    },
    srs: { 日: [3, 20795, 1], 本: [0, 20791, 0], 語: [5, 20820, 2], 𠮟: [1, 20792, 0] },
    seen: { 日: 20780, 本: 20781, 鬱: 1, 𠮟: 20790 },
    jdone: { 'jlpt-N5-1': 1, 'jlpt-N5-2': 1 },
    kdone: { 'kana-h-0': { w: 1, q: 1 }, 'kana-k-3': { q: 1 } },
    streak: { d: '2026-12-03', n: 12 },
    last: 'm1abc',
    daily: { d: 'Thu Dec 03 2026', trace: 3, recall: 2, quiz: 1 },
    sup: { n: 2, t: 4 },
    cfg: {
      theme: 'dark',
      op: 0.45,
      tol: 24,
      mode: 'recall',
      shuffle: true,
      kdir: 'r2k',
      dtab: 'kanji',
      kscript: 'k',
      pickTab: 'jlpt',
    },
  };
  const kanaStats = {
    sets: [],
    stats: {
      'kana-h-0': {
        sessions: 1,
        attempts: 5,
        fails: 1,
        time: 5000,
        k: { あ: [1, 0, 1], い: [2, 1, 1], う: [1, 0, 1] },
      },
      'kana-h-13': {
        sessions: 1,
        attempts: 4,
        fails: 2,
        time: 4000,
        k: { きゃ: [2, 1, 1], きゅ: [1, 0, 1], しょ: [1, 1, 0] },
      },
      'kana-h-16|quiz': {
        sessions: 2,
        attempts: 5,
        fails: 1,
        time: 3000,
        k: { ねこ: [2, 0, 2], いぬ: [2, 1, 1], はな: [1, 0, 1] },
      },
      'kana-k-16': { sessions: 1, attempts: 2, fails: 0, time: 1000, k: { テレビ: [1, 0, 1], パン: [1, 0, 1] } },
    },
    kdone: { 'kana-h-0': { w: 1 }, 'kana-h-13': { w: 1 }, 'kana-h-16': { q: 1 }, 'kana-k-16': { w: 1 } },
  };
  const big = {
    sets: [
      {
        id: 'bigset',
        name: 'Everything N5 and N4',
        kanji: await page.evaluate(() => [...JL.N5, ...JL.N4].flatMap((g) => g.kanji)),
      },
    ],
  };
  big.srs = Object.fromEntries(big.sets[0].kanji.map((c, i) => [c, [i % 6, 20780 + (i % 40), i % 3]]));
  big.stats = {
    bigset: {
      sessions: 9,
      attempts: 900,
      fails: 120,
      time: 3_600_000,
      k: Object.fromEntries(big.sets[0].kanji.map((c, i) => [c, [3 + (i % 4), i % 3, i % 5]])),
    },
  };
  big.seen = Object.fromEntries(big.sets[0].kanji.map((c) => [c, 20780]));

  const b64u = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const backups = [];
  for (const [name, state] of [
    ['empty', {}],
    ['rich', rich],
    ['kana stats', kanaStats],
    ['big', big],
  ]) {
    const r = await page.evaluate(async (state) => {
      window.__setState(state);
      const snap = snapshot();
      const full = await makeCode(false);
      const lite = await makeCode(true);
      return {
        state: window.__clone(S),
        snapshot: window.__clone(snap),
        fileText: JSON.stringify(snap, null, 1),
        packFull: window.__clone(packData(false)),
        packLite: window.__clone(packData(true)),
        codeFull: full,
        codeLite: lite,
        readFull: window.__clone(await readCode(full)),
        readLite: window.__clone(await readCode(lite)),
        info: backupInfo(snap),
      };
    }, state);
    // 1.x never produced KK2 codes, but it reads them: a file object, plain or deflated.
    const json = Buffer.from(JSON.stringify(r.snapshot));
    r.kk20 = `KK20.${b64u(json)}`;
    r.kk21 = `KK21.${b64u(deflateRawSync(json))}`;
    r.readKk21 = await page.evaluate(async (code) => window.__clone(await readCode(code)), r.kk21);
    backups.push({ name, ...r });
  }

  // What 1.8.3 accepts and rejects.
  const rejects = await page.evaluate(async () => {
    const tryCode = async (c) => {
      try {
        await readCode(c);
        return true;
      } catch {
        return false;
      }
    };
    const tryFile = (t) => {
      try {
        parseFile(t);
        return true;
      } catch {
        return false;
      }
    };
    const codes = [
      '',
      'hello',
      'KK3',
      'KK31.',
      'KK31.!!!!',
      'KK41.abcd',
      'KK30.e30',
      'KK30.eyJ2IjozfQ',
      'KK20.e30',
      'KK20.eyJhcHAiOiJrYWtpdG9yaSIsInNldHMiOltdfQ',
      ' KK20.eyJhcHAiOiJrYWtp\ndG9yaSIsInNldHMiOltdfQ  ',
      'kk20.eyJhcHAiOiJrYWtpdG9yaSIsInNldHMiOltdfQ',
    ];
    const files = [
      '',
      '{}',
      '[]',
      'null',
      '{"app":"kakitori"}',
      '{"app":"kakitori","sets":[]}',
      '{"app":"other","sets":[]}',
      '{"app":"kakitori","v":1,"sets":[],"stats":{}}',
      '{"app":"kakitori","sets":{}}',
      'not json',
    ];
    const outC = [];
    for (const c of codes) outC.push([c, await tryCode(c)]);
    return { codes: outC, files: files.map((t) => [t, tryFile(t)]) };
  });

  // Merging a backup into a device that already has data.
  const merges = [];
  const local = {
    sets: [
      { id: 'm1abc', name: 'First (local copy)', kanji: ['山', '川'] },
      { id: 'localonly', name: 'Local only', kanji: ['田'] },
    ],
    stats: {
      m1abc: { sessions: 1, attempts: 2, fails: 2, time: 10, k: { 山: [1, 1, 0] } },
      localonly: { sessions: 4, attempts: 4, fails: 0, time: 40, k: { 田: [4, 0, 4] } },
    },
    srs: { 日: [0, 20000, 9], 山: [2, 20800, 0] },
    seen: { 山: 20700 },
    jdone: { 'jlpt-N4-1': 1 },
    kdone: { 'kana-h-0': { w: 1 }, 'kana-h-1': { q: 1 } },
    cfg: { theme: 'light', tol: 12, autoHint: false },
    last: 'localonly',
  };
  for (const [name, localExtra, source] of [
    ['newer streak in backup wins', { streak: { d: '2026-12-01', n: 3 } }, 'codeFull'],
    ['older streak in backup loses', { streak: { d: '2026-12-09', n: 30 } }, 'codeFull'],
    ['no local streak', {}, 'codeFull'],
    ['lite code keeps local settings and results', { streak: { d: '2026-12-01', n: 3 } }, 'codeLite'],
    ['file import', {}, 'fileText'],
  ]) {
    const richBackup = backups.find((b) => b.name === 'rich');
    const r = await page.evaluate(
      async ([localState, text, isFile]) => {
        window.__setState(localState);
        const before = window.__clone(S);
        const d = isFile ? parseFile(text) : await readCode(text);
        const n = applyBackup(d);
        return { before, n, after: window.__clone(S) };
      },
      [{ ...local, ...localExtra }, richBackup[source], source === 'fileText'],
    );
    merges.push({ name, source, input: richBackup[source], ...r });
  }
  // A backup whose `last` points at a set that does not exist, and a v1 file.
  merges.push({
    name: 'v1 file and unknown last',
    source: 'fileText',
    input: JSON.stringify({
      app: 'kakitori',
      v: 1,
      sets: [{ id: 'old1', name: 'Old', kanji: ['日', 'x', 'あ', '本'] }],
      stats: { old1: { sessions: 1, attempts: 2, fails: 0, time: 5, k: { 日: [1, 0] } } },
      last: 'nope',
    }),
    ...(await page.evaluate(
      ([localState, text]) => {
        window.__setState(localState);
        const before = window.__clone(S);
        const n = applyBackup(parseFile(text));
        return { before, n, after: window.__clone(S) };
      },
      [
        local,
        JSON.stringify({
          app: 'kakitori',
          v: 1,
          sets: [{ id: 'old1', name: 'Old', kanji: ['日', 'x', 'あ', '本'] }],
          stats: { old1: { sessions: 1, attempts: 2, fails: 0, time: 5, k: { 日: [1, 0] } } },
          last: 'nope',
        }),
      ],
    )),
  });
  write('backup.json', { now: T0, backups, rejects, merges }, true);

  // ---------------------------------------------------------------- streak and today
  const streaks = [];
  for (const [streak, offsetDays] of [
    [null, 0],
    [{ d: '2026-12-03', n: 5 }, 0],
    [{ d: '2026-12-02', n: 5 }, 0],
    [{ d: '2026-12-01', n: 5 }, 0],
    [{ d: '2026-12-03', n: 5 }, 1],
    [{ d: '2026-12-03', n: 5 }, 2],
    [{ d: '2026-12-31', n: 2 }, 29],
  ]) {
    await setNow(T0 + offsetDays * DAY);
    streaks.push(
      await page.evaluate(
        ([streakIn, now]) => {
          window.__setState(streakIn ? { streak: streakIn } : {});
          const shown = streak();
          bumpStreak();
          return { now, in: streakIn, shown, bumped: window.__clone(S.streak), daily: window.__clone(daily()) };
        },
        [streak, T0 + offsetDays * DAY],
      ),
    );
  }
  write('streak.json', streaks);

  await context.close();
} finally {
  await browser.close();
  server.close();
}
console.log(`fixtures written to ${OUT}`);
