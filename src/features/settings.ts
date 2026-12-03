// Settings, and the page about the app and the data it is built on.
import {
  applyUpdate,
  checkForUpdate,
  installState,
  type OfflineState,
  offlineState,
  onPwaChange,
  promptInstall,
  retryOffline,
  updateReady,
} from '../app/pwa';
import type { Screen, ScreenContext } from '../app/screen';
import { supportNote } from '../app/shell';
import { applyTheme } from '../app/theme';
import { toast } from '../app/toast';
import { type Child, fill, h, ja } from '../core/dom';
import { type IconName, icon } from '../core/icons';
import { canVibrate, isIOS, isStandalone } from '../core/platform';
import { recovered, recoveredData, S, save } from '../core/store';
import { button, checkbox, externalLink, note, row, rows, section, segmented, status, storageWarning } from '../ui/kit';
import { openSheet } from '../ui/sheet';
import { copyBackupCode, downloadText } from './backup';
import { writingSettings } from './writing-settings';

const TEXT_SIZES = ['Small', 'Default', 'Large', 'Larger', 'Largest'];

/** A row that states something and leads nowhere. */
function infoRow(name: IconName, title: Child, sub: Child, end?: Child): HTMLElement {
  return h(
    'div',
    { class: 'row row-static' },
    h('span', { class: 'row-icon' }, icon(name, 22)),
    h('span', { class: 'row-main' }, h('b', {}, title), h('small', {}, sub)),
    end,
  );
}

function textSize(): HTMLElement {
  const current = (): number => S.cfg.fs ?? 0;
  const label = h('b', {}, TEXT_SIZES[current() + 1]);
  // min, max and step come before value: a range input rounds its value to the step it has at that moment.
  const range = h('input', {
    type: 'range',
    class: 'range',
    min: -1,
    max: 3,
    step: 1,
    value: String(current()),
    'aria-label': 'Text size',
    oninput: () => {
      S.cfg.fs = Number(range.value);
      save();
      applyTheme();
      label.textContent = TEXT_SIZES[current() + 1] ?? '';
      range.setAttribute('aria-valuetext', label.textContent);
    },
  });
  range.setAttribute('aria-valuetext', TEXT_SIZES[current() + 1] ?? '');
  return h(
    'div',
    { class: 'field' },
    h('span', { class: 'field-head' }, 'Text size', label),
    h(
      'div',
      { class: 'sizer' },
      h('span', { class: 'sizer-small', 'aria-hidden': 'true' }, 'A'),
      range,
      h('span', { class: 'sizer-large', 'aria-hidden': 'true' }, 'A'),
    ),
  );
}

/** How to install on an iPhone or iPad, where the installed app starts without the data kept in Safari. */
export function iosInstallSheet(): void {
  const message = status();
  openSheet({
    title: 'Add to Home Screen',
    content: [
      h(
        'ol',
        { class: 'howto' },
        h(
          'li',
          {},
          h('b', {}, 'Copy your backup code.'),
          ' On iPhone and iPad the installed app keeps its own data and starts empty.',
          h(
            'div',
            { class: 'btns' },
            button('Copy backup code', {
              icon: 'copy',
              onclick: async () => {
                message.textContent = (await copyBackupCode())
                  ? 'Code copied.'
                  : 'The code could not be copied here. Use Backup and transfer in Settings.';
              },
            }),
          ),
          message,
        ),
        h(
          'li',
          {},
          h('b', {}, 'Tap Share, then “Add to Home Screen”.'),
          ' The Share button is in the browser’s toolbar.',
        ),
        h(
          'li',
          {},
          h('b', {}, 'Open Kakitori from the Home Screen.'),
          ' Go to Settings, Backup and transfer, Paste a code, and paste.',
        ),
      ),
    ],
  });
}

const OFFLINE: Record<OfflineState, { title: string; sub: string }> = {
  ready: { title: 'Works offline', sub: 'Everything Kakitori needs is saved on this device.' },
  pending: { title: 'Saving for offline use…', sub: 'Keep Kakitori open for a moment while it downloads.' },
  failed: { title: 'Not saved for offline use yet', sub: 'The download did not finish. Tap to try again.' },
  unsupported: {
    title: 'Offline use is not available',
    sub: 'This browser does not allow it here, for example in a private window.',
  },
};

