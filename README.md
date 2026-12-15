# Kakitori 書き取り

A trainer for writing kana and kanji by hand. Every stroke is checked as you write it: shape, order and
direction. Trace over a template, write from memory, take a quiz; what you miss comes back at the end of the
session and again on later days. Free, no ads, no account needed. It installs to the home screen and works with
no connection at all; your progress stays on your device, or, if you sign in with Google, also in your own
Google Drive so that it is the same on all your devices (`docs/google-drive-sync.md`).

**Open it:** https://jim7687.github.io/kakitori/

What changed in each release is in `CHANGELOG.md`.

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

The tests compare with 1.8.3 (`tests/fixtures/legacy/`), except where 2.x differs on purpose:

- A stroke that matches no stroke of the character gets a hint (too short, too long, start or end elsewhere,
  shape) instead of 1.8.3's one message; the verdict itself is unchanged (`tests/unit/matcher.test.ts`).
- Only writing from memory moves a kanji that is already on the review schedule; tracing and the quiz only
  schedule kanji met for the first time (`src/domain/srs.ts`).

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
