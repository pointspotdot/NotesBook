// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Phone screen. Three cards, each with a pill saying how it is: the phone app (its last
// sync), Obsidian on this PC, and the app to install (from GitHub by QR code, or copied to the APK folder). Until the
// phone app has synced once, the steps to set it up.

import { $, ago, api, count, el, fmtTime, showToast, state, said, syncFailed, tr } from './core.js';
import { qrImage } from './welcome.js';

const pill = (kind, text) => el('span', { class: `pill ${kind}`, text });
const card = (title, status, ...body) => el('div', { class: 'card' }, el('h2', {}, title, ' ', status), ...body);
const kv = (k, v) => [el('span', { class: 'muted', text: k }), el('span', { text: v })];
const help = (section, text) => el('a', { href: '#/help/phone-app', title: section, text });

let opening = 0;
/** Obsidian takes a few seconds to open: the screen is read again until it is, for half a minute at most. */
async function untilOpen() {
  const mine = ++opening;
  for (let i = 0; i < 15; i++) {
    await new Promise((done) => setTimeout(done, 2000));
    if (mine !== opening || $('#screen-phone').hidden) return;
    const r = await api('GET', '/api/phone').catch(() => null);
    if (r?.data?.obsidianRunning) return void loadPhone();
  }
}

export async function loadPhone() {
  const box = $('#phone-info');
  const [{ data }, status] = await Promise.all([api('GET', '/api/phone'), api('GET', '/api/status')]);
  const s = data.status;
  const f = data.files;
  const syncMethod = state.vaultSyncMethods?.[state.settings?.vaultSync ?? 'syncthing'];
  const syncName = said(syncMethod?.label) ?? tr`the vault sync`;

  // The phone app: when it last synced, and whether its files reach this PC.
  const appPill = !s.found ? pill('off', tr`not seen yet`)
    : f?.stuck ? pill('warn', tr`files not reaching this PC`)
    : syncFailed(s.result) ? pill('err', tr`last sync failed`)
    : s.stale ? pill('warn', tr`no sync for ${ago(s.hoursAgo)?.replace(tr` ago`, '')}`)
    : pill('ok', tr`synced ${ago(s.hoursAgo)}`);
  const notice = f?.stuck
    ? el('p', { class: 'notice' }, tr`⚠️ None of the phone app's files has reached this PC for more than ${count(data.filesStaleHours, tr`hour`, tr`hours`)} (last change ${fmtTime(f.lastChange)}). On the phone, tap Open Home in the NotesBook app${(state.settings?.vaultSync ?? 'syncthing') === 'syncthing' ? tr`, and check in Syncthing, on the phone and here, that the two are connected` : ''}. If nothing changes within a few minutes, see `, el('a', { href: '#/help/troubleshooting', text: tr`Troubleshooting` }), '.')
    : s.found && s.stale
      ? el('p', { class: 'notice' }, tr`⚠️ The phone app last synced more than ${count(data.staleHours, tr`hour`, tr`hours`)} ago. Open the app to check its screen, or see `, el('a', { href: '#/help/troubleshooting', text: tr`Troubleshooting` }), '.')
      : null;
  const appCard = s.found
    ? card(tr`Phone app`, appPill,
        el('div', { class: 'kv' },
          ...kv(tr`Last sync`, s.lastSync ? `${fmtTime(s.lastSync)} (${ago(s.hoursAgo)})` : tr`unknown`),
          ...kv(tr`Result`, s.result ?? tr`unknown`),
          ...kv(tr`Version`, s.version ?? tr`unknown`),
          ...kv(tr`Background sync`, s.background === undefined ? tr`unknown` : s.background ? 'on' : tr`off: it syncs when the app opens`)),
        notice)
    : card(tr`Phone app`, appPill,
        el('p', { class: 'muted', text: tr`Nothing from the phone app yet: it writes its status at each sync, and the vault sync brings it here. To set it up:` }),
        el('ol', { class: 'steps' },
          el('li', {}, el('strong', { text: tr`Install the app` }), tr` (beside). On Samsung, turn off Auto Blocker to install; Play Protect: More details → Install anyway.`),
          el('li', {}, el('strong', { text: tr`Vault folder:` }), tr` in the app, Change vault folder → the vault's folder on the phone.`),
          el('li', {}, el('strong', { text: tr`Health Connect permissions:` }), tr` allow them, and access in the background if offered.`),
          el('li', {}, el('strong', { text: tr`Battery:` }), tr` NotesBook → Battery → Unrestricted, so the background syncs run.`),
          el('li', {}, el('strong', { text: tr`Open Home` }), tr` in the app, once: its files go to this PC, and this card shows it.`)),
        el('p', { class: 'muted' }, tr`All of it in `, help(tr`Setting up the app`, tr`Phone app`), '.'));

  // Obsidian on this PC: with a sync plugin, the service's notes reach the phone only while it's open.
  const obsidianCard = card(tr`Obsidian on this PC`, data.obsidianRunning ? pill('ok', tr`running`) : pill('off', tr`not running`),
    el('p', { class: 'muted', text: data.obsidianRunning || !syncMethod?.plugin
      ? tr`Notes NotesBook writes reach the phone through ${syncName}.`
      : tr`Notes NotesBook writes reach the phone once Obsidian is open here: sync plugins only sync while it is. Vault sync: ${syncName} (General).` }),
    data.obsidianUri ? el('p', {}, el('a', { class: 'button', href: data.obsidianUri, text: tr`Open Obsidian`, on: { click: () => void untilOpen() } })) : null);

  // The app: the latest release (QR code) and the one built here (copied to the APK folder).
  const latest = status.data?.updates?.result === 'ok' ? status.data.updates.latest : null;
  const apk = data.apk;
  const newest = latest?.apkVersion ?? (apk.built ? apk.version : null);
  const appPillInstalled = !s.version ? null
    : newest && s.version !== newest ? pill('warn', tr`update: ${newest}`)
    : pill('ok', tr`up to date`);
  const qr = latest?.apkUrl ? await qrImage(latest.apkUrl) : null;
  const getCard = card(tr`The app`, appPillInstalled ?? (newest ? pill('off', tr`version ${newest}`) : ''),
    latest?.apkUrl
      ? el('div', { class: 'get-app' }, qr,
          el('p', {}, tr`Scan with the phone's camera to download version ${latest.apkVersion}, or open `, el('a', { href: latest.apkUrl, text: tr`the download link` }), tr` on the phone.`))
      : null,
    apk.built
      ? el('div', {},
          el('p', { class: 'muted', text: tr`${latest?.apkUrl ? tr`Or copy` : tr`Copy`} the one built on this PC (version ${apk.version}, ${fmtTime(apk.builtAt)}) to ${data.apkFolder}, and open it on the phone from there.` }),
          el('button', { type: 'button', class: latest?.apkUrl ? 'secondary' : '', text: tr`Copy the app`, on: { click: copyApk } }))
      : latest?.apkUrl ? null
        : el('div', {}, el('p', { text: tr`No APK has been built yet. Build it in PowerShell, from the repository folder:` }), el('pre', {}, el('code', { text: apk.buildCommand }))),
    el('p', { class: 'muted' }, tr`Updates install over the app: see `, help(tr`Updates`, tr`Phone app`), '.'));

  box.replaceChildren(el('div', { class: 'cards phone-cards' }, appCard, obsidianCard, getCard));
}

export async function copyApk() {
  const r = await api('POST', '/api/apk/copy');
  if (r.status === 200) showToast(tr`Copied to ${r.data.copiedTo}.`);
  else showToast(tr`Could not copy the app: ${said(r.data.error) ?? tr`unknown error`}`, 'err');
}
