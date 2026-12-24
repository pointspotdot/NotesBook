// SPDX-License-Identifier: GPL-3.0-or-later
// Settings → Obsidian: what is missing for Obsidian to show the same notebook, in the order to do it, and what
// NotesBook can do of it (src/obsidian.ts). Plugins are installed by the person, in Obsidian: here is the way there.

import { $, api, el } from './core.js';
import { previewFix } from './vault.js';

let turn = 0;
let drawn = null;
const visible = () => location.hash === '#/obsidian' && !$('#own-obsidian').hidden;

// Back from Obsidian, where something was installed or closed: how it stands now.
addEventListener('focus', () => {
  if (drawn && visible() && !document.querySelector('dialog[open]')) void drawn(true);
});

export async function showObsidian(w, readOnly) {
  const page = $('#own-obsidian');
  drawn = (quiet) => draw(page, w, readOnly, '', quiet);
  await draw(page, w, readOnly);
}

async function draw(page, w, readOnly, told = '', quiet = false) {
  const mine = ++turn;
  const o = w.obsidian;
  const head = [el('h1', { text: w.entries.obsidian }), el('p', { class: 'muted', text: o.about })];
  if (!page.firstChild) page.replaceChildren(...head, el('p', { class: 'muted', text: w.looking }));
  const got = await Promise.all(['/api/obsidian/state', '/api/vault-check'].map((at) => api('GET', at).then((r) => (r.status === 200 ? r.data : null)))).catch(() => [null]);
  if (mine !== turn) return;
  const [s, check] = got;
  if (!s || !check) return page.replaceChildren(...head, el('p', { class: 'notice', text: w.failed }));
  // Only what changed since is worth losing the boxes the person has just unticked.
  const now = JSON.stringify([s, check, told]);
  if (quiet && page.dataset.now === now) return;
  page.dataset.now = now;

  const again = (say = '') => draw(page, w, readOnly, say);
  const fixes = check.filter((i) => i.fix && i.status === 'warn').map((i) => i.fix);
  const missing = s.plugins.filter((p) => p.state === 'missing');
  const left = s.settings.length + missing.length + fixes.length + s.damaged.length + (s.known ? 0 : 1);
  const way = (what, more = '') => `obsidian://${what}?vault=${encodeURIComponent(s.vaultName)}${more}`;

  page.replaceChildren(...[
    ...head,
    el('div', { class: `verdict${left ? '' : ' well'}` }, el('p', { class: 'say', text: left ? o.left(left) : `✓ ${o.ready}` }), el('p', { class: 'muted', text: s.vault })),
    told ? el('p', { class: 'notice', role: 'status', text: told }) : null,
    s.here ? null : part(o.get, o.getText, el('p', {}, el('a', { class: 'button main', href: 'https://obsidian.md/download', target: '_blank', rel: 'noreferrer', text: o.getButton }))),
    s.settings.length ? settings(s, w, readOnly, again) : null,
    s.damaged.length ? part(o.damaged, o.damagedText(s.damaged.join(', '))) : null,
    s.here && !s.known ? part(o.openFolder, o.openFolderText(s.vault), el('p', {}, el('a', { class: 'button', href: 'obsidian://choose-vault', text: o.openObsidian }))) : null,
    s.plugins.length ? part(o.plugins, missing.length ? o.pluginsText : o.pluginsThere,
      el('div', { class: 'kinds' }, s.plugins.map((p) => el('div', { class: 'kind-row' }, el('div', { class: 'kind-line' },
        el('span', { class: 'named' }, el('span', { text: p.name }), el('span', { class: 'muted small', text: o.pluginTexts[p.id] ?? '' })),
        p.state !== 'missing' ? el('span', { class: 'muted small', text: p.state === 'on' ? `✓ ${o.on}` : o.off })
          : s.known ? el('a', { class: 'button small', href: way('show-plugin', `&id=${encodeURIComponent(p.id)}`), text: o.install, 'aria-label': `${o.install}: ${p.name}` })
            : el('span', { class: 'muted small', text: o.notYet }))))),
      missing.length && !s.known ? el('p', { class: 'muted', text: o.folderFirst }) : null) : null,
    fixes.length ? part(o.notes, o.notesText(fixes.length), readOnly ? null : el('p', {}, el('button', { type: 'button', text: o.notesButton, on: { click: () => void previewFix(fixes, () => again()) } }))) : null,
    el('p', { class: 'more-ways' }, el('button', { type: 'button', class: 'secondary', text: o.again, on: { click: () => void again() } }), el('a', { href: '#/vault', text: w.places.vault })),
  ].filter(Boolean));
}

const part = (title, text, ...more) => el('section', { class: 'connect-part' }, el('h2', { text: title }), el('p', { class: 'muted', text }), ...more);

/** Obsidian's own settings that are different: each can be left as it is. */
function settings(s, w, readOnly, again) {
  const o = w.obsidian;
  const boxes = s.settings.map((x) => {
    const [kind, id] = x.id.split(':');
    const text = id ? o.turnOn(s.plugins.find((p) => p.id === id)?.name ?? id) : o.settings[kind](x.want);
    return el('label', { class: 'switch' }, el('input', { type: 'checkbox', value: x.id, checked: true, disabled: readOnly }),
      el('span', { class: 'named' }, el('span', { text }), typeof x.now === 'string' ? el('span', { class: 'muted small', text: x.now ? o.nowIs(x.now) : o.notChosen }) : null));
  });
  const button = el('button', { type: 'button', text: o.setButton, disabled: s.open, on: { click: async () => {
    const ids = boxes.map((b) => b.querySelector('input')).filter((b) => b.checked).map((b) => b.value);
    if (!ids.length) return;
    button.disabled = true;
    const r = await api('POST', '/api/obsidian/connect', { ids, version: s.version }).catch(() => ({ status: 0, data: {} }));
    await again(r.status === 200 ? (r.data.backupDir ? o.doneKept(r.data.backupDir) : o.done) : r.data?.why === 'open' ? o.closeFirst : r.data?.why === 'changed' ? o.changed : w.failed);
  } } });
  return part(o.set, o.setText, el('div', { class: 'kinds' }, boxes.map((b) => el('div', { class: 'kind-row' }, el('div', { class: 'kind-line' }, b)))),
    s.open ? el('p', { class: 'notice', text: o.closeFirst }) : null, readOnly ? null : el('p', {}, button));
}
