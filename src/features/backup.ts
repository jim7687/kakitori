// Backup and transfer: a QR code, a text code or a file out of this device, and the same three ways in.
import { back, backTo, go } from '../app/router';
import type { Screen, ScreenContext, ScreenResult } from '../app/screen';
import { applyTheme } from '../app/theme';
import { toast } from '../app/toast';
import { deviceFact, setDeviceFact } from '../core/device';
import { fill, h, plural, svg } from '../core/dom';
import { icon } from '../core/icons';
import { S, save } from '../core/store';
import { dateKey } from '../core/time';
import { findSet, restoreGeneratedSets } from '../data/sets';
import {
  applyBackup,
  type Backup,
  BackupError,
  backupInfo,
  CODE_PREFIX,
  makeCode,
  makeQrCode,
  parseFile,
  readCode,
  readPasted,
  snapshotText,
} from '../domain/backup';
import { sessionsDone } from '../domain/backup-reminder';
import { button, linkButton, note, row, rows, section, skeleton, stat, status, storageWarning } from '../ui/kit';

const HOME = '/settings/backup';
/** A backup file is a few hundred kilobytes at most; anything far beyond that is some other file. */
const MAX_FILE_BYTES = 20_000_000;

/** The backup that was read and waits for the user's yes on the confirmation screen. */
let pending: Backup | null = null;

function review(backup: Backup, replace = false): void {
  pending = backup;
  go(`${HOME}/import`, { replace });
}

/** Saves text as a file through the browser's download. */
export function downloadText(text: string, name: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = h('a', { href: url, download: name, hidden: true });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function copyText(text: Promise<string>): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      // Safari allows the clipboard only inside the tap itself, but accepts a promise for the content.
      const blob = text.then((value) => new Blob([value], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      return true;
    }
  } catch {
    // Try the plain way below.
  }
  try {
    await navigator.clipboard.writeText(await text);
    return true;
  } catch {
    return false;
  }
}

/** Puts the full backup code on the clipboard. Call it directly from a tap. */
export const copyBackupCode = (): Promise<boolean> => copyText(makeCode(S));

/**
 * What to say wherever a code is offered: past sentence tests hold the strokes that were drawn, which is too much
 * for a code, so only a file has them. Empty when there are none to lose.
 */
export const codeLeavesOut = (): string =>
  S.shist?.length ? 'Past sentence tests are not in the code. Only a backup file includes them.' : '';

/** Sentences put together, without the empty ones. */
const say = (...sentences: string[]): string => sentences.filter(Boolean).join(' ');

/** The last backup file saved on this device, kept with the device's own facts; null when there is none. */
export function lastBackup(): { at: number; sessions: number } | null {
  const at = Number(deviceFact('backupAt')) || 0;
  if (!at) return null;
  // Deleting a set takes its sessions away; what is practised after that still counts as new.
  const sessions = Math.min(Number(deviceFact('backupSessions')) || 0, sessionsDone(S.stats));
  if (sessions !== deviceFact('backupSessions')) setDeviceFact('backupSessions', sessions);
  return { at, sessions };
}

/** "3 December 2026" */
export const backupDate = (at: number): string =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Saves a backup file and remembers when. Only a file counts as a backup: a code on the clipboard is gone with
 * the next copy. Returns what to say, or '' when the share sheet was closed without saving.
 */
export async function saveBackupFile(): Promise<string> {
  const sessions = sessionsDone(S.stats);
  const said = await saveFile();
  if (said) {
    setDeviceFact('backupAt', Date.now());
    setDeviceFact('backupSessions', sessions);
  }
  return said;
}

/** Hands the backup file to the share sheet on touch devices, and downloads it elsewhere. */
async function saveFile(): Promise<string> {
  const name = `kakitori-backup-${dateKey()}.json`;
  const text = snapshotText(S);
  if (matchMedia('(pointer: coarse)').matches) {
    try {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return 'Backup shared.';
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return '';
    }
  }
  downloadText(text, name, 'application/json');
  return 'Backup file downloaded.';
}

