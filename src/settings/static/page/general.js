// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the General screen, and moving the settings to another PC.

import { $, api, confirmDialog, el, fmtTime, markDirty, SCREEN_NAMES, showBanner, state } from './core.js';
import { loadAll } from './load.js';
import { pill } from './overview.js';

export const GENERAL = ['vaultPath', 'refreshMinutes', 'tray', 'language', 'apkFolder', 'vaultSync', 'syncCommand'];
export const LANGUAGE_NAMES = { en: 'English', pt: 'Português' };
/** The groups open on the screen, kept while the page is open (as on Vault structure). */
const opened = new Set();

export function renderGeneral() {
  const s = state.settings;
  const g = (state.general = { ...Object.fromEntries(GENERAL.map((k) => [k, s[k]])), clientId: s.oauth?.clientId, newClientSecret: '' });
  /** Each group's summary line and how to write it, redone when a value changes. */
  const summaries = [];
  const changed = () => {
    markDirty('general');
    for (const [span, write] of summaries) span.textContent = write();
  };
  const field = (label, path, input, hint) => {
    input.dataset.field = path;
    const control = input.matches('input, select') ? input : input.querySelector('input, select');
    control.id = `f-${path}`;
    return el('div', { class: 'field two-col' },
      el('div', { class: 'field-label' }, el('label', { text: label, for: control.id }), hint ? el('div', { class: 'hint', text: hint }) : null),
      el('div', { class: 'field-input' }, input));
  };
  const text = (key, value, type = 'text') =>
    el('input', { type, value: value ?? '', size: 60, on: { input: (e) => { g[key] = type === 'number' ? (e.target.value === '' ? undefined : Number(e.target.value)) : e.target.value; changed(); } } });
  const tray = el('input', { type: 'checkbox', checked: s.tray !== false, on: { change: (e) => { g.tray = e.target.checked; changed(); } } });
  // Vault sync: the method, and the command the phone app runs (empty: the method's own, shown as the placeholder).
  const methods = state.vaultSyncMethods ?? {};
  const syncAbout = el('div', { class: 'hint' });
  const command = text('syncCommand', s.syncCommand ?? '');
  const showSync = () => {
    const m = methods[g.vaultSync ?? 'syncthing'] ?? {};
    syncAbout.textContent = `${m.about ?? ''} Changeable any time: NotesBook.json tells the phone app at the next refresh.`;
    command.placeholder = m.command ?? 'None: Open Home only opens Obsidian';
  };
  const sync = el('select', { on: { change: (e) => { g.vaultSync = e.target.value; showSync(); changed(); } } },
    ...Object.entries(methods).map(([v, m]) => el('option', { value: v, text: m.label, selected: (s.vaultSync ?? 'syncthing') === v })));
  showSync();
  const secret = el('input', { type: 'password', value: '', size: 40, autocomplete: 'new-password', placeholder: state.clientSecretSet ? 'Leave empty to keep the current one' : 'Required', on: { input: (e) => { g.newClientSecret = e.target.value; changed(); } } });
  /** A group that folds; `summary` says what's set, on its line (as on Vault structure and Notifications). */
  const group = (title, summary, ...children) => {
    const line = el('span', { class: 'group-summary muted', text: summary() });
    summaries.push([line, summary]);
    const d = el('details', { class: 'group', open: opened.has(title), 'data-title': title },
      el('summary', {}, el('strong', { text: title }), line), ...children);
    d.addEventListener('toggle', () => (d.open ? opened.add(title) : opened.delete(title)));
    return d;
  };
  const setOrNot = (set) => (set ? 'set' : 'not set');
  const groups = [
    group('Vault', () => `${g.vaultPath?.trim() || 'No vault folder'} · ${LANGUAGE_NAMES[g.language ?? 'en'] ?? g.language}`,
      field('Vault folder', 'vaultPath', text('vaultPath', s.vaultPath), 'The folder that has the .obsidian folder.'),
      field('Language of what NotesBook writes', 'language',
        el('select', { on: { change: (e) => { g.language = e.target.value; changed(); } } },
          ...Object.entries(LANGUAGE_NAMES).map(([v, label]) => el('option', { value: v, text: label, selected: (s.language ?? 'en') === v }))),
        "The agenda, event notes, the review and the warnings, from the next refresh. Notes already written keep their text, and the event notes' property names don't change.")),
    group('Service', () => `Every ${g.refreshMinutes ?? 5} min · tray icon ${g.tray === false ? 'off' : 'on'}`,
      field('Refresh', 'refreshMinutes', el('span', { class: 'inline-number' }, 'Every ', (() => { const i = text('refreshMinutes', s.refreshMinutes ?? 5, 'number'); i.min = '1'; i.classList.add('narrow'); i.removeAttribute('size'); return i; })(), ' minutes'),
        'How often the agenda, the calendars and the tasks are refreshed. The tray menu\'s Refresh now does it at once.'),
      field('Tray icon', 'tray', el('label', {}, tray, ' Show the tray icon'), 'Turning it off doesn\'t stop the service.')),
    group('Phone', () => `${methods[g.vaultSync ?? 'syncthing']?.label ?? g.vaultSync} · APK to ${g.apkFolder?.trim() || 'NotesBook-os, next to the vault'}`,
      field('Vault sync', 'vaultSync', el('div', {}, sync, syncAbout), 'How the vault reaches the phone.'),
      field('Sync now command', 'syncCommand', command,
        'What the phone app\'s Open Home runs in Obsidian (with the Advanced URI plugin) to send its files to the PC: a command id, "plugin:command". Empty: the one shown, for the vault sync chosen.'),
      field('APK folder', 'apkFolder', text('apkFolder', s.apkFolder ?? ''), 'Where "Copy the app" puts the phone app. Outside the vault; empty: a NotesBook-os folder next to the vault.')),
    group('Google', () => `Client ID ${setOrNot(g.clientId?.trim())} · client secret ${setOrNot(state.clientSecretSet || g.newClientSecret)}`,
      el('p', { class: 'hint', text: 'Your own Google Cloud project\'s OAuth client, which every account signs in through (Getting started has the steps).' }),
      field('Client ID', 'oauth.clientId', text('clientId', s.oauth?.clientId)),
      field('Client secret', 'oauth.clientSecret',
        el('div', {}, secret, ' ', el('span', { class: `pill ${state.clientSecretSet ? 'ok' : 'warn'}`, text: state.clientSecretSet ? 'set' : 'not set' })),
        'Never shown here. Type one only to replace it.')),
  ];
  const setAll = (open) => groups.forEach((d) => (d.open = open));
  $('#general-form').replaceChildren(
    el('div', { class: 'group-tools' },
      el('button', { type: 'button', class: 'link', text: 'Open all', on: { click: () => setAll(true) } }),
      el('button', { type: 'button', class: 'link', text: 'Fold all', on: { click: () => setAll(false) } })),
    ...groups,
  );
}

