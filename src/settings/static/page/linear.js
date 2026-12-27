// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: Linear's card on the Accounts screen.

import { $, api, confirmDialog, el, said, showToast, tr } from './core.js';
import { pill } from './overview.js';

/** Linear's card on the Accounts screen: connected (as whom), or a field for the API key. */
export async function loadLinear() {
  const box = $('#linear');
  const r = await api('GET', '/api/linear').catch(() => null);
  if (!r || r.status !== 200) return box.replaceChildren(el('p', { class: 'muted', text: tr`Couldn't read Linear's state.` }));
  const d = r.data;
  const about = el('p', { class: 'hint' },
    tr`The Linear issues assigned to you that are in progress, or due today or earlier, are listed with the day's tasks. Ticking one marks it done in Linear.`, ' ',
    el('a', { href: '#/help/linear', text: tr`More about Linear` }));
  const remove = () => el('button', { type: 'button', class: 'danger', text: tr`Remove key`, on: { click: removeLinear } });
  if (d.connected && d.state === 'connected') {
    const who = [d.viewer.name, d.viewer.organization].filter(Boolean).join(', ');
    return box.replaceChildren(about, el('div', { class: 'row' },
      el('div', { class: 'grow' }, el('strong', { text: 'Linear' }), who ? el('span', { class: 'muted', text: `  ${who}` }) : null,
        el('div', { class: 'hint', text: tr`Connected with your personal API key, kept on this PC only.` })),
      pill('connected'), remove()), notesRow(d.notes));
  }
  const input = el('input', { type: 'password', id: 'linear-key', 'data-field': 'linearKey', placeholder: 'lin_api_…', autocomplete: 'off', spellcheck: 'false' });
  const problem = d.connected
    ? el('p', { class: 'notice', text: d.state === 'refused' ? tr`Linear refused the saved key: it was revoked, or API keys were turned off for the workspace. Enter a new one.` : tr`Couldn't reach Linear just now: ${said(d.error)}` })
    : null;
  box.replaceChildren(about, problem ?? '',
    el('div', { class: 'field' },
      el('label', { for: 'linear-key', text: tr`Personal API key` }),
      input,
      el('div', { class: 'hint' }, tr`Make one in Linear, under Settings → Account → Security & Access. It's kept on this PC only: never in the vault or a settings export.`, ' ',
        el('a', { href: d.keysPage, target: '_blank', rel: 'noopener noreferrer', text: tr`Open that page in Linear` })),
      el('div', { class: 'error', 'data-error-for': 'linearKey' })),
    el('div', { class: 'actions' },
      el('button', { type: 'button', text: tr`Connect`, on: { click: () => connectLinear(input) } }),
      d.connected ? remove() : ''));
}

/** A note for each issue, and their board in Obsidian: on or off. */
function notesRow({ folder, board }) {
  const turn = (on) => async (e) => {
    e.target.disabled = true;
    const r = await api('POST', '/api/linear/notes', { on });
    if (!r.data?.ok) {
      e.target.disabled = false;
      return showToast(said(r.data?.errors?.[0]?.message ?? r.data?.error) || tr`Could not change it.`, 'err');
    }
    showToast(on ? tr`The issues' notes are made at the next refresh.` : tr`No more notes are made. The ones there stay in the vault.`);
    loadLinear();
  };
  const open = board ? el('a', { href: `obsidian://open?vault=${encodeURIComponent(board.vault)}&file=${encodeURIComponent(board.file)}`, text: tr`Open the board in Obsidian` }) : null;
  return el('div', { class: 'row', id: 'linear-notes' },
    el('div', { class: 'grow' }, el('strong', { text: tr`A note for each issue` }),
      el('div', { class: 'hint' }, folder
        ? tr`In the folder ${folder}: your open issues, and those you made for someone else. Drag a card on the board, and its status changes in Linear.`
        : tr`Your open issues, and those you made for someone else, as notes in a Linear folder of the vault, with a kanban board in Obsidian (1.14 or later). Their titles and people are then in your vault, and go where it syncs.`,
      ...(open ? [' ', open] : []))),
    folder ? el('button', { type: 'button', text: tr`Stop making them`, on: { click: turn(false) } }) : el('button', { type: 'button', text: tr`Make them`, on: { click: turn(true) } }));
}

async function connectLinear(input) {
  const err = $('[data-error-for="linearKey"]');
  if (err) err.textContent = '';
  const r = await api('POST', '/api/linear', { apiKey: input.value });
  if (r.data?.ok) {
    input.value = '';
    showToast(tr`Linear is connected. Its issues show in today's agenda at the next refresh.`);
    return loadLinear();
  }
  const message = said(r.data?.errors?.[0]?.message ?? r.data?.error) || tr`Could not connect Linear.`;
  if (err) err.textContent = message;
  else showToast(message, 'err');
}

async function removeLinear() {
  if (!(await confirmDialog(tr`Remove the Linear key?`, tr`Linear's issues leave the agenda at the next refresh. The key itself stays valid in Linear: revoke it there if you no longer need it.`, tr`Remove key`, true))) return;
  await api('POST', '/api/linear/remove');
  showToast(tr`The Linear key was removed from this PC.`);
  loadLinear();
}
