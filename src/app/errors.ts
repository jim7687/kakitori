// What the user sees when a screen fails to build: never a blank page.
import { h } from '../core/dom';
import { button, linkButton, note } from '../ui/kit';
import type { Screen } from './screen';

export function errorScreen(error: unknown): Screen {
  const detail = error instanceof Error ? error.message : String(error);
  return {
    el: h(
      'div',
      { class: 'empty', role: 'alert' },
      h('p', { class: 'empty-title' }, 'This screen could not be shown.'),
      note('Your sets and progress are safe. Reloading usually fixes it.'),
      h(
        'div',
        { class: 'btns' },
        button('Reload', { variant: 'primary', icon: 'refresh', onclick: () => location.reload() }),
        linkButton('Go to Home', '/', { attrs: { 'data-replace': true } }),
      ),
      h('p', { class: 'note detail' }, detail),
    ),
    title: 'Something went wrong',
    tab: null,
    up: '/',
  };
}
