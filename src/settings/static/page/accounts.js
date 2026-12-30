// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Google screen (#/accounts): signing in, adding and removing accounts.

import { $, api, confirmDialog, el, fmtDate, SCREEN_NAMES, showToast, state, said, tr } from './core.js';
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
      showToast(tr`"${account}" is connected.`);
      // Its calendars and lists can be listed now.
      const g = await api('GET', `/api/google?account=${encodeURIComponent(account)}`);
      state.google[account] = g.data;
      if (!state.dirty.calendars) buildCalendarRows(), renderCalendars();
      if (!state.dirty.tasks) buildListRows(), renderLists();
    }
  }, 4000);
}

const hasClient = () => Boolean(state.settings?.oauth?.clientId && state.clientSecretSet);

/** Fills the client from the file Google Cloud gives. */
export async function readClientFile(e) {
  const info = $('#client-info');
  const file = e.target.files[0];
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    const c = json.installed ?? json.web;
    if (!c?.client_id || !c?.client_secret) throw new Error('not a client file');
    if (!json.installed) return void (info.textContent = tr`This is a Web application client: the sign-in needs a Desktop app client. Create one under Clients, and load its file.`);
    $('#new-client-id').value = c.client_id;
    $('#new-client-secret').value = c.client_secret;
    info.textContent = tr`✅ The file is good.`;
  } catch {
    info.textContent = tr`This isn't a Google client file: download it from Google Cloud, Google Auth Platform → Clients (the download button of a Desktop app client).`;
  }
}

/** One line per account: who it is, its state, its sign-in, its tasks, and what can be done. */
export function renderAccounts() {
  // Without a Google client yet (left for later in the setup), it's asked for with the first account.
  $('#new-client').hidden = hasClient();
  const box = $('#accounts-list');
  if (!state.accounts.length) return box.replaceChildren(el('p', { class: 'muted', text: tr`No accounts: NotesBook works without Google. Add one to see its events and tasks on each day.` }));
  const rows = state.accounts.map((a) => {
    const signin = [];
    let action = null;
    if (a.state === 'connected') {
      if (a.expiresAt) signin.push(el('div', { text: a.estimated ? tr`Expires around ${fmtDate(a.expiresAt)}` : tr`Expires on ${fmtDate(a.expiresAt)}`, title: tr`7 days after signing in, while the Google app is in Testing.` }));
      if (a.checkError) signin.push(el('div', { class: 'hint', text: tr`Couldn't check with Google just now: ${said(a.checkError)}` }));
    } else if (a.state === 'permission') {
      signin.push(el('div', { text: tr`Missing: ${(a.missingNames ?? []).map(said).join('; ')}.` }));
      action = el('button', { type: 'button', class: 'small', text: tr`Grant permission`, on: { click: () => signIn(a.key, 'grant') } });
    } else {
      signin.push(el('div', { text: tr`Expired or revoked.` }));
      action = el('button', { type: 'button', class: 'small', text: tr`Sign in`, on: { click: () => signIn(a.key, 'signin') } });
    }
    return el('tr', {},
      el('td', {}, el('strong', { text: a.key }), a.email ? el('div', { class: 'muted', text: a.email }) : null),
      el('td', {}, pill(a.state)),
      el('td', {}, ...signin),
      el('td', {}, el('a', { href: '#/tasks', text: a.taskSync ? tr`On` : tr`Off`, title: tr`Set on the Tasks screen` })),
      el('td', { class: 'actions' },
        action,
        a.state !== 'signin' ? el('button', { type: 'button', class: 'small secondary', text: tr`Disconnect`, on: { click: () => disconnectAccount(a.key) } }) : null,
        el('button', { type: 'button', class: 'small danger', text: tr`Remove`, title: tr`Remove this account from NotesBook`, on: { click: () => removeAccount(a.key) } })));
  });
  box.replaceChildren(el('table', { class: 'accounts' },
    el('thead', {}, el('tr', {}, ...[tr`Account`, tr`State`, tr`Sign-in`, tr`Tasks`, ''].map((t) => el('th', { text: t })))),
    el('tbody', {}, ...rows)));
}

/**
 * Google's page, in a window this page opens: it can then close itself once signed in. When the browser refuses the
 * window, NotesBook opens the page itself.
 */
