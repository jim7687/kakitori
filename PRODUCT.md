# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite and TypeScript with no UI framework. Static files on GitHub Pages, built and deployed by a GitHub
Action. Installable as a PWA; everything is precached so the whole app works offline. (Decided by the
maintainers for the v2 rewrite.)

## Users

People learning Japanese, from the first kana to JLPT N1. They study in short daily sessions, most often
on a phone with a finger, often on the move and without a connection. A tablet with a stylus and a desktop
with a mouse are supported, not primary.

## Product Purpose

Kakitori teaches how to write kana and kanji by hand: the right strokes, in the right order and direction,
corrected the moment a stroke goes wrong. A learner meets a character, traces it over a template, then
writes it from memory, and is quizzed on meaning and reading. Characters that were missed come back at the
end of the session and again on later days.

Success is a learner who keeps a small daily habit and can write what they studied without a template.

## Positioning

Every stroke is checked as it is written, against real stroke-order data, in the browser. The app is free,
has no ads, needs no account, keeps all progress on the device, and works with no connection at all. Signing
in with Google is optional and only keeps a copy in the learner's own Drive; Kakitori has no server.

## Operating Context

- Opened from the home screen like an app, many times a day, for a few minutes at a time.
- Study material: JLPT kanji in 151 groups (N5 to N1), hiragana and katakana groups with a few basic
  words, and sets the learner builds by pasting or picking kanji.
- A dictionary of 33,501 words and 6,413 kanji is a second way in: look something up, then practise it.
- Progress moves between devices by hand: a backup file, a text code, or a QR code. Or, for a learner who
  chooses to sign in with Google, by itself through a hidden file in their own Google Drive
  (`docs/google-drive-sync.md`).

## Capabilities and Constraints

- Three ways to study a set: Learn (cards with readings, stroke steps and example words), Write (trace or
  recall, stroke by stroke) and Quiz (multiple choice).
- Review picks up to 12 kanji that are due, on a spaced schedule, always from memory.
- A daily goal of 20 items and a day streak.
- No backend. Progress lives in `localStorage` under the key `kakitori`; the stored format and the ids of
  the built-in groups must stay readable by every later version.
- The interface is in English. Japanese text is content, and is marked as Japanese so it renders with
  Japanese glyph shapes.
- Vocabulary used in the interface: set, group, kanji, kana, stroke, trace, recall, quiz, review, streak.

## Brand Commitments

- The name Kakitori and the mark: a red circle with a white brush-written 書.
- The existing look stays recognisable through the v2 rewrite: paper and ink colours in light and dark, a
  Mincho typeface for headings and displayed characters, flat surfaces, and the red 済 seal on a finished
  session. Layout, navigation and interaction are free to change.
- A plain, friendly voice. No pressure, no gamified nagging.
- A short note that the app is free and ad-free, with a link to the author's Ko-fi page.

## Evidence on Hand

- Stroke data from KanjiVG (CC BY-SA 3.0); kanji readings and meanings from KANJIDIC2 and words from
  JMdict (both CC BY-SA 4.0, EDRDG); JLPT groupings from Jonathan Waller's lists (CC BY). These are credited
  in the app and in the README.
- No testimonials, user numbers or press exist. Do not invent any.

## Product Principles

1. Writing comes first. The writing area gets the space, the feedback and the fastest response.
2. A learner's progress is never lost: not by an update, a bad import, or a full disk.
3. It works offline, always, including the first launch after an update.
4. It behaves like an app that belongs on the phone: back goes back, nothing zooms or bounces by accident.
5. Correct Japanese: real stroke order, Japanese glyph shapes, honest readings.

## Accessibility & Inclusion

Everything except drawing strokes works from the keyboard and with a screen reader. Text meets WCAG AA
contrast in both themes, touch targets are at least 44 px, and motion is reduced when the system asks for
it. The text size can be raised in Settings, because pinch zoom is off in the installed app.
