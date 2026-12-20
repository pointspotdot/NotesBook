// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Phone screen. Three cards, each with a pill saying how it is: the phone app (its last
// sync), Obsidian on this PC, and the app to install (from GitHub by QR code, or copied to the APK folder). Until the
// phone app has synced once, the steps to set it up.

import { $, ago, api, count, el, fmtTime, showBanner, state } from './core.js';
import { qrImage } from './welcome.js';

const pill = (kind, text) => el('span', { class: `pill ${kind}`, text });
const card = (title, status, ...body) => el('div', { class: 'card' }, el('h2', {}, title, ' ', status), ...body);
const kv = (k, v) => [el('span', { class: 'muted', text: k }), el('span', { text: v })];
const help = (section, text) => el('a', { href: '#/help/phone-app', title: section, text });

export async function loadPhone() {
  const box = $('#phone-info');
  const [{ data }, status] = await Promise.all([api('GET', '/api/phone'), api('GET', '/api/status')]);
  const s = data.status;
  const f = data.files;
  const syncMethod = state.vaultSyncMethods?.[state.settings?.vaultSync ?? 'syncthing'];
  const syncName = syncMethod?.label ?? 'the vault sync';

  // The phone app: when it last synced, and whether its files reach this PC.
  const appPill = !s.found ? pill('off', 'not seen yet')
    : f?.stuck ? pill('warn', 'files not reaching this PC')
    : s.result && s.result !== 'ok' ? pill('err', 'last sync failed')
    : s.stale ? pill('warn', `no sync for ${ago(s.hoursAgo)?.replace(' ago', '')}`)
    : pill('ok', `synced ${ago(s.hoursAgo)}`);
  const notice = f?.stuck
    ? el('p', { class: 'notice' }, `⚠️ None of the phone app's files has reached this PC for more than ${count(data.filesStaleHours, 'hour', 'hours')} (last change ${fmtTime(f.lastChange)}). On the phone, tap Open Home in the NotesBook app${(state.settings?.vaultSync ?? 'syncthing') === 'syncthing' ? ', and check in Syncthing, on the phone and here, that the two are connected' : ''}. If nothing changes within a few minutes, see `, el('a', { href: '#/help/troubleshooting', text: 'Troubleshooting' }), '.')
    : s.found && s.stale
      ? el('p', { class: 'notice' }, `⚠️ The phone app last synced more than ${count(data.staleHours, 'hour', 'hours')} ago. Open the app to check its screen, or see `, el('a', { href: '#/help/troubleshooting', text: 'Troubleshooting' }), '.')
      : null;
  const appCard = s.found
    ? card('Phone app', appPill,
        el('div', { class: 'kv' },
          ...kv('Last sync', s.lastSync ? `${fmtTime(s.lastSync)} (${ago(s.hoursAgo)})` : 'unknown'),
          ...kv('Result', s.result ?? 'unknown'),
          ...kv('Version', s.version ?? 'unknown'),
          ...kv('Background sync', s.background === undefined ? 'unknown' : s.background ? 'on' : 'off: it syncs when the app opens')),
        notice)
    : card('Phone app', appPill,
        el('p', { class: 'muted', text: "Nothing from the phone app yet: it writes its status at each sync, and the vault sync brings it here. To set it up:" }),
        el('ol', { class: 'steps' },
          el('li', {}, el('strong', { text: 'Install the app' }), ' (beside). On Samsung, turn off Auto Blocker to install; Play Protect: More details → Install anyway.'),
          el('li', {}, el('strong', { text: 'Vault folder:' }), ' in the app, Change vault folder → the vault\'s folder on the phone.'),
          el('li', {}, el('strong', { text: 'Health Connect permissions:' }), ' allow them, and access in the background if offered.'),
          el('li', {}, el('strong', { text: 'Battery:' }), ' NotesBook → Battery → Unrestricted, so the background syncs run.'),
          el('li', {}, el('strong', { text: 'Open Home' }), ' in the app, once: its files go to this PC, and this card shows it.')),
        el('p', { class: 'muted' }, 'All of it in ', help('Setting up the app', 'Phone app'), '.'));

  // Obsidian on this PC: with a sync plugin, the service's notes reach the phone only while it's open.
  const obsidianCard = card('Obsidian on this PC', data.obsidianRunning ? pill('ok', 'running') : pill('off', 'not running'),
    el('p', { class: 'muted', text: data.obsidianRunning || !syncMethod?.plugin
      ? `Notes NotesBook writes reach the phone through ${syncName}.`
      : `Notes NotesBook writes reach the phone once Obsidian is open here: sync plugins only sync while it is. Vault sync: ${syncName} (General).` }));

  // The app: the latest release (QR code) and the one built here (copied to the APK folder).
  const latest = status.data?.updates?.result === 'ok' ? status.data.updates.latest : null;
  const apk = data.apk;
  const newest = latest?.apkVersion ?? (apk.built ? apk.version : null);
  const appPillInstalled = !s.version ? null
    : newest && s.version !== newest ? pill('warn', `update: ${newest}`)
    : pill('ok', 'up to date');
  const qr = latest?.apkUrl ? await qrImage(latest.apkUrl) : null;
  const getCard = card('The app', appPillInstalled ?? (newest ? pill('off', `version ${newest}`) : ''),
    latest?.apkUrl
      ? el('div', { class: 'get-app' }, qr,
          el('p', {}, `Scan with the phone's camera to download version ${latest.apkVersion}, or open `, el('a', { href: latest.apkUrl, text: 'the download link' }), ' on the phone.'))
      : null,
    apk.built
      ? el('div', {},
          el('p', { class: 'muted', text: `${latest?.apkUrl ? 'Or copy' : 'Copy'} the one built on this PC (version ${apk.version}, ${fmtTime(apk.builtAt)}) to ${data.apkFolder}, and open it on the phone from there.` }),
          el('button', { type: 'button', class: latest?.apkUrl ? 'secondary' : '', text: 'Copy the app', on: { click: copyApk } }))
      : latest?.apkUrl ? null
        : el('div', {}, el('p', { text: 'No APK has been built yet. Build it in PowerShell, from the repository folder:' }), el('pre', {}, el('code', { text: apk.buildCommand }))),
    el('p', { class: 'muted' }, 'Updates install over the app: see ', help('Updates', 'Phone app'), '.'));

  box.replaceChildren(el('div', { class: 'cards phone-cards' }, appCard, obsidianCard, getCard));
}

export async function copyApk() {
  const r = await api('POST', '/api/apk/copy');
  if (r.status === 200) showBanner(`Copied to ${r.data.copiedTo}.`);
  else showBanner(`Could not copy the app: ${r.data.error ?? 'unknown error'}`, 'err');
}
