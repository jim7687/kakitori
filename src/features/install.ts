// Installing Kakitori: one Install button wherever it is offered. Where the browser can install an app when
// asked (Android, desktop Chrome and Edge), the button does exactly that. An iPhone or iPad gives a web page
// no such command, so there the button shows the three taps it takes, for the browser that is open.
import { installState, iosBrowser, onPwaChange, promptInstall } from '../app/pwa';
import { toast } from '../app/toast';
import markUrl from '../assets/img/mark.svg';
import { deviceFact, setDeviceFact } from '../core/device';
import { type Child, h } from '../core/dom';
import { icon } from '../core/icons';
import { S } from '../core/store';
import { button, status } from '../ui/kit';
import { openSheet } from '../ui/sheet';
import { codeLeavesOut, copyBackupCode } from './backup';

/** "Not now" keeps the card on Home away for this long. */
const LATER_MS = 14 * 24 * 60 * 60 * 1000;

const hasProgress = (): boolean => S.sets.length > 0 || Object.keys(S.stats).length > 0;

/** An icon inside a sentence, with its name for those who cannot see it. */
const glyph = (name: 'share' | 'plusSquare', label: string): HTMLElement =>
  h('span', { class: 'inline-icon', role: 'img', 'aria-label': label }, icon(name, 18));

/** The steps on an iPhone or iPad. The installed app keeps its own data there, so the progress goes first. */
function iosSteps(): Child {
  const safari = iosBrowser() === 'safari';
  const message = status();
  const carry = hasProgress();
  const leavesOut = codeLeavesOut();
  return h(
    'ol',
    { class: 'howto' },
    carry
      ? h(
          'li',
          {},
          h('b', {}, 'Copy your backup code.'),
          ' On iPhone and iPad the installed app keeps its own data and starts empty.',
          leavesOut
            ? ` ${leavesOut} To keep them, save one in Settings, Backup and transfer, and open it in the installed app instead.`
            : '',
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
        )
      : null,
    h(
      'li',
      {},
      h('b', {}, 'Tap Share ', glyph('share', 'the Share button'), '.'),
      safari
        ? ' It is in Safari’s toolbar: at the bottom on iPhone, at the top on iPad.'
        : ' It is in the address bar, or in the browser’s menu.',
    ),
    h(
      'li',
      {},
      h('b', {}, 'Choose “Add to Home Screen” ', glyph('plusSquare', 'a square with a plus'), ', then Add.'),
      safari
        ? ' You may have to scroll the list down to find it.'
        : ' If it is not in the list, open this page in Safari.',
    ),
    h(
      'li',
      {},
      h('b', {}, 'Open Kakitori from the Home Screen.'),
      carry
        ? ' Then go to Settings, Backup and transfer, Paste a code, and paste.'
        : ' It opens full screen and works offline.',
    ),
  );
}

/** What to do where the button cannot install by itself. */
export function installSheet(): void {
  const state = installState();
  const link = status();
  openSheet({
    title: 'Install Kakitori',
    content:
      state === 'ios'
        ? [
            h('p', {}, 'On iPhone and iPad an app from the web is installed from the Share menu. It takes three taps:'),
            iosSteps(),
          ]
        : state === 'embedded'
          ? [
              h(
                'p',
                {},
                'This is a browser inside another app, and it cannot install apps. Open this page in Safari or Chrome first: look for “Open in browser” in the menu, or copy the link.',
              ),
              h(
                'div',
                { class: 'btns' },
                button('Copy link', {
                  icon: 'copy',
                  onclick: async () => {
                    try {
                      await navigator.clipboard.writeText(location.href.split('#')[0] ?? location.href);
                      link.textContent = 'Link copied.';
                    } catch {
                      link.textContent = location.href.split('#')[0] ?? '';
                    }
                  },
                }),
              ),
              link,
            ]
          : [
              h(
                'p',
                {},
                'This browser has not offered to install Kakitori. Look for “Install”, “Add to Dock” or “Add to Home Screen” in its menu; Chrome, Edge and Safari have one.',
              ),
            ],
  });
}

/** What the Install button does. Call it directly from the tap. */
export async function install(): Promise<void> {
  if (installState() !== 'prompt') {
    installSheet();
    return;
  }
  if (await promptInstall()) toast('Kakitori is installed.');
}

/**
 * The card on Home: an icon, one sentence, Install and Not now. It shows when installing is possible here,
 * there is something worth keeping, and it was not turned away in the last two weeks. It appears by itself
 * when the browser says, a little after the start, that it is ready to install.
 */
export function installCard(): { el: HTMLElement; stop: () => void } {
  const el = h('div', { class: 'install-slot' });
  const paint = (): void => {
    const state = installState();
    const offered = state === 'prompt' || state === 'ios' || state === 'embedded';
    const later = Number(deviceFact('installLater')) || 0;
    if (!offered || !hasProgress() || Date.now() < later) {
      el.replaceChildren();
      return;
    }
    if (el.firstChild) return;
    el.append(
      h(
        'div',
        { class: 'card install' },
        h('img', { class: 'install-icon', src: markUrl, alt: '', width: 44, height: 44 }),
        h(
          'div',
          { class: 'install-text' },
          h('b', {}, 'Install Kakitori'),
          h(
            'small',
            {},
            state === 'ios'
              ? 'It opens from the Home Screen like any app, and Safari no longer clears your progress after a week away.'
              : 'It opens from your home screen like any app, full screen and offline.',
          ),
        ),
        h(
          'div',
          { class: 'btns' },
          button('Install', { icon: 'download', onclick: () => void install() }),
          button('Not now', {
            variant: 'ghost',
            onclick: () => {
              setDeviceFact('installLater', Date.now() + LATER_MS);
              el.replaceChildren();
            },
          }),
        ),
      ),
    );
  };
  paint();
  return { el, stop: onPwaChange(paint) };
}
