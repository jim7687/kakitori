# Changelog

What changed in each release, for people working on Kakitori. The short list shown in the app lives in
`src/app/whats-new.ts`. For a release, add a section at the top of this file and an entry at the top of that
one. Do not put release notes in `README.md`.

## 2.5.4

- `cfg.goal` is restored from files and codes when it is one of `GOALS`. It was always written, but `cleanConfig` did
  not list it, so files and codes made by 2.4.0 to 2.5.3 now bring it back too.
- A full code carries `notes`, as the optional key `n` of the packed form. Earlier versions ignore it. The lite form
  leaves notes out, and notes count towards the 900 characters of a QR code.
- `shist` stays out of codes: it holds the strokes that were drawn, and a full history makes a code of well over 100,000
  characters. When there is any, the QR screen, Copy backup code and the iPhone install steps say that only a backup
  file includes it. The QR screen no longer says "everything".
- The unit tests move every field a backup carries to an empty device, by file and by code.

## 2.5.3

- Home suggests saving a backup file once 10 sessions have no copy (`src/domain/backup-reminder.ts`): never backed up,
  or the last file is 14 days old or more. Not after a sync in the last 14 days, not while the install or reconnect
  card shows, and not for 14 days after "Not now".
- Saving a file, from the card or from Backup and transfer, is remembered on the device (`backupAt`, `backupSessions`,
  `backupLater` in `kk2.ui`). Codes and QR codes do not count: nothing says they were kept. Stored progress is unchanged.
- Backup and transfer shows the date of the last file.

## 2.5.2

- The dictionary is stored compressed: `src/assets/data/dict/NN.bin` (gzip) instead of `NN.txt`. The precache holds
  7.0 MB of it instead of 20.2 MB. The first download is about the same, since the server already compressed the
  text. The unpacked bytes are those of 2.5.1, so search, results and links to words do not change.
- The dictionary worker unpacks each part into its place as it arrives (`unpackPart`, `DecompressionStream`).
  Memory use once it is open is the same; progress still counts unpacked bytes, and the last figure before the
  connection stalls is now always shown. gzip's checksum now also catches a damaged part.
- The files end in `.bin`, not `.gz`: some servers send `.gz` with `Content-Encoding: gzip`, and the browser would
  unpack it first.
- `tools/build-corpus-sentences.mjs` reads the dictionary through `tools/dict-file.mjs`.

## 2.5.1

Sentence tests (still in beta):

- A set phrase JMdict lists as one entry (電話を切った, 首を横に振った, 気が利く; 242 words) is split at its
  particles in `tools/build-corpus-sentences.mjs`. A piece before the last has its own JMdict meaning when JMdict
  has it as written; the last piece carries the phrase's meaning ("in a phrase: …").
- A meaning names the form of a word that is not in its dictionary form, from its ending: not, past, polite,
  te-form, doing, let’s, want to (`formNote`). 眠くない showed "sleepy" with no hint of the negation.
- Each example sentence keeps its original Japanese (fourth field in `corpus-sentences.json`, about 350 KB more).
  A finished test stores it as `SentenceSnap.ja` (new, optional, kept by `normalizeHistory`; prepared sentences
  put it together from their words, `sentenceWritten`). The result shows it at the top of each sentence.
- `askOnce`: a word is asked the first time it comes up in a test and is text after that, so 彼 or 私 (an earlier
  level from N2 up) is not written in every sentence. A sentence always keeps one word, a set kanji first.

## 2.5.0

Sentence tests (still in beta):

- Example sentences are rebuilt by `tools/build-corpus-sentences.mjs`. Each word carries its own meaning from
  JMdict (the sense the Tatoeba index names, else the entry whose reading fits, a common entry first); before,
  every word showed the translation of the whole sentence. The translation is kept as the sentence's `en`.
- Katakana stays katakana in the text between words (ページ was ぺーじ). A word mixing katakana and kanji
  (アメリカ人) is shown, not asked.
- A particle the index writes onto a word (私{私の}, 丁寧{丁寧に}, 忙しい{忙しいん}) is split off. Grammar words
  JMdict marks as usually kana (其の, 此の, 迄, 又, 為る) are shown in kana and not asked; nouns such as 豚 or 苺
  still are. Ten kanji that only occurred in such words no longer have a sentence (2,249 kanji in all).
