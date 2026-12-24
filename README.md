# Kakitori 書き取り

A trainer for writing Japanese kana and kanji by hand. Every stroke is checked as you write it, for shape,
order and direction.

**Open it:** https://jim7687.github.io/kakitori/

Free, no ads, no account. It installs to the home screen, works with no connection, and keeps your progress on
your device.

## What it does

- **Learn, write, quiz.** Meet a character with its readings and stroke order, trace it over a template, write
  it from memory, then check meaning and reading in a quiz. What you miss comes back at the end of the session.
- **Review.** Kanji you have written come back on a spaced schedule, always from memory.
- **JLPT N5 to N1, hiragana and katakana**, or sets of your own made by pasting or picking kanji.
- **Sentence tests (beta).** Write the kanji of words inside real sentences, with the hiragana ending.
- **Dictionary.** All of JMdict (over 200,000 words) and 6,413 kanji, searchable offline by kana, rōmaji, kanji
  or English.
- **Your progress, your device.** Move it with a backup file, a text code or a QR code. Optionally, sign in
  with Google to keep it the same on all your devices; it is stored in a hidden folder of your own Google
  Drive, and there is no server ([how sync works](docs/google-drive-sync.md)).

Works on phones, tablets (with a stylus too) and desktop browsers, in light and dark.

## Documentation

- [User guide](docs/user-guide.md): how to use the app, step by step.
- [Feature specification](docs/feature-spec.md): what each feature does, its rules and its known limits.
- [Technical documentation](docs/technical.md): how the app is built, its data and its formats.
- [Google Drive sync](docs/google-drive-sync.md): how sync works and how to set it up.

## Development

```sh
npm install
npm run dev      # http://localhost:5173
npm run check    # types, lint and unit tests
npm run build    # production build in dist/
npm run e2e      # end-to-end tests (first time: npx playwright install chromium webkit)
```

Node 22 or later. See [CONTRIBUTING.md](CONTRIBUTING.md) for how the code is organised, what must stay
compatible, and how releases are published. Release notes are in [CHANGELOG.md](CHANGELOG.md).

## Credits

- Stroke data: [KanjiVG](https://kanjivg.tagaini.net/) by Ulrich Apel, CC BY-SA 3.0
- Kanji meanings and readings: [KANJIDIC2](https://www.edrdg.org/wiki/index.php/KANJIDIC_Project), © Electronic
  Dictionary Research and Development Group (EDRDG), CC BY-SA 4.0
- Dictionary: [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project), © EDRDG,
  CC BY-SA 4.0. Example words on the kanji cards via
  [jmdict-simplified](https://github.com/scriptin/jmdict-simplified)
- Example sentences: the [Tatoeba](https://tatoeba.org/) corpus as distributed by the EDRDG (`examples.utf`),
  CC BY 2.0 FR
- Kanji metadata: [davidluzgouveia/kanji-data](https://github.com/davidluzgouveia/kanji-data); JLPT groupings
  from [Jonathan Waller’s JLPT lists](https://www.tanos.co.uk/jlpt/) (CC BY)
- Word frequencies: [wordfreq](https://github.com/rspeer/wordfreq)
- Typefaces: [Shippori Mincho](https://fonts.google.com/specimen/Shippori+Mincho) and
  [Zen Kaku Gothic New](https://fonts.google.com/specimen/Zen+Kaku+Gothic+New), SIL Open Font License 1.1
- QR codes: [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0) and
  [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)
- Offline cache: [Workbox](https://github.com/GoogleChrome/workbox) (MIT). Icons follow
  [Lucide](https://lucide.dev/) (ISC)

The full licence texts ship with the app (Settings → About and credits → Third-party licences).

## License

Kakitori’s own code is under the [MIT License](LICENSE).
