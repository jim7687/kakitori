// The dictionary: words (JMdict) and single kanji (KANJIDIC), searched while you type. Also the page of
// one word and the page of one kanji.
import { beginLookup } from '../app/actions';
import { setLocation } from '../app/router';
import type { Screen, ScreenContext, ScreenResult } from '../app/screen';
import { toast } from '../app/toast';
import { type Child, dotted, fill, h, ja, mixed, plural } from '../core/dom';
import { icon } from '../core/icons';
import { cleanNote, NOTE_MAX, S, save } from '../core/store';
import { dayNumber } from '../core/time';
import {
  searchWords,
  WORD_PAGE,
  type WordSearch,
  warmDictionary,
  watchDictionaryLoad,
  wordByLink,
  wordEntries,
  wordsWithKanji,
} from '../data/dict';
import dictInfo from '../data/dict-info.json';
import { LEVEL_OF } from '../data/jlpt';
import { isKanji, kanji, readingLine } from '../data/kanji';
import { addOneKanji, findSet, lastSet } from '../data/sets';
import { headword, isKanaWord, type Word, type WordForm, type WordSense } from '../domain/dict-data';
import { type Focus, type FocusReason, studyFocus } from '../domain/focus';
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

const INTRO: Record<Tab, string> = {
  words: `Look up Japanese words by English meaning, kana, romaji or kanji. This is the whole of JMdict: more than ${(
    Math.floor(dictInfo.words / 10_000) * 10_000
  ).toLocaleString('en')} words.`,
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

function wordRow(word: Word): HTMLElement {
  const { senses } = word;
  return h(
    'a',
    { class: 'wrow', href: `#/word/${word.id}` },
    h(
      'span',
      { class: 'wrow-head' },
      isKanaWord(word) ? null : ja(word.readings[0]?.text ?? '', 'small'),
      ja(headword(word), 'b'),
    ),
    h(
      'span',
      { class: 'wrow-gloss' },
      senses.slice(0, 2).map((s, n) => h('span', {}, mixed((senses.length > 1 ? `${n + 1}. ` : '') + s.gloss))),
      h(
        'small',
        {},
        dotted(
          word.common && 'Common',
          senses[0]?.pos && h('span', {}, mixed(senses[0].pos)),
          senses.length > 2 && `${senses.length} meanings`,
        ),
      ),
    ),
    h('span', { class: 'row-end' }, icon('right', 18)),
  );
}

/** Why a kanji is suggested, in the words of the row. */
const WHY: Record<FocusReason, string> = {
  due: 'Due for review',
  missed: 'Missed lately',
  ahead: 'Next in your set',
  seen: 'Looked at lately',
};

function focusRow(focus: Focus): HTMLElement {
  const k = kanji(focus.item);
  return row({
    path: `/k/${encodeURIComponent(focus.item)}`,
    lead: tile(focus.item),
    title: k?.meanings.slice(0, 3).join(', ') || focus.item,
    sub: dotted(WHY[focus.why], k && readingLine(k) && ja(readingLine(k))),
  });
}

/** The kanji this user is working on: what the dictionary offers before anything is typed. */
const focusNow = (): Focus[] => studyFocus(S, dayNumber(), isKanji, findSet(S.session?.id) ?? lastSet());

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

  // Nothing typed yet: what can be looked up, and a start from this user's own studies. Someone who has
  // not studied anything gets no suggestions; there is nothing yet that they would be about.
  const intro = (mine: number): Child => {
    const focus = focusNow();
    if (!focus.length) return h('div', { class: 'dict-intro' }, note(INTRO[tab]));
    if (tab === 'kanji') {
      return h(
        'div',
        { class: 'dict-intro' },
        note(INTRO[tab]),
        section('From your studies', rows(focus.map(focusRow))),
      );
    }
    const slot = h('div', { class: 'dict-suggest' });
    wordsWithKanji(
      focus.map((f) => f.item),
      6,
    ).then(
      (words) => {
        if (mine !== run || disposed || !words.length) return;
        slot.replaceChildren(
          section(
            'Words with kanji you are studying',
            h(
              'ul',
              { class: 'rows' },
              words.map((word) => h('li', {}, wordRow(word))),
            ),
          ),
        );
      },
      // Without the dictionary there is nothing to suggest; the search itself says so when it is used.
      () => {},
    );
    return h('div', { class: 'dict-intro' }, note(INTRO[tab]), slot);
  };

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

  function paintWords(r: WordSearch, entries: Word[]): void {
    if (!r.total) {
      out.replaceChildren(
        h(
          'div',
          { class: 'empty' },
          h('p', { class: 'empty-title' }, 'No words found.'),
          note('Try another spelling, a shorter search, or an English meaning.'),
        ),
      );
      return;
    }
    let count = entries.length;
    const info = status();
    const list = h(
      'ul',
      { class: 'rows' },
      entries.map((word) => h('li', {}, wordRow(word))),
    );
    const more = button('Show more', {
      onclick: async () => {
        more.disabled = true;
        const mine = run;
        try {
          const indices = Array.from(r.list.slice(count, count + WORD_PAGE));
          const next = await wordEntries(indices);
          if (mine !== run || disposed) return;
          for (const word of next) if (word) list.append(h('li', {}, wordRow(word)));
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
      fill(out, intro(mine));
      return;
    }
    if (tab === 'kanji') {
      fill(out, kanjiResults(kanjiSearch(q)));
      if (restore) ctx.restoreScroll();
      return;
    }
    // The first search loads the dictionary; say so if that takes a moment. From the device's own copy it
    // does not; the first time over a slow connection it does, and then how far it is says more.
    let unwatch = (): void => {};
    const slow = window.setTimeout(() => {
      if (mine !== run || disposed) return;
      const share = h('span', { 'aria-hidden': 'true' });
      out.replaceChildren(
        h('p', { class: 'note status', role: 'status' }, 'Loading the dictionary… ', share),
        skeleton(4),
      );
      unwatch = watchDictionaryLoad((part) => {
        share.textContent = part > 0 && part < 1 ? `${Math.round(part * 100)}%` : '';
      });
    }, 250);
    try {
      const r = await searchWords(q);
      let entries = r.first;
      if (restore && shown > entries.length && r.total > entries.length) {
        const rest = await wordEntries(Array.from(r.list.slice(entries.length, shown)));
        entries = entries.concat(rest.filter((word): word is Word => word !== null));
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
      unwatch();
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

/** "往く (rare), ゆく": other ways to write or read a word, each with what the dictionary says about it. */
function formList(forms: WordForm[]): Child[] {
  return forms.flatMap((form, n) => [n ? ', ' : '', ja(form.text), form.mark ? ` (${form.mark})` : '']);
}

/** Words the dictionary points to, each a search for that word. */
function wordLinks(words: string[]): Child[] {
  return words.flatMap((word, n) => [
    n ? ', ' : '',
    textLink(ja(word), `/dict?${new URLSearchParams({ q: word, t: 'words' })}`),
  ]);
}

function senseItem(sense: WordSense, before: WordSense | undefined): HTMLElement {
  // The part of speech is said once for a run of senses that share it, as in a printed dictionary.
  const about = dotted(
    sense.pos && sense.pos !== before?.pos && h('span', {}, mixed(sense.pos)),
    sense.tags && h('span', {}, mixed(sense.tags)),
  );
  return h(
    'li',
    {},
    about.length ? h('small', {}, about) : null,
    h('span', {}, mixed(sense.gloss)),
    sense.note ? h('small', { class: 'sense-note' }, mixed(sense.note)) : null,
    sense.see.length ? h('small', { class: 'sense-note' }, 'See also ', wordLinks(sense.see)) : null,
    sense.antonyms.length ? h('small', { class: 'sense-note' }, 'Opposite: ', wordLinks(sense.antonyms)) : null,
  );
}

export function wordScreen(ctx: ScreenContext): ScreenResult {
  const link = Number(ctx.params[0]);
  if (!Number.isInteger(link) || link < 0) return { redirect: '/dict' };
  const el = h('div', { class: 'word' }, skeleton(5));
  let disposed = false;

  const paint = (word: Word): void => {
    const kanaWord = isKanaWord(word);
    const reading = word.readings[0]?.text ?? '';
    const chars = [...new Set([...(word.forms[0]?.text ?? '')].filter(isKanji))];
    const also = [...word.forms.slice(kanaWord ? 0 : 1), ...word.readings.slice(1)];
    el.replaceChildren(
      h(
        'header',
        { class: 'word-head' },
        h(
          'div',
          {},
          kanaWord ? null : ja(reading, 'p', { class: 'word-kana' }),
          ja(headword(word), 'p', { class: 'word-main' }),
          word.common ? note('Common word') : null,
        ),
        canSpeak() ? button('Listen', { icon: 'volume', onclick: () => speak(reading) }) : null,
      ),
      also.length ? note('Also written or read: ', formList(also)) : '',
      chars.length
        ? h(
            'div',
            { class: 'btns' },
            button(chars.length > 1 ? 'Write its kanji' : `Write ${chars[0]}`, {
              variant: 'primary',
              icon: 'pen',
              onclick: () => beginLookup(chars),
            }),
          )
        : '',
      section(
        'Meanings',
        h(
          'ol',
          { class: 'senses' },
          word.senses.map((sense, n) => senseItem(sense, word.senses[n - 1])),
        ),
      ),
      chars.length ? section('Kanji in this word', rows(chars.map((c) => kanjiRow(c, false)))) : '',
    );
    ctx.restoreScroll();
  };

  wordByLink(link).then(
    (word) => {
      if (disposed) return;
      if (word) paint(word);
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

  const card = kanjiCard(c);
  const actions = h(
    'div',
    { class: 'btns' },
    button('Write it', { variant: 'primary', icon: 'pen', onclick: () => beginLookup(c) }),
    linkButton(['Words with ', ja(c)], `/dict?${new URLSearchParams({ q: c, t: 'words' })}`),
    S.sets.length ? button('Add to set', { icon: 'plus', onclick: addToSet }) : null,
  );
  // On a phone the card is longer than the screen: its actions go right under its head.
  const head = card.querySelector('.kcard-head');
  if (head) head.after(actions);
  return {
    el: h(
      'div',
      { class: 'kpage' },
      card,
      head ? '' : actions,
      section('Your progress', note(progress)),
      section('Your note', noteEditor(c)),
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

/**
 * The learner's own note on a kanji: a story or a hint that helps them remember it. Kept as they type, and
 * shown again in the Info sheet while writing the kanji (once it is not hidden) and on the Learn page.
 */
function noteEditor(c: string): HTMLElement {
  const field = h('textarea', {
    class: 'input',
    rows: 3,
    maxlength: NOTE_MAX,
    'aria-label': `Your note on ${c}`,
    placeholder: 'A story or a hint that helps you remember it, like “a person resting against a tree”.',
  });
  field.value = S.notes?.[c] ?? '';
  let timer = 0;
  const keep = (): void => {
    window.clearTimeout(timer);
    const text = cleanNote(field.value, c);
    if (text === (S.notes?.[c] ?? undefined)) return;
    const notes = { ...S.notes };
    if (text) notes[c] = text;
    else delete notes[c];
    if (Object.keys(notes).length) S.notes = notes;
    else delete S.notes;
    save();
  };
  field.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(keep, 600);
  });
  field.addEventListener('blur', keep);
  return h(
    'div',
    { class: 'stackv' },
    field,
    note('Only you see it. It is kept with your progress, in backups and in sync.'),
  );
}