- The punctuation of the original sentence is put back between the tokens.
- Five sentences per kanji instead of two (7,491 sentences; the file is still loaded only when a sentence test
  opens). `practicePool` holds them all, and `pickSentences` chooses a test: each pick favours set kanji not yet
  asked, weighted by `practiceWeight` (due or overdue most, more per lapse, then new, then scheduled), with
  random noise so two tests differ. At most 20 sentences a test (`MAX_TEST`).
- A test finds its sentences by id (`exerciseById`, `runExercises`) instead of searching the pool.
- The test screen, the result and Past tests show the sentence's English. `SentenceSnap.en` is a new optional
  field, kept by `normalizeHistory`; older records have none. The ids of example sentences changed with the
  rebuild, so an unfinished test from 2.4.0 may say a sentence is no longer in the app; finished tests keep
  their own copy.
- `sentenceIssues` accepts katakana, digits, full-width letters and 〜 in text tokens, and the unit tests now
  check every example sentence.

## 2.4.0

- The dictionary's word page has "Write its kanji" (or "Write 食" for one): the word's kanji in order, as a
  practice outside any set (`setLookupSet` takes several kanji; a reload restores them all).
- Your own note on a kanji: written on its page, shown on the Learn card and in the Info sheet while writing
  (once the kanji is shown). Stored as the optional `notes` field (one character to at most 500 characters),
  merged kanji by kanji in sync, carried by backup files and code format 2; the packed code (QR) leaves notes out.
- Quiz: about one kanji question in four asks how a word with the kanji is read (`wordQuestion`). The three
  question types of 1.8.3 and their draws are unchanged, so the legacy replay still holds.
- First visit: "How Kakitori works" on Home until anything has been studied.
- Speak buttons only when the device has a Japanese voice (or has not listed its voices yet); speech picks the
  Japanese voice explicitly.
- A daily goal you choose in Settings (10, 20, 30 or 50; `cfg.goal`, optional, synced; missing means 20).
- When nothing is due, Home says when the next review comes and how many kanji (`nextReview`).
- Next group carries on across levels and scripts: the last N5 group leads to N4 01 ("On to JLPT N4"), the last
  hiragana group to katakana ("On to katakana").
- Sentence tests: each step moves the focus to what it is about (the Write button, the next word, the task,
  the result), and the meaning of a chosen word is read out. On a short phone held upright the prompt is compact,
  so the board grows (229px to 312px at 360x640).
- With Reduce Motion on, Reveal and Hint show the strokes one after another instead of all at once.
- Signing in to Google with the Drive box unticked now says so, instead of failing later with "reconnect".
- In a sheet (support note, What’s new, replace session, backups) stacked buttons span the sheet; they stopped
  at 460px and left a gap on the right of a wide sheet.
- Home: the next action comes first, before the reconnect note and the install card; the install button is no
  longer vermilion, so the next action keeps the one accent; the next-action row wraps on narrow screens.
- Settings: the App and Sync sections are rebuilt only when what they say changes; download progress and
  "Synced N minutes ago" update their text in place, so a tap or the focus is not lost while they move.
- Japanese inside English is marked as Japanese in buttons, sheet titles, toasts, set names and the practice bar.
- `kanji.json` is preloaded from `index.html`, so it downloads alongside the bundle instead of after it.
- The dictionary worker is let go after three minutes in the background, and restarts on the next search.

## 2.3.0

- Starting another session while one with written items is open asks first (Continue that session / Discard it
  and start this); before, the open session and everything written in it were silently replaced. Discard on a
  set's screen now takes two taps.
- "Mark correct" is now "Accept my stroke" and only works after the checker rejected the current stroke, so it
  can no longer be used to pass Recall or Review without writing.
- Only writing from memory moves a kanji that is already on the review schedule. Tracing and the quiz still
  schedule a kanji met for the first time, but no longer push a due kanji weeks away or count a slip as a lapse.
- Review ignores "Only missed" (it is always every due kanji), and its finish screen offers "Review N more"
  while kanji are due instead of repeating the same ones.
