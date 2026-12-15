---
name: Kakitori
description: A kanji and kana handwriting trainer that looks like a paper study notebook and behaves like a phone app.
colors:
  ac: "#b8392b"
  acf: "#b8392b"
  on-ac: "#fff"
  bg: "#f4eee1"
  sf: "#fbf8f0"
  sf2: "#ebe3d1"
  ink: "#1d1a16"
  mu: "#6b6155"
  ln: "#d8ccb4"
  acs: "rgba(29, 26, 22, 0.06)"
  ok: "#4f6f4d"
  on-ok: "#fff"
  oc: "#83580f"
  bad: "#a8301f"
  ac-dark: "#e2634f"
  acf-dark: "#c94a37"
  bg-dark: "#181512"
  sf-dark: "#211d19"
  sf2-dark: "#2a2520"
  ink-dark: "#efe7d8"
  mu-dark: "#a39886"
  ln-dark: "#3a332b"
  acs-dark: "rgba(255, 245, 225, 0.07)"
  ok-dark: "#8fb08a"
  on-ok-dark: "#181512"
  oc-dark: "#d6a24a"
  bad-dark: "#ef7a66"
typography:
  glyph:
    fontFamily: "Shippori Mincho, Hiragino Mincho ProN, Noto Serif JP, serif"
    fontSize: "5.5rem"
    fontWeight: 600
    lineHeight: 1
  headline:
    fontFamily: "Shippori Mincho, Hiragino Mincho ProN, Noto Serif JP, serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "0.01em"
  title:
    fontFamily: "Shippori Mincho, Hiragino Mincho ProN, Noto Serif JP, serif"
    fontSize: "1.0625rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.01em"
  numeral:
    fontFamily: "Shippori Mincho, Hiragino Mincho ProN, Noto Serif JP, serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.15
  body:
    fontFamily: "Zen Kaku Gothic New, system-ui, -apple-system, Hiragino Sans, Noto Sans JP, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Zen Kaku Gothic New, system-ui, -apple-system, Hiragino Sans, Noto Sans JP, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.25
  field:
    fontFamily: "Zen Kaku Gothic New, system-ui, -apple-system, Hiragino Sans, Noto Sans JP, sans-serif"
    fontSize: "max(16px, 1rem)"
    fontWeight: 400
    lineHeight: 1.4
  caption:
    fontFamily: "Zen Kaku Gothic New, system-ui, -apple-system, Hiragino Sans, Noto Sans JP, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
  small:
    fontFamily: "Zen Kaku Gothic New, system-ui, -apple-system, Hiragino Sans, Noto Sans JP, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.3
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "max(16px, 1rem)"
    fontWeight: 400
    lineHeight: 1.35
rounded:
  r: "6px"
  inner: "4px"
  sheet: "12px"
spacing:
  g: "16px"
  p: "24px"
