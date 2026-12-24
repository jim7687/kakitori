# Working on Kakitori

Kakitori is a static web app: Vite and TypeScript, no UI framework, published on GitHub Pages. It installs as
a PWA and everything is cached, so the whole app works offline. There is no backend.

## Commands

```sh
npm install
npm run dev        # the app on http://localhost:5173 (no service worker in development)
npm run check      # types, lint and unit tests
npm run build      # production build in dist/; fails if a file is missing from the offline cache
npm run preview    # serves dist/, with the service worker
npm run e2e        # end-to-end tests; the first time: npx playwright install chromium webkit
npm run format     # formatter (Biome: 2 spaces, 120 columns)
```

Node 22 or later. Run `npm run check` and `npm run build` before a change is done, and `npm run e2e` when it
touches screens, navigation, storage, the service worker or install. `KK_E2E_NO_BUILD=1` reuses the last two
test builds (rebuild after changing the version). Unit tests run in UTC.

For Google sign-in during development, copy `.env.example` to `.env` and fill in the client id. CI reads it
from the repository variable `VITE_GOOGLE_CLIENT_ID`.

## Layout

```
index.html            the page: theme before first paint, the start-up error panel, service worker registration
src/main.ts           start-up
src/sw.ts             the service worker (built to sw.js)
src/app/              router, shell (bars and tabs), updates and install, theme, What's new
src/core/             DOM helpers, icons, the store (localStorage), types
src/data/             kanji, kana, JLPT groups, stroke files, the dictionary and its web worker, sentences
src/domain/           rules with no DOM in them: stroke matching, sessions, review schedule, search, backup, sync
src/features/         the screens
src/ui/, src/styles/  shared parts and the stylesheets
src/assets/           data (kanji.json, dict/, strokes/), fonts, the drawing of the mark
public/               manifest, icons, iOS launch images, third-party licences
tests/unit/           unit tests; tests/fixtures/legacy/ holds what 1.8.3 returned for the same inputs
tests/e2e/            end-to-end tests (Android, iPhone and desktop profiles)
tools/                scripts that generate or check files in this repository
docs/                 user guide, feature specification, technical documentation, Google Drive sync
```

- Screens are functions that build DOM with `h()` from `src/core/dom.ts`. Each address is one line in
  `src/app/routes.ts`. Move between screens with `src/app/router.ts` (`go`, `back`, `goTab`, `pushModal`) so
  that Back keeps working.
- Rules that need no DOM go in `src/domain/`, with unit tests.
- Japanese text goes through `ja()` (or `mixed()` for English with Japanese in it), so it is marked
  `lang="ja"` and drawn with Japanese glyph shapes.
- The state is `S` from `src/core/store.ts`; call `save()` after changing it.
- The tests compare with 1.8.3 (`tests/fixtures/legacy/`) except where 2.x differs on purpose: a stroke that
  matches nothing gets a hint (`tests/unit/matcher.test.ts`), and only writing from memory moves a kanji
  already on the review schedule (`src/domain/srs.ts`).
- A change to how a feature behaves also updates its rule in `docs/feature-spec.md`, and `docs/user-guide.md` when a
  learner would notice.

## What must not change

People have Kakitori installed with months of progress and no other copy of it.

- **Storage.** One JSON object under the `localStorage` key `kakitori`, schema `v: 1` (`src/core/types.ts`).
  Never rename a field or change its meaning; a new field must be optional. The store repairs what it reads and
  keeps fields it does not know (`src/core/store.ts`). Sync keeps its own state in `kk2.sync` and `kk2.gtoken`.
- **Ids of built-in groups** (`jlpt-N5-1`, `kana-h-0`, …) are stored progress; `tests/unit/builtin.test.ts`
  pins them.
- **The installed app's identity.** In `public/manifest.webmanifest`, `id`, `start_url` and `scope` stay `"./"`,
  and the service worker stays `sw.js` at the root.
- **Backups.** Files (v1, v2) and codes (`KK2…`, `KK3…`) made by any earlier version keep importing
  (`tests/unit/backup.test.ts`).