export function backupScreen(): Screen {
  // One line of feedback under each half of the screen, next to what it is about.
  const saved = status();
  const message = status();
  const shown = h('div', { class: 'stackv' });
  const last = note();
  const showLast = (): void => {
    const backup = lastBackup();
    last.hidden = !backup;
    if (backup) last.textContent = `Last backup file: ${backupDate(backup.at)}.`;
  };
  showLast();
  const file = h('input', {
    type: 'file',
    accept: '.json,application/json',
    hidden: true,
    onchange: async () => {
      const chosen = file.files?.[0];
      file.value = '';
      if (!chosen) return;
      try {
        if (chosen.size > MAX_FILE_BYTES) throw new BackupError();
        review(parseFile(await chosen.text()));
      } catch {
        message.textContent = 'That file isn’t a Kakitori backup.';
      }
    },
  });
  const copy = async (): Promise<void> => {
    const code = makeCode(S);
    const copied = await copyText(code);
    const box = h('textarea', { class: 'input code', rows: 4, readonly: true, 'aria-label': 'Backup code' });
    box.value = await code;
    shown.replaceChildren(h('div', { class: 'codebox' }, box));
    if (!copied) box.select();
    saved.textContent = say(
      copied
        ? 'Code copied. Paste it into Kakitori on your other device.'
        : 'Select the code above, copy it, and paste it into Kakitori on your other device.',
      codeLeavesOut(),
    );
  };
  const lead = (name: Parameters<typeof icon>[0]): HTMLElement => h('span', { class: 'row-icon' }, icon(name, 22));
  return {
    el: h(
      'div',
      {},
      storageWarning() ?? '',
      note(
        'Your sets and progress are stored in this browser only. Use a QR code or a text code to move them to another device, or keep a copy as a backup.',
      ),
      section(
        'Save or move your progress',
        rows(
          row({
            path: `${HOME}/qr`,
            lead: lead('qr'),
            title: 'Show QR code',
            sub: 'Scan it with Kakitori on your other device.',
          }),
          row({
            onclick: copy,
            lead: lead('copy'),
            title: 'Copy backup code',
            sub: 'A text code you can paste or send to yourself.',
            end: null,
          }),
          row({
            onclick: async () => {
              saved.textContent = await saveBackupFile();
              showLast();
            },
            lead: lead('download'),
            title: 'Save backup file',
            sub: 'A file with everything, to keep somewhere safe.',
            end: null,
          }),
        ),
        shown,
        saved,
        last,
      ),
      section(
        'Restore from a backup',
        rows(
          row({
            path: `${HOME}/scan`,
            lead: lead('camera'),
            title: 'Scan QR code',
            sub: 'Use the camera of this device.',
          }),
          row({ path: `${HOME}/paste`, lead: lead('edit'), title: 'Paste a code', sub: 'A code you copied earlier.' }),
          row({
            onclick: () => file.click(),
            lead: lead('share'),
            title: 'Open backup file',
            sub: 'A file saved from Kakitori.',
            end: null,
          }),
        ),
        file,
        message,
      ),
    ),
    title: 'Backup and transfer',
    jp: 'バックアップ',
    tab: 'settings',
    up: '/settings',
  };
}