components:
  button:
    backgroundColor: "{colors.sf}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.r}"
    padding: "8px 16px"
    height: "44px"
  button-hover:
    backgroundColor: "{colors.sf2}"
  button-primary:
    backgroundColor: "{colors.acf}"
    textColor: "{colors.on-ac}"
    typography: "{typography.label}"
    rounded: "{rounded.r}"
    padding: "8px 16px"
    height: "44px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.mu}"
    rounded: "{rounded.r}"
    padding: "8px 16px"
    height: "44px"
  button-ghost-hover:
    backgroundColor: "{colors.acs}"
  button-armed:
    backgroundColor: "{colors.bad}"
    textColor: "{colors.bg}"
    rounded: "{rounded.r}"
  button-big:
    rounded: "{rounded.r}"
    padding: "12px 20px"
    height: "52px"
  icon-button:
    textColor: "{colors.ink}"
    rounded: "{rounded.r}"
    size: "44px"
  icon-button-active:
    backgroundColor: "{colors.acs}"
  input:
    backgroundColor: "{colors.sf}"
    textColor: "{colors.ink}"
    typography: "{typography.field}"
    rounded: "{rounded.r}"
    padding: "10px 12px"
    height: "46px"
  segmented:
    backgroundColor: "{colors.sf2}"
    rounded: "{rounded.r}"
    padding: "3px"
  segmented-option:
    textColor: "{colors.mu}"
    typography: "{typography.label}"
    rounded: "{rounded.inner}"
    padding: "4px 10px"
    height: "44px"
  segmented-option-pressed:
    backgroundColor: "{colors.sf}"
    textColor: "{colors.ink}"
  slider:
    backgroundColor: "{colors.sf2}"
    textColor: "{colors.ink}"
    height: "44px"
  slider-knob:
    backgroundColor: "{colors.sf}"
    textColor: "{colors.ink}"
    size: "28px"
  row-action:
    backgroundColor: "{colors.acf}"
    textColor: "{colors.on-ac}"
    rounded: "{rounded.r}"
    padding: "6px 14px"
    height: "36px"
  update-card:
    backgroundColor: "{colors.sf}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r}"
    padding: "12px 14px 12px 6px"
  card:
    backgroundColor: "{colors.sf}"
    rounded: "{rounded.r}"
    padding: "16px"
  row:
    backgroundColor: "{colors.sf}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r}"
    padding: "6px 12px 6px 6px"
    height: "64px"
  tile:
    backgroundColor: "{colors.sf2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r}"
    size: "52px"
  stat:
    backgroundColor: "{colors.sf}"
    typography: "{typography.numeral}"
    rounded: "{rounded.r}"
    padding: "12px 14px"
  choice:
    backgroundColor: "{colors.sf}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r}"
    padding: "10px 14px"
    height: "56px"
  board-action:
    backgroundColor: "{colors.sf}"
    textColor: "{colors.ink}"
    typography: "{typography.small}"
    rounded: "{rounded.r}"
    padding: "6px 2px"
    height: "56px"
  seal:
    textColor: "{colors.ac}"
    rounded: "{rounded.r}"
    size: "56px"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.bg}"
    typography: "{typography.label}"
    rounded: "{rounded.r}"
    padding: "10px 14px"
  sheet:
    backgroundColor: "{colors.bg}"
    rounded: "{rounded.sheet}"
---

# Design System: Kakitori

## Overview

**Creative North Star: "The Study Notebook"**

Kakitori is a study notebook that behaves like a phone app. Every screen is a sheet of warm paper with near-black sumi ink on it; the one vermilion in the palette belongs to the seal and to the next thing to do. Everything that is *written* (headings, numbers, and every kana or kanji shown for study) is set in Shippori Mincho; everything that is *interface* (labels, buttons, notes) is set in Zen Kaku Gothic New. The look is inherited on purpose from Kakitori 1.x and is a brand commitment: paper and ink in light and dark, Mincho headings, flat surfaces, one 6px radius, and the red 済 seal on finished work.

The density is that of a ruled notebook page, not a dashboard. Home is today's page: a greeting with the Japanese date under it, the next action as the first block, then the day's tally (a ring and a three-line ledger) and the week strip with its 済 stamps. Surfaces are told apart by tone alone: page, sheet lying on the page, tile on the sheet. There are no shadows and no gradients anywhere. The writing board is the one surface that gets the whole window: one bar, the board as large as fits, feedback directly under it, actions at thumb height.

The app half of the thesis is as much a part of the system as the paper half. The page itself never scrolls; each screen has its own scroller. Nothing zooms on double-tap, controls are not selectable text, every touch target is at least 44px, and every text field is at least 16px so iOS never zooms on focus. Motion is short and functional; the seal coming down is the only authored moment.

**Key Characteristics:**
- Warm paper surfaces in three tones, near-black ink, hairline rules in a darker paper tone.
- One accent, vermilion, for the primary action, the current place, links, the stroke to write, and the seal.
- Shippori Mincho 600 for everything written; Zen Kaku Gothic New 400/500/700 for the interface.
- One radius (6px), flat surfaces, no shadows, no gradients.
- The 済 seal is the only ornament, and its stamp is the only authored motion.
- Bottom tabs on phones, a side rail from 1000px; a session takes the whole window.
- Light and dark are the same notebook: every colour token has a value in both.

## Colors

Paper, ink, one vermilion: three paper tones and two ink tones carry almost every pixel, and colour beyond that always means something.

