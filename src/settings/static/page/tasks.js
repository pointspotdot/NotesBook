// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Tasks screen.

import { $, confirmDialog, el, markDirty, state, tr } from './core.js';
import { accountNotice, accountSection } from './calendars.js';

/** The accounts folded on this screen (kept while the page is open, across redraws). */
const folded = new Set();

export async function toggleTasks(key, on, input) {
  if (!on) {
    const synced = state.listRows.filter((r) => r.account === key && r.synced);
    if (synced.length) {
      const ok = await confirmDialog(tr`Turn Tasks off for "${key}"?`, [
        el('p', {}, tr`These lists will stop syncing: `, el('strong', { text: synced.map((r) => r.note || r.title).join(', ') }), '.'),
        el('p', { text: tr`Their mirror notes and the tagged lines in your notes stay in the vault untouched, and nothing changes in Google. This account's tasks also leave the daily agenda.` }),
        el('p', { class: 'muted', text: tr`It takes effect when you save this screen.` }),
      ], tr`Turn off`);
      if (!ok) {
        input.checked = true;
        return;
      }
      for (const r of synced) r.synced = false;
    }
    state.syncNewLists[key] = false;
  }
  state.taskSync[key] = on;
  renderLists();
  markDirty('tasks');
}

export function renderLists() {
  const box = $('#tasklists-list');
  box.replaceChildren();
  for (const a of state.settings.accounts ?? []) {
    const on = state.taskSync[a.key];
    const sw = el('input', { type: 'checkbox', role: 'switch', checked: on, on: { change: (e) => toggleTasks(a.key, e.target.checked, e.target) } });
    const rows = state.listRows.filter((r) => r.account === a.key);
    const synced = rows.filter((r) => r.synced).length;
    const sec = accountSection(a.key, !on ? tr`Tasks off` : rows.length ? tr`${synced} of ${rows.length} list${rows.length === 1 ? '' : 's'} synced` : tr`Tasks on`, folded);
    box.append(sec);
    sec.append(el('div', { class: 'account-switch' }, el('label', { class: 'switch' }, sw, el('span', { text: tr`Tasks` }))));
    if (!on) sec.append(el('p', { class: 'muted', text: tr`Tasks are off: this account's lists aren't in the daily agenda and can't be synced. Turning them on doesn't sync any list by itself.` }));
    else sec.append(newListsOption(a.key));
    sec.append(accountNotice(a.key, tr`task lists`) ?? '');
    if (!rows.length) {
      sec.append(el('p', { class: 'muted', text: tr`No task lists.` }));
      continue;
    }
    const tbody = el('tbody');
    for (const r of rows) {
      const input = (prop, placeholder) => {
        const i = el('input', { type: 'text', value: r[prop], placeholder, 'aria-label': placeholder, disabled: !on || !r.synced, on: { input: (e) => { r[prop] = e.target.value; markDirty('tasks'); } } });
        i.dataset.field = `list:${r.id}:${prop}`;
        return i;
      };
      const rec = el('input', { type: 'checkbox', checked: r.recurring, 'aria-label': tr`Recurring`, disabled: !on || !r.synced, on: { change: (e) => { r.recurring = e.target.checked; markDirty('tasks'); } } });
      const synced = el('input', {
        type: 'checkbox', checked: r.synced, disabled: !on, 'aria-label': tr`Synced`,
        on: { change: (e) => {
          r.synced = e.target.checked;
          if (r.synced && !r.key) r.key = suggestKey(r.title);
          if (r.synced && !r.note) r.note = r.title.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[\\/:*?"<>|#^[\]]/g, '').trim() || r.key;
          renderLists();
          markDirty('tasks');
        } },
      });
      synced.dataset.field = `list:${r.id}:account`;
      tbody.append(el('tr', { class: on ? '' : 'disabled' },
        el('td', { class: 'center' }, synced),
        el('td', { text: r.title }),
        el('td', {}, el('span', { class: 'muted', text: '#gtask/' }), input('key', tr`tag`)),
        el('td', {}, input('note', tr`mirror note`)),
        el('td', { class: 'center' }, rec)));
    }
    sec.append(el('table', {}, el('thead', {}, el('tr', {},
      el('th', { class: 'center', text: tr`Synced` }), el('th', { text: tr`List in Google` }), el('th', { text: tr`Tag` }), el('th', { text: tr`Mirror note` }), el('th', { class: 'center', text: tr`Recurring` }))), tbody));
  }
}

/** "Sync new lists": turning it on also ticks the account's lists that are there now (untick the ones to leave out). */
export function newListsOption(key) {
  const box = el('input', {
    type: 'checkbox', checked: state.syncNewLists[key], 'aria-label': tr`Sync new lists`,
    on: { change: (e) => {
      state.syncNewLists[key] = e.target.checked;
      if (e.target.checked) {
        for (const r of state.listRows) {
          if (r.account !== key || r.synced || !r.fromGoogle) continue;
          r.synced = true;
          if (!r.key) r.key = suggestKey(r.title);
          if (!r.note) r.note = r.title.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[\\/:*?"<>|#^[\]]/g, '').trim() || r.key;
        }
      }
      renderLists();
      markDirty('tasks');
    } },
  });
  box.dataset.field = `syncNewLists:${key}`;
  return el('div', { class: 'field' },
    el('label', {}, box, tr` Sync new lists`),
    el('div', { class: 'hint', text: tr`Lists added to this account in Google later are synced as they appear, each with a tag and a mirror note from its name. Turning this on ticks the lists that are there now; untick any you want to leave out.` }));
}

export function suggestKey(title) {
  const k = title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return k && !/^\d+$/.test(k) ? k : 'lista';
}
