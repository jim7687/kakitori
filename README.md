# Kakitori 書き取り

A trainer for writing kana and kanji by hand. Every stroke is checked as you write it: shape, order and
direction. Trace over a template, write from memory, take a quiz; what you miss comes back at the end of the
session and again on later days. Free, no ads, no account. It installs to the home screen and works with no
connection at all; your progress stays on your device.

**Open it:** https://jim7687.github.io/kakitori/

## What changed in 2.1.2

- **Real sentences, not a lone word.** Where a kanji has no sentence written for the app, the test uses an
  example sentence from the Tatoeba list distributed by EDRDG (`examples.utf`, indexed to JMdict). The
  reading of each word comes from that index, or from the one reading JMdict gives, and the word is kept
  only when it splits into kanji and okurigana. A line that is only one word is not used. Built by
  `tools/build-corpus-sentences.mjs` into `src/data/corpus-sentences.json`. About 2,300 kanji have a
  sentence; the rest are left out.
- Sentence tests still start with the sentences written for the app. The example sentences fill in the
  kanji those do not cover.

## What changed in 2.1.1

- **Sentence tests.** A Sentences tab on a kanji set. Each exercise is an explicit list of tokens in
  `src/data/sentences.ts`: the hiragana, the written form, and a short English gloss. The app does not guess
  a word boundary or a reading. A word is underlined only when every kanji in it is in the chosen set or on a
  lower JLPT level than the one selected. The set wins, so a kanji is never scored in both. A sentence is
  used only when it contains at least one kanji from the set.
- You write the whole word on the usual board, one character at a time, with the character hidden. The
  hiragana ending has to be there: 行ます is not accepted as 行きます. A rejected stroke is remembered and is
  not part of the score. On the result, kanji that took more than one try can be added to a set.
- Skipping a word leaves it open. Pointing at a word, or the first tap on a phone, shows its meaning.
- In a sentence test, a stroke that loops (ま, す, ほ) is matched with more room than a straight stroke. The
  checker used by ordinary writing practice is unchanged.
- Finished tests are kept on the device (the last 20) and travel in a backup file. Older backups still open,
  and a backup from before this version does not erase them. The short backup codes are unchanged.

## What changed in 2.1

- **The whole dictionary.** All of JMdict: 219,368 words instead of 33,501, each with every sense (1.x kept
  four at most), the remarks the dictionary makes on a sense, the words it points to, and the forms a word is
  rarely written in. It is searched as text in a worker (`src/domain/dict-search.ts`), answers while you
  type, and all of it is saved for offline use.
- **Suggestions that are yours.** With nothing typed, the dictionary shows the kanji you are studying (due
  for review, missed, next in your set) and common words written with them, instead of the same examples for
  everyone. Someone who has not studied anything yet sees none.
- **Updates you can see.** A new version shows itself while it downloads, with how far it is, then offers
  Restart; after the restart the app says once what changed (Settings keeps the list; for a release, add an
  entry at the top of `src/app/whats-new.ts`).
- **Install.** A card on Home and a row in Settings with an Install button. It opens the browser's own
  install dialog where there is one (Android, desktop Chromium). On iPhone and iPad no web page can do that;
  there the button shows the three taps it takes, with a backup code first, because the installed app starts
  with empty storage.
- The tabs at the bottom move between places and add no steps to Back.
- A quick second tap is a second tap and never a zoom, in every browser; the installed app does not pinch-zoom
  (the text size setting is there for that).
- The status bar and the browser's own bars follow the theme chosen in the app. iOS 26 and later take that
  colour from the page and not from `theme-color`: from an element fixed along the edge of the window, which is
  what the two strips at the top of `index.html` are (the comment there says what iOS asks of them).
- Sliders respond along their whole length. The icons are drawn from one vector drawing
  (`src/assets/img/mark.svg`) and are sharp at every size.
- The note about supporting the app comes after the first completed set and then every 3 to 5 sessions; for
  people who say they already support it, every 10 to 15. Ko-fi cannot tell a static site who has donated,
  so this is the user's word: a button on the note, a checkbox under Settings → About, or the link
  `https://jim7687.github.io/kakitori/#/thanks`, which can go into the thank-you message on Ko-fi.

## What changed in 2.0

Kakitori 1.x was one 8.5 MB HTML file. 2.0 is the same app with the same data and the same stored progress,
rebuilt so that it behaves like an app on a phone and so that it can be worked on.

For the people using it:

- Nothing zooms on a double tap, the page never bounces or scrolls sideways, text fields do not pull the view in.
- Back works: the system button and the swipe go back one screen (and close a sheet first), with the list where
  you left it. A reload stays on the screen you were on.
- Tabs at the bottom (Home, Kana, Kanji, Dictionary, Settings); a writing screen that takes the whole display,
  with the board as large as it fits.
- Works offline from the first visit, including the fonts, every stroke file and the dictionary. A new version
  is announced and applied when you say so, never in the middle of a session.
