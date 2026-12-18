// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Help screens.

import { $, api, el } from './core.js';

export let helpDocs = null;

export async function showHelp(name) {
  helpDocs ??= (await api('GET', '/api/help')).data;
  const nav = $('#help-nav');
  if (!nav.children.length) nav.replaceChildren(...helpDocs.map((d) => el('a', { href: `#/help/${d.name}`, text: d.title, 'data-name': d.name })));
  const doc = helpDocs.find((d) => d.name === name) ?? helpDocs[0];
  if (!doc) return;
  $('#help-doc').innerHTML = doc.html; // rendered and escaped by the service, from docs/
  nav.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.name === doc.name));
}
