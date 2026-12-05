// Writes public/THIRD-PARTY-LICENSES.txt: the notices and licence texts of everything that ships inside
// Kakitori and was made by someone else. The About screen links to it. Run by `npm run build`, so the file
// always matches the versions that were built.
//
//   node tools/build-licenses.mjs
//
// Texts of packages come from node_modules. Texts of things that are not packages (fonts, icons) are kept in
// tools/licenses.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './root.mjs';

const read = (path) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n').trim();
const version = (name) => JSON.parse(read(`node_modules/${name}/package.json`)).version;

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.`;

const RULE = '='.repeat(78);
const section = (title, ...parts) => [RULE, title, RULE, '', ...parts].join('\n');

const workbox = ['workbox-core', 'workbox-expiration', 'workbox-precaching', 'workbox-routing', 'workbox-strategies'];
const workboxLicence = read('node_modules/workbox-core/LICENSE');
for (const name of workbox) {
  if (read(`node_modules/${name}/LICENSE`) !== workboxLicence) throw new Error(`${name}: its licence text differs`);
}

const text = [
  `Kakitori: third-party licences and attributions

Kakitori itself is released under the MIT License (see LICENSE in the source repository,
https://github.com/jim7687/kakitori). It contains the data, fonts and software listed below,
each under its own licence.`,

  section(
    'DATA',
    `The files Kakitori loads (kanji, stroke paths, dictionary) were made from the sources below by
selecting, converting and re-packing them. They stay under the licences of their sources.

KanjiVG: stroke paths and stroke order
  Copyright (C) Ulrich Apel
  https://kanjivg.tagaini.net/
  Creative Commons Attribution-ShareAlike 3.0 Unported
  https://creativecommons.org/licenses/by-sa/3.0/

KANJIDIC2: kanji readings and meanings
  Copyright (C) Electronic Dictionary Research and Development Group
  https://www.edrdg.org/wiki/index.php/KANJIDIC_Project
  Creative Commons Attribution-ShareAlike 4.0 International
  https://creativecommons.org/licenses/by-sa/4.0/
  This app uses the KANJIDIC2 dictionary file, which is the property of the Electronic Dictionary
  Research and Development Group, in conformance with the Group's licence
  (https://www.edrdg.org/edrdg/licence.html).

JMdict: the dictionary and the example words
  Copyright (C) Electronic Dictionary Research and Development Group
  https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project
  Creative Commons Attribution-ShareAlike 4.0 International
  https://creativecommons.org/licenses/by-sa/4.0/
  This app uses the JMdict dictionary file, which is the property of the Electronic Dictionary
  Research and Development Group, in conformance with the Group's licence
  (https://www.edrdg.org/edrdg/licence.html).
  Taken from jmdict-simplified, https://github.com/scriptin/jmdict-simplified

Example sentences
  Tatoeba Project, https://tatoeba.org/
  Creative Commons Attribution 2.0 France (CC BY 2.0 FR)
  https://creativecommons.org/licenses/by/2.0/fr/
  The sentences shipped here are the edited list distributed by the Electronic Dictionary
  Research and Development Group as examples.utf, indexed to JMdict.
  https://www.edrdg.org/wiki/index.php/Tanaka_Corpus

JLPT level groupings
  Jonathan Waller's JLPT lists, http://www.tanos.co.uk/jlpt/
  Creative Commons Attribution (CC BY)
  Taken from kanji-data, https://github.com/davidluzgouveia/kanji-data

Word frequencies, used to rank readings and example words
  wordfreq by Robyn Speer, https://github.com/rspeer/wordfreq`,
  ),

  section(
    'FONTS',
    `Kakitori serves subsets of the two typefaces below (only the characters it needs; nothing else
about the fonts was changed).`,
    '',
    `Shippori Mincho\n${'-'.repeat(15)}\n\n${read('tools/licenses/OFL-ShipporiMincho.txt')}`,
    '',
    `Zen Kaku Gothic New\n${'-'.repeat(19)}\n\n${read('tools/licenses/OFL-ZenKakuGothicNew.txt')}`,
  ),

  section(
    `jsQR ${version('jsqr')}: reading QR codes`,
    'https://github.com/cozmo/jsQR',
    '',
    read('node_modules/jsqr/LICENSE'),
  ),

  section(
    `qrcode-generator ${version('qrcode-generator')}: making QR codes`,
    `https://github.com/kazuhikoarase/qrcode-generator

QR Code Generator for JavaScript
Copyright (c) 2009 Kazuhiko Arase
URL: http://www.d-project.com/

Licensed under the MIT license: http://www.opensource.org/licenses/mit-license.php

The word 'QR Code' is registered trademark of DENSO WAVE INCORPORATED
http://www.denso-wave.com/qrcode/faqpatent-e.html`,
    '',
    MIT,
  ),

  section(
    `Workbox ${version('workbox-core')}: the offline cache`,
    `https://github.com/GoogleChrome/workbox (${workbox.join(', ')})`,
    '',
    workboxLicence,
  ),

  section(
    `idb ${version('idb')}: used by Workbox`,
    'https://github.com/jakearchibald/idb',
    '',
    read('node_modules/idb/LICENSE'),
  ),

  section(
    'Lucide: the icons',
    'https://lucide.dev/ (the shapes of the icons in src/core/icons.ts follow Lucide)',
    '',
    read('tools/licenses/lucide.txt'),
  ),
].join('\n\n\n');

writeFileSync(join(ROOT, 'public/THIRD-PARTY-LICENSES.txt'), `${text}\n`);
console.log(`public/THIRD-PARTY-LICENSES.txt: ${(text.length / 1024).toFixed(1)} KB`);
