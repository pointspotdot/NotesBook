// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page. Plain JavaScript; everything from Google or the vault is inserted as
// text (never as HTML), except the help pages, which the service renders from docs/ and escapes.
//
// Screens, one per hash route (#/overview, #/accounts, …, #/help/<doc>), so Back and reloading work.
// Calendars, Tasks, Vault structure, Habits and General each save their own part of the settings with their own Save button.
//
// The code is in page/, one module per screen (core.js: what they share). This module wires up the page and
// starts it.

import { $, anyDirty, api, applyTheme, chooseTheme, clearToast, showToast, state } from './page/core.js';
import { current, route } from './page/router.js';
import { loadAll } from './page/load.js';
import { addAccount } from './page/accounts.js';
import { exportSettingsFile, importSettingsFile, loadObsidianPlugins } from './page/general.js';
import { save } from './page/save.js';
import { checkVaultAgain, updateVaultCount } from './page/vault.js';
import { loadPhone } from './page/phone.js';
import { loadLog, logFilter, openLogFile, renderLog } from './page/log.js';

document.querySelectorAll('.savebar').forEach((bar) => bar.querySelector('.save').addEventListener('click', () => save(bar.dataset.part)));
document.querySelectorAll('[data-theme-choice]').forEach((b) => b.addEventListener('click', () => chooseTheme(b.dataset.themeChoice)));
$('#add-account').addEventListener('click', addAccount);
$('#new-account').addEventListener('keydown', (e) => e.key === 'Enter' && addAccount());
$('#vault-refresh').addEventListener('click', (e) => checkVaultAgain(e.currentTarget));
$('#obsidian-refresh').addEventListener('click', loadObsidianPlugins);
$('#export-settings').addEventListener('click', exportSettingsFile);
$('#import-settings').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  e.target.value = ''; // the same file can be chosen again
  if (f) importSettingsFile(f);
});
$('#phone-refresh').addEventListener('click', () => { clearToast(); loadPhone(); });
$('#log-refresh').addEventListener('click', () => { clearToast(); loadLog(true); });
$('#log-search').addEventListener('input', (e) => { logFilter.search = e.target.value; renderLog(); });
$('#log-open').addEventListener('click', openLogFile);
window.addEventListener('hashchange', () => route().catch(() => {}));
window.addEventListener('beforeunload', (e) => {
  if (anyDirty()) e.preventDefault();
});
try {
  applyTheme(localStorage.getItem('notesbook-os-theme') ?? 'system');
} catch {
  applyTheme('system');
}
route().catch(() => {});
loadAll().catch((e) => e.message !== 'expired' && showToast(`Could not load the settings: ${e.message}`, 'err'));
if (current !== 'vault') api('GET', '/api/vault-check').then((r) => { state.vault = r.data; updateVaultCount(); }).catch(() => {});