### Primary
- **Vermilion** (`--ac`, #b8392b; dark #e2634f): the accent as text and line. The 済 seal and the week's stamps, the indicator on the current tab (a 28px by 2px bar above it on phones, a 2px inset bar at the left on the rail), the underline of the selected in-page tab, text links, the stroke being asked for on the writing board and its dashed centre guides, the newest stroke in stroke-order steps.
- **Vermilion fill** (`--acf`, #b8392b; dark #c94a37): the same colour as a fill under white text (`--on-ac`, #fff). Used only for the primary button. In dark the fill is a step deeper than the text accent so white on it still passes AA.

### Neutral
- **Paper** (`--bg`, #f4eee1; dark #181512): the page. Also the top bar, the bottom tab bar and the body of a sheet.
- **Sheet** (`--sf`, #fbf8f0; dark #211d19): anything lying on the page: cards, rows, default buttons, fields, the writing board, quiz choices, the side rail.
- **Pressed paper** (`--sf2`, #ebe3d1; dark #2a2520): the tile behind a character, tracks (progress bar, ring, segmented control in light), default button hover, skeleton lines.
- **Sumi ink** (`--ink`, #1d1a16; dark #efe7d8): text, icons, the strokes the learner writes, the focus ring, a checked checkbox, and the toast background.
- **Faded ink** (`--mu`, #6b6155; dark #a39886): secondary text, placeholders, unselected tabs, ghost buttons, trailing chevrons.
- **Rule** (`--ln`, #d8ccb4; dark #3a332b): 1px borders and dividers: bar edges, button and field outlines, ledger lines, the board frame.
- **Ink wash** (`--acs`, rgba(29, 26, 22, 0.06); dark rgba(255, 245, 225, 0.07)): a faint ink tint for pressed and hovered states of things without a surface (icon buttons, tabs, ghost buttons), the current rail tab, the highlighted part of a reading, the current character in a word strip.

### State colours
These are not accents; each appears only where it reports something.
- **Moss** (`--ok`, #4f6f4d; dark #8fb08a): progress and correctness. Progress bars, the daily ring, the session meter, a finished-set box (text on it is `--on-ok`), a correct quiz choice (14% moss mixed into Sheet, moss border), the "ok" feedback line.
- **Ochre** (`--oc`, #83580f; dark #d6a24a): in progress and classification. The dashed "started" box and today's dashed day box, the learning chip, the streak number until today is done, the small On'yomi / Kun'yomi labels, a level tile.
- **Error red** (`--bad`, #a8301f; dark #ef7a66): mistakes and destructive actions. A wrong stroke fading out, a wrong quiz choice (12% mixed into Sheet, red border), the "bad" feedback line, danger button text, an armed delete button (filled, text in Paper), the storage warning (9% mixed into Sheet).

### Named Rules
**The One Vermilion Rule.** There is one accent. It marks the primary action, where you are, what to write next, a link, and the seal. If two filled vermilion buttons are visible on one screen, one of them is wrong.

**The Fill Is Not The Line Rule.** Vermilion under white text is `--acf`; vermilion as text, border or stroke is `--ac`. They are equal in light and differ in dark. Never put white text on `--ac` or draw a line in `--acf`.

**The Ink Selects Rule.** Form state is ink, not vermilion: the checked checkbox, the filled part and the knob of a slider, the focused field border and the focus ring are all `--ink`. The pressed segment is a lighter surface (`--seg-on`) with an inset ink line, not a colour.

**The Two Themes Rule.** Every colour is a token with a light and a dark value; dark follows the system unless `data-theme` on the root says otherwise. Tints are made with `color-mix` from tokens, never with a new hex. Contrast passes WCAG 2.2 AA in both themes.

## Typography

**Display Font:** Shippori Mincho 600 (with Hiragino Mincho ProN, Noto Serif JP, serif), token `--fk`
**Body Font:** Zen Kaku Gothic New 400 / 500 / 700 (with system-ui, -apple-system, Hiragino Sans, Noto Sans JP, sans-serif), token `--f`
**Code Font:** ui-monospace, SFMono-Regular, Menlo, monospace: only for backup codes, error details and licence texts

**Character:** A brush-rooted Mincho for what is written and a quiet, slightly rounded gothic for what is said about it. The contrast between the two is the hierarchy; there is one display weight (600) and no italics.

Both families are self-hosted subsets. Shippori Mincho covers Latin, kana and every kanji the app can show, split by JLPT level and Unicode block so only the needed files load. Zen Kaku Gothic New is shipped as Latin only: Japanese body text (readings, example words, the date) falls back to the platform's Japanese gothic, selected by `lang="ja"`. `font-synthesis-weight: none` is set, so no weight is ever faked.

All sizes are in rem. The root size is the browser's own size multiplied by `--fs`, the text-size step from Settings (0.9375, 1, 1.125, 1.25 or 1.4), so the whole ramp scales together.

### Hierarchy
- **Glyph** (Mincho 600, line-height 1 to 1.15): the character being studied, sized by how much of the screen it owns: 5.5rem on a kanji card, 4.5rem on a quiz card, 3.25rem in the writing prompt (4.5rem on a wide window), 2.5rem for a word, 1.625rem in a 52px tile.
- **Headline** (Mincho 600, 1.5rem, 1.25): one per screen at most: the Home greeting, the session-complete title, a lead heading in the page, and the bar title on a wide window. On phones the bar title is 1.1875rem (1.3125rem when it carries the brand).
- **Title** (Mincho 600, 1.0625rem, 1.3, 0.01em): section headings (`h2`), a kanji's meaning beside its glyph, an empty-state title. `h3` and nested headings are 0.9375rem. Headings wrap with `text-wrap: balance`.
- **Numeral** (Mincho 600, 1.75rem, 1.15, tabular figures): stat values. Ledger values and the ring label use the same face at 1.125rem; the streak count at 2.75rem.
- **Body** (Gothic 400, 0.9375rem, 1.55): default text. Row titles are the same size at 700.
- **Label** (Gothic 500, 0.875rem, 1.25): buttons, segmented options, rail tabs, toasts, dense secondary lines. 700 when selected. Big buttons are 1.0625rem.
- **Field** (Gothic 400, max(16px, 1rem), 1.4): every text input and textarea.
- **Caption** (Gothic 400, 0.8125rem, 1.5, Faded ink): notes under a block (capped at 68ch), a row's second line.
- **Small** (Gothic 400 or 500, 0.75rem): stat labels, chips, day names, reading labels, counts. Bottom-tab labels are `min(0.6875rem, 3.5vw)` at 500, so five always fit.

### Named Rules
**The Written In Mincho Rule.** Anything the learner reads as writing is Mincho 600: every displayed kana or kanji, every heading, every number that is a result. Anything that operates the app is Gothic. A button label is never Mincho; a studied character is never Gothic.

**The Marked As Japanese Rule.** All Japanese text carries `lang="ja"`, so it gets Japanese glyph shapes and the Japanese font stack. Japanese inside a Mincho context (tiles, strips, stamps) keeps Mincho; Japanese in running text uses the platform gothic.

**The Bilingual Title Rule.** A screen or group title may carry its Japanese name beside it as a small companion: Gothic 500, 0.75rem, Faded ink, 0.08em tracking, on the same baseline (Kanji 漢字, Session complete お疲れさま). It sits beside the title, never above it, and is never uppercase Latin.

**The Sixteen Pixel Field Rule.** No text field is ever under 16px, at any text-size step.

## Layout

The frame is a fixed grid filling the window: top bar (`--bar-h`, 52px), the stack of screens, and the tabs (`--tabs-h`, 58px). The document never scrolls (`overflow: hidden` and `overscroll-behavior: none` on `html` and `body`); each screen is its own vertical scroller with `overscroll-behavior: contain`. Safe-area insets are tokens (`--sat`, `--sar`, `--sab`, `--sal`) and are added to the bar, the tabs, sheets and page padding.

- **Column.** Page content is one column, at most `--col` (772px) wide and centred, with `--g` (16px) side padding, 20px above and 40px below. Nothing overflows at 320px, even at the largest text size.
- **Rhythm.** `--g` (16px) between blocks and as the page gutter; 12px inside a section and between a heading and its content; 8px between rows, stats and buttons in a group; 6px between small tiles. `--p` (24px) separates the footer from the page. A section adds `--g` above itself, so sections sit 32px apart.
- **Phones.** Five tabs in a bottom bar, icon over label, each 58px tall, the bar's content capped at 560px. The top bar has a 1px Rule under it; the tab bar has one above it.
- **From 700px.** Sheets become centred dialogs; Home's tally and streak sit side by side with a 40px gap; the five session stats sit in one line; word tiles go to two columns.
- **From 1000px.** The tabs become a side rail (`--rail-w`, 240px) on a Sheet-coloured surface with the mark and the name at the top and the support note at the bottom. The top bar grows to 64px, loses its rule and aligns to the same 772px column as the page.
- **Focus mode.** A session (`data-mode="focus"` on the root) hides the bar and tabs and takes the whole window, at most 1080px wide. It draws its own 48px bar: close, set name and mode, count, then a 3px moss meter. Nothing scrolls while writing.
- **The writing view.** Portrait: prompt, board, feedback line, a row of four actions at the bottom. The board is a square sized by container units to the space left, never closer than 24px to the screen edge, with its 40px feedback line directly under it. When the window is at least as wide as it is tall and 560px or wider, the prompt, feedback and actions move to a column beside the board.
- **Touch targets.** At least 44 by 44px on touch devices. With a fine pointer and hover, buttons and segments may be 40px. Where a visible shape is smaller (an in-page tab, a checkbox), the target is extended around it.

### Named Rules
**The Page Never Scrolls Rule.** Only screens, sheet bodies and the quiz view scroll. Nothing bounces, nothing pulls to refresh, and nothing is positioned against the document.

## Elevation & Depth

Flat. There are no cast shadows and no gradients. Depth is tonal and has three steps: Paper is the page, Sheet is whatever lies on it, Pressed paper is a tile or a track on a sheet. In dark the same three steps get lighter instead of darker toward the reader. Things that float (a sheet, a toast) are separated by tone and by a scrim, not by a shadow: a sheet is Paper over a dimmed page; a toast is an ink-filled bar with Paper-coloured text.

`box-shadow` appears only as an inset line, where a border would change the box's size: the 1px ink line that thickens a focused field's border to 2px, the 1px Rule outline of a row that only states something, the 2px vermilion bar on the current rail tab, and the 2px vermilion underline of the current character in a word strip.

### Named Rules
**The Flat Sheet Rule.** A surface is distinguished by its tone or by a 1px Rule, never by a shadow, a blur or a gradient. If something needs to stand out more, it moves up one paper tone.

## Shapes

One radius: `--r` (6px) on every button, field, card, row, tile, stat, choice, the board, the seal and the toast. Small things drawn inside a control use 4px: a segment inside its track, a checkbox, a progress box, a day box, a keyboard hint. A sheet uses twice the radius (12px), on its top corners only when it rises from the bottom of a phone. Progress tracks are 3 to 4px tall with a 2px radius. Only the brand mark, the count pill and the Sign in with Google button are fully round.

Borders are 1px Rule. A default button, a field, a quiz choice and the board have a border; cards, rows and stats do not and rely on tone. Line style carries state in the small boxes: solid Rule is empty, dashed ochre is started or today, dotted is a day still ahead, a filled moss box is done, and a 1.5px vermilion border turned 4 degrees is a stamped day.

Icons are 24 by 24 line drawings with one stroke weight (1.75, round caps and joins, `currentColor`), following Lucide's shapes, inlined as SVG. They are drawn at 20px by default and 22px in bars and tabs, and are always decorative: the control that holds one carries the label.

## Components

Controls are quiet, flat and exact: a sheet-coloured shape with a hairline, a label in the gothic, and a state change you can feel but that never moves the layout.

### Buttons
- **Shape:** 6px radius, at least 44px tall (40px with a fine pointer), 8px 16px padding, Label type, optional 20px icon with an 8px gap.
- **Default:** Sheet fill, 1px Rule border, ink text. Hover: Pressed paper. Active: scales to 0.98. Disabled: 55% opacity.
- **Primary:** Vermilion fill and border, white text. Hover: the fill mixed 88% with black. One per screen.
- **Ghost:** no fill or border, Faded ink text; Ink wash on hover.
- **Danger and armed:** a destructive button is a default button with Error red text; the first tap arms it (filled Error red, Paper text, new wording) and the second tap acts.
- **Big:** 52px tall, 12px 20px, 1.0625rem; used full width for the main action at the end of a screen.
- **Icon button:** 44 by 44px, no fill, ink icon; Ink wash when pressed or hovered. A secondary one is Faded ink and may be 40px with a fine pointer.
- **Sign in with Google:** the one exception to the radius: a fully round pill, as Google's own sign-in buttons are, so it is recognised at a glance. Sheet fill, a 1px border of ink at 45%, ink text, 8px 20px 8px 14px, and Google's "G" at 20px in its own four colours (never recoloured) with a 10px gap. Hover: Pressed paper. Used for Sign in with Google, Continue with Google and Reconnect, never for anything else.
- **Focus:** a 2px ink outline, 2px off the edge, on `:focus-visible` only.

### Segmented control and tabs
- **Segmented (one of a few):** a Pressed-paper track with 3px padding and 3px gaps; options at least 44px tall, 4px radius, Faded ink at 500. The pressed option is a Sheet-coloured block with ink text at 700 and an inset 1px line of ink at 55%, so the choice does not rest on a faint fill alone. In dark the track is Sheet and the pressed option is Rule, so the chosen one is still the lighter one.
- **In-page tabs:** words 24px apart on a 1px Rule; the selected word is ink at 700 with a 2px vermilion underline exactly as wide as the word. The width of the bold label is reserved, so nothing shifts on selection.

### Chips
- **Status chip:** not a pill: an 8px square with 2px radius and a Small label in Faded ink. The square is Rule for new, ochre for learning, moss for mastered.

### Cards and containers
- **Corner style:** 6px.
- **Background:** Sheet on Paper. No border, no shadow.
- **Internal padding:** 16px for a card; 12px 14px for a stat; 16px 20px for the head of a kanji or word card.
- **Divided card:** blocks inside one card are separated by a 1px Rule across its full width (Home's next-action card).
- **Stat:** a Numeral value over a Small label in Faded ink, in a grid with 8px gaps.
- **Empty state:** a Sheet block, left aligned: a Title, a line of text, then the action.
- **First visit:** on Home, while nothing has been studied, a section “How Kakitori works”: a numbered list of four steps (trace, from memory, the quiz, review), each a bold lead-in and one plain sentence, then a Caption that everything stays on the device. It goes once anything has been studied.
- **Your note:** on a kanji’s page, a section with a three-line text field for the learner’s own story or hint, kept as they type. On a kanji card (Learn, the Info sheet once the kanji is shown) the note is a line under the head with a 2px Rule on its left and “Your note:” in bold.
- **Install card:** on Home, right after the next action (what to study comes first), only for someone who has progress to keep and a browser that can install. A card with the round mark (44px), a bold line and a Caption, then a default Install button with the download icon (the next action keeps the one vermilion button) and a ghost “Not now”, which puts it away for two weeks.
- **Update card:** floats where toasts do, above the tabs, at most 440px wide: Sheet with an inset 1px Rule, an icon column, a bold line over a Caption. While a version downloads it carries a 6px moss bar with the percentage in tabular figures beside it (a third of the bar travels along the track when the size is not known; still under reduced motion). When the version is ready the bar gives way to a primary Restart and a ghost Later. It never shows during a session.

### Rows and tiles
- **Row:** a Sheet bar at least 64px tall, 6px radius: a 52px tile, then a bold title over a Caption line (and, where it applies, a 4px progress bar), then a trailing chevron or a progress box. The whole row is the target; hover and press mix 60% Pressed paper into Sheet. Rows are 8px apart.
- **Tile:** a 52px Pressed-paper square holding one character in Mincho 600 at 1.625rem.
- **Kana tile:** a Sheet block at least 68px tall, five to a line: the kana in Mincho at 1.75rem over its romaji in Caption.
- **Progress box:** a 28px square, 1.5px border, 4px radius: empty, dashed ochre (started), or filled moss with a check (done).
- **Progress bar:** a 4px Pressed-paper track with a moss fill that grows by `scaleX` over 0.4s.
- **Row action:** where a row's trailing chevron would be, a small vermilion button (36px tall, 0.875rem at 500) when the row does something instead of leading somewhere: Install. The row is still the target.
- **Word row:** the same bar in three columns: the reading in Small over the word in Mincho 600 at 1.375rem, then up to two numbered senses over a Small line (“Common · noun · 6 meanings”), then the chevron.
- **Senses:** a numbered list. Each sense is its glosses in Body, under a Small line in Faded ink that names the part of speech (once for a run of senses that share it) and how the sense is used; under the glosses, at 0.8125rem, what the dictionary remarks and the words it points to, as links.

### Inputs and fields
- **Style:** Sheet fill, 1px Rule border, 6px radius, at least 46px tall, 10px 12px padding, Field type; placeholder in Faded ink at full opacity.
- **Focus:** the border turns ink and an inset 1px ink line makes it 2px, without changing the field's size.
- **Search:** the same field with a 20px search icon inside on the left and a 44px clear button on the right.
- **Checkbox:** a 22px box, 1.5px Faded-ink border, 4px radius; checked, it fills with ink and shows a Paper-coloured check. The whole 44px line with its label is the target.
- **Code box:** monospaced text in the same frame, wrapping anywhere, for backup codes.
- **Slider:** drawn, not the system's: a 6px track (the segment track colour with an inset Rule line) whose part up to the value is ink, and a 28px Sheet knob with a 2px ink ring that fills with ink while held (20px with a fine pointer). The whole 44px-tall strip is the control: a touch anywhere on it moves the knob there once the finger moves sideways, while a vertical drag still scrolls the page. A native range input lies under it, invisible, for the keyboard and for assistive technology; its focus ring is drawn around the knob.

### Navigation
- **Top bar:** Paper, 52px, 1px Rule below. A 44px back button when the screen has a parent, the title in Mincho (with its Japanese companion), then up to a few icon buttons. On Home on a phone the title is the round mark and the name.
- **Bottom tabs (phones):** five equal columns, 58px tall, a 22px icon over a label. Unselected is Faded ink at 500; the current tab is ink at 700 with a 28px by 2px vermilion bar on the top edge that scales in over 0.2s.
- **Side rail (from 1000px):** tabs become 44px rows (40px with a fine pointer) with icon and label side by side, in ink; hover is Ink wash; the current one has Ink wash and a 2px vermilion bar inset at the left.
- **Screen changes:** going deeper, the new screen fades in while sliding 32px from the right over 260ms (`--ease`) as the old one fades out in 140ms. Going back, the old one slides out 32px and fades in 200ms. Switching tabs is a plain cross-fade (90ms out, 160ms in). On wide windows there is no horizontal slide. With reduced motion the change is instant.

### Sheets and toasts
- **Sheet:** a real `<dialog>`. On phones it rises 28px from the bottom over 0.3s with the top corners rounded 12px; from 700px it is a centred box up to 560px wide with all corners rounded. Paper background over a dimmed page, a Title heading on the left and a 44px close button on the right, 16px between blocks. Escape, the backdrop and Back all close it.
- **Toast:** an ink bar with Paper text, 6px radius, at most 440px wide, centred above the tabs; an optional action is bold underlined text. It rises 10px over 0.28s.
- **What's new:** a sheet that opens by itself once after an update: a bulleted list in Body with Faded-ink bullets, 10px between items, and one primary “Got it”. From Settings the same sheet lists every release under a Mincho heading per version.
- **Reset progress:** under Your data in Settings, a danger button. Its sheet is titled Warning. Proceed is grey and disabled for three seconds while it counts down, then it can be pressed. Cancel, Escape, the backdrop and Back close the sheet and keep everything.

### The writing board
The signature surface. A square Sheet with a 1px Rule border and 6px radius, as large as the space allows. On it, in order from back to front: dashed vermilion centre guides at half opacity; the template character in ink at 30% opacity (hidden in recall); the stroke being asked for in vermilion at 55% opacity with a filled dot at its start and an arrowhead at its end, both outlined in Sheet; the learner's accepted strokes in solid ink. A wrong stroke turns Error red and fades out over 0.7s. Touch on the board is the pen and nothing else (`touch-action: none`).

Above it, the prompt: one line saying what to do, in Small Faded ink, then the glyph in Mincho beside its meaning (Title) and its readings, each led by a small ochre On / Kun label. Under it, one 40px line of feedback (Faded ink; moss at 700 when right; Error red when wrong). At the bottom, four equal actions (Undo, Hint, Mark correct, Info): 56px Sheet buttons with a Rule border, a 20px icon over a Small label. When the character is finished, Next replaces the two middle ones as a primary button two columns wide; Undo and Info never move.

### Quiz
A Sheet card with the question (a glyph at 4.5rem, or a meaning in Mincho) centred in it, then choices stacked 8px apart: 56px Sheet buttons with a Rule border and 1rem text (glyph choices are two to a line, 80px tall, Mincho at 2.375rem). After answering, the right choice gets a moss border, a moss-tinted fill and a check; a wrong pick gets the same in Error red with a cross and a 4px sideways nudge; the rest fade to Faded ink. The feedback line and a primary Next button sit under the choices, and Next keeps its place while hidden so nothing jumps. With a fine pointer each choice shows its number key in a small outlined box.

### The seal
済 in Mincho 600 at 1.875rem, vermilion, inside a 56px square with a 2px vermilion border and 6px radius, turned 4 degrees to the left. It appears on finished work and nowhere else. When it appears it comes down from 1.7 times its size and 14 degrees of turn in 0.34s, accelerating and stopping dead (`cubic-bezier(0.55, 0, 0.9, 0.3)`), as a seal does on paper. Its small form is the week strip on Home: a day that was completed shows 済 at 1.0625rem in a square with a 1.5px vermilion border, turned the same 4 degrees, without animation.

### Sentence tests

A fourth study tab, Sentences (Beta), on a kanji set. Starting a test opens a sheet titled “Sentence tests are in beta”; the test begins only from Start on that sheet. The sentence fills the middle of the screen in Mincho, centred, in hiragana, and wraps with the window. It is not a fixed strip. A word the learner may write is a button with a 2px ink underline and a 44px target; the state is only the underline (and Ink wash behind the word while its board is open): ochre while a word is started, moss when the whole word is right, Error red when it is not, a dashed Faded-ink line when it was skipped. Pointing at a word, or tapping it, shows its short English gloss under the sentence. A second tap, or a click where the pointer can hover, opens the writing board: an empty square, as in recall, because the template would show the answer. Strict, normal and lenient still apply, with more room than tracing, and a looping stroke such as ま, す or ほ is given more room again. Skipping a word leaves it open. A stroke that is redrawn is not announced in the score. At the end, a kanji that took more than one try can be added to a set or put in a new one. The sentence stays above the board and wraps. On a short phone held upright (740px or less), the prompt gives the board the room: the instruction is kept for screen readers only, the reading shares a line with its gloss, and the strip of characters shares one with Check word and Skip word. Each step moves the focus to what it is about: the Write button of a chosen word, the next word to write, the task when the board opens, the result of a word. The result uses the seal, the same stat row as a finished session, and one card per word with the reading, the written form, and small 72px boards of the strokes that were drawn.

## Do's and Don'ts

### Do:
- **Do** build every surface from the three paper tones: `--bg` for the page, `--sf` for what lies on it, `--sf2` for tiles and tracks.
- **Do** use `--acf` with `--on-ac` for the one primary button on a screen and `--ac` for vermilion text, lines and strokes.
- **Do** set every displayed kana or kanji, every heading and every result number in Shippori Mincho 600 (`--fk`), and every control and note in Zen Kaku Gothic New (`--f`).
- **Do** mark all Japanese text with `lang="ja"`.
- **Do** use `--r` (6px) for every container and control, and 4px only for a shape inside a control.
- **Do** keep every touch target at least 44 by 44px (40px only under `(hover: hover) and (pointer: fine)`) and every text field at `max(16px, 1rem)` or larger.
- **Do** give each screen its own scroller and add the safe-area tokens to anything that touches a screen edge.
- **Do** use `--ease` (`cubic-bezier(0.16, 1, 0.3, 1)`) for things that arrive, keep state transitions between 0.15s and 0.4s, animate only `transform` and `opacity`, and let `prefers-reduced-motion` remove all of it.
- **Do** define a dark value for any colour you use, and check contrast against WCAG 2.2 AA in both themes.
- **Do** check new screens at 320px wide with the text size at its largest step (`--fs: 1.4`).
- **Do** use moss, ochre and Error red only to report state: done or correct, in progress, wrong or destructive.

### Don't:
- **Don't** add a cast shadow, a blur or a gradient to anything. `box-shadow` is allowed only as an inset 1px or 2px line.
- **Don't** introduce a second accent colour, or use vermilion as decoration, as a card background, or for a form control's checked state.
- **Don't** put white text on `--ac` or draw a line in `--acf`; in dark they are different colours.
- **Don't** add ornament. The 済 seal and its small form on the week strip are the only ornament, and the stamp is the only authored animation; rotation belongs to them alone.
- **Don't** use the seal for anything but finished work.
- **Don't** set interface text in Mincho, or a studied character in the gothic, and don't use a Mincho weight other than 600 (it is the only one shipped).
- **Don't** let the document scroll, zoom or bounce, and don't position anything against the page instead of its screen.
- **Don't** make a text field smaller than 16px or a touch target smaller than 44px.
- **Don't** set Latin text in uppercase or track it out; the only tracked text is the small Japanese companion beside a title.
- **Don't** hard-code a hex in a component. Use the tokens, and make tints with `color-mix` from them.
- **Don't** change a control's size on selection, focus or hover: weight changes reserve their width, and focus thickens inward.
- **Don't** use icons of another weight or style: 24px grid, 1.75 stroke, round caps, `currentColor`, with the label on the control.
