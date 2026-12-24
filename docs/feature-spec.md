# Kakitori feature specification

What Kakitori does and the rules it follows, as of version 2.5.3. It describes the app as built, not plans. Known
gaps are listed [at the end](#known-limits).

Each rule has a number (`WRITE-4`) so that issues, pull requests and tests can point at it. When a change alters a
rule, change it here in the same pull request. Numbers are not reused.

Other documents: the [user guide](user-guide.md) explains the app to someone using it, the
[technical documentation](technical.md) explains how it is built, and [CONTRIBUTING.md](../CONTRIBUTING.md) has the
working rules.

## Contents

1. [Product](#1-product)
2. [Navigation and Home](#2-navigation-and-home)
3. [Study material](#3-study-material)
4. [Learn](#4-learn)
5. [Writing](#5-writing)
6. [Stroke checking](#6-stroke-checking)
7. [Quiz](#7-quiz)
8. [Sessions and results](#8-sessions-and-results)
9. [Reviews](#9-reviews)
10. [Sentence tests](#10-sentence-tests-beta)
11. [Dictionary](#11-dictionary)
12. [Goal and streak](#12-goal-and-streak)
13. [Settings](#13-settings)
14. [Backup and transfer](#14-backup-and-transfer)
15. [Google Drive sync](#15-google-drive-sync)
16. [Install, offline and updates](#16-install-offline-and-updates)
17. [Support note](#17-support-note)
18. [Qualities the whole app keeps](#18-qualities-the-whole-app-keeps)
19. [Known limits](#known-limits)

## 1. Product

Kakitori teaches people to write Japanese kana and kanji by hand. It checks each stroke for shape, order and
direction while it is being written.

- **For:** learners of Japanese who read English, from their first kana to JLPT N1.
- **Runs on:** phones, tablets (finger or stylus) and desktop browsers, as a web page or installed.
- **Costs:** nothing. No ads, no Kakitori account, no analytics.
- **Not included:** grammar lessons, free handwriting recognition (the app always knows which character it expects),
  social features, a server.

| Term | Meaning |
| --- | --- |
| Item | One thing to study: a kanji, a kana, a kana combination (きゃ) or a kana word (ねこ). |
| Group | A built-in list of items, from a JLPT level or a kana script. |
| Own set | A list of kanji the learner made. |
| Trace | Writing over a visible template. |
| Recall | Writing from memory on an empty board. |
| Session | One run of writing or quiz over a list of items. |
| Due | Scheduled for review today or earlier. |

## 2. Navigation and Home

- **NAV-1** Five tabs: Home, Kana, Kanji, Dictionary, Settings. A bar at the bottom on narrow windows, a rail at the
  side from 1000 px.
- **NAV-2** Tabs are places, not steps. Back never moves from one tab to another.
- **NAV-3** Back returns to the previous screen with its scroll position. It also closes an open sheet.
- **NAV-4** Writing, quiz and sentence tests fill the window. Closing one keeps it, to resume later.
- **HOME-1** Home shows, in this order: a greeting, what to do next, offers about the app, today's tally and streak,
  own sets, and the version.
- **HOME-2** *What to do next* is the open session (Continue) or the set opened last (Open), and the review line.
- **HOME-3** With no set or session to show, it offers three starts instead: hiragana, the first N5 kanji, or an own
  set. Until something has been studied, "How Kakitori works" follows in four steps.
- **HOME-4** The offers are the reconnect note (SYNC-8), the install card (APP-3) and the backup card (BACKUP-9). The
  backup card gives way to the other two.

## 3. Study material

- **SET-1** JLPT: 2,222 kanji in 151 groups of about 15, most common first. A level holds only the kanji new at that
  level.

  | Level | Kanji | Groups |
  | --- | ---: | ---: |
  | N5 | 79 | 6 |
  | N4 | 167 | 12 |
  | N3 | 375 | 25 |
  | N2 | 369 | 25 |
  | N1 | 1,232 | 83 |

- **SET-2** Kana, for each script: 46 basic kana in 10 groups, 25 with ten-ten or maru in 3, and 33 combinations in
  3. Hiragana also has 30 words in 3 groups, katakana 20 words in 2.
- **SET-3** A kana group is marked complete when its writing test and its quiz have each been finished once. A JLPT
  group is marked done when any one session on it has been finished, writing or quiz.
- **SET-4** Opening a kana or kana word in its group shows how it is read and written, with Listen where the device
  can speak Japanese.
- **SET-5** Own sets hold kanji only, up to 40 characters in the name and any number of kanji. They can be created,
  renamed, edited and deleted (two taps).
- **SET-6** Text pasted into an own set adds every known kanji in it once and says how many characters were ignored.
  6,413 kanji are known.
- **SET-7** A JLPT group can be copied to an own set. The dictionary can add one kanji to an own set.
- **SET-8** In an own set each kanji is *new* (never practised), *mastered* (3 or more correct in a row in writing and
  in quiz, whichever were tried) or *learning*.
- **SET-9** Deleting a set deletes its results and its open session. Review schedules stay.

## 4. Learn

- **LEARN-1** For JLPT groups and own sets. One card per kanji: meanings, on'yomi, kun'yomi, level, stroke count,
  stroke order step by step and animated, example words, and the learner's note.
- **LEARN-2** Opening a card marks the kanji as introduced. So does opening its dictionary page. This has no effect on
  results or reviews.
- **LEARN-3** Next, Previous and the left and right arrow keys move between cards. Back leaves Learn.
- **LEARN-4** The end of Learn offers tracing, the quiz, or the list.

## 5. Writing

- **WRITE-1** Two modes. *Trace* shows a faint template with stroke numbers and highlights the next stroke and its
  direction. *Recall* shows an empty board, with the meaning and readings, or the sound for kana.
- **WRITE-2** An item of several kana is written one character at a time and counts as one item.
- **WRITE-3** A correct stroke is replaced by the template's own stroke. A wrong one is shown briefly in red, with a
  message saying what was wrong, and does not advance. The device vibrates if it can and this is on.
- **WRITE-4** After 3 misses on a stroke, it is played as a hint. This can be turned off.
- **WRITE-5** Actions:

  | Action | Available | Effect |
  | --- | --- | --- |
  | Undo (Ctrl/⌘ Z) | Always | Clears the mistake on the current stroke, or else takes back the last stroke. |
  | Hint | Trace | Plays the next stroke. Not a mistake. |
  | Reveal | Recall | Plays the whole character. Counts as a mistake that Undo does not remove, unless the character is already written. |
  | Accept my stroke | After a rejected stroke | Overrules the checker: removes that mistake and moves on. |
  | Info | Always | The kanji card. In Recall the character and strokes stay hidden until it is written. |

- **WRITE-6** An item is wrong when any stroke still has a mistake on it at the end, the answer was revealed, or it had
  to be repeated.
- **WRITE-7** *Repeat until perfect* (off by default): a character finished with mistakes is cleared and written again
  at once. It still counts as wrong, even when the repeat is clean.
- **WRITE-8** *Auto-advance* (on by default) moves on by itself after a character with no mistakes.
- **WRITE-9** For 8 seconds after a stylus touches the board, fingers and palms are ignored.

## 6. Stroke checking

A drawn stroke is compared with the one stroke that is expected next. Both are reduced to 24 evenly spaced points on
KanjiVG's 109 × 109 grid.

- **STROKE-1** A stroke is accepted when all of these hold, where *t* is the tolerance:

  | Check | Limit |
  | --- | --- |
  | Average distance between the points | at most *t* |
  | Distance between the starts | at most 1.4 *t* |
  | Distance between the ends | at most 1.5 *t* |
  | Direction from start to end (longer strokes only) | within 60° |
  | Length compared with the template (15 units or more only) | over 0.4 and under 2.2 times |

- **STROKE-2** Tolerance: Strict 12, Normal 17 (default), Lenient 24.
- **STROKE-3** A rejected stroke gets the first message that fits: drawn backwards; it is a later stroke; it is
  already written; too short; too long; start or end higher, lower, further left or right; the shape is off.
- **STROKE-4** Sentence tests add 18 to the tolerance and give looping strokes (ま, す, ほ) more room, because nothing
  is shown to aim at.
- **STROKE-5** A character without stroke data counts as written.

## 7. Quiz

- **QUIZ-1** Four choices, answered by tap or with keys 1 to 4. The answer is explained, then Next.
- **QUIZ-2** Kanji questions ask for the meaning, the reading, or the kanji. About one in four asks instead how a word
  containing the kanji is read, when it has a suitable word.
- **QUIZ-3** Kana questions go from kana to rōmaji, from rōmaji to kana, or a mix (default). For words the meaning
  takes the place of rōmaji.
- **QUIZ-4** Wrong choices come from the same set first, then from all kanji, or from kana of the same kind.

## 8. Sessions and results

- **SESSION-1** Options before starting: Trace or Recall, Repeat until perfect, Shuffle order, and Only missed when
  something has been missed. A quiz has only the last two, and the direction for kana.
- **SESSION-2** A wrong item is added to the end and comes back until it is right.
- **SESSION-3** *Missed* means at least one mistake in this set, writing or quiz, and fewer than 3 correct in a row
  since.
- **SESSION-4** There is one session at a time. It is saved after every item and survives closing the app. Starting a
  different one asks first, once something in the open one has been answered.
- **SESSION-5** Results count only when a session is finished: statistics, reviews, today's tally, streak and ticks.
  A discarded session counts for nothing.
- **SESSION-6** A pause counts as study time for at most 5 minutes. Time in the background does not count.
- **SESSION-7** The summary shows items, attempts, mistakes, extra rounds, active time, and up to five items with the
  most mistakes.
- **SESSION-8** The summary offers the next step: Trace → Recall → Quiz → next group. The last group of a level leads
  to the next level, and hiragana leads to katakana.
- **SESSION-9** Each set keeps separate totals for writing and quiz: sessions, attempts, share correct, time, and the
  hardest items.
- **SESSION-10** *Mixed review* on the Kana tab: up to 15 kana from groups whose writing test is finished, from
  memory, the missed ones first. Words are left out.

## 9. Reviews

Only kanji are scheduled. Kana are not.

- **REVIEW-1** Six boxes, with 1, 2, 4, 8, 16 and 32 days until the next review.
- **REVIEW-2** A kanji enters the schedule with its first finished result of any kind (Trace, Recall or quiz), and is
  due the next day.
- **REVIEW-3** After that only writing from memory moves it. That includes Recall in a set, a review, and a sentence
  test.

  | Result from memory | Box | Next review |
  | --- | --- | --- |
  | Any mistake | Two down, not below the first | Tomorrow; a lapse is counted |
  | Correct, and due | One up, not above the last | After the new box's interval |
  | Correct, not yet due | No change | No change |

- **REVIEW-4** A review takes up to 12 due kanji, lowest box first, then the longest overdue. It is always from
  memory. More can follow from the summary.
- **REVIEW-5** Home says how many are due and how many of those have 2 or more lapses ("you often miss"), or when the
  next ones come.
- **REVIEW-6** Days are local calendar days.

## 10. Sentence tests (beta)

A sentence is shown in hiragana. The learner writes the underlined words as they are normally spelled, kanji and
okurigana together.

- **SENT-1** Started from the Sentences tab of a JLPT group or own set, with the learner's JLPT level and the number
  of sentences: 3, 5, 8, 12 or as many as there are, at most 20.
- **SENT-2** Every sentence asks at least one kanji of the set. A word is underlined only when each of its kanji is in
  the set or belongs to a level *below* the chosen one.
- **SENT-3** Sources: 46 sentences written for the app and about 7,500 from Tatoeba, up to five per kanji, covering
  2,249 kanji.
- **SENT-4** Sentences are chosen to cover as much of the set as possible. Kanji due for review weigh most, more for
  each lapse, then kanji never studied, then the rest. Chance makes two tests differ.
- **SENT-5** A word is asked once per test. When it comes up again it is plain text, unless the sentence would have
  nothing left to ask.
- **SENT-6** The English translation is always shown. A word's meaning appears on pointing at it or on the first tap.
- **SENT-7** Words can be answered in any order, tried again, or left. A single character can be revealed or skipped,
  and *Check word* ends a word early.
- **SENT-8** A character is correct when it was completed without Reveal or Skip. Rejected strokes do not affect the
  score. A word is correct when every character is, okurigana included. A word left out is unanswered.
- **SENT-9** The result shows accuracy overall, for the set's kanji and for kanji of earlier levels, spelling of whole
  words, and every sentence with the learner's own strokes.
- **SENT-10** Kanji with 2 or more rejected strokes are offered for adding to an own set.
- **SENT-11** Ending the test updates reviews (REVIEW-3), today's tally and the streak for the kanji written.
- **SENT-12** One test can be open and is resumed. The last 20 results are kept; 8 are listed.

## 11. Dictionary

- **DICT-1** Words: all of JMdict, 219,368 words, as it was on 3 December 2026. Kanji: 6,413.
- **DICT-2** Word search accepts kanji, kana, rōmaji and English, updates while typing, and shows 40 results at a time.
- **DICT-3** Order: best match first, then the more common word, then the shorter one.

  | Match | Weight |
  | --- | ---: |
  | Japanese: whole form / start / anywhere | 1000 / 700 / 400 |
  | Rōmaji: whole reading / start | 850 / 450 |
  | English: a whole gloss, in the first sense / a later one | 900 / 800 |
  | English: whole words inside a gloss, first sense / later | 600 / 500 |
  | English: anywhere | 250 |

- **DICT-4** Kanji search accepts meanings, readings, a level (`n4`), a stroke count (`8 strokes`), pasted text, and
  several searches separated by commas. It shows at most 60.
- **DICT-5** Before anything is typed, it suggests up to 8 of the learner's own kanji (due, missed, next in the set,
  recently opened), or up to 6 common words written with them.
- **DICT-6** A word page shows forms, readings, all senses, related words, Listen, its kanji, and *Write its kanji*.
- **DICT-7** A kanji page shows the kanji card, progress and next review, a note of up to 500 characters, *Write it*,
  words with it, and *Add to set*.
- **DICT-8** Links to words use the JMdict id and keep working when the dictionary is rebuilt.

## 12. Goal and streak

- **GOAL-1** The ring on Home counts different items per finished session: Trace, Recall and Quiz. A sentence test adds
  its written kanji to Recall. The goal is 10, 20 (default), 30 or 50. Reaching it has no other effect.
- **GOAL-2** A day counts for the streak with one finished session, or a sentence test with at least one kanji
  written. The goal does not matter.
- **GOAL-3** The streak ends when a whole day passes without one.

## 13. Settings

| Setting | Choices | Default |
| --- | --- | --- |
| Theme | Auto, Light, Dark | Auto |
| Text size | Small, Default, Large, Larger, Largest | Default |
| Show template and numbers | On, off | On |
| Highlight current stroke and direction | On, off | On |
| Template opacity | 5% to 80% | 30% |
| Strictness | Strict, Normal, Lenient | Normal |
| Animated hint after 3 misses | On, off | On |
| Auto-advance | On, off | On |
| Repeat until perfect | On, off | Off |
| Vibrate on a wrong stroke (touch devices that can) | On, off | On |
| Daily goal | 10, 20, 30, 50 | 20 |

- **SETTINGS-1** Changes apply at once and need no Save. Writing settings can also be opened during a session.
- **SETTINGS-2** *Reset progress* deletes everything on the device, signs sync out there, and leaves the copy in
  Google Drive. Proceed stays disabled for 3 seconds.

## 14. Backup and transfer

- **BACKUP-1** Three ways out (file, text code, QR code) and three in (open a file, paste, scan).
- **BACKUP-2** What each one restores:

  | | File | Text code | QR code |
  | --- | :-: | :-: | :-: |
  | Own sets, review schedule, streak, ticks | ✓ | ✓ | ✓ |
  | Results per set | ✓ | ✓ | If they fit |
  | Introduced kanji | ✓ | ✓ | If they fit |
  | Settings, with the daily goal | ✓ | ✓ | If they fit |
  | Notes on kanji | ✓ | ✓ | If they fit |
  | Past sentence tests | ✓ | – | – |
  | Today's tally, open session or test | – | – | – |

  Past sentence tests hold the strokes that were drawn, too much for a code. When the device has any, the QR screen,
  *Copy backup code* and the iPhone install steps say that only a file includes them.

- **BACKUP-3** A QR code holds at most 900 characters. When everything does not fit it carries the first row only and
  says so; when that does not fit either, there is no QR code.
- **BACKUP-4** Before an import, a summary is shown and must be confirmed.
- **BACKUP-5** An import merges. What is in the backup replaces the same set, result or schedule on the device;
  everything else on the device stays. The more recent streak is kept.
- **BACKUP-6** Backups from every earlier version can be imported. What is read is checked piece by piece, and
  anything invalid is left out.
- **BACKUP-7** On touch devices the file goes to the share sheet, elsewhere to the downloads.
- **BACKUP-8** The date of the last file saved on the device is shown. Codes are not counted as backups, because
  nothing shows they were kept.
- **BACKUP-9** Home suggests a backup file when 10 or more sessions have been finished since the last one, and that
  one is at least 14 days old or there is none. Not within 14 days of a sync, and not for 14 days after *Not now*.

## 15. Google Drive sync

Optional. Details in [google-drive-sync.md](google-drive-sync.md).

- **SYNC-1** Sign-in asks only for a hidden app folder in the learner's own Drive.
- **SYNC-2** Google is not contacted before the learner presses Sign in.
- **SYNC-3** Syncs at start, 15 seconds after a change, on reconnecting, on returning after a minute or more, and on
  leaving with changes waiting. Never while writing, quiz or a sentence test is on screen.
- **SYNC-4** Changes from both devices are combined, so practice done on each adds up.
- **SYNC-5** The first sync of a device deletes nothing, and takes settings from Drive.
- **SYNC-6** Not synced: the open session or sentence test, the set opened last, the support note's counter, text
  size, vibration, and the last tab used.
- **SYNC-7** Google's permission lasts an hour. After that sync pauses until *Reconnect* is tapped. Nothing is lost
  meanwhile.
- **SYNC-8** Settings always offers Reconnect. Home mentions it only after 12 hours without a sync.
- **SYNC-9** Signing out leaves both the progress on the device and the copy in Drive.

## 16. Install, offline and updates

- **APP-1** After the first visit has finished downloading, everything works without a connection except Google Drive
  sync, outside links, and the brush-style glyphs of kanji outside the JLPT lists, which are saved when first shown.
- **APP-2** Installs from the browser's own prompt on Android and desktop. On iPhone and iPad the app shows the steps,
  and offers a backup code first, because the installed app starts empty there.
- **APP-3** The install card appears once there is progress, and stays away for 14 days after *Not now*.
- **APP-4** A new version downloads in the background and starts only when the learner taps Restart. During a session
  its card is hidden. *Later* hides it until the next start.
- **APP-5** After an update, What's new shows the changes since the version used before.

## 17. Support note

- **SUPPORT-1** A note asking for support opens after a finished session: first after the first whole set, then every
  3 to 5 sessions. For someone who says they already support the app, every 10 to 15. Nothing is locked behind it.

## 18. Qualities the whole app keeps

- **QUALITY-1** Progress survives updates. Stored fields keep their name and meaning.
- **QUALITY-2** Data that cannot be read is set aside and can be saved from Settings; the app then starts empty.
- **QUALITY-3** When storage is full or blocked, the app says so on its main screens.
- **QUALITY-4** The target is WCAG 2.2 AA in both themes, with touch targets of at least 44 × 44 px and layouts that
  hold at 320 px with the largest text.
- **QUALITY-5** Reduced motion is respected; stroke order is then shown stroke by stroke without movement.
- **QUALITY-6** Interface text is in English, plain and without pressure.
- **QUALITY-7** Browsers: Chrome and Edge 111, Firefox 115, Safari 16.4, or later.

## Known limits

Where the app does less than someone might expect. These are observations, not decisions to fix them.

| Limit | Rule |
| --- | --- |
| Text and QR codes leave out past sentence tests, also when a code is used to move to the installed app on iPhone. The app says so and points to the backup file. | BACKUP-2, APP-2 |
| Codes made before 2.5.4 have no notes in them, and versions before 2.5.4 ignore the notes and the daily goal in a new one. | BACKUP-2, BACKUP-6 |
| One missed stroke counts as much as forgetting the whole kanji: two boxes down. | REVIEW-3 |
| A session closed near its end and then discarded counts for nothing. | SESSION-5 |
| A JLPT group is ticked after a single quiz or tracing session. | SET-3 |
| No review is ever more than 32 days away. | REVIEW-1 |
| Kana have no review schedule, only the mixed review. | REVIEW-1 |
| Home says kanji written *from memory* come back for review, but a first tracing or quiz also schedules them. | REVIEW-2 |
| The dictionary does not look up conjugated forms, such as 食べました. | DICT-2 |
| Sentence tests are in beta. Readings and sentences may contain errors. | SENT-3 |
