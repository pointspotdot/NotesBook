// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the General screen, and moving the settings to another PC.

import { $, api, confirmDialog, el, fmtTime, markDirty, SCREEN_NAMES, showToast, state, said, tr } from './core.js';
import { loadAll } from './load.js';
import { pill } from './overview.js';

export const GENERAL = ['vaultPath', 'refreshMinutes', 'tray', 'language', 'apkFolder', 'vaultSync', 'syncCommand', 'backupFolder', 'backupKeep'];
/** The screen's groups, in order. */
export const GROUPS = ['vault', 'backup', 'service', 'phone', 'google'];
export const LANGUAGE_NAMES = { en: 'English', pt: 'Português' };
/** The groups open on the screen, kept while the page is open (as on Folders and notes). */
const opened = new Set();
/** Opens a group, on the screen or for when it's drawn: `id` is one of GROUPS, or "move". */
export function openGroup(id) {
  if (GROUPS.includes(id)) opened.add(id);
  const d = id === 'move' ? $('#general-move') : document.querySelector(`#general-form [data-group="${id}"]`);
  if (d) d.open = true;
}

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
    syncAbout.textContent = tr`${said(m.about) ?? ''} Changeable any time: NotesBook.json tells the phone app at the next refresh.`;
    command.placeholder = m.command ?? tr`None: Open Home only opens Obsidian`;
  };
  const sync = el('select', { on: { change: (e) => { g.vaultSync = e.target.value; showSync(); changed(); } } },
    ...Object.entries(methods).map(([v, m]) => el('option', { value: v, text: said(m.label), selected: (s.vaultSync ?? 'syncthing') === v })));
  showSync();
  const secret = el('input', { type: 'password', value: '', size: 40, autocomplete: 'new-password', placeholder: state.clientSecretSet ? tr`Leave empty to keep the current one` : tr`Required`, on: { input: (e) => { g.newClientSecret = e.target.value; changed(); } } });
  /** A group that folds; `summary` says what's set, on its line (as on Folders and notes and Notifications). */
  const group = (id, title, summary, ...children) => {
    const line = el('span', { class: 'group-summary muted', text: summary() });
    summaries.push([line, summary]);
    const d = el('details', { class: 'group', open: opened.has(id), 'data-title': title, 'data-group': id },
      el('summary', {}, el('strong', { text: title }), line), ...children);
    d.addEventListener('toggle', () => (d.open ? opened.add(id) : opened.delete(id)));
    return d;
  };
  const keep = text('backupKeep', s.backupKeep ?? 14, 'number');
  keep.min = '1';
  keep.classList.add('narrow');
  keep.removeAttribute('size');
  const setOrNot = (set) => (set ? tr`set` : tr`not set`);
  const groups = [
    group('vault', tr`Vault`, () => `${g.vaultPath?.trim() || tr`No vault folder`} · ${LANGUAGE_NAMES[g.language ?? 'en'] ?? g.language}`,
      field(tr`Vault folder`, 'vaultPath', text('vaultPath', s.vaultPath), tr`The folder your notes are in.`),
      field(tr`Language of what NotesBook writes`, 'language',
        el('select', { on: { change: (e) => { g.language = e.target.value; changed(); } } },
          ...Object.entries(LANGUAGE_NAMES).map(([v, label]) => el('option', { value: v, text: label, selected: (s.language ?? 'en') === v }))),
        tr`The agenda, event notes, the review and the warnings, from the next refresh. Notes already written keep their text, and the event notes' property names don't change.`)),
    group('backup', tr`Backup`, () => g.backupFolder?.trim() || tr`Off`,
      field(tr`Backup folder`, 'backupFolder', text('backupFolder', s.backupFolder ?? ''),
        tr`Once a day, the whole vault and these settings are copied to a new folder in this one. Choose another disk if you can: a copy on the same one is lost with it. Outside the vault; empty: no copies.`),
      field(tr`Copies to keep`, 'backupKeep', keep, tr`The oldest are deleted when there are more.`),
      el('p', { class: 'hint', id: 'backup-state' })),
    group('service', tr`Service`, () => tr`Every ${g.refreshMinutes ?? 5} min · tray icon ${g.tray === false ? tr`off` : tr`on`}`,
      field(tr`Refresh`, 'refreshMinutes', el('span', { class: 'inline-number' }, tr`Every `, (() => { const i = text('refreshMinutes', s.refreshMinutes ?? 5, 'number'); i.min = '1'; i.classList.add('narrow'); i.removeAttribute('size'); return i; })(), tr` minutes`),
        tr`How often the agenda, the calendars and the tasks are refreshed. The tray menu's Refresh now does it at once.`),
      field(tr`Tray icon`, 'tray', el('label', {}, tray, tr` Show the tray icon`), tr`Turning it off doesn't stop the service.`)),
    group('phone', tr`Phone`, () => tr`${methods[g.vaultSync ?? 'syncthing']?.label ? said(methods[g.vaultSync ?? 'syncthing'].label) : g.vaultSync} · APK to ${g.apkFolder?.trim() || tr`NotesBook-os, next to the vault`}`,
      field(tr`Vault sync`, 'vaultSync', el('div', {}, sync, syncAbout), tr`How the vault reaches the phone.`),
      field(tr`Sync now command`, 'syncCommand', command,
        tr`What the phone app's Open Home runs in Obsidian (with the Advanced URI plugin) to send its files to the PC: a command id, "plugin:command". Empty: the one shown, for the vault sync chosen.`),
      field(tr`APK folder`, 'apkFolder', text('apkFolder', s.apkFolder ?? ''), tr`Where "Copy the app" puts the phone app. Outside the vault; empty: a NotesBook-os folder next to the vault.`)),
    group('google', 'Google', () => tr`Client ID ${setOrNot(g.clientId?.trim())} · client secret ${setOrNot(state.clientSecretSet || g.newClientSecret)}`,
      el('p', { class: 'hint', text: tr`Your own Google Cloud project's OAuth client, which every account signs in through (Getting started has the steps).` }),
      field(tr`Client ID`, 'oauth.clientId', text('clientId', s.oauth?.clientId)),
      field(tr`Client secret`, 'oauth.clientSecret',
        el('div', {}, secret, ' ', el('span', { class: `pill ${state.clientSecretSet ? 'ok' : 'warn'}`, text: state.clientSecretSet ? tr`set` : tr`not set` })),
        tr`Never shown here. Type one only to replace it.`)),
  ];
  const setAll = (open) => groups.forEach((d) => (d.open = open));
  $('#general-form').replaceChildren(
    el('div', { class: 'group-tools' },
      el('button', { type: 'button', class: 'link', text: tr`Open all`, on: { click: () => setAll(true) } }),
      el('button', { type: 'button', class: 'link', text: tr`Fold all`, on: { click: () => setAll(false) } })),
    ...groups,
  );
  void loadBackupState();
}

