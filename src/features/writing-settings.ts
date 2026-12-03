// The writing options, shown in Settings and in the sheet that opens during a session.
import { h } from '../core/dom';
import { S, save, TOLERANCES } from '../core/store';
import { checkbox, segmented, slider } from '../ui/kit';

type Toggle = 'tpl' | 'hint' | 'autoHint' | 'autoNext' | 'repeatPerfect';

/**
 * @param recall the session is in recall mode: the options for the template do not apply
 * @param apply called after each change, for a board that is on screen
 */
export function writingSettings(recall = false, apply: () => void = () => {}): HTMLElement {
  const toggle = (key: Toggle, text: string, sub?: string): HTMLElement =>
    checkbox(
      text,
      S.cfg[key],
      (checked) => {
        S.cfg[key] = checked;
        save();
        apply();
      },
      sub,
    );
  const opacity = slider({
    label: 'Template opacity',
    min: 0.05,
    max: 0.8,
    step: 0.05,
    value: S.cfg.op,
    text: (value) => `${Math.round(value * 100)}%`,
    oninput: (value) => {
      S.cfg.op = value;
      save();
      apply();
    },
  });
  return h(
    'div',
    { class: 'options' },
    recall ? null : toggle('tpl', 'Show template and numbers'),
    recall ? null : toggle('hint', 'Highlight current stroke and direction'),
    recall ? null : h('div', { class: 'field' }, h('span', {}, 'Template opacity'), opacity.el),
    h(
      'div',
      { class: 'field' },
      h('span', {}, 'Strictness'),
      segmented(
        'Strictness',
        [
          [TOLERANCES[0], 'Strict'],
          [TOLERANCES[1], 'Normal'],
          [TOLERANCES[2], 'Lenient'],
        ] as const,
        S.cfg.tol,
        (tol) => {
          S.cfg.tol = tol;
          save();
        },
      ),
    ),
    toggle('autoHint', 'Animated hint after 3 misses on a stroke'),
    toggle('autoNext', 'Auto-advance after a character with no mistakes'),
    toggle(
      'repeatPerfect',
      'Repeat until perfect',
      'A character written with mistakes is written again straight away.',
    ),
  );
}
