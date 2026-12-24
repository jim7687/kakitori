// What changed in each release, in the words of someone using the app. After an update the newest entry is
// shown once; Settings keeps the whole list.
//
// For a new release: put its entry at the top, with the version from package.json.

import { deviceFact, setDeviceFact } from '../core/device';
import { h } from '../core/dom';
import { button } from '../ui/kit';
import { openSheet } from '../ui/sheet';

export interface Release {
  version: string;
  /** What is new, most noticeable first. Plain sentences, no jargon. */
  items: string[];
}

export const RELEASES: Release[] = [
  {
    version: '2.5.4',
    items: [
      'Backups bring back your daily goal. Before, it was saved in them but not restored.',
      'The backup code now includes your notes on kanji, and so does the QR code when they fit.',
      'Past sentence tests are too large for a code. Where that matters, Kakitori now says so and points to the backup file, which has them.',
    ],
  },
  {
    version: '2.5.3',
    items: [
      'After a good amount of practice without a copy, Home suggests saving a backup file. “Not now” puts it away for two weeks, and it stays away while you sync with Google Drive.',
      'Backup and transfer shows when you last saved a backup file.',
    ],
  },
  {
    version: '2.5.2',
    items: [
      'Kakitori takes about 13 MB less space on your device. The dictionary is the same and still works offline.',
    ],
  },
  {
    version: '2.5.1',
    items: [
      'In sentence tests, a phrase like 電話を切った is now separate words, so you never write a particle as part of a word.',
      'A word’s meaning says when it is not in its dictionary form: 眠くない is “sleepy · not”, 忙しかった is “busy · past”.',
      'A word is asked once per test, so you no longer write 彼 or 私 in every sentence.',
      'The result shows each sentence as it is normally written, with its kanji, above the English.',
    ],
  },
  {
    version: '2.5.0',
    items: [
      'Sentence tests show what each word means, not the whole sentence again, and the English of the sentence sits under it.',
      'Sentences keep their punctuation, and words like ページ stay in katakana.',
      'You write only the word: a particle such as の in 私の is no longer part of it, and words usually written in kana, such as その, are not asked in kanji.',
      'Each sentence test is a new one: there are more sentences to pick from, and the kanji due for review or missed before come first.',
    ],
  },
  {
    version: '2.4.0',
    items: [
      'Write your own note on a kanji, a story or a hint that helps you remember it, on its page. It shows again when you learn and write that kanji.',
      'Choose your daily goal in Settings: 10, 20, 30 or 50 a day.',
      'When nothing is due, Home tells you when your next review comes.',
      'The quiz now also asks how words are read, not only single kanji.',
      'A word in the dictionary has a button to write its kanji.',
      'After the last group of a level, Kakitori carries on to the next level, and from hiragana to katakana.',
      'Sentence tests give the writing board more room on small phones and work better with a screen reader.',
      'Smaller fixes: steadier Settings, Home shows what to do next first, buttons in pop-ups line up, and Reveal shows the stroke order even with Reduce Motion on.',
    ],
  },
  {
    version: '2.3.0',
    items: [
      'After tracing a set, Kakitori now suggests writing it from memory, then the quiz, then the next group.',
      'New on the Kana screen: a mixed review of the rows you have written, with the ones you missed first.',
      'A stroke that does not match now tells you what was off: too short, too long, or where to start or end.',
      'Starting something new asks before it throws away a session you are in the middle of.',
      'Reviews are more honest: only writing from memory moves a kanji’s next review, and “Accept my stroke” (was Mark correct) only works after a stroke was rejected.',
      'Sentence tests now count: wrong kanji come back in Review, and a finished test counts for today and your streak.',
    ],
  },
  {
    version: '2.2.1',
    items: [
      'Sync is steadier: it no longer reloads the screen while you are typing, and a new device keeps the settings you already have.',
      'Practice done on two devices now adds up correctly, including your streak and the kanji added to a set.',
      'The note about syncing on Home only appears when this device has not synced for a while.',
    ],
  },
  {
    version: '2.2.0',
    items: [
      'Sync across devices, if you want it. In Settings, sign in with Google and your sets and progress stay the same on your phone, tablet and computer.',
      'Your data goes to a hidden folder in your own Google Drive that only Kakitori can open. Kakitori has no server and never sees it.',
      'Without signing in, nothing changes: everything stays on this device and works offline, as before.',
    ],
  },
  {
    version: '2.1.2',
    items: [
      'Sentence tests use real sentences, including for kanji above N5. A word is no longer shown on its own.',
      'The sentences are example sentences. Point at a word, or tap it, and the English sentence is there to help you remember.',
      'A kanji that has no example sentence yet is left out, instead of being turned into a one-word line.',
    ],
  },
  {
    version: '2.1.1',
    items: [
      'Sentence tests. On a kanji set, open Sentences. A sentence is shown in hiragana. Point at a word, or tap it, to see what it means, then write the whole word, including the hiragana that stay hiragana.',
      'The sentences use kanji from the set you picked. Words from levels you have already studied can appear in the same sentence.',
      'Skip a word and come back to it. It stays open until you write it or end the test.',
      'A stroke you redraw is not marked wrong. At the end, kanji that took more than one try can be added to a set you have, or to a new one.',
      'In a sentence test, looped kana such as ま, す and ほ are easier to write.',
    ],
  },
  {
    version: '2.1.0',
    items: [
      'The whole dictionary: more than 200,000 words instead of 33,000, each with all of its meanings. It works offline like everything else.',
      'The dictionary opens with the kanji you are studying (due for review, missed, or next in your set) and with words written with them.',
      'Updates show how far their download is, and afterwards what changed.',
      'An Install button that installs the app where the browser allows it.',
      'Sliders can be held anywhere along their length, not only on the knob.',
      'The tabs at the bottom no longer add steps to Back.',
      'The status bar follows the theme you choose in the app.',
      'Double taps no longer zoom the page.',
      'Sharp app icons.',
    ],
  },
  {
    version: '2.0.0',
    items: [
      'Rebuilt to behave like an app on a phone: tabs at the bottom, real Back navigation, writing on the whole screen.',
      'Works offline from the first visit, fonts and dictionary included.',
      'Starts several times faster and downloads far less.',
    ],
  },
];