/** Under the backup's fields: the last copy, or why there is none. Read again while one is awaited and the line is in sight. */
export async function loadBackupState() {
  const r = await api('GET', '/api/backup');
  const line = $('#backup-state');
  if (!line || r.status !== 200) return;
  const { folder, making, last, failed } = r.data;
  const why = { unreachable: tr`the folder can't be reached or written in`, full: tr`the disk is full`, emptyVault: tr`the vault has no files` };
  line.textContent = !folder ? '' : [
    making ? tr`A copy is being made now.` : failed ? tr`The last try, ${fmtTime(failed.at)}, failed: ${why[failed.reason] ?? failed.message}. It tries again every hour.` : '',
    last ? tr`Last copy: ${fmtTime(last.at)}, ${last.files} files, in ${last.dir}.` : making || failed ? '' : tr`The first copy is made in a moment.`,
    last?.missed ? tr`${last.missed} files could not be read.` : '',
  ].filter(Boolean).join(' ');
  if (folder && (making || (!last && !failed))) setTimeout(() => line.offsetParent && loadBackupState(), 3000);
}

// --- Moving the settings to another PC ----------------------------------------------------------------------

/** Downloads the settings as a file (what's saved: unsaved changes on the screens aren't in it). */
export async function exportSettingsFile() {
  const includeClientSecret = $('#export-secret').checked;
  const r = await api('POST', '/api/settings/export', { includeClientSecret });
  if (r.status !== 200) return showToast(tr`Could not export: ${said(r.data.error) ?? tr`unknown error`}.`, 'err');
  const blob = new Blob([JSON.stringify(r.data, null, 2) + '\n'], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `notesbook-settings-${r.data.exportedAt.slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  const unsaved = Object.entries(state.dirty).filter(([, d]) => d).map(([p]) => SCREEN_NAMES[p] ?? p);
  showToast(
    tr`Settings exported${r.data.includesClientSecret ? tr`, with the client secret: keep the file like a password` : ''}.` +
      (unsaved.length ? tr` Unsaved changes on ${unsaved.join(', ')} aren't in it.` : ''),
  );
}