- Starts faster and needs less data (measured below).
- Fixes: a backup code no longer loses kana results; a search for `hone` finds 骨; a stroke the system
  interrupts is not counted as a mistake; unreadable stored data is set aside instead of being overwritten.

Small things that work differently from 1.8.3, on purpose:

- While writing, the actions are Undo, Hint (plays the next stroke; Reveal in recall mode), Mark correct and
  Info. The stroke order that “Order” used to play is in Info, with “Watch it written”. When a character is
  finished, Next takes the place of Hint and Mark correct.
- After a clean repeat under “Repeat until perfect” the message says that the character will come back
  (1.8.3 said “Correct.” and brought it back anyway).
- A kana tile opens a sheet with its sound and stroke order. “Only missed ones” is offered for kana groups too.
- Next and Previous in Learn replace the card, so Back leaves Learn in one step.
- The set editor has Done; the backup file carries the date in its name.
- The fonts are part of the app; nothing is requested from Google or any other third party.
- New in Settings: text size, vibration on a wrong stroke (phones), offline status, install, check for updates.

For the people working on it: TypeScript modules, unit tests pinned to what 1.8.3 returned for the same
input, end-to-end tests on Android, iPhone and desktop profiles (strokes drawn with real pointer input, offline
starts, the move from 1.x, accessibility), and a workflow that tests and publishes every push to `main`.

## Working on it

Node 22 or later (developed on 26; the checks and the build also pass on 22).

```sh
npm install
npm run dev        # the app on http://localhost:5173 (no service worker in development)
npm run check      # types, lint and unit tests
npm run build      # production build in dist/; fails if a file is missing from the offline cache
npm run preview    # serves dist/, with the service worker
npm run e2e        # end-to-end tests; the first time: npx playwright install chromium webkit
```

`npm run format` applies the formatter. The version shown in the app is the one in `package.json`.

## How it is put together

```
index.html            the page: theme before first paint, the start-up error panel, service worker registration
src/main.ts           start-up
src/sw.ts             the service worker (built to sw.js)
src/app/              router, shell (bars and tabs), updates and install, theme
src/core/             DOM helpers, icons, the store (localStorage), types
src/data/             kanji, kana, JLPT groups, stroke files, the dictionary and its web worker
src/domain/           rules with no DOM in them: stroke matching, sessions, review schedule, search, backup
src/features/         the screens
src/ui/, src/styles/  shared parts and the stylesheets
src/assets/           data (kanji.json, dict/, strokes/), fonts, the drawing of the mark
public/               manifest, icons, iOS launch images, third-party licences
tests/unit/           unit tests; tests/fixtures/legacy/ holds what 1.8.3 returned for the same inputs
tests/e2e/            end-to-end tests
tools/                scripts that generate or check files in this repository
```

No framework: screens are functions that build DOM with the `h()` helper in `src/core/dom.ts`. Each address
in `src/app/routes.ts` maps to one screen.

## What must not change

People have Kakitori installed with months of progress in it. These keep that safe:

- **Storage.** Everything is one JSON object under the `localStorage` key `kakitori`, schema `v: 1`
  (`src/core/types.ts`). Never rename a field or change its meaning; a new field must be optional. The store
  repairs what it reads and keeps fields it does not know (`src/core/store.ts`).
- **Ids of built-in groups** (`jlpt-N5-1`, `kana-h-0`, …) are part of stored progress. The way the lists are cut
  into groups is pinned by `tests/unit/builtin.test.ts`.
- **The installed app's identity.** In `public/manifest.webmanifest`, `id`, `start_url` and `scope` stay `"./"`,
  and the service worker stays `sw.js` at the root.
- **Backups.** Files (v1, v2) and codes (`KK2…`, `KK3…`) made by any earlier version must keep importing
  (`tests/unit/backup.test.ts`).
- **Links to words.** A link carries the JMdict id of the word (`#/word/1358280`), which stays the same when
  the dictionary is rebuilt. 2.0 linked to the position of the word instead; `tools/dict-base.tsv` keeps the
  33,501 words of 1.x in those positions.

## Publishing

`.github/workflows/site.yml` does it. Repository settings → Pages → Source must be **GitHub Actions**.

- A push to `main` is tested (types, lint, unit, build, end-to-end) and, only if all of it passes, published.
- A pull request is tested.
- To publish something else, or to **go back to an earlier release**, use Actions → “Test and publish” → Run
  workflow, and give it a commit, tag or branch. The last 1.x release is commit `b0f251b`; a release without a
  build is published as it is.

An app that is already installed picks up a new release in the background, shows how far the download is,
and then “A new version of Kakitori is ready” with a Restart button. Until then it keeps running the complete
previous release from its own cache.

### Moving from 1.x

Installed copies of 1.x move to 2.x by themselves: the new worker saves the whole app, takes over from the
1.x worker, removes its cache, and the stored progress is read as it is. `tests/e2e/pwa.spec.ts` runs this with
the real 1.8.3 worker.

