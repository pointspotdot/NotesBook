// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Apps screen.

import { $, el, markDirty, state } from './core.js';

/** The apps as the page edits them: a copy of the stored ones. */
export function renderApps() {
  const apps = (state.appsEdit = structuredClone(state.settings.apps ?? []));
  const form = $('#apps-form');
  const changed = () => markDirty('apps');
  const draw = () => {
    form.replaceChildren(
      ...apps.map((a, i) => {
        const id = (k) => `f-apps-${i}-${k}`;
        const input = (k, attrs) => el('input', { id: id(k), 'data-field': `apps[${i}].${k}`, value: a[k] ?? '', ...attrs, on: { input: (e) => { a[k] = e.target.value; changed(); } } });
        return el('fieldset', { class: 'group' },
          el('legend', { text: a.name.trim() || `App ${i + 1}` }),
          el('div', { class: 'field' }, el('label', { text: 'Name', for: id('name') }), input('name', { type: 'text', size: 30, placeholder: 'StoryGraph' })),
          el('div', { class: 'field' }, el('label', { text: 'Type', for: id('type') }),
            el('select', { id: id('type'), 'data-field': `apps[${i}].type`, on: { change: (e) => { a.type = e.target.value; changed(); } } },
              ...Object.entries(state.appTypes).map(([v, label]) => el('option', { value: v, text: label, selected: a.type === v })))),
          el('div', { class: 'field' }, el('label', { text: 'Your profile\'s address', for: id('url') }), input('url', { type: 'url', size: 60, placeholder: 'https://app.thestorygraph.com/profile/…' }),
            el('div', { class: 'hint', text: 'https:// or http:// only.' })),
          el('button', { type: 'button', class: 'small', text: 'Remove this app', on: { click: () => { apps.splice(i, 1); draw(); changed(); } } }),
        );
      }),
      el('button', { type: 'button', class: 'small', text: 'Add an app', on: { click: () => { apps.push({ name: '', type: 'books', url: '' }); draw(); changed(); } } }),
    );
  };
  draw();
}
