// Every address in the app. The first pattern that matches wins.
import { backupScreen, importScreen, pasteScreen, qrScreen, scanScreen } from '../features/backup';
import { dictScreen, kanjiPageScreen, wordScreen } from '../features/dict';
import { homeScreen } from '../features/home';
import { kanaScreen, kanaSetScreen } from '../features/kana';
import { kanjiScreen, levelScreen } from '../features/kanji';
import { learnDoneScreen, learnScreen } from '../features/learn';
import { doneScreen } from '../features/practice/done';
import { practiceScreen } from '../features/practice/index';
import { sentenceDoneScreen } from '../features/sentences/done';
import { sentencePlayScreen } from '../features/sentences/play';
import { editScreen, setScreen } from '../features/set';
import { aboutScreen, licencesScreen, settingsScreen, thanksScreen } from '../features/settings';
import type { Route } from './screen';

export const ROUTES: Route[] = [
  { pattern: /^\/$/, screen: homeScreen },
  { pattern: /^\/kana$/, screen: kanaScreen },
  { pattern: /^\/kana\/([^/]+)(?:\/(quiz))?$/, screen: kanaSetScreen },
  { pattern: /^\/kanji$/, screen: kanjiScreen },
  { pattern: /^\/kanji\/level\/([^/]+)$/, screen: levelScreen },
  { pattern: /^\/set\/([^/]+)\/edit$/, screen: editScreen },
  { pattern: /^\/set\/([^/]+)(?:\/(learn|write|quiz|sentences))?$/, screen: setScreen },
  { pattern: /^\/learn\/([^/]+)\/done$/, screen: learnDoneScreen },
  { pattern: /^\/learn\/([^/]+)\/(\d+)$/, screen: learnScreen },
  { pattern: /^\/practice$/, screen: practiceScreen },
  { pattern: /^\/done$/, screen: doneScreen },
  { pattern: /^\/sentence\/done\/([^/]+)$/, screen: sentenceDoneScreen },
  { pattern: /^\/sentence$/, screen: sentencePlayScreen },
  { pattern: /^\/dict$/, screen: dictScreen },
  { pattern: /^\/word\/(\d+)$/, screen: wordScreen },
  { pattern: /^\/k\/([^/]+)$/, screen: kanjiPageScreen },
  { pattern: /^\/settings$/, screen: settingsScreen },
  { pattern: /^\/thanks$/, screen: thanksScreen },
  { pattern: /^\/settings\/about$/, screen: aboutScreen },
  { pattern: /^\/settings\/licences$/, screen: licencesScreen },
  { pattern: /^\/settings\/backup$/, screen: backupScreen },
  { pattern: /^\/settings\/backup\/qr$/, screen: qrScreen },
  { pattern: /^\/settings\/backup\/scan$/, screen: scanScreen },
  { pattern: /^\/settings\/backup\/paste$/, screen: pasteScreen },
  { pattern: /^\/settings\/backup\/import$/, screen: importScreen },
];