function appSection(): { el: HTMLElement; stop: () => void } {
  const list = h('div', { class: 'stackv' });
  const message = status();
  const check = async (): Promise<void> => {
    message.textContent = 'Checking…';
    const result = await checkForUpdate();
    message.textContent =
      result === 'found'
        ? 'A new version is on its way. You will be asked to reload when it is ready.'
        : result === 'current'
          ? 'You have the latest version.'
          : result === 'offline'
            ? 'You are offline. Try again when you are connected.'
            : 'Updates arrive when you reload the page.';
  };
  const paint = (): void => {
    const offline = offlineState();
    const install = installState();
    fill(
      list,
      rows(
        offline === 'failed'
          ? row({
              onclick: () => void retryOffline(),
              lead: h('span', { class: 'row-icon' }, icon('download', 22)),
              title: OFFLINE.failed.title,
              sub: OFFLINE.failed.sub,
              end: null,
            })
          : infoRow(offline === 'ready' ? 'offline' : 'download', OFFLINE[offline].title, OFFLINE[offline].sub),
        install === 'prompt'
          ? row({
              onclick: async () => {
                if (await promptInstall()) toast('Kakitori is installed.');
              },
              lead: h('span', { class: 'row-icon' }, icon('plus', 22)),
              title: 'Install Kakitori',
              sub: 'Open it from your home screen like any other app.',
            })
          : install === 'ios'
            ? row({
                onclick: iosInstallSheet,
                lead: h('span', { class: 'row-icon' }, icon('plus', 22)),
                title: 'Add to Home Screen',
                sub: 'Open Kakitori like any other app, full screen.',
              })
            : install === 'manual'
              ? infoRow(
                  'plus',
                  'Install Kakitori',
                  'Use your browser’s “Install” or “Add to Home Screen” command, where it has one.',
                )
              : null,
        updateReady()
          ? row({
              onclick: applyUpdate,
              lead: h('span', { class: 'row-icon' }, icon('refresh', 22)),
              title: 'Reload to update',
              sub: 'A new version of Kakitori is ready.',
            })
          : offline === 'unsupported'
            ? null
            : row({
                onclick: check,
                lead: h('span', { class: 'row-icon' }, icon('refresh', 22)),
                title: 'Check for updates',
                sub: `Kakitori ${__APP_VERSION__}`,
                end: null,
              }),
        row({
          path: '/settings/about',
          lead: h('span', { class: 'row-icon' }, icon('info', 22)),
          title: 'About and credits',
          sub: 'The open data and software Kakitori is built on.',
        }),
      ),
      message,
    );
  };
  paint();
  return { el: section('App', list), stop: onPwaChange(paint) };
}

/** Shown when the stored progress could not be read at start-up and was set aside. */
function recoveredNotice(): HTMLElement | null {
  if (!recovered) return null;
  return h(
    'div',
    { class: 'note warn', role: 'alert' },
    icon('alert', 18),
    h(
      'div',
      { class: 'stackv' },
      h(
        'span',
        {},
        'The progress saved on this device could not be read, so Kakitori started empty. The unreadable data was kept; you can save it to a file.',
      ),
      h(
        'div',
        { class: 'btns' },
        button('Save the unreadable data', {
          icon: 'download',
          onclick: () => {
            const data = recoveredData();
            if (data) downloadText(data, 'kakitori-unreadable-data.txt', 'text/plain');
          },
        }),
      ),
    ),
  );
}

export function settingsScreen(): Screen {
  const app = appSection();
  const browserTab = isIOS() && !isStandalone();
  return {
    el: h(
      'div',
      {},
      storageWarning() ?? '',
      recoveredNotice() ?? '',
      section(
        'Appearance',
        segmented(
          'Theme',
          [
            ['auto', 'Auto'],
            ['light', 'Light'],
            ['dark', 'Dark'],
          ] as const,
          S.cfg.theme,
          (theme) => {
            S.cfg.theme = theme;
            save();
            applyTheme();
          },
        ),
        textSize(),
      ),
      section(
        'Writing',
        writingSettings(false),
        canVibrate()
          ? h(
              'div',
              { class: 'checks' },
              checkbox('Vibrate on a wrong stroke', S.cfg.haptics !== false, (checked) => {
                S.cfg.haptics = checked;
                save();
              }),
            )
          : null,
      ),
      section(
        'Your data',
        rows(
          row({
            path: '/settings/backup',
            lead: h('span', { class: 'row-icon' }, icon('share', 22)),
            title: 'Backup and transfer',
            sub: 'Move your sets and progress with a QR code, a text code or a file.',
          }),
        ),
        note(
          'Your sets and progress are stored in this browser only.',
          browserTab
            ? ' Safari can clear the data of a website that has not been opened for seven days. Add Kakitori to the Home Screen, or keep a backup.'
            : '',
        ),
      ),
      app.el,
      h('footer', { class: 'foot foot-phone' }, supportNote()),
    ),
    title: 'Settings',
    jp: '設定',
    tab: 'settings',
    dispose: app.stop,
  };
}

