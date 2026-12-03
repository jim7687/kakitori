// The dictionary: words (JMdict) and single kanji (KANJIDIC), searched while you type. Also the page of
// one word and the page of one kanji.
import { beginLookup } from '../app/actions';
import { setLocation } from '../app/router';
import type { Screen, ScreenContext, ScreenResult } from '../app/screen';
import { toast } from '../app/toast';
import { type Child, dotted, fill, h, ja, mixed, plural } from '../core/dom';
import { icon } from '../core/icons';
import { S, save } from '../core/store';
import { dayNumber } from '../core/time';
import { searchWords, WORD_PAGE, type WordSearch, warmDictionary, wordEntries, wordEntry } from '../data/dict';
import { LEVEL_OF } from '../data/jlpt';
import { isKanji, kanji, readingLine } from '../data/kanji';
import { addOneKanji } from '../data/sets';
import { type DictEntry, headword, isKanaWord, posText } from '../domain/dict-search';
import { kanjiSearch, type SearchResult } from '../domain/search';
import { totalsFor } from '../domain/session';
import {
  button,
  canSpeak,
  linkButton,
  note,
  row,
  rows,
  section,
  skeleton,
  speak,
  status,
  tabs,
  textLink,
  tile,
} from '../ui/kit';
import { openSheet } from '../ui/sheet';
import { kanjiCard } from './kanji-card';

type Tab = 'words' | 'kanji';

const EXAMPLES: Record<Tab, string[]> = {
  words: ['water', 'たべる', 'taberu', '食べ物', 'to eat'],
  kanji: ['water', 'みず', '日本語', '8 strokes', 'n4'],
};
const INTRO: Record<Tab, string> = {
  words:
    'Look up Japanese words by English meaning, kana, romaji or kanji. The dictionary holds about 33,000 common words.',
  kanji:
    'Find single kanji by meaning, reading, JLPT level (n4) or stroke count (8 strokes). Type several kanji at once, or a whole word, to see each kanji. Separate meanings with commas.',
};
const PLACEHOLDER: Record<Tab, string> = {
  words: 'English, kana, romaji or kanji',
  kanji: 'Meaning, reading, kanji or 8 strokes',
};

export function kanjiRow(c: string, strokes = true): HTMLElement {
  const k = kanji(c);
  const level = LEVEL_OF.get(c);
  return row({
    path: `/k/${encodeURIComponent(c)}`,
    lead: tile(c),
    title: k?.meanings.slice(0, 3).join(', ') || c,
    sub: k ? dotted(readingLine(k) && ja(readingLine(k)), level, strokes && plural(k.strokes, 'stroke')) : undefined,
  });
}

function wordRow(index: number, e: DictEntry): HTMLElement {
  const senses = e[2];
  return h(
    'a',
    { class: 'wrow', href: `#/word/${index}` },
    h('span', { class: 'wrow-head' }, isKanaWord(e) ? null : ja(e[1][0] ?? '', 'small'), ja(headword(e), 'b')),
    h(
      'span',
      { class: 'wrow-gloss' },
      senses.slice(0, 2).map((s, n) => h('span', {}, mixed((senses.length > 1 ? `${n + 1}. ` : '') + s[1]))),
      h('small', {}, mixed([e[5] ? 'Common' : '', posText(senses[0]?.[0] ?? '')].filter(Boolean).join(' · '))),
    ),
    h('span', { class: 'row-end' }, icon('right', 18)),
  );
}

