// One card for a new version, from its first byte to the restart: that it is downloading, with a bar; then
// that it is ready, with the question; then the hand-over. It stays out of the way during a writing or
// quiz session (the stylesheet hides it in focus mode) and comes back after it.
import { h } from '../core/dom';
import { icon } from '../core/icons';
import { button } from '../ui/kit';
import {
  applyUpdate,
  downloadProgress,
  onPwaChange,
  postponeUpdate,
  type UpdatePhase,
  updatedElsewhere,
  updatePhase,
  updatePostponed,
} from './pwa';

export function updateCard(): HTMLElement {
  const el = h('div', { class: 'update', role: 'status', 'aria-live': 'polite', hidden: true });
  const fill = h('i', {});
  const bar = h(
    'div',
    {
      class: 'pbar update-bar',
      role: 'progressbar',
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-label': 'Download',
    },
    fill,
  );
  const percent = h('span', { class: 'update-percent' });
  let built: UpdatePhase | 'elsewhere' = 'none';

  const build = (phase: UpdatePhase | 'elsewhere'): void => {
    built = phase;
    const line = (title: string, text: string): HTMLElement =>
      h('div', { class: 'update-text' }, h('b', {}, title), h('small', {}, text));
    if (phase === 'downloading') {
      el.replaceChildren(
        h('span', { class: 'row-icon' }, icon('download', 22)),
        h(
          'div',
          { class: 'update-main' },
          line('Downloading a new version', 'Keep going; nothing changes until you say so.'),
          h('div', { class: 'update-progress' }, bar, percent),
        ),
      );
    } else if (phase === 'applying') {
      bar.classList.add('pbar-moving');
      bar.removeAttribute('aria-valuenow');
      el.replaceChildren(
        h('span', { class: 'row-icon' }, icon('refresh', 22)),
        h(
          'div',
          { class: 'update-main' },
          line('Restarting', 'One moment.'),
          h('div', { class: 'update-progress' }, bar),
        ),
      );
    } else {
      const elsewhere = phase === 'elsewhere';
      el.replaceChildren(
        h('span', { class: 'row-icon' }, icon('refresh', 22)),
        h(
          'div',
          { class: 'update-main' },
          elsewhere
            ? line('Kakitori was updated', 'Another window took the new version. Restart this one to use it.')
            : line('A new version of Kakitori is ready', 'Restarting takes a moment. Your progress is kept.'),
          h(
            'div',
            { class: 'btns' },
            button('Restart', { variant: 'primary', onclick: applyUpdate }),
            button('Later', { variant: 'ghost', onclick: postponeUpdate }),
          ),
        ),
      );
    }
  };

  const paint = (): void => {
    const phase = updatePhase();
    const shown = phase !== 'none' && (phase === 'applying' || !updatePostponed());
    el.hidden = !shown;
    if (!shown) {
      built = 'none';
      el.replaceChildren();
      return;
    }
    const wanted = phase === 'ready' && updatedElsewhere() ? 'elsewhere' : phase;
    if (wanted !== built) build(wanted);
    if (phase !== 'downloading') return;
    const progress = downloadProgress();
    // Until the worker has said how much there is, the bar moves without naming a figure.
    bar.classList.toggle('pbar-moving', !progress);
    if (progress) {
      const share = progress.done / progress.total;
      fill.style.transform = `scaleX(${share})`;
      bar.setAttribute('aria-valuenow', String(Math.round(share * 100)));
      percent.textContent = `${Math.round(share * 100)}%`;
    } else {
      fill.style.transform = '';
      bar.removeAttribute('aria-valuenow');
      percent.textContent = '';
    }
  };

  onPwaChange(paint);
  paint();
  return el;
}
