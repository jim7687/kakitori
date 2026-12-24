// The card on Home that suggests saving a backup file, when a good deal of practice has no copy anywhere.
import { onPwaChange } from '../app/pwa';
import { lastSynced, onSyncChange } from '../app/sync';
import { toast } from '../app/toast';
import { deviceFact, setDeviceFact } from '../core/device';
import { h } from '../core/dom';
import { icon } from '../core/icons';
import { blocked, S } from '../core/store';
import { backupDue, REMIND_LATER, sessionsDone } from '../domain/backup-reminder';
import { button } from '../ui/kit';
import { backupDate, lastBackup, saveBackupFile } from './backup';

/**
 * @param others the slots of the other cards on Home. The reminder waits while one of them says something: one
 *   request at a time. It is decided once, when Home opens, so it never pushes the page down under a finger.
 */
export function backupCard(others: readonly HTMLElement[]): { el: HTMLElement; stop: () => void } {
  const el = h('div', { class: 'install-slot' });
  const busy = (): boolean => others.some((other) => other.firstChild);
  const hide = (): void => el.replaceChildren();
  const backup = lastBackup();
  const due = backupDue({
    now: Date.now(),
    sessions: sessionsDone(S.stats),
    backup,
    synced: lastSynced(),
    later: Number(deviceFact('backupLater')) || 0,
  });
  // When nothing can be stored, Home already says so and what to do.
  if (!due || blocked || busy()) return { el, stop: () => {} };

  el.append(
    h(
      'div',
      { class: 'card install' },
      h('span', { class: 'row-icon' }, icon('download', 22)),
      h(
        'div',
        { class: 'install-text' },
        h('b', {}, 'Keep a copy of your progress'),
        h(
          'small',
          {},
          backup
            ? `Your last backup file is from ${backupDate(backup.at)}. A new one keeps what you have practised since.`
            : 'It is stored only on this device. With a backup file you can get it back if it is ever lost.',
        ),
      ),
      h(
        'div',
        { class: 'btns' },
        button('Save backup file', {
          icon: 'download',
          onclick: async () => {
            const done = await saveBackupFile();
            if (!done) return;
            toast(done);
            hide();
          },
        }),
        button('Not now', {
          variant: 'ghost',
          onclick: () => {
            setDeviceFact('backupLater', Date.now() + REMIND_LATER);
            hide();
          },
        }),
      ),
    ),
  );
  const giveWay = (): void => {
    if (busy()) hide();
  };
  const stops = [onPwaChange(giveWay), onSyncChange(giveWay)];
  return { el, stop: () => stops.forEach((stop) => void stop()) };
}