// --- Moving the settings to another PC ----------------------------------------------------------------------

/** Downloads the settings as a file (what's saved: unsaved changes on the screens aren't in it). */
export async function exportSettingsFile() {
  const includeClientSecret = $('#export-secret').checked;
  const r = await api('POST', '/api/settings/export', { includeClientSecret });
  if (r.status !== 200) return showBanner(`Could not export: ${r.data.error ?? 'unknown error'}.`, 'err');
  const blob = new Blob([JSON.stringify(r.data, null, 2) + '\n'], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `notesbook-settings-${r.data.exportedAt.slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  const unsaved = Object.entries(state.dirty).filter(([, d]) => d).map(([p]) => SCREEN_NAMES[p] ?? p);
  showBanner(
    `Settings exported${r.data.includesClientSecret ? ', with the client secret: keep the file like a password' : ''}.` +
      (unsaved.length ? ` Unsaved changes on ${unsaved.join(', ')} aren't in it.` : ''),
  );
}

/** One way this vault's Obsidian settings differ from the file's. */
export const obsidianDifference = (d) =>
  el('li', {}, el('strong', { text: d.about }), `: ${d.message}`,
    d.settings ? el('div', { class: 'hint', text: d.settings.slice(0, 12).join(', ') + (d.settings.length > 12 ? `, and ${d.settings.length - 12} more` : '') }) : null);