export function dictScreen(ctx: ScreenContext): Screen {
  const asked = ctx.query.get('t');
  let tab: Tab = asked === 'words' || asked === 'kanji' ? asked : (S.cfg.dtab ?? 'words');
  const saved = ctx.saved as { shown?: number } | undefined;
  let shown = Math.max(WORD_PAGE, Number(saved?.shown) || WORD_PAGE);
  let run = 0;
  let timer = 0;
  let disposed = false;

  const fine = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
  const input = h('input', {
    class: 'input search-input',
    type: 'search',
    value: ctx.query.get('q') ?? '',
    enterkeyhint: 'search',
    autocomplete: 'off',
    autocapitalize: 'off',
    autocorrect: 'off',
    spellcheck: 'false',
    // A keyboard that opens by itself covers half a phone screen; with a mouse there is nothing to cover.
    'data-autofocus': fine ? true : null,
  });
  const clear = h(
    'button',
    {
      type: 'button',
      class: 'search-clear',
      'aria-label': 'Clear search',
      hidden: !input.value,
      onclick: () => {
        input.value = '';
        input.focus();
        search();
      },
    },
    icon('x', 18),
  );
  const out = h('div', { class: 'dict-out', id: 'dict-panel', role: 'tabpanel' });

  const describe = (): void => {
    input.placeholder = PLACEHOLDER[tab];
    input.setAttribute('aria-label', `Search ${tab}`);
  };

  const intro = (): Child =>
    h(
      'div',
      { class: 'dict-intro' },
      note(INTRO[tab]),
      h(
        'div',
        { class: 'chips' },
        EXAMPLES[tab].map((text) =>
          h(
            'button',
            {
              type: 'button',
              class: 'chipbtn',
              lang: /[^ -~]/.test(text) ? 'ja' : null,
              onclick: () => {
                input.value = text;
                search();
              },
            },
            text,
          ),
        ),
      ),
    );

  const kanjiResults = (r: SearchResult | null): Child => {
    if (!r?.list.length) {
      return h(
        'div',
        { class: 'empty' },
        h('p', { class: 'empty-title' }, 'No kanji found.'),
        note('Try another spelling, an English meaning, or a reading in kana. To look up a word, use the Words tab.'),
      );
    }
    return [
      status(r.total > r.list.length ? `Showing ${r.list.length} of ${r.total} kanji.` : `${r.total} kanji`),
      rows(r.list.map((c) => kanjiRow(c))),
    ];
  };

  function paintWords(r: WordSearch, entries: DictEntry[]): void {
    if (!r.total) {
      out.replaceChildren(
        h(
          'div',
          { class: 'empty' },
          h('p', { class: 'empty-title' }, 'No words found.'),
          note(
            'Try another spelling, a shorter search, or an English meaning. The dictionary holds common words only.',
          ),
        ),
      );
      return;
    }
    let count = entries.length;
    const info = status();
    const list = h(
      'ul',
      { class: 'rows' },
      entries.map((e, n) => h('li', {}, wordRow(r.list[n]!, e))),
    );
    const more = button('Show more', {
      onclick: async () => {
        more.disabled = true;
        const mine = run;
        try {
          const indices = Array.from(r.list.slice(count, count + WORD_PAGE));
          const next = await wordEntries(indices);
          if (mine !== run || disposed) return;
          next.forEach((e, n) => {
            if (e) list.append(h('li', {}, wordRow(indices[n]!, e)));
          });
          count += indices.length;
          shown = count;
          describeCount();
        } catch {
          toast('The dictionary could not be read. Try again.');
        } finally {
          more.disabled = false;
        }
      },
    });
    const describeCount = (): void => {
      info.textContent = r.total > count ? `Showing ${count} of ${r.total} words.` : plural(r.total, 'word');
      more.hidden = count >= r.total;
    };
    describeCount();
    out.replaceChildren(info, list, h('div', { class: 'btns' }, more));
  }

  async function search(restore = false): Promise<void> {
    const mine = ++run;
    const q = input.value;
    clear.hidden = !q;
    if (!restore) shown = WORD_PAGE;
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q);
    params.set('t', tab);
    setLocation(`/dict?${params}`);
    if (!q.trim()) {
      fill(out, intro());
      return;
    }
    if (tab === 'kanji') {
      fill(out, kanjiResults(kanjiSearch(q)));
      if (restore) ctx.restoreScroll();
      return;
    }
    // The first search loads the dictionary; say so if that takes a moment.
    const slow = window.setTimeout(() => {
      if (mine === run && !disposed) out.replaceChildren(status('Loading the dictionary…'), skeleton(4));
    }, 250);
    try {
      const r = await searchWords(q);
      let entries = r.first;
      if (restore && shown > entries.length && r.total > entries.length) {
        const rest = await wordEntries(Array.from(r.list.slice(entries.length, shown)));
        entries = entries.concat(rest.filter((e): e is DictEntry => e !== null));
      }
      if (mine !== run || disposed) return;
      paintWords(r, entries);
      if (restore) ctx.restoreScroll();
    } catch {
      if (mine !== run || disposed) return;
      out.replaceChildren(
        note('The dictionary could not be opened. Check your connection and try again.'),
        h('div', { class: 'btns' }, button('Try again', { icon: 'refresh', onclick: () => search(restore) })),
      );
    } finally {
      clearTimeout(slow);
    }
  }

  input.addEventListener('input', () => {
    clear.hidden = !input.value;
    clearTimeout(timer);
    timer = window.setTimeout(search, 150);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    clearTimeout(timer);
    search();
    // On a phone, Search on the keyboard also puts the keyboard away.
    if (!fine) input.blur();
  });

  const bar = tabs<Tab>(
    'Dictionary',
    [
      ['words', 'Words'],
      ['kanji', 'Kanji'],
    ],
    tab,
    (id) => {
      tab = id;
      S.cfg.dtab = id;
      save();
      describe();
      search();
    },
    'dict-panel',
  );

  describe();
  if (tab === 'words') warmDictionary();
  search(ctx.direction !== 'push' && ctx.direction !== 'replace');

  return {
    el: h(
      'div',
      { class: 'dict' },
      h('div', { class: 'dict-top' }, h('div', { class: 'search' }, icon('search', 20), input, clear), bar.el),
      out,
    ),
    title: 'Dictionary',
    jp: '辞書',
    tab: 'dict',
    state: () => ({ shown }),
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}

