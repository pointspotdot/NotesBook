// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Phone screen.

import { $, ago, api, count, el, showBanner } from './core.js';

export async function loadPhone() {
  const box = $('#phone-info');
  const { data } = await api('GET', '/api/phone');
  const s = data.status;
  const kv = (k, v) => [el('span', { class: 'muted', text: k }), el('span', { text: v })];
  const status = s.found
    ? el('div', { class: 'kv' },
        ...kv('Last sync', s.lastSync ? `${new Date(s.lastSync).toLocaleString()} (${ago(s.hoursAgo)})` : 'unknown'),
        ...kv('Result', s.result ?? 'unknown'),
        ...kv('App version', s.version ?? 'unknown'),
        ...kv('Background sync', s.background === undefined ? 'unknown' : s.background ? 'on' : 'off'))
    : el('p', { class: 'muted', text: 'The phone app\'s status file hasn\'t reached this PC yet (the app writes it from version 0.2.0).' });
  const f = data.files;
  // Stuck files come first: until they reach this PC, the last sync shown here is out of date.
  const filesNote = f?.stuck
    ? el('p', { class: 'notice' }, `⚠️ None of the phone app's files has reached this PC for more than ${count(data.filesStaleHours, 'hour', 'hours')} (last change ${new Date(f.lastChange).toLocaleString()}). On the phone, tap Open Home in the NotesBook app; with OneDrive, the OneDrive Sync plugin there must be version 2.1.1 or newer. If nothing changes within a few minutes, see `, el('a', { href: '#/help/troubleshooting', text: 'Troubleshooting' }), '.')
    : null;
  const staleNote = !filesNote && s.found && s.stale
    ? el('p', { class: 'notice' }, `⚠️ The phone app last synced more than ${count(data.staleHours, 'hour', 'hours')} ago. Open the app to check, or see `, el('a', { href: '#/help/troubleshooting', text: 'Troubleshooting' }), '.')
    : null;
  const obsidian = el('p', {},
    data.obsidianRunning ? '✅ Obsidian is running on this PC: notes the service writes are synced to the phone.' : 'ℹ️ Obsidian is not running on this PC: notes the service writes reach the phone only after you open Obsidian here (the OneDrive Sync plugin syncs only while Obsidian is open).');
  const apk = data.apk;
  const apkBox = apk.built
    ? el('div', {},
        el('p', { text: `Latest built: version ${apk.version} (built ${new Date(apk.builtAt).toLocaleString()}).${s.version ? ` Installed on the phone: ${s.version}.` : ''}${s.version && s.version !== apk.version ? ' An update is available.' : ''}` }),
        el('button', { type: 'button', text: 'Copy the app to OneDrive', on: { click: copyApk } }),
        el('p', { class: 'muted' }, `It goes to ${data.apkFolder}. Then on the phone, open it from the OneDrive app (see `, el('a', { href: '#/help/phone-app', text: 'Phone app' }), ').'))
    : el('div', {}, el('p', { text: 'No APK has been built yet. Build it in PowerShell, from the repository folder:' }), el('pre', {}, el('code', { text: apk.buildCommand })));
  box.replaceChildren(...[el('h2', { text: 'Phone app status' }), status, staleNote, filesNote, el('h2', { text: 'Obsidian on this PC' }), obsidian, el('h2', { text: 'Getting the app' }), apkBox].filter(Boolean));
}

export async function copyApk() {
  const r = await api('POST', '/api/apk/copy');
  if (r.status === 200) showBanner(`Copied to ${r.data.copiedTo}.`);
  else showBanner(`Could not copy the app: ${r.data.error ?? 'unknown error'}`, 'err');
}
