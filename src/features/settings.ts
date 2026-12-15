// Settings, and the page about the app and the data it is built on.
import {
  applyUpdate,
  checkForUpdate,
  downloadProgress,
  installState,
  type OfflineState,
  offlineState,
  onPwaChange,
  retryOffline,
  updatePhase,
} from '../app/pwa';
import type { Screen, ScreenContext } from '../app/screen';
import { supportNote } from '../app/shell';
import { isSupporter, KOFI, setSupporter } from '../app/support';
import { syncAccount } from '../app/sync';
import { applyTheme } from '../app/theme';
import { RELEASES, showWhatsNew } from '../app/whats-new';
import { type Child, fill, h, ja } from '../core/dom';
import { type IconName, icon } from '../core/icons';
import { canVibrate, isIOS, isStandalone } from '../core/platform';
import { clearStoredData, recovered, recoveredData, S, save } from '../core/store';
import dictInfo from '../data/dict-info.json';
import { dailyGoal, GOALS } from '../domain/streak';
import {
  button,
  checkbox,
  externalLink,
  linkButton,
  note,
  row,
  rows,
  seal,
  section,
  segmented,
  slider,
  status,
  storageWarning,
} from '../ui/kit';
import { openSheet } from '../ui/sheet';
import { downloadText } from './backup';
import { install } from './install';
import { syncSection } from './sync-settings';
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
  const name = (step: number): string => TEXT_SIZES[step + 1] ?? '';
  const label = h('b', {}, name(S.cfg.fs ?? 0));
  const control = slider({
    label: 'Text size',
    min: -1,
    max: 3,
    step: 1,
    value: S.cfg.fs ?? 0,
    text: name,
    oninput: (step) => {
      S.cfg.fs = step;
      save();
      applyTheme();
      label.textContent = name(step);
    },
  });
  return h(
    'div',
    { class: 'field' },
    h('span', { class: 'field-head' }, 'Text size', label),
    h(
      'div',
      { class: 'sizer' },
      h('span', { class: 'sizer-small', 'aria-hidden': 'true' }, 'A'),
      control.el,
      h('span', { class: 'sizer-large', 'aria-hidden': 'true' }, 'A'),
    ),
  );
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
        ? 'A new version is downloading. You will be asked to restart when it is ready.'
        : result === 'current'
          ? 'You have the latest version.'
          : result === 'offline'
            ? 'You are offline. Try again when you are connected.'
            : 'Updates arrive when you reload the page.';
  };
  const lead = (name: IconName): HTMLElement => h('span', { class: 'row-icon' }, icon(name, 22));
  // The rows are rebuilt only when what they say changes; download progress alone updates its text in place,
  // so that a tap or the focus is not lost to a rebuild every few hundred milliseconds.
  let shown = '';
  const paint = (): void => {
    const offline = offlineState();
    const state = installState();
    const phase = updatePhase();
    const progress = downloadProgress();
    const share = progress ? Math.round((100 * progress.done) / progress.total) : null;
    const key = `${offline}|${state}|${phase}|${share === null}`;
    const bar = list.querySelector<HTMLElement>('[data-share]');
    if (key === shown && bar) {
      bar.textContent = phase === 'downloading' ? `${share}% so far.` : `${share}% saved. ${OFFLINE.pending.sub}`;
      return;
    }
    shown = key;
    fill(
      list,
      rows(
        offline === 'failed'
          ? row({
              onclick: () => void retryOffline(),
              lead: lead('download'),
              title: OFFLINE.failed.title,
              sub: OFFLINE.failed.sub,
              end: null,
            })
          : infoRow(
              offline === 'ready' ? 'offline' : 'download',
              OFFLINE[offline].title,
              // The first download says how far it is.
              offline === 'pending' && share !== null
                ? h('span', { 'data-share': '' }, `${share}% saved. ${OFFLINE.pending.sub}`)
                : OFFLINE[offline].sub,
            ),
        state === 'installed'
          ? null
          : row({
              onclick: () => void install(),
              lead: lead('download'),
              title: 'Install Kakitori',
              sub:
                state === 'prompt'
                  ? 'Open it from your home screen like any other app.'
                  : state === 'ios'
                    ? 'Three taps from the Share menu; this shows which.'
                    : state === 'embedded'
                      ? 'Not possible in this in-app browser; this shows what to do.'
                      : 'Where to find it in this browser.',
              end: h('span', { class: 'row-action', 'aria-hidden': 'true' }, 'Install'),
            }),
        phase === 'ready' || phase === 'applying'
          ? row({
              onclick: applyUpdate,
              lead: lead('refresh'),
              title: 'Restart to update',
              sub: 'A new version of Kakitori is ready.',
            })
          : phase === 'downloading'
            ? infoRow(
                'download',
                'Downloading a new version',
                share === null
                  ? 'You will be asked to restart when it is ready.'
                  : h('span', { 'data-share': '' }, `${share}% so far.`),
              )
            : offline === 'unsupported'
              ? null
              : row({
                  onclick: check,
                  lead: lead('refresh'),
                  title: 'Check for updates',
                  sub: `Kakitori ${__APP_VERSION__}`,
                  end: null,
                }),
        row({
          onclick: () => showWhatsNew(RELEASES),
          lead: lead('list'),
          title: 'What’s new',
          sub: 'What changed in each version.',
          end: null,
        }),
        row({
          path: '/settings/about',
          lead: lead('info'),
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

/** Asks before deleting everything on this device. Proceed stays grey for three seconds. */
function confirmReset(): void {
  let left = 3;
  let timer = 0;
  const proceed = button(`Proceed (${left})`, {
    variant: 'danger',
    attrs: { disabled: true },
    onclick: () => {
      window.clearInterval(timer);
      try {
        clearStoredData(localStorage, sessionStorage);
      } catch {
        return;
      }
      location.hash = '#/';
      location.reload();
    },
  });
  proceed.classList.add('btn-wait');
  const sheet = openSheet({
    title: 'Warning',
    onClose: () => window.clearInterval(timer),
    content: [
      note('This will delete all of your progress and cannot be undone. Do you want to proceed?'),
      h('div', { class: 'btns' }, button('Cancel', { onclick: () => sheet.close() }), proceed),
    ],
  });
  timer = window.setInterval(() => {
    left -= 1;
    if (left > 0) {
      proceed.textContent = `Proceed (${left})`;
      return;
    }
    window.clearInterval(timer);
    proceed.classList.remove('btn-wait');
    proceed.disabled = false;
    proceed.textContent = 'Proceed';
  }, 1000);
}

export function settingsScreen(): Screen {
  const app = appSection();
  const sync = syncSection();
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
        'Daily goal',
        segmented(
          'Items a day',
          GOALS.map((goal) => [goal, String(goal)] as const),
          dailyGoal(S.cfg),
          (goal) => {
            S.cfg.goal = goal;
            save();
          },
        ),
        note(
          'How many characters and answers fill the ring on Home each day. Choose what fits your day; any day with practice counts.',
        ),
      ),
      sync.el ?? '',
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
          sync.el && syncAccount()
            ? 'Your sets and progress are stored in this browser and in your Google Drive.'
            : 'Your sets and progress are stored in this browser only.',
          browserTab
            ? ' Safari can clear the data of a website that has not been opened for seven days. Add Kakitori to the Home Screen, or keep a backup.'
            : '',
        ),
        button('Reset progress', { variant: 'danger', onclick: confirmReset }),
      ),
      app.el,
      h('footer', { class: 'foot foot-phone' }, supportNote()),
    ),
    title: 'Settings',
    jp: '設定',
    tab: 'settings',
    dispose: () => {
      app.stop();
      sync.stop();
    },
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
    `the dictionary: all of it, as it was on ${new Date(`${dictInfo.date}T00:00:00Z`).toLocaleDateString('en', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })} (CC BY-SA 4.0)`,
  ],
  [
    'JMdict',
    'https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project',
    'the example words of each kanji (CC BY-SA 4.0)',
    ['jmdict-simplified', 'https://github.com/scriptin/jmdict-simplified'],
  ],
  [
    'Jonathan Waller’s JLPT lists',
    'http://www.tanos.co.uk/jlpt/',
    'JLPT level groupings (CC BY)',
    ['kanji-data', 'https://github.com/davidluzgouveia/kanji-data'],
  ],
  [
    'wordfreq',
    'https://github.com/rspeer/wordfreq',
    'word frequencies used to rank readings, example words and the most common words of the dictionary',
  ],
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
          { class: 'btn', href: KOFI, target: '_blank', rel: 'noopener' },
          'Support Kakitori',
          icon('external', 16),
        ),
      ),
      h(
        'div',
        { class: 'checks' },
        checkbox(
          'I support Kakitori',
          isSupporter(),
          (checked) => setSupporter(checked),
          'Thank you. The note asking for support then comes by much less often.',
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

/**
 * Where the link in the Ko-fi thank-you message leads (…/#/thanks): it marks this device as a supporter's
 * and says thank you. Nothing is checked; it only makes the support note rarer.
 */
export function thanksScreen(): Screen {
  setSupporter(true);
  return {
    el: h(
      'div',
      { class: 'stackv thanks' },
      h('div', { class: 'done-head' }, seal(), h('h2', { class: 'lead' }, 'Thank you!')),
      h(
        'p',
        {},
        'Your support keeps Kakitori free and without ads for everyone who is learning to write. The note asking for support will come by much less often from now on.',
      ),
      note('You can change this under Settings, About and credits.'),
      h(
        'div',
        { class: 'btns btns-stack' },
        linkButton('Back to studying', '/', { variant: 'primary', big: true, block: true }),
      ),
    ),
    title: 'Thank you',
    jp: 'ありがとう',
    tab: 'settings',
    up: '/',
  };
}