One gap comes from how the 1.x worker behaves and cannot be closed from the 2.x side. If the first start after
the release is on a connection so slow that the page takes more than four seconds, 1.x shows itself from its
cache but stores the new start page behind its back; if the *next* start then has no connection at all, the
app shows “Kakitori could not start” (with the reason, and that the progress is safe) until it is opened once
online. `tests/e2e/bridge-site/sw.js` is a drop-in replacement for the 1.x `sw.js` that closes this gap when
it is published on the 1.x site some days *before* 2.0; after 2.0 is out it has no use.

## Offline

The service worker (`src/sw.ts`, Workbox) saves every file of the build at install, except the font files for
kanji outside the JLPT lists, which are kept the first time one is shown. The page is always answered from
that cache; nothing fetched later is ever stored as the page, and a page from another release is refused.
`npm run build` ends with `tools/finish-build.mjs`, which fails the build if a file would be missing offline.
While a new worker saves its files it tells the open pages how far it is; that is the bar on the update card.

## Data, fonts and other generated files

All of these are committed; a normal build generates nothing but the licence file.

| Command | What it writes |
| --- | --- |
| `npm run data:validate` | Nothing. Checks the data files against each other and against 1.8.3. |
| `npm run dict -- --download` | `src/assets/data/dict/` and `src/data/dict-info.json`: the dictionary, from today's JMdict (the header of `tools/build-dict.mjs` describes the file). Words keep their ids, so links to them stay valid. |
| `npm run icons` | `public/icons/`, `public/apple-touch-icon.png`, `public/favicon.*`, all from `src/assets/img/mark.svg`. |
| `npm run fonts` | `src/assets/fonts/` and `src/styles/fonts.css`: subsets of Shippori Mincho and Zen Kaku Gothic New. |
| `npm run splash` | `public/splash/` and the launch-image links in `index.html` (add new iPhone sizes in the script). |
| `npm run licenses` | `public/THIRD-PARTY-LICENSES.txt` (also run by every build). |
| `npm run data:extract` | The kanji, JLPT and stroke files, and the dictionary of 1.8.3 that the tests compare with, from the 1.8.3 page (read from git history). |
| `npm run fixtures` | `tests/fixtures/legacy/`: runs 1.8.3 in a headless browser and records what it returns. |

## Measured

Headless Chromium as a mid-range phone (CPU slowed four times) on a slow connection (1.6 Mbit/s, 150 ms),
files compressed as GitHub Pages sends them.

| | 1.8.3 | 2.0 |
| --- | --- | --- |
| First visit: until the app can be used | 19.5 s | 4.2 s |
| First visit: downloaded before that | 3.6 MB | 0.5 MB |
| Every later start | 0.9 s | 0.2 s |
| Start with no connection | 0.9 s | 0.2 s |
| Memory after start (JavaScript heap) | 13–24 MB | 7–10 MB |

After the first visit 2.0 saved the rest in the background: 4.3 MB compressed for the whole app, fonts included
(1.x fetched its fonts from Google and kept only some of them). With the whole dictionary, 2.1 saves 9.6 MB
(26 MB on the device), 6.7 MB of it the dictionary, in parts of about 1 MB so that a download that breaks off
continues where it was.

## Credits

- Stroke data: [KanjiVG](https://kanjivg.tagaini.net/) by Ulrich Apel, CC BY-SA 3.0
- Kanji meanings and readings: [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project), © Electronic
  Dictionary Research and Development Group, CC BY-SA 4.0
- Dictionary: [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project), © EDRDG,
  CC BY-SA 4.0: all of it, converted from the EDRDG's own file by `tools/build-dict.mjs`. The example words on
  the kanji cards came with 1.x, via [jmdict-simplified](https://github.com/scriptin/jmdict-simplified)
- Kanji metadata compiled by [davidluzgouveia/kanji-data](https://github.com/davidluzgouveia/kanji-data)
- [Jonathan Waller’s JLPT lists](https://www.tanos.co.uk/jlpt/): JLPT level groupings (CC BY), via kanji-data
- Word frequencies (the order of readings, example words and the 33,501 most common words of the dictionary):
  [wordfreq](https://github.com/rspeer/wordfreq)
- Typefaces: [Shippori Mincho](https://fonts.google.com/specimen/Shippori+Mincho) and
  [Zen Kaku Gothic New](https://fonts.google.com/specimen/Zen+Kaku+Gothic+New), SIL Open Font License 1.1
- QR codes: [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) and
  [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)
- Offline cache: [Workbox](https://github.com/GoogleChrome/workbox) (MIT). Icons follow [Lucide](https://lucide.dev/) (ISC)

The full licence texts ship with the app (Settings → About and credits → Third-party licences). Kakitori’s own
code is under the MIT License, see `LICENSE`.
