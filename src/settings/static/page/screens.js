// SPDX-License-Identifier: GPL-3.0-or-later
// The settings screens' buttons, and their first load: for the settings page (page.js) and for the notebook's Settings
// divider (notebooksettings.js), which shows the same screens.

import { $, api, chooseTheme, clearToast, showToast, state, tr } from './core.js';
import { current } from './router.js';
import { loadAll } from './load.js';
import { addAccount, readClientFile } from './accounts.js';
import { exportSettingsFile, importSettingsFile, loadObsidianPlugins } from './general.js';
import { save } from './save.js';
import { checkVaultAgain, updateVaultCount } from './vault.js';
import { loadPhone } from './phone.js';
import { loadLog, logFilter, openLogFile, renderLog } from './log.js';

/** Once the screens' HTML is in the page. */
export function wireScreens() {
  document.querySelectorAll('.savebar').forEach((bar) => bar.querySelector('.save').addEventListener('click', () => save(bar.dataset.part)));
  document.querySelectorAll('[data-theme-choice]').forEach((b) => b.addEventListener('click', () => chooseTheme(b.dataset.themeChoice)));
  $('#add-account').addEventListener('click', addAccount);
  $('#new-client-file').addEventListener('change', readClientFile);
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
}

export function loadScreens() {
  loadAll().catch((e) => e.message !== 'expired' && showToast(tr`Could not load the settings: ${e.message}`, 'err'));
  if (current !== 'vault') api('GET', '/api/vault-check').then((r) => { state.vault = r.data; updateVaultCount(); }).catch(() => {});
}
