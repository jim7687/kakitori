# CLAUDE.md

Kakitori is a trainer for writing kana and kanji by hand: a static PWA (Vite + TypeScript, no UI framework) on
GitHub Pages at https://jim7687.github.io/kakitori/. Start with `README.md` (layout, commands, publishing,
generated files). `PRODUCT.md` says who it is for and what it promises; `DESIGN.md` says how it looks.

## What must not break

People have it installed with months of progress and no other copy of it. The README's "What must not change"
is the contract. In short:

- Storage is one JSON object under the `localStorage` key `kakitori`, schema `v: 1` (`src/core/types.ts`).
  Never rename a field or change what it means; a new field is optional. `src/core/store.ts` repairs what it
  reads and keeps fields it does not know.
- The ids of built-in groups (`jlpt-N5-1`, `kana-h-0`, …) are stored progress; `tests/unit/builtin.test.ts`
  pins them.
- In `public/manifest.webmanifest`, `id`, `start_url` and `scope` stay `"./"`; the worker stays `sw.js` at the
  root. Otherwise installed apps lose their identity.
- Backup files (v1, v2) and codes (`KK2…`, `KK3…`) made by any earlier version keep importing
  (`tests/unit/backup.test.ts`).
- Word links carry the JMdict id (`#/word/1358280`), which survives a rebuild of the dictionary.

## Publishing is a release

- A push to `main` goes to everyone: `.github/workflows/site.yml` tests it and, if it passes, publishes it.
  Do not push to `main`, run the workflow or change the Pages settings without the maintainer's go-ahead.
- The build id is the version plus the commit hash, and it is written into `sw.js`. So **any** new commit on
  `main`, even one that only changes a `.md` file, makes every installed app download an "update" and offer a
  restart. Put `[skip ci]` in the message of a commit that does not change the app.
- The way back is Actions → "Test and publish" → Run workflow, with the commit of the last good release (the
  last 1.x is `b0f251b`).
- For a release: raise `version` in `package.json` (the app shows it), put an entry at the top of
  `src/app/whats-new.ts` in the words of someone using the app, and add a section at the top of
  `CHANGELOG.md`. Release notes do not go in the README.

## Working on it

- `npm run check` (types, lint, unit tests) and `npm run build` before calling a change done. Also run
  `npm run e2e` when the change touches screens, navigation, storage, the service worker or install (the first
  time: `npx playwright install chromium webkit`; `KK_E2E_NO_BUILD=1` reuses the last two builds).
- `npm run dev` runs without the service worker; `npm run preview` serves `dist/` with it. Neither opens a
  browser, and Playwright stays headless.
- Unit tests run in UTC. `tests/fixtures/legacy/` holds what 1.8.3 returned for the same inputs; change a
  fixture only for a difference that is meant, and say so in the README.
- Generated files are committed and come from `tools/` (the README's table lists them: dictionary, icons,
  fonts, launch images, licences, legacy fixtures). Change the script and run it; never edit its output by hand.
- `npm run format` before committing (Biome: 2 spaces, 120 columns).
- The service worker saves every file of the build at install. `tools/finish-build.mjs` fails the build if a
  file would be missing offline; a file left out on purpose goes in `globIgnores` in `vite.config.ts` and in
  `NOT_PRECACHED` in that script.

## How the code is written

- Screens are functions that build DOM with `h()` from `src/core/dom.ts`; every address is one line in
  `src/app/routes.ts`. Move between screens with `src/app/router.ts` (`go`, `back`, `goTab`, `pushModal`) so
  that Back keeps working: the tabs add no steps to it, and an open sheet closes before the screen goes back.
- Rules that need no DOM go in `src/domain/`, with unit tests.
- Japanese text goes through `ja()`, or `mixed()` for English with Japanese in it, so it is marked `lang="ja"`
  and drawn with Japanese glyph shapes.
- The state is `S` from `src/core/store.ts`; call `save()` after changing it.
- The interface follows `DESIGN.md`: its tokens, flat surfaces, one accent, touch targets of at least 44px,
  text fields at 16px or more, both themes, reduced motion. Interface text is English, plain and friendly,
  with no pressure and no nagging. If the look changes, update `DESIGN.md`.

## A phone is not the test suite

Headless WebKit is not iOS: it does not zoom on a double tap, has no system bars, cannot install and cannot
construct a `Touch`. In 2.0 the double-tap zoom, the status bar colour, the sliders and the tab history all
passed the tests and still failed on a real iPhone. For gestures, zoom, system bars, the keyboard and install,
read the platform's own rules before writing code (the comment above `.edge-tint` in `index.html` records
what iOS 26 needs to colour its bars), and say plainly in the report what only a device can confirm.

## Decided on purpose

- The dictionary is all of JMdict, built by `tools/build-dict.mjs` (`npm run dict -- --download`). Kanji stay
  at the 6,413 that have KanjiVG stroke data; the rest of KANJIDIC could not be practised.
- Supporter status is the user's word: Ko-fi cannot tell a static site who donated. The link `#/thanks` is
  meant for the Ko-fi thank-you message.
- Fonts are subset and shipped with the app; nothing is requested from a third party. The one exception is
  Google Drive sync, and only for a learner who signs in: Google's script is loaded when they press Sign in
  (or at start-up once they are signed in), never before (`docs/google-drive-sync.md`).
- Sync keeps its own state in `kk2.sync` and `kk2.gtoken`, outside the `kakitori` key; the stored schema is
  unchanged. Merge rules live in `src/domain/sync.ts` with tests; change them there, never in the screens.
- On iPhone, a new Home Screen icon needs the app removed and added again, which deletes its storage: export a
  backup first.