- **Links to words** carry the JMdict id (`#/word/1358280`), which survives a rebuild of the dictionary.
  `tools/dict-base.tsv` keeps the 33,501 words of 1.x in their old positions.

## Publishing

`.github/workflows/site.yml` tests every pull request and every push to `main`; a push to `main` that passes
is published. The end-to-end tests run as one job per profile, side by side. Repository settings → Pages →
Source is **GitHub Actions**.

- **A push to `main` is a release.** The build id is the version plus the commit hash, so any new commit on
  `main` makes installed apps download an update and offer a restart. Put `[skip ci]` in the message of a
  commit that does not change the app.
- **For a release:** raise `version` in `package.json`, add an entry at the top of `src/app/whats-new.ts` in
  the words of someone using the app, and a section at the top of `CHANGELOG.md`.
- **To go back** to an earlier release: Actions → "Test and publish" → Run workflow, with that commit. The last
  1.x release is `b0f251b`; a release without a build is published as it is.

An installed app picks up a new release in the background, shows the download, then offers Restart. Until
then it runs the complete previous release from its own cache. Installed copies of 1.x move to 2.x by
themselves (`tests/e2e/pwa.spec.ts` runs this with the real 1.8.3 worker).

## Offline

The service worker (`src/sw.ts`, Workbox) saves every file of the build at install, except the font files for
kanji outside the JLPT lists, which are kept the first time one is shown. `tools/finish-build.mjs` fails the
build if a file would be missing offline; a file left out on purpose goes in `globIgnores` in `vite.config.ts`
and in `NOT_PRECACHED` in that script.

## Generated files

All of these are committed. Change the script and run it; never edit its output by hand.

| Command | What it writes |
| --- | --- |
| `npm run data:validate` | Nothing. Checks the data files against each other and against 1.8.3. |
| `npm run dict -- --download` | `src/assets/data/dict/` and `src/data/dict-info.json`: the dictionary, compressed, from today's JMdict. Words keep their ids. |
| `gzip -dc .cache/examples/examples.utf.gz \| node tools/build-corpus-sentences.mjs` | `src/data/corpus-sentences.json`: the example sentences for sentence tests (see the script's header). |
| `npm run icons` | `public/icons/`, `public/apple-touch-icon.png`, `public/favicon.*`, from `src/assets/img/mark.svg`. |
| `npm run fonts` | `src/assets/fonts/` and `src/styles/fonts.css`: subsets of Shippori Mincho and Zen Kaku Gothic New. |
| `npm run splash` | `public/splash/` and the launch-image links in `index.html`. |
| `npm run licenses` | `public/THIRD-PARTY-LICENSES.txt` (also run by every build). |
| `npm run data:extract` | The kanji, JLPT, stroke and dictionary files of 1.8.3 that the tests compare with. |
| `npm run fixtures` | `tests/fixtures/legacy/`: runs 1.8.3 headless and records what it returns. |

## Design

Paper, ink and one vermilion. The tokens are in `src/styles/tokens.css`.

- Surfaces are flat: three paper tones (`--bg`, `--sf`, `--sf2`), no shadows, blurs or gradients.
- One accent. `--acf` with `--on-ac` is the single primary button on a screen; `--ac` is for vermilion text and
  lines. Moss, ochre and red only report state (correct or done, in progress, wrong or destructive).
- Studied characters, headings and result numbers in Shippori Mincho 600 (`--fk`); controls and notes in Zen
  Kaku Gothic New (`--f`). No italics, no uppercase Latin.
- Touch targets at least 44 × 44 px, text fields at 16 px or more, `--r` (6 px) corners.
- Both themes, checked against WCAG 2.2 AA; `prefers-reduced-motion` removes motion. Check new screens at
  320 px wide with the largest text size.
- Interface text is English, plain and friendly, with no pressure and no nagging.

Headless browsers are not phones: double-tap zoom, system bars, install and touch behave differently on a real
device, so check gestures, zoom, the keyboard and install on one.
