# Kakitori technical documentation

How Kakitori is built and why, as of version 2.5.3. For someone about to change it.

[CONTRIBUTING.md](../CONTRIBUTING.md) has the commands, the folder layout, what must never change, the release steps
and the design rules, and they are not repeated here. What each feature must do is in the
[feature specification](feature-spec.md).

- [Overview](#overview)
- [Start-up](#start-up)
- [Screens and navigation](#screens-and-navigation)
- [State and storage](#state-and-storage)
- [Study engine](#study-engine)
- [Content data](#content-data)
- [Dictionary](#dictionary)
- [Sentence tests](#sentence-tests)
- [Backups](#backups)
- [Sync](#sync)
- [Service worker and updates](#service-worker-and-updates)
- [Build, tests and publishing](#build-tests-and-publishing)
- [Security and privacy](#security-and-privacy)
- [Where to change what](#where-to-change-what)

## Overview

Kakitori is a set of static files on GitHub Pages. There is no server, and the browser does all the work.

```mermaid
flowchart LR
  subgraph Page
    F[features: screens] --> A[app: router, shell]
    F --> D[domain: rules]
    F --> S[(core/store: S)]
    F --> C[data: kanji, kana, strokes]
  end
  S <--> L[(localStorage)]
  C <--> W[dictionary worker]
  SW[service worker] -->|every file| Page
  A -. optional .-> G[Google Drive]
```

| Choice | Reason |
| --- | --- |
| No UI framework | Screens are small and built once per visit. The app has two runtime libraries, for reading and making QR codes, and Workbox in the service worker. |
| Rules in `src/domain/` without DOM | They decide what counts as progress, so they are tested on their own. |
| One JSON object in `localStorage` | Shared with 1.x, which is still installed on some devices. Reads are immediate, and saving is one call. |
| Everything precached | The app must work with no connection, including the first time a feature is used. |
| Dictionary kept as text in a worker | As objects, 219,368 entries would take well over 100 MB. |

Browser targets are set in `vite.config.ts`: Chrome and Edge 111, Firefox 115, Safari 16.4.

## Start-up

1. `index.html` sets the theme before the first paint, registers the service worker, and holds a fail-safe panel in
   case the bundle never starts. These are inline, so they work even when the bundle does not load.
2. `src/main.ts` loads and repairs the state (`initStore`), applies the theme, and asks the browser for persistent
   storage.
3. It waits for `kanji.json`, which the page preloads.
4. It rebuilds generated sets, starts the router and the shell, shows What's new after an update, and starts sync.

A `storage` event means another tab saved. The state is read again and the screen rebuilt, unless a session is on
screen.

## Screens and navigation

A screen is a function from a `ScreenContext` to a `Screen` (`src/app/screen.ts`), or to `{ redirect }`. The router
builds a new one on every visit and calls `dispose()` on the old one. Screens keep no state between visits, except what
`state()` returns, which comes back as `ctx.saved`.

Addresses are hash URLs, so GitHub Pages needs no rewrite rules. `src/app/routes.ts` has the full list:

| Address | Screen |
| --- | --- |
| `/` | Home |
| `/kana`, `/kana/:set`, `/kana/:set/quiz` | Kana, one group |
| `/kanji`, `/kanji/level/:level` | Kanji, one level |
| `/set/:id` + `/learn`, `/write`, `/quiz`, `/sentences`, `/edit` | One kanji set |
| `/learn/:id/:n`, `/learn/:id/done` | Learn cards |
| `/practice`, `/done` | The open session, its summary |
| `/sentence`, `/sentence/done/:id` | The open sentence test, a result |
| `/dict`, `/word/:jmdictId`, `/k/:kanji` | Dictionary, a word, a kanji |
| `/settings` + `/about`, `/licences`, `/backup` | Settings |
| `/settings/backup` + `/qr`, `/scan`, `/paste`, `/import` | Backup and transfer |
| `/thanks` | Opened from the Ko-fi thank-you message; marks the learner as a supporter |

The router (`src/app/router.ts`) works on the History API. Each entry stores its position, so direction is known and
no stack is invented.

| Function | Use |
| --- | --- |
| `go(path, { replace })` | A new step, or in place of the current one |
| `back(fallback)` | One step back, or `fallback` when the app was opened here |
| `backTo(path, same)` | To an earlier entry, without growing the history |
| `goTab(path)` | Switch tab; tabs take each other's place |
| `pushModal(close)` | Give a sheet its own entry, so Back closes it |
| `setLocation(path)` | Change the address without rebuilding (search text, inner tabs) |

Call `go` directly in the click handler, before any `await`: browsers skip history entries that were not made in a
user gesture.

`mode: 'focus'` makes a screen fill the window. Sync, updates and refreshes wait while one is shown.

## State and storage

`S` in `src/core/store.ts` is the live state. Change it in place, then call `save()`.

| Where | Key | Contents |
| --- | --- | --- |
| localStorage | `kakitori` | All progress and settings, schema `v: 1` |
| localStorage | `kakitori.corrupt.<time>` | Data that could not be parsed, set aside |
| localStorage | `kk2.ui` | Facts about this device: last version run, dismissed cards, last backup file |
| localStorage | `kk2.sync`, `kk2.gtoken` | Sync state, Google access token |
| sessionStorage | `kk2.nav` | Scroll positions and view state of this tab |
| Cache Storage | `kk2-*` | The app's files |

### The progress object

Types and comments are in `src/core/types.ts`.

| Field | Shape | Meaning |
| --- | --- | --- |
| `v` | `1` | Schema version |
| `sets` | `{ id, name, kanji[] }[]` | Own sets |
| `stats` | by set id, or `<id>\|quiz` | `sessions`, `attempts`, `fails`, `time` (ms), and `k`: per item `[attempts, fails, correct in a row]` |
| `srs` | by kanji | `[box 0–5, due day, lapses]` |
| `seen` | by kanji | Day it was introduced; `1` when restored from a code |
| `jdone` | by JLPT group | `1` when finished |
| `kdone` | by kana group | `{ w: 1, q: 1 }` for writing and quiz |
| `session` | object or `null` | The open session |
| `stest`? | object | The open sentence test |
| `shist`? | array, at most 20 | Finished sentence tests, newest first |
| `notes`? | by kanji | The learner's notes, up to 500 characters |
| `streak`? | `{ d, n }` | Last day counted (`YYYY-MM-DD`), length |
| `daily`? | `{ d, trace, recall, quiz }` | Today's tally |
| `sup`? | `{ n, t, w? }` | Counter for the support note |
| `last`? | set id | Set opened last |
| `cfg` | object | Settings; defaults in `DEFAULT_CONFIG` |

Days in `srs` and `seen` are whole local days since 1 January 1970 (`dayNumber`).

**Loading never throws.** `repairState` fixes or drops each field on its own and keeps fields it does not know. A
later version's fields therefore survive an older version writing the object.

**Adding a field:** make it optional in `types.ts`, repair it in `repairState`, then decide about each way data leaves
the device: `snapshot`, `pack` and `cleanBackup` in `src/domain/backup.ts`, and `mergeSync` in `src/domain/sync.ts`. A
setting also needs `repairConfig` and `cleanConfig`. The last one is easy to miss: without it a backup contains the
setting but does not restore it. Add the field to the full round trip in `tests/unit/backup.test.ts` as well.

**Built-in ids** (`jlpt-N5-1`, `kana-h-0`) are computed from the order of the data. Reordering that data would attach
progress to the wrong group. Three ids are generated and never stored as sets: `review`, `lookup`, `kanamix`.

## Study engine

| Module | Decides |
| --- | --- |
| `domain/matcher.ts` | Whether a drawn stroke is the expected one, and what to say if not |
| `domain/attempt.ts` | One character: next stroke, mistakes, hint, undo, reveal, retry |
| `domain/session.ts` | One session: queue, answers, finishing, statistics |
| `domain/srs.ts` | Review boxes, what is due |
| `domain/streak.ts` | Daily tally, goal, streak |
| `domain/quiz.ts` | Questions and wrong choices |
| `domain/focus.ts` | Suggested kanji, the kana mix |

The path of a stroke:

1. `features/practice/board.ts` collects pointer positions and turns them into units of the 109 × 109 grid.
2. `resample` reduces them to 24 points, and `judge` compares them with the expected stroke.
3. `Attempt` records the hit or miss. The board draws the result.
4. At the last stroke `features/practice/write.ts` calls `commitItem`, which saves the session and puts a wrong item
   back in the queue.
5. After the last item `finishSession` updates `stats`, `srs`, `daily`, `streak` and the ticks together.

Functions that need chance or the time take them as arguments, so a test can fix both.

Many of these rules are checked against recorded output of 1.8.3 in `tests/fixtures/legacy/`. If such a test fails,
first decide whether the change of behaviour is intended.

## Content data

| Data | File | Source |
| --- | --- | --- |
| 6,413 kanji: meanings, readings, stroke count, example words | `src/assets/data/kanji.json` | KANJIDIC, JMdict |
| Stroke paths, one file per block of 256 code points | `src/assets/data/strokes/` | KanjiVG |
| JLPT lists | `src/data/jlpt-lists.json` | Jonathan Waller |
| Kana groups and words | `src/data/kana.ts` | Written for the app |
| Dictionary | `src/assets/data/dict/` | JMdict |
| Example sentences, about 7,500 (4.3 MB) | `src/data/corpus-sentences.json` | Tatoeba through EDRDG |
| 46 prepared sentences | `src/data/sentences.ts` | Written for the app |

`kanji.json` is loaded at start. Strokes, sentences and the dictionary are loaded when first needed, from the
service worker's cache. The stroke count shown for a kanji is KANJIDIC's and differs from the number of KanjiVG paths
for about a hundred kanji.

The scripts that write these files are listed in [CONTRIBUTING.md](../CONTRIBUTING.md#generated-files).

## Dictionary

`src/data/dict.ts` talks to `src/data/dict.worker.ts`. The messages are typed in `dict-protocol.ts`: `warm`,
`search`, `entries`, `word`, `with`.

- **On disk:** seven files, each compressed with gzip, 7.0 MB in all. Unpacked and joined they are one text of 20.2 MB.
  The layout is described at the top of `tools/build-dict.mjs`.
- **They end in `.bin`, not `.gz`,** because some servers send `.gz` with `Content-Encoding: gzip` and the browser
  would unpack it too early.
- **In memory:** columns of text, one line per entry. `dict-search.ts` finds matches with `indexOf` and scores them by
  what stands around them. An entry becomes an object only when it is shown.
- **While typing:** one search runs at a time, and only the newest of those waiting is answered.
- **In the background:** the worker is stopped after 3 minutes hidden, so that a phone keeps the app open longer.

Links carry the JMdict id. The first 33,501 entries keep the order of 1.x (`tools/dict-base.tsv`).

## Sentence tests

`src/domain/sentence.ts` holds the rules and `src/features/sentences/` the screens.

- A sentence is a list of tokens: plain text, or a word with its reading, its spelling, its meaning, and its parts
  (which kana belong to which kanji).
- `practicePool` finds the sentences that fit a set and level. `pickSentences` chooses, weighted by `practiceWeight`.
  `askOnce` decides which words are asked.
- A test stores sentence ids and the kanji of the set at that moment, so editing the set does not change it.
- `finishRun` makes a record with its own copy of the text, so old results still show after the sentences are rebuilt.
- `sentenceRecall` turns the result into the form `srsUpdate` takes.

## Backups

`src/domain/backup.ts`:

| Format | Shape |
| --- | --- |
| File v1 | `{ app: 'kakitori', v: 1, sets, stats }`, read only |
| File v2 | The same with `t`, `srs`, `seen`, `cfg`, `streak`, `last`, `jdone`, `kdone`, and `shist` and `notes` when there are any |
| Code `KK2` | A v2 file as text, read only |
| Code `KK3` | A packed form with short keys (`pack`), with `notes` as `n` since 2.5.4, without `shist` |

A code is `KK<format><compressed>.<base64url>`, compressed with raw DEFLATE where the browser can. The QR code carries
a `KK3` code of at most 900 characters, and falls back to a "lite" form without `seen`, `cfg`, `stats` and `notes`.

A new key in the packed form must be optional: earlier versions ignore keys they do not know. `shist` stays out because
of its size. It holds the strokes that were drawn, and a full history of 20 tests makes a code of well over 100,000
characters. It is not packed without the strokes either: `applyBackup` keeps the device's record when two have the same
id and time, so a file imported later could not bring the strokes back.

`cleanBackup` rebuilds everything it reads from known-good parts. `applyBackup` then merges it into the state.

## Sync

See [google-drive-sync.md](google-drive-sync.md) for the behaviour and the Google Cloud setup. In code:
`src/core/gdrive.ts` speaks to Google, `src/app/sync.ts` decides when, and `src/domain/sync.ts` merges.

One run reads the file in Drive, merges it with this device and the *base* (the data after the last sync), applies the
result, and writes it back. A file it does not recognise is never overwritten.

Without `VITE_GOOGLE_CLIENT_ID` at build time, the sync section does not appear.

## Service worker and updates

`src/sw.ts`, built to `sw.js`:

- **Install:** saves all files of the build. It refuses an `index.html` whose `data-build` names another build, so old
  and new files never mix while a release spreads.
- **Requests:** the page and its files come from the cache, never from the network. Fonts for kanji outside the JLPT
  lists are saved when first used, up to 120.
- **Update:** a new worker reports its progress, then waits. Restart sends `SKIP_WAITING`, and the page reloads when the
  new worker answers `ACTIVE`.
- **From 1.x:** the first 2.x worker takes over at once and deletes the old cache.

`src/app/pwa.ts` keeps the page's view of this: `offlineState`, `updatePhase`, `installState`.

There is no service worker in `npm run dev`. Use `npm run build` and `npm run preview` to work on it.

## Build, tests and publishing

`npm run build` writes the licence file, runs Vite, then `tools/finish-build.mjs`, which writes the file sizes into the
worker and fails if a file would be missing offline.

| Tests | Cover |
| --- | --- |
| `tests/unit/` | Rules, storage repair, backups, sync merging, search, ids of built-in groups |
| `tests/e2e/study.spec.ts` | Studying |
| `tests/e2e/library.spec.ts` | Sets, dictionary, backup, Home |
| `tests/e2e/native.spec.ts` | Navigation, layout, touch, themes, install, accessibility |
| `tests/e2e/pwa.spec.ts` | Offline, updates, moving from 1.8.3 |

The end-to-end tests run in Chromium as an Android phone and a desktop, and in WebKit as an iPhone. They cannot
show how a real phone behaves; CONTRIBUTING.md lists what to check on one.

A pull request runs everything. A push to `main` runs it again and publishes. Going back to an earlier release is a
manual run of the same workflow, described in CONTRIBUTING.md.

## Security and privacy

- Nothing about the learner leaves the device unless they export a backup or sign in with Google.
- Google's script is loaded only after signing in is asked for, or on a device that is signed in. The only scope is
  `drive.appdata`.
- The access token lasts an hour and is kept in `localStorage`. The client id is public by design.
- Backups, scanned codes and stored data are treated as untrusted and rebuilt field by field. Keys such as
  `__proto__` are dropped.
- The camera is used only by the QR scanner, while it is open. Its pictures are read on the device and not kept.
- Learners read the [privacy page](https://jim7687.github.io/kakitori/privacy.html) (`public/privacy.html`).
  Update it when any of this changes.

## Where to change what

| To change | Start in | Also |
| --- | --- | --- |
| How strict stroke checking is | `domain/matcher.ts`, `TOLERANCES` in `core/store.ts` | `tests/unit/matcher.test.ts` |
| Review intervals or rules | `domain/srs.ts` | `tests/unit/srs.test.ts`, the text on Home |
| A setting | `Config` in `core/types.ts` | `repairConfig`, `cleanConfig`, `DEVICE_CONFIG` if it belongs to the device |
| A screen | `src/features/`, one line in `app/routes.ts` | `up`, so Back works when it is opened directly |
| Words, readings, sentences | The scripts in `tools/` | `npm run data:validate` |
| What is kept offline | `vite.config.ts` | `NOT_PRECACHED` in `tools/finish-build.mjs` |
| Colours, spacing, type | `styles/tokens.css` | Both themes, 320 px, largest text |

After any of these, update the matching rule in the [feature specification](feature-spec.md).