async function openSignIn(account) {
  const to = window.open('', '_blank');
  const r = await api('POST', `/api/signin?account=${encodeURIComponent(account)}${to ? '&here=1' : ''}`).catch((e) => {
    to?.close();
    throw e;
  });
  if (to && r.data.url) {
    // Google's page has no business with this one.
    to.opener = null;
    to.location.href = r.data.url;
  } else to?.close();
  return r.status === 202;
}

export async function signIn(account, why) {
  if (await openSignIn(account)) {
    showToast(why === 'grant'
      ? tr`A browser tab opened to sign in "${account}". Choose that Google account and tick every permission. This page updates by itself.`
      : tr`A browser tab opened to sign in "${account}". Choose that Google account and allow every permission. This page updates by itself.`, 'ok', { stay: true });
    pollAfterSignIn(account);
  } else {
    showToast(tr`Could not start signing in "${account}".`, 'err');
  }
}

/** Account changes rewrite the settings: unsaved changes on other screens would then be refused. */
export function blockedByUnsaved() {
  const dirty = Object.keys(state.dirty).filter((p) => state.dirty[p]);
  if (!dirty.length) return false;
  showToast(tr`Save or discard your changes on ${dirty.map((p) => SCREEN_NAMES[p]).join(tr` and `)} first.`, 'err');
  return true;
}

export async function addAccount() {
  if (blockedByUnsaved()) return;
  const input = $('#new-account');
  clearErrors();
  const key = input.value.trim();
  const r = await api('POST', '/api/accounts/add', { key, here: true, ...(hasClient() ? {} : { clientId: $('#new-client-id').value, clientSecret: $('#new-client-secret').value }) });
  if (r.status !== 200) {
    showErrors(r.data.errors ?? [{ field: '', message: r.data.error ?? tr`Unknown error.` }], {});
    return;
  }
  input.value = $('#new-client-id').value = $('#new-client-secret').value = '';
  await loadAll();
  showToast(await openSignIn(key)
    ? tr`"${key}" was added. A browser tab opened to sign in: choose the Google account and allow every permission. Its calendars and lists then appear here, all off.`
    : tr`"${key}" was added. Sign in from the list above.`, 'ok', { stay: true });
  pollAfterSignIn(key);
}

export async function disconnectAccount(key) {
  const ok = await confirmDialog(tr`Disconnect "${key}"?`,
    [tr`NotesBook stops reading this account: its sign-in is revoked at Google and deleted from this PC. Its settings stay, so you can sign in again later.`],
    tr`Disconnect`, true);
  if (!ok) return;
  const r = await api('POST', '/api/accounts/disconnect', { key });
  await refreshAccounts();
  showToast(r.data.revoked ? tr`"${key}" is disconnected.` : tr`"${key}" is disconnected on this PC. Google couldn't be told: remove the app under your Google account's third-party access if you want.`);
}

export async function removeAccount(key) {
  if (blockedByUnsaved()) return;
  const usage = (await api('GET', `/api/accounts/usage?account=${encodeURIComponent(key)}`)).data;
  if (usage.onlyAccount) return showToast(tr`The only account can't be removed: add another one first.`, 'err');
  const uses = [];
  if (usage.calendars.length) uses.push(el('p', {}, tr`Its calendar settings: `, el('strong', { text: usage.calendars.join(', ') }), '.'));
  if (usage.taskLists.length) uses.push(el('p', {}, tr`Its synced task lists: `, el('strong', { text: usage.taskLists.join(', ') }), tr`. They stop syncing; their mirror notes and tagged lines stay in the vault as they are.`));
  const ok = await confirmDialog(tr`Remove "${key}"?`, [
    uses.length ? el('p', { text: tr`This account is used by:` }) : el('p', { text: tr`No calendar or task list uses this account.` }),
    ...uses,
    el('p', { text: tr`Its sign-in is revoked and deleted, and its settings are removed. Nothing changes in Google or in the vault.` }),
  ], tr`Remove account`, true);
  if (!ok) return;
  const r = await api('POST', '/api/accounts/remove', { key });
  if (r.status !== 200) return showToast(tr`Not removed: ${(r.data.errors ?? []).map((e) => said(e.message)).join(' ') || said(r.data.error)}`, 'err');
  await loadAll();
  showToast(tr`"${key}" was removed. The previous settings are kept as config.json.bak.`);
}