- The finish screen leads through a set: after tracing, "Now write them from memory"; after writing from memory,
  "Take the quiz"; then the next group. Learn's last screen starts tracing directly. Sessions can take a mode
  for themselves (`startSession`'s `modeOverride`) without changing the setting.
- Home's "Pick up where you left off" follows the set studied last, also when reached by "Next group".
- A finished sentence test counts as recall: correct kanji are reviewed, wrong ones come back tomorrow, and the
  test counts for today and the streak (`sentenceRecall`).
- A stroke that matches nothing says what was off: too short, too long, where to start or end, or the shape
  (`missHint`; README lists this as an intended difference from 1.8.3).
- Mixed kana review on the Kana screen once a group is written: up to 15 kana from the written groups of the
  script, missed ones first, from memory (`kanaMix`, pseudo-set `kanamix`, reserved in backups).
- With Reduce Motion on, a rejected stroke still shows in red (only its fade is dropped).
- The chosen option of a segmented control (Trace/Recall, theme, …) has an inset ink line.
- A full device is reported as full, with a pointer to saving a backup file, not as private browsing; the
  warning also shows on the finish screen of a session that could not be saved (`full` in the store).
- On a kanji's page, Write it / Words with / Add to set sit right under the card's head.
- After a wrong quiz answer the message says the right one, and the choices say in hidden text which was right
  and which was picked (`.sr-only`).

## 2.2.1

Google Drive sync fixes:

- Compare synced data with sorted keys. Before, every sync looked like a change, so it saved, rebuilt the screen
  (closing sheets, losing typed text) and fired a storage event to other tabs.
- A device signing in (no base) takes the settings already in Drive; before, its defaults spread to every device.
- A Drive file this version cannot read (newer format or damaged) is never overwritten.
- The Drive copy becomes the base as soon as it is applied, so a failed write cannot count practice twice.
- A run stops if sync was switched off or progress reset while it waited, so a reset cannot empty Drive.
- Requests time out after 20 s (shown as offline); an app switch syncs only when a sync is waiting.
- After the file was deleted, look for one another device made before creating one; pick the oldest file.
- Merges: overlapping streaks join, today's counts add up when the base is from an earlier day, kanji added to
  one set on two devices are all kept, and a lapse beats a pass.
- Home shows the reconnect note only after 12 hours without a sync, worded calmly and not as a live region.

## 2.2.0

- **Google Drive sync, optional.** Settings → Sync across devices → Sign in with Google. One file,
  `kakitori-sync.json`, in the app data folder of the learner's own Drive (`drive.appdata` only). No server.
  Google's script loads only when someone presses Sign in, or at start-up on a device that is signed in.
  Syncs at start-up, 15 s after a save, on reconnecting, and on going to the background; waits during a
  session. Three-way merge with a base kept per device (`src/domain/sync.ts`, `tests/unit/sync.test.ts`):
  counters add up, a later review schedule wins, deletions hold unless the other side edited the thing, a
  setting both changed keeps this device's. Sessions in progress and device settings (text size, vibration,
  last tabs) are not synced. Its state is in `kk2.sync` and `kk2.gtoken`; the `kakitori` schema is unchanged.
  Reset progress also switches sync off on that device, so it cannot wipe the copy in Drive.
- The access token lasts an hour and cannot be renewed without a server; after that, Home and Settings
  offer Reconnect. Setup and details: `docs/google-drive-sync.md`.
- `privacy.html`: the privacy policy Google asks for.
- Sentence tests warn that they are in beta before they start. Sentences or readings may be wrong.
- Resetting progress waits three seconds before Proceed can be pressed.

## 2.1.2

- **Real sentences, not a lone word.** Where a kanji has no sentence written for the app, the test uses an
  example sentence from the Tatoeba list distributed by EDRDG (`examples.utf`, indexed to JMdict). The
  reading of each word comes from that index, or from the one reading JMdict gives, and the word is kept
  only when it splits into kanji and okurigana. A line that is only one word is not used. Built by
  `tools/build-corpus-sentences.mjs` into `src/data/corpus-sentences.json`. About 2,300 kanji have a
  sentence; the rest are left out.
- Sentence tests still start with the sentences written for the app. The example sentences fill in the
  kanji those do not cover.

## 2.1.1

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

## 2.1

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

## 2.0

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
- Starts faster and needs less data (measured in the README).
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