/** One way this vault's Obsidian settings differ from the file's. */
export const obsidianDifference = (d) =>
  el('li', {}, el('strong', { text: said(d.about) }), `: ${said(d.message)}`,
    d.settings ? el('div', { class: 'hint', text: d.settings.slice(0, 12).join(', ') + (d.settings.length > 12 ? tr`, and ${d.settings.length - 12} more` : '') }) : null);

/** Reads the chosen file, shows what importing it would change, and imports it when confirmed. */
export async function importSettingsFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return showToast(tr`Not imported: ${file.name} isn't a NotesBook settings file.`, 'err');
  }
  const p = await api('POST', '/api/settings/import/preview', { file: data });
  if (p.status !== 200) return showToast(tr`Not imported: ${said(p.data.error) ?? tr`unknown error`}`, 'err');
  const v = p.data;
  if (!v.ok) return showToast(tr`Not imported: with this PC's folders, the file's settings have problems. ${v.errors.map((e) => said(e.message)).join(' ')}`, 'err');
  const body = [
    tr`Exported ${fmtTime(v.exportedAt)}. ${v.changes.length ? tr`It changes: ${v.changes.map(said).join(', ')}.` : tr`It changes nothing: the settings are the same.`}`,
    tr`This PC keeps its vault, APK and backup folders` + (v.includesClientSecret ? '.' : tr`, and its Google OAuth client secret.`) + tr` The previous settings are kept as config.json.bak.`,
    ...v.notes,
    v.obsidian.length
      ? el('div', {}, el('p', { text: tr`This vault's Obsidian settings differ from the file's. Importing doesn't change them: change them in Obsidian if you want them the same.` }), el('ul', {}, v.obsidian.map(obsidianDifference)))
      : null,
  ];
  if (!(await confirmDialog(tr`Import these settings?`, body, tr`Import`))) return;
  const r = await api('POST', '/api/settings/import', { file: data, version: v.version });
  if (r.status === 200) {
    const text = tr`Imported. Sign in to each Google account on this PC if the Google screen asks. The service uses the settings at its next refresh.`;
    // The notebook starts again with the file's sections and language, and says it then.
    if (v.changes.includes('Sections') && $('#own-look')) {
      sessionStorage.setItem('said', JSON.stringify({ text, left: [] }));
      return location.reload();
    }
    await loadAll();
    showToast(text);
  } else if (r.status === 409) {
    showToast(tr`Not imported: the settings were changed elsewhere meanwhile. Try again.`, 'err');
  } else {
    showToast(tr`Not imported: ${(r.data.errors ?? []).map((e) => said(e.message)).join(' ') || said(r.data.error) || tr`unknown error`}`, 'err');
  }
}

/** The vault's Obsidian plugins and their settings, as the export file has them. */
export async function loadObsidianPlugins() {
  const box = $('#obsidian-plugins');
  const r = await api('GET', '/api/obsidian');
  if (r.status !== 200) return box.replaceChildren(el('p', { class: 'error', text: said(r.data.error) ?? tr`Could not read them.` }));
  const o = r.data;
  if (!o) return box.replaceChildren(el('p', { class: 'muted', text: tr`This vault has no .obsidian folder: open it in Obsidian once.` }));
  const json = (v) => el('pre', {}, el('code', { text: JSON.stringify(v, null, 2) }));
  const on = o.plugins.filter((p) => p.enabled).length;
  $('#obsidian-summary').textContent = tr`${o.plugins.length} community ${o.plugins.length === 1 ? tr`plugin` : tr`plugins`}, ${on} on · ${o.corePlugins.length} core plugins on`;
  box.replaceChildren(
    el('p', {}, el('strong', { text: tr`Core plugins on: ` }), o.corePlugins.length ? o.corePlugins.join(', ') : tr`none`),
    o.plugins.length ? null : el('p', { class: 'muted', text: tr`No community plugins installed.` }),
    ...o.plugins.map((p) =>
      el('details', { class: 'plugin' },
        el('summary', {}, el('strong', { text: p.name }), p.version ? ` ${p.version} ` : ' ', el('span', { class: `pill ${p.enabled ? 'ok' : 'off'}`, text: p.enabled ? tr`on` : tr`off` })),
        p.note ? el('p', { class: 'hint', text: p.note }) : p.settings === null ? el('p', { class: 'hint', text: tr`No settings changed from its defaults.` }) : json(p.settings))),
    Object.keys(o.files).length
      ? el('details', { class: 'plugin' }, el('summary', {}, el('strong', { text: tr`Obsidian's own settings` })),
        ...Object.entries(o.files).map(([f, v]) => el('div', {}, el('h3', { text: f }), json(v))))
      : null,
  );
}