export function wordScreen(ctx: ScreenContext): ScreenResult {
  const index = Number(ctx.params[0]);
  if (!Number.isInteger(index) || index < 0) return { redirect: '/dict' };
  const el = h('div', { class: 'word' }, skeleton(5));
  let disposed = false;

  const paint = (e: DictEntry): void => {
    const kanaWord = isKanaWord(e);
    const reading = e[1][0] ?? '';
    const chars = [...new Set([...(e[0][0] ?? '')].filter(isKanji))];
    const also = [...e[0].slice(kanaWord ? 0 : 1), ...e[1].slice(1)];
    el.replaceChildren(
      h(
        'header',
        { class: 'word-head' },
        h(
          'div',
          {},
          kanaWord ? null : ja(reading, 'p', { class: 'word-kana' }),
          ja(headword(e), 'p', { class: 'word-main' }),
          e[5] ? note('Common word') : null,
        ),
        canSpeak() ? button('Listen', { icon: 'volume', onclick: () => speak(reading) }) : null,
      ),
      also.length ? note('Also written or read: ', ja(also.join('、'))) : '',
      section(
        'Meanings',
        h(
          'ol',
          { class: 'senses' },
          e[2].map(([pos, gloss]) =>
            h('li', {}, pos ? h('small', {}, mixed(posText(pos))) : null, h('span', {}, mixed(gloss))),
          ),
        ),
      ),
      chars.length ? section('Kanji in this word', rows(chars.map((c) => kanjiRow(c, false)))) : '',
    );
    ctx.restoreScroll();
  };

  wordEntry(index).then(
    (e) => {
      if (disposed) return;
      if (e) paint(e);
      else
        el.replaceChildren(
          note('This word is not in the dictionary.'),
          h('div', { class: 'btns' }, linkButton('Search the dictionary', '/dict')),
        );
    },
    () => {
      if (!disposed)
        el.replaceChildren(note('The dictionary could not be opened. Check your connection and try again.'));
    },
  );

  return {
    el,
    title: 'Word',
    jp: '単語',
    tab: 'dict',
    up: '/dict',
    dispose() {
      disposed = true;
    },
  };
}

export function kanjiPageScreen(ctx: ScreenContext): ScreenResult {
  const c = ctx.params[0] ?? '';
  const k = kanji(c);
  if (!k) return { redirect: '/dict?t=kanji' };
  if (!S.seen[c]) {
    S.seen[c] = dayNumber();
    save();
  }
  const entry = S.srs[c];
  const today = dayNumber();
  const { attempts, fails } = totalsFor(S.stats, c);
  const counts = `${plural(attempts, 'attempt')}, ${plural(fails, 'mistake')}.`;
  let progress = 'You have not practised this kanji yet.';
  if (entry) {
    const days = entry[1] - today;
    progress = `${counts} ${days <= 0 ? 'Due for review now.' : `Next review in ${plural(days, 'day')}.`}`;
  } else if (attempts) progress = counts;

  const addToSet = (): void => {
    const sheet = openSheet({
      title: `Add ${c} to a set`,
      content: rows(
        S.sets.map((set) =>
          row({
            lead: tile(set.kanji[0] ?? '書'),
            title: set.name,
            sub: set.kanji.includes(c) ? `Already has ${c}` : plural(set.kanji.length, 'kanji', 'kanji'),
            end: set.kanji.includes(c)
              ? h('span', { class: 'row-end' }, icon('check', 18))
              : h('span', { class: 'row-end' }, icon('plus', 18)),
            onclick: () => {
              const added = addOneKanji(set.id, c);
              sheet.close();
              toast(added ? `Added ${c} to ${set.name}.` : `${c} is already in ${set.name}.`);
            },
          }),
        ),
      ),
    });
  };

  return {
    el: h(
      'div',
      { class: 'kpage' },
      kanjiCard(c),
      section('Your progress', note(progress)),
      h(
        'div',
        { class: 'btns' },
        button('Write it', { variant: 'primary', icon: 'pen', onclick: () => beginLookup(c) }),
        linkButton(['Words with ', ja(c)], `/dict?${new URLSearchParams({ q: c, t: 'words' })}`),
        S.sets.length ? button('Add to set', { icon: 'plus', onclick: addToSet }) : null,
      ),
      S.sets.length
        ? ''
        : note(textLink('Create a set', '/kanji?tab=mine'), ' in Your sets to collect kanji like this one.'),
    ),
    title: 'Kanji',
    jp: '漢字',
    tab: 'dict',
    up: '/dict?t=kanji',
  };
}
