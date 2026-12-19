// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: Linear's card on the Accounts screen.

import { $, api, confirmDialog, el, showBanner } from './core.js';
import { pill } from './overview.js';

/** Linear's card on the Accounts screen: connected (as whom), or a field for the API key. */
export async function loadLinear() {
  const box = $('#linear');
  const r = await api('GET', '/api/linear').catch(() => null);
  if (!r || r.status !== 200) return box.replaceChildren(el('p', { class: 'muted', text: "Couldn't read Linear's state." }));
  const d = r.data;
  const about = el('p', { class: 'hint' },
    'The Linear issues assigned to you that are in progress, or due today or earlier, are listed with your tasks in the daily note’s agenda. Ticking one there marks it done in Linear. ',
    el('a', { href: '#/help/linear', text: 'More about Linear' }), '.');
  if (d.connected && d.state === 'connected') {
    const who = [d.viewer.name, d.viewer.organization].filter(Boolean).join(', ');
    return box.replaceChildren(about, el('div', { class: 'row' },
      el('div', { class: 'grow' }, el('strong', { text: 'Linear' }), who ? el('span', { class: 'muted', text: `  ${who}` }) : null,
        el('div', { class: 'hint', text: 'Connected with your personal API key, kept on this PC only.' })),
      pill('connected'),
      el('button', { type: 'button', class: 'danger', text: 'Remove key', on: { click: removeLinear } })));
  }
  const input = el('input', { type: 'password', id: 'linear-key', 'data-field': 'linearKey', placeholder: 'lin_api_…', autocomplete: 'off', spellcheck: 'false' });
  const problem = d.connected
    ? el('p', { class: 'notice', text: d.state === 'refused' ? 'Linear refused the saved key (revoked, or API keys were turned off for the workspace). Enter a new one.' : `Couldn't reach Linear just now: ${d.error}` })
    : null;
  box.replaceChildren(about, problem ?? '',
    el('div', { class: 'field' },
      el('label', { for: 'linear-key', text: 'Personal API key' }),
      input,
      el('div', { class: 'hint' }, 'Make one in Linear: Settings → Account → Security & Access → Personal API keys (',
        el('a', { href: d.keysPage, text: 'open it' }), '). It’s kept on this PC only: never in the vault or a settings export.'),
      el('div', { class: 'error', 'data-error-for': 'linearKey' })),
    el('div', { class: 'actions' },
      el('button', { type: 'button', text: 'Connect', on: { click: () => connectLinear(input) } }),
      d.connected ? el('button', { type: 'button', class: 'danger', text: 'Remove key', on: { click: removeLinear } }) : ''));
}

async function connectLinear(input) {
  const err = $('[data-error-for="linearKey"]');
  if (err) err.textContent = '';
  const r = await api('POST', '/api/linear', { apiKey: input.value });
  if (r.data?.ok) {
    input.value = '';
    showBanner(`Linear is connected${r.data.viewer?.name ? ` as ${r.data.viewer.name}` : ''}. Its issues show in today's agenda at the next refresh.`);
    return loadLinear();
  }
  const message = r.data?.errors?.[0]?.message ?? 'Could not connect Linear.';
  if (err) err.textContent = message;
  else showBanner(message, 'err');
}

async function removeLinear() {
  if (!(await confirmDialog('Remove the Linear key?', 'Linear’s issues leave the agenda at the next refresh. The key itself stays valid in Linear: revoke it there if you no longer need it.', 'Remove key', true))) return;
  await api('POST', '/api/linear/remove');
  showBanner('The Linear key was removed from this PC.');
  loadLinear();
}
