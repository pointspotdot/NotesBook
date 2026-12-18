// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Accounts screen: signing in, adding and removing accounts.

import { $, api, confirmDialog, el, fmtDate, SCREEN_NAMES, showBanner, state } from './core.js';
import { current, discard } from './router.js';
import { buildCalendarRows, buildListRows, loadAll } from './load.js';
import { pill, renderOverview } from './overview.js';
import { renderWelcome } from './welcome.js';
import { renderCalendars } from './calendars.js';
import { renderLists } from './tasks.js';
import { clearErrors, showErrors } from './save.js';

export let pollTimer = null;

export async function refreshAccounts() {
  const r = await api('GET', '/api/accounts');
  const changed = JSON.stringify(r.data.map((a) => [a.key, a.state])) !== JSON.stringify(state.accounts.map((a) => [a.key, a.state]));
  state.accounts = r.data;
  renderAccounts();
  if (current === 'overview') renderOverview();
  if (current === 'welcome' && changed) renderWelcome();
  return changed;
}

/** After a sign-in starts: check every few seconds for 5 minutes, and show the new state when it comes. */
export function pollAfterSignIn(account) {
  clearInterval(pollTimer);
  const until = Date.now() + 5 * 60_000;
  pollTimer = setInterval(async () => {
    if (Date.now() > until) return clearInterval(pollTimer);
    const changed = await refreshAccounts().catch(() => false);
    const a = state.accounts.find((x) => x.key === account);
    if (changed && a?.state === 'connected') {
      clearInterval(pollTimer);
      showBanner(`"${account}" is connected.`);
      // Its calendars and lists can be listed now.
      const g = await api('GET', `/api/google?account=${encodeURIComponent(account)}`);
      state.google[account] = g.data;
      if (!state.dirty.calendars) buildCalendarRows(), renderCalendars();
      if (!state.dirty.tasks) buildListRows(), renderLists();
    }
  }, 4000);
}

export function renderAccounts() {
  const box = $('#accounts-list');
  if (!state.accounts.length) return box.replaceChildren(el('p', { class: 'muted', text: 'No accounts.' }));
  box.replaceChildren(...state.accounts.map((a) => {
    const note = [];
    let action = null;
    if (a.state === 'connected') {
      if (a.expiresAt) note.push(`Sign-in expires ${a.estimated ? 'around' : 'on'} ${fmtDate(a.expiresAt)} (7 days after signing in, while the Google app is in Testing).`);
      if (a.checkError) note.push(`Couldn't check with Google just now: ${a.checkError}`);
    } else if (a.state === 'permission') {
      note.push(`Missing: ${(a.missingNames ?? []).join('; ')}.`);
      action = el('button', { type: 'button', text: 'Grant permission', on: { click: () => signIn(a.key, 'grant') } });
    } else {
      note.push('The sign-in expired or was revoked.');
      action = el('button', { type: 'button', text: 'Sign in', on: { click: () => signIn(a.key, 'signin') } });
    }
    return el('div', { class: 'row' },
      el('div', { class: 'grow' },
        el('strong', { text: a.key }), a.email ? el('span', { class: 'muted', text: `  ${a.email}` }) : null,
        el('div', { class: 'hint', text: note.join(' ') }),
        el('div', { class: 'hint', text: `Tasks ${a.taskSync ? 'on' : 'off'} (see Tasks).` })),
      pill(a.state),
      action,
      a.state !== 'signin' ? el('button', { type: 'button', class: 'secondary', text: 'Disconnect', on: { click: () => disconnectAccount(a.key) } }) : null,
      el('button', { type: 'button', class: 'danger', text: 'Remove account', on: { click: () => removeAccount(a.key) } }));
  }));
}

export async function signIn(account, why) {
  const r = await api('POST', `/api/signin?account=${encodeURIComponent(account)}`);
  if (r.status === 202) {
    showBanner(why === 'grant'
      ? `A browser tab opened to sign in "${account}". Choose that Google account and tick every permission. This page updates by itself.`
      : `A browser tab opened to sign in "${account}". Choose that Google account and allow every permission. This page updates by itself.`);
    pollAfterSignIn(account);
  } else {
    showBanner(`Could not start signing in "${account}".`, 'err');
  }
}

/** Account changes rewrite the settings: unsaved changes on other screens would then be refused. */
export function blockedByUnsaved() {
  const dirty = Object.keys(state.dirty).filter((p) => state.dirty[p]);
  if (!dirty.length) return false;
  showBanner(`Save or discard your changes on ${dirty.map((p) => SCREEN_NAMES[p]).join(' and ')} first.`, 'err');
  return true;
}

export async function addAccount() {
  if (blockedByUnsaved()) return;
  const input = $('#new-account');
  clearErrors();
  const key = input.value.trim();
  const r = await api('POST', '/api/accounts/add', { key });
  if (r.status !== 200) {
    showErrors(r.data.errors ?? [{ field: '', message: r.data.error ?? 'Unknown error.' }], {});
    return;
  }
  input.value = '';
  await loadAll();
  showBanner(r.data.signingIn
    ? `"${key}" was added. A browser tab opened to sign in: choose the Google account and allow every permission. Its calendars and lists then appear here, all off.`
    : `"${key}" was added. Sign in from the list above.`);
  pollAfterSignIn(key);
}

export async function disconnectAccount(key) {
  const ok = await confirmDialog(`Disconnect "${key}"?`,
    ['NotesBook stops reading this account: its sign-in is revoked at Google and deleted from this PC. Its settings stay, so you can sign in again later.'],
    'Disconnect', true);
  if (!ok) return;
  const r = await api('POST', '/api/accounts/disconnect', { key });
  await refreshAccounts();
  showBanner(r.data.revoked ? `"${key}" is disconnected.` : `"${key}" is disconnected on this PC. Google couldn't be told: remove the app under your Google account's third-party access if you want.`);
}

export async function removeAccount(key) {
  if (blockedByUnsaved()) return;
  const usage = (await api('GET', `/api/accounts/usage?account=${encodeURIComponent(key)}`)).data;
  if (usage.onlyAccount) return showBanner("The only account can't be removed: add another one first.", 'err');
  const uses = [];
  if (usage.calendars.length) uses.push(el('p', {}, 'Its calendar settings: ', el('strong', { text: usage.calendars.join(', ') }), '.'));
  if (usage.taskLists.length) uses.push(el('p', {}, 'Its synced task lists: ', el('strong', { text: usage.taskLists.join(', ') }), '. They stop syncing; their mirror notes and tagged lines stay in the vault as they are.'));
  const ok = await confirmDialog(`Remove "${key}"?`, [
    uses.length ? el('p', { text: 'This account is used by:' }) : el('p', { text: 'No calendar or task list uses this account.' }),
    ...uses,
    el('p', { text: 'Its sign-in is revoked and deleted, and its settings are removed. Nothing changes in Google or in the vault.' }),
  ], 'Remove account', true);
  if (!ok) return;
  const r = await api('POST', '/api/accounts/remove', { key });
  if (r.status !== 200) return showBanner(`Not removed: ${(r.data.errors ?? []).map((e) => e.message).join(' ') || r.data.error}`, 'err');
  await loadAll();
  showBanner(`"${key}" was removed. The previous settings are kept as config.json.bak.`);
}