/** Reads the chosen file, shows what importing it would change, and imports it when confirmed. */
export async function importSettingsFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return showBanner(`Not imported: ${file.name} isn't a NotesBook settings file.`, 'err');
  }
  const p = await api('POST', '/api/settings/import/preview', { file: data });
  if (p.status !== 200) return showBanner(`Not imported: ${p.data.error ?? 'unknown error'}`, 'err');
  const v = p.data;
  if (!v.ok) return showBanner(`Not imported: with this PC's folders, the file's settings have problems. ${v.errors.map((e) => e.message).join(' ')}`, 'err');
  const body = [
    `Exported ${fmtTime(v.exportedAt)}. ${v.changes.length ? `It changes: ${v.changes.join(', ')}.` : 'It changes nothing: the settings are the same.'}`,
    'This PC keeps its vault and APK folders' + (v.includesClientSecret ? '.' : ', and its Google OAuth client secret.') + ' The previous settings are kept as config.json.bak.',
    ...v.notes,
    v.obsidian.length
      ? el('div', {}, el('p', { text: "This vault's Obsidian settings differ from the file's. Importing doesn't change them: change them in Obsidian if you want them the same." }), el('ul', {}, v.obsidian.map(obsidianDifference)))
      : null,
  ];
  if (!(await confirmDialog('Import these settings?', body, 'Import'))) return;
  const r = await api('POST', '/api/settings/import', { file: data, version: v.version });
  if (r.status === 200) {
    await loadAll();
    showBanner('Imported. Sign in to each Google account on this PC if the Accounts screen asks. The service uses the settings at its next refresh.');
  } else if (r.status === 409) {
    showBanner('Not imported: the settings were changed elsewhere meanwhile. Try again.', 'err');
  } else {
    showBanner(`Not imported: ${(r.data.errors ?? []).map((e) => e.message).join(' ') || r.data.error || 'unknown error'}`, 'err');
  }
}

/** The vault's Obsidian plugins and their settings, as the export file has them. */
export async function loadObsidianPlugins() {
  const box = $('#obsidian-plugins');
  const r = await api('GET', '/api/obsidian');
  if (r.status !== 200) return box.replaceChildren(el('p', { class: 'error', text: r.data.error ?? 'Could not read them.' }));
  const o = r.data;
  if (!o) return box.replaceChildren(el('p', { class: 'muted', text: 'This vault has no .obsidian folder: open it in Obsidian once.' }));
  const json = (v) => el('pre', {}, el('code', { text: JSON.stringify(v, null, 2) }));
  const on = o.plugins.filter((p) => p.enabled).length;
  $('#obsidian-summary').textContent = `${o.plugins.length} community ${o.plugins.length === 1 ? 'plugin' : 'plugins'}, ${on} on · ${o.corePlugins.length} core plugins on`;
  box.replaceChildren(
    el('p', {}, el('strong', { text: 'Core plugins on: ' }), o.corePlugins.length ? o.corePlugins.join(', ') : 'none'),
    o.plugins.length ? null : el('p', { class: 'muted', text: 'No community plugins installed.' }),
    ...o.plugins.map((p) =>
      el('details', { class: 'plugin' },
        el('summary', {}, el('strong', { text: p.name }), p.version ? ` ${p.version} ` : ' ', el('span', { class: `pill ${p.enabled ? 'ok' : 'off'}`, text: p.enabled ? 'on' : 'off' })),
        p.note ? el('p', { class: 'hint', text: p.note }) : p.settings === null ? el('p', { class: 'hint', text: 'No settings changed from its defaults.' }) : json(p.settings))),
    Object.keys(o.files).length
      ? el('details', { class: 'plugin' }, el('summary', {}, el('strong', { text: "Obsidian's own settings" })),
        ...Object.entries(o.files).map(([f, v]) => el('div', {}, el('h3', { text: f }), json(v))))
      : null,
  );
}