export function qrScreen(): Screen {
  const el = h('div', { class: 'stackv' }, skeleton(4));
  let alive = true;
  Promise.all([makeQrCode(S), import('qrcode-generator')]).then(
    ([result, library]) => {
      if (!alive) return;
      if (!result) {
        fill(
          el,
          h('h2', { class: 'lead' }, 'Too large for a QR code'),
          note(
            say(
              'Your backup is too big to fit in one QR code that is easy to scan. Use the text code or a backup file to move it.',
              codeLeavesOut(),
            ),
          ),
          h('div', { class: 'btns' }, button('Back', { variant: 'primary', onclick: () => back(HOME) })),
        );
        return;
      }
      const qr = library.default(0, 'L');
      qr.addData(result.code);
      qr.make();
      const count = qr.getModuleCount();
      const margin = 4;
      const size = count + margin * 2;
      let d = '';
      for (let y = 0; y < count; y++) {
        for (let x = 0; x < count; x++) if (qr.isDark(y, x)) d += `M${x + margin} ${y + margin}h1v1h-1z`;
      }
      fill(
        el,
        note(
          'On your other device open Settings, Backup and transfer, then Scan QR code. Turn the screen brightness up and hold both devices steady.',
        ),
        // Black on white whatever the theme: cameras read it best that way.
        h(
          'div',
          { class: 'qr' },
          svg(
            'svg',
            {
              viewBox: `0 0 ${size} ${size}`,
              role: 'img',
              'aria-label': 'QR code for your backup',
              'shape-rendering': 'crispEdges',
            },
            svg('rect', { width: size, height: size, fill: '#fff' }),
            svg('path', { d, fill: '#000' }),
          ),
        ),
        note(
          say(
            result.lite
              ? `This QR code carries your sets, review schedule, streak and completion ticks. Your ${S.notes ? 'detailed results, settings and notes' : 'detailed results and settings'} did not fit. Use the text code or a backup file to move them too.`
              : 'This QR code carries your sets, results, review schedule, streak, notes and settings.',
            codeLeavesOut(),
          ),
        ),
      );
    },
    () => {
      if (alive) fill(el, note('The QR code could not be made. Use the text code or a backup file instead.'));
    },
  );
  return {
    el,
    title: 'Scan to restore',
    jp: 'QRコード',
    tab: 'settings',
    up: HOME,
    dispose: () => {
      alive = false;
    },
  };
}

export function scanScreen(): Screen {
  const video = h('video', { class: 'scan-video', playsinline: true, autoplay: true, 'aria-label': 'Camera view' });
  video.muted = true;
  const message = status('Starting the camera…');
  let stream: MediaStream | null = null;
  let timer = 0;
  /** Counts up on every start and stop, so that a start that was overtaken gives up. */
  let run = 0;
  let reading = false;
  let warned = false;

  const stop = (): void => {
    run++;
    clearTimeout(timer);
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    video.srcObject = null;
  };
  const noCamera = (): void => {
    // Nothing to look at: the explanation moves up to where the picture would be.
    video.hidden = true;
    message.textContent =
      'The camera is not available. Allow camera access in your browser settings, or paste the code instead.';
  };
  const found = (text: string): void => {
    if (!CODE_PREFIX.test(text)) {
      if (!warned) message.textContent = 'That QR code is not a Kakitori backup. Keep scanning or try another code.';
      warned = true;
      return;
    }
    stop();
    reading = true;
    message.textContent = 'Reading the backup…';
    readCode(text).then(
      // Nothing was tapped on this screen, so the confirmation takes its place in the history.
      (backup) => review(backup, true),
      () => {
        reading = false;
        message.textContent = 'That QR code is not a valid Kakitori backup.';
        start();
      },
    );
  };
  const start = async (): Promise<void> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      noCamera();
      return;
    }
    const mine = ++run;
    try {
      const [{ default: jsQR }, media] = await Promise.all([
        import('jsqr'),
        navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
          audio: false,
        }),
      ]);
      if (mine !== run) {
        for (const track of media.getTracks()) track.stop();
        return;
      }
      stream = media;
      video.hidden = false;
      video.srcObject = media;
      await video.play();
      if (mine !== run) return;
      if (!warned) message.textContent = 'Point the camera at the QR code on your other device.';
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      const tick = (): void => {
        if (mine !== run || !context) return;
        if (video.readyState >= 2 && video.videoWidth) {
          const width = Math.min(640, video.videoWidth);
          canvas.width = width;
          canvas.height = Math.round((video.videoHeight * width) / video.videoWidth);
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const result = jsQR(image.data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
          if (result?.data) found(result.data);
        }
        if (mine === run) timer = window.setTimeout(tick, 90);
      };
      tick();
    } catch {
      if (mine === run) noCamera();
    }
  };
  // The camera is released whenever the app is not in front, and taken again when it returns.
  const onVisibility = (): void => {
    if (document.hidden) stop();
    else if (!reading) start();
  };
  document.addEventListener('visibilitychange', onVisibility);
  return {
    el: h(
      'div',
      { class: 'stackv' },
      video,
      message,
      h(
        'div',
        { class: 'btns' },
        linkButton('Paste a code instead', `${HOME}/paste`, { attrs: { 'data-replace': true } }),
      ),
    ),
    title: 'Scan QR code',
    jp: 'スキャン',
    tab: 'settings',
    up: HOME,
    shown: () => {
      start();
    },
    dispose: () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    },
  };
}

