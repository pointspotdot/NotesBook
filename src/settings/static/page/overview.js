// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Overview screen.

import { $, ago, api, count, el, fmtTime, showBanner, state } from './core.js';
import { updateNow } from './welcome.js';
import { updateVaultCount } from './vault.js';

export const STATE_PILL = {
  connected: ['ok', 'Connected'],
  permission: ['warn', 'Missing permission'],
  signin: ['err', 'Sign in needed'],
};
export const pill = (s) => el('span', { class: `pill ${STATE_PILL[s]?.[0] ?? ''}`, text: STATE_PILL[s]?.[1] ?? s });

/** Compares two versions (1.2.10 > 1.2.9), as updates.ts does. */
export function versionCompare(a, b) {
  const parts = (v) => String(v).replace(/^v/i, '').split(/[-+]/)[0].split('.').map((x) => Number.parseInt(x, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return Math.sign((x[i] ?? 0) - (y[i] ?? 0));
  return 0;
}

/** The Overview's Check now: asks GitHub for the latest release, then shows the Overview again. */
export async function checkUpdatesNow(button) {
  button.disabled = true;
  button.textContent = 'Checking…';
  const r = await api('POST', '/api/updates/check').catch(() => null);
  if (r?.status !== 200) {
    button.disabled = false;
    button.textContent = 'Check now';
    return showBanner(`Could not check: ${r?.data?.error ?? 'is NotesBook still running?'}`, 'err');
  }
  await renderOverview();
}

export async function renderOverview() {
  const box = $('#overview');
  const [status, phone, vault] = await Promise.all([
    api('GET', '/api/status'),
    api('GET', '/api/phone'),
    state.vault ? Promise.resolve({ data: state.vault }) : api('GET', '/api/vault-check'),
  ]);
  state.vault = vault.data;
  updateVaultCount();
  const go = (hash, text) => el('a', { class: 'go', href: hash, text });

  const accountsCard = el('div', { class: 'card' },
    el('h2', { text: 'Accounts' }),
    state.accounts.length
      ? state.accounts.map((a) => el('div', { class: 'row' }, el('strong', { class: 'grow', text: a.key }), pill(a.state),
          a.state !== 'connected' ? go('#/accounts', a.state === 'permission' ? 'Grant permission →' : 'Sign in →') : null))
      : el('p', { class: 'muted', text: 'Loading…' }));

  const s = status.data;
  const serviceCard = el('div', { class: 'card' },
    el('h2', { text: 'Service' }),
    el('p', { text: s.lastRefresh ? `Last refresh: ${fmtTime(s.lastRefresh)}.` : 'No refresh yet.' }),
    s.attention?.length
      ? el('div', {}, el('p', { text: 'Needs attention:' }),
          el('ul', { class: 'attention' }, s.attention.map((a) => el('li', {}, el('span', { class: `dot dot-${a.level}` }), ' ',
            el('a', { href: a.uri ?? `#/${a.open.screen}`, text: a.text })))))
      : null,
    s.lastError ? el('p', { class: 'notice', text: `The last refresh failed: ${s.lastError}` }) : null,
    s.warnings.length
      ? el('div', {}, el('p', { text: `${s.warnings.length} ${s.warnings.length === 1 ? 'warning' : 'warnings'} in the agenda's status line:` }),
          el('ul', {}, s.warnings.map((w) => el('li', { text: w }))),
          go('#/help/troubleshooting', 'Troubleshooting →'))
      : el('p', { class: 'muted', text: 'No warnings.' }));

  const u = s.updates;
  const latest = u?.result === 'ok' ? u.latest : null;
  const newer = latest && latest.setupUrl && versionCompare(latest.version, s.version) > 0;
  // The phone app's version, when one is in use (its status reached this PC), and whether a newer one is out.
  const ps = phone.data.status;
  const phoneVersion = ps.found && ps.version ? ps.version : null;
  const newerPhone = phoneVersion && latest?.apkVersion && versionCompare(latest.apkVersion, phoneVersion) > 0;
  const updatesCard = el('div', { class: 'card' },
    el('h2', { text: 'Version' }),
    el('p', { text: `This PC: NotesBook ${s.version}.` }),
    phoneVersion ? el('p', { text: `Phone: NotesBook app ${phoneVersion}.` }) : null,
    newerPhone ? el('p', { class: 'notice' }, `The phone app ${latest.apkVersion} is available: install it over the one on the phone. `, go('#/phone', 'Phone →')) : null,
    s.lastUpdate ? el('p', { class: s.lastUpdate.ok ? 'muted' : 'notice', text: `${fmtTime(s.lastUpdate.at)}: ${s.lastUpdate.message}` }) : null,
    !u ? el('p', { class: 'muted', text: state.settings.notifications?.updateChecks === false ? 'Update checks are off (Notifications).' : 'Not checked for updates yet.' })
      : u.result !== 'ok' ? el('p', { class: 'muted', text: `Update check ${fmtTime(u.checkedAt)}: ${u.message}` })
      : newer ? el('div', {}, el('p', { class: 'notice', text: `NotesBook ${latest.version} is available.` }),
          latest.notes ? el('div', { class: 'release-notes', text: latest.notes }) : null,
          s.installed
            ? el('button', { type: 'button', text: 'Update now', on: { click: () => updateNow(latest.version) } })
            : el('p', { class: 'muted', text: 'This copy runs from the repository: update it with git pull.' }),
          ' ', el('a', { class: 'go', href: latest.url, target: '_blank', rel: 'noopener', text: 'Release page →' }))
      : el('p', { class: 'muted', text: `Up to date (checked ${fmtTime(u.checkedAt)}).` }),
    state.settings.notifications?.updateChecks === false ? null : el('button', { type: 'button', class: 'secondary', text: 'Check now', on: { click: (e) => checkUpdatesNow(e.target) } }));

  const p = phone.data.status;
  const phoneCard = el('div', { class: 'card' },
    el('h2', { text: 'Phone' }),
    el('p', { text: p.found && p.lastSync ? `Last sync: ${fmtTime(p.lastSync)} (${ago(p.hoursAgo)}).` : "The phone app's status hasn't reached this PC yet." }),
    p.found && p.stale ? el('p', { class: 'notice', text: `More than ${count(phone.data.staleHours, 'hour', 'hours')} ago.` }) : null,
    go('#/phone', 'Phone →'));

  const warns = state.vault.filter((i) => i.status === 'warn');
  const fixable = warns.filter((i) => i.fix).length;
  const vaultCard = el('div', { class: 'card' },
    el('h2', { text: 'Vault check' }),
    el('p', { text: warns.length ? `⚠️ ${warns.length} ${warns.length === 1 ? 'thing' : 'things'} to fix${fixable ? `, ${fixable} with Fix` : ''}.` : '✅ Everything looks right.' }),
    go('#/vault', 'Vault check →'));

  box.replaceChildren(el('div', { class: 'cards' }, accountsCard, serviceCard, phoneCard, vaultCard, updatesCard));
}