/** -1, 0 or 1 as `a` is older than, the same as, or newer than `b` ("2.10.0" is newer than "2.9.3"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

export function showWhatsNew(releases: Release[] = RELEASES.slice(0, 1)): void {
  const [newest] = releases;
  if (!newest) return;
  const sheet = openSheet({
    title: releases.length > 1 ? 'What’s new' : `What’s new in ${newest.version.replace(/\.0$/, '')}`,
    // It may open by itself after an update: no history entry then (see ui/sheet.ts).
    history: false,
    content: [
      releases.map((release) => [
        releases.length > 1 ? h('h3', { class: 'news-version' }, `Version ${release.version}`) : null,
        h(
          'ul',
          { class: 'news' },
          release.items.map((item) => h('li', {}, item)),
        ),
      ]),
      h(
        'div',
        { class: 'btns btns-stack' },
        button('Got it', { variant: 'primary', block: true, onclick: () => sheet.close() }),
      ),
    ],
  });
}

/**
 * Call once the app is on screen. After an update, shows what is new since the version that ran here last.
 * @param returning this device had progress before this start (someone new has nothing to compare with)
 */
export function announceRelease(returning: boolean): void {
  const last = deviceFact('version');
  if (last === __APP_VERSION__) return;
  setDeviceFact('version', __APP_VERSION__);
  // Releases before 2.1 did not record which version ran, so progress on the device stands in for it.
  if (typeof last !== 'string' && !returning) return;
  const since = RELEASES.filter(
    (release) =>
      compareVersions(release.version, __APP_VERSION__) <= 0 &&
      (typeof last !== 'string'
        ? release.version === RELEASES[0]?.version
        : compareVersions(release.version, last) > 0),
  );
  if (!since.length) return;
  // Not on top of a writing session that a reload has just put back.
  window.setTimeout(() => {
    if (document.documentElement.dataset.mode !== 'focus' && !document.querySelector('dialog[open]'))
      showWhatsNew(since);
  }, 600);
}