const CREDITS: [name: string, url: string, what: string, via?: [name: string, url: string]][] = [
  ['KanjiVG', 'https://kanjivg.tagaini.net/', 'stroke paths and stroke order (CC BY-SA 3.0)'],
  [
    'KANJIDIC',
    'https://www.edrdg.org/wiki/index.php/KANJIDIC_Project',
    'kanji readings and meanings (CC BY-SA 4.0)',
    ['kanji-data', 'https://github.com/davidluzgouveia/kanji-data'],
  ],
  [
    'JMdict',
    'https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project',
    'the dictionary and the example words (CC BY-SA 4.0)',
    ['jmdict-simplified', 'https://github.com/scriptin/jmdict-simplified'],
  ],
  [
    'Jonathan Waller’s JLPT lists',
    'http://www.tanos.co.uk/jlpt/',
    'JLPT level groupings (CC BY)',
    ['kanji-data', 'https://github.com/davidluzgouveia/kanji-data'],
  ],
  ['wordfreq', 'https://github.com/rspeer/wordfreq', 'word frequencies used to rank readings and example words'],
  ['jsQR', 'https://github.com/cozmo/jsQR', 'reading QR codes (Apache-2.0)'],
  ['qrcode-generator', 'https://github.com/kazuhikoarase/qrcode-generator', 'making QR codes (MIT)'],
  [
    'Shippori Mincho',
    'https://fonts.google.com/specimen/Shippori+Mincho',
    'the typeface for kanji and headings (OFL 1.1)',
  ],
  ['Zen Kaku Gothic New', 'https://fonts.google.com/specimen/Zen+Kaku+Gothic+New', 'the typeface for text (OFL 1.1)'],
  ['Lucide', 'https://lucide.dev/', 'the icons (ISC)'],
];

export function aboutScreen(): Screen {
  return {
    el: h(
      'div',
      { class: 'stackv' },
      h(
        'header',
        { class: 'about-head' },
        h('h2', { class: 'lead' }, 'Kakitori ', ja('書き取り', 'span', { class: 'jp' })),
        // The build id is "<version>+<commit>"; the version is already in front of it.
        note(`Version ${__APP_VERSION__} · build ${__BUILD_ID__.split('+')[1] ?? __BUILD_ID__}`),
      ),
      h(
        'p',
        {},
        'A free trainer for writing kana and kanji by hand, with every stroke checked as you write. No ads, no account; your progress stays on this device.',
      ),
      h(
        'div',
        { class: 'btns' },
        h(
          'a',
          { class: 'btn', href: 'https://github.com/jim7687/kakitori', target: '_blank', rel: 'noopener' },
          'Source code',
          icon('external', 16),
        ),
        h(
          'a',
          { class: 'btn', href: 'https://ko-fi.com/jim7687', target: '_blank', rel: 'noopener' },
          'Support Kakitori',
          icon('external', 16),
        ),
      ),
      section(
        'Credits',
        note(
          'Kakitori is built on these open datasets and libraries. The datasets are mostly under Creative Commons Attribution-ShareAlike licences; see each project for the full terms.',
        ),
        h(
          'ul',
          { class: 'credits' },
          CREDITS.map(([name, url, what, via]) =>
            h('li', {}, externalLink(name, url), `: ${what}`, via ? [', via ', externalLink(via[0], via[1])] : null),
          ),
        ),
      ),
      rows(
        row({
          path: '/settings/licences',
          lead: h('span', { class: 'row-icon' }, icon('book', 22)),
          title: 'Third-party licences',
          sub: 'The full licence texts of the data, the fonts and the software.',
        }),
      ),
    ),
    title: 'About',
    tab: 'settings',
    up: '/settings',
  };
}

/** The licence texts as they ship with the app (public/THIRD-PARTY-LICENSES.txt), shown in place. */
export function licencesScreen(ctx: ScreenContext): Screen {
  const text = h('pre', { class: 'legal', tabindex: 0 });
  const message = status('Loading…');
  let gone = false;
  fetch('./THIRD-PARTY-LICENSES.txt')
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    })
    .then(
      (body) => {
        if (gone) return;
        text.textContent = body;
        message.remove();
        ctx.restoreScroll();
      },
      () => {
        message.textContent = 'The licence texts could not be loaded. Check your connection and open this page again.';
      },
    );
  return {
    el: h('div', { class: 'stackv' }, message, text),
    title: 'Licences',
    tab: 'settings',
    up: '/settings/about',
    dispose: () => {
      gone = true;
    },
  };
}