export function pasteScreen(ctx: ScreenContext): Screen {
  const box = h('textarea', {
    class: 'input code',
    rows: 5,
    placeholder: 'Paste your backup code here',
    'aria-label': 'Backup code',
    spellcheck: 'false',
    autocapitalize: 'off',
    autocomplete: 'off',
    autocorrect: 'off',
  });
  if (typeof ctx.saved === 'string') box.value = ctx.saved;
  const message = status();
  const submit = async (): Promise<void> => {
    const text = box.value.trim();
    if (!text) {
      message.textContent = 'Paste a code first.';
      box.focus();
      return;
    }
    try {
      review(await readPasted(text));
    } catch {
      message.textContent = 'That is not a valid Kakitori backup. Check that you pasted the whole code.';
    }
  };
  const fromClipboard = navigator.clipboard?.readText
    ? button('Paste', {
        icon: 'clipboard',
        label: 'Paste from the clipboard',
        onclick: async () => {
          try {
            const text = await navigator.clipboard.readText();
            if (text.trim()) box.value = text.trim();
          } catch {
            message.textContent = 'Pasting was not allowed. Press and hold in the box above, then choose Paste.';
          }
        },
      })
    : null;
  return {
    el: h(
      'div',
      { class: 'stackv' },
      note('Paste the code you copied on your other device. The text of a backup file works too.'),
      box,
      fromClipboard ? h('div', { class: 'btns' }, fromClipboard) : null,
      h(
        'div',
        { class: 'btns btns-stack' },
        button('Continue', { variant: 'primary', big: true, block: true, onclick: submit }),
      ),
      message,
    ),
    title: 'Paste a code',
    tab: 'settings',
    up: HOME,
    state: () => box.value,
  };
}

export function importScreen(): ScreenResult {
  const backup = pending;
  if (!backup) return { redirect: HOME };
  const info = backupInfo(backup);
  return {
    el: h(
      'div',
      { class: 'stackv' },
      h('h2', { class: 'lead' }, 'Import this backup?'),
      note(
        'Sets and results that match the backup are replaced by the backup. Everything else on this device is kept.',
      ),
      h(
        'div',
        { class: 'stats' },
        stat(info.sets, info.sets === 1 ? 'set' : 'sets'),
        stat(info.kanji, 'items with results'),
        stat(info.srs, 'kanji in review'),
        stat(info.streak, 'day streak'),
      ),
      h(
        'div',
        { class: 'btns btns-stack' },
        button('Import', {
          variant: 'primary',
          big: true,
          block: true,
          onclick: () => {
            const count = applyBackup(S, backup, (id) => findSet(id) !== undefined);
            save();
            applyTheme();
            restoreGeneratedSets();
            pending = null;
            toast(`Imported ${plural(count, 'set')} and your progress.`);
            backTo(HOME);
          },
        }),
        button('Cancel', {
          block: true,
          onclick: () => {
            pending = null;
            back(HOME);
          },
        }),
      ),
    ),
    title: 'Import backup',
    tab: 'settings',
    up: HOME,
  };
}
