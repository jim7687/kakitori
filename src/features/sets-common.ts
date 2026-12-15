// Parts shared by the screens that list or create the user's sets.
import { setPath } from '../app/actions';
import { h, mixed } from '../core/dom';
import { S } from '../core/store';
import type { StoredSet, StudySet } from '../core/types';
import { extractKanji } from '../data/kanji';
import { createSet, SAMPLE_SET } from '../data/sets';
import { button, row, tile } from '../ui/kit';

/** A set in a list: first kanji, name, size, and whether a session is open on it. */
export function setRow(set: StudySet, path = setPath(set)): HTMLElement {
  const open = S.session?.id === set.id;
  return row({
    path,
    lead: tile(set.kanji[0] ?? '書'),
    title: mixed(set.name),
    sub: `${set.kanji.length} kanji${open ? ' · in progress' : ''}`,
  });
}

export interface NewSetForm {
  el: HTMLElement;
  focus(): void;
}

/** A name field and a Create button. Enter creates too. */
export function newSetForm(created: (set: StoredSet) => void): NewSetForm {
  const input = h('input', {
    class: 'input',
    type: 'text',
    placeholder: 'Name a new set',
    maxlength: 40,
    'aria-label': 'New set name',
    enterkeyhint: 'done',
    autocomplete: 'off',
  });
  const create = () => {
    const name = input.value.trim();
    if (!name) {
      input.focus();
      return;
    }
    created(createSet(name));
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') create();
  });
  return {
    el: h('div', { class: 'newset' }, input, button('Create', { variant: 'primary', onclick: create })),
    focus: () => input.focus(),
  };
}

/** Eleven everyday kanji to try the app with. */
export function sampleSetButton(done: (set: StoredSet) => void): HTMLElement {
  return button('Start with a sample set', {
    variant: 'ghost',
    onclick: () => done(createSet('Sample set', extractKanji(SAMPLE_SET).out)),
  });
}
