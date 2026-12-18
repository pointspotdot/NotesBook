// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Getting started screen, and Update now.

import { $, api, confirmDialog, count, el, showBanner, state } from './core.js';
import { pill } from './overview.js';
import { signIn } from './accounts.js';
import { copyApk } from './phone.js';

/** The phone app's install steps (docs/phone-app.md has the details). */
export const PHONE_STEPS = [
  'Install Obsidian and its OneDrive Sync plugin on the phone, and let it sync this vault.',
  "Open the app's file on the phone. Samsung: turn off Auto Blocker first (Settings → Security and privacy); Play Protect may ask you to confirm, since the app isn't from the Play Store.",
  'In the app: choose the vault folder, and allow Health Connect (steps, exercise, and what your habits use).',
  'Set its battery use to Unrestricted, so it can sync in the background.',
];

export let qrLoading = null;
/** The QR code encoder (vendored, MIT), loaded when a code is needed. Resolves false if it isn't there. */
export function loadQr() {
  qrLoading ??= new Promise((resolve) => {
    if (window.qrcode) return resolve(true);
    const s = el('script', { src: '/qrcode.js' });
    s.onload = () => resolve(typeof window.qrcode === 'function');
    s.onerror = () => resolve(false);
    document.head.append(s);
  });
  return qrLoading;
}

/** A QR code of a link, as an image; null if the encoder isn't there. */
export async function qrImage(text) {
  if (!(await loadQr())) return null;
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return el('span', { class: 'qr' }, el('img', { src: qr.createDataURL(4, 2), alt: `QR code: ${text}` }));
}

export async function renderWelcome() {
  const box = $('#welcome');
  if (!state.settings) return;
  const [status, phone, vault] = await Promise.all([
    api('GET', '/api/status'),
    api('GET', '/api/phone'),
    state.vault ? Promise.resolve({ data: state.vault }) : api('GET', '/api/vault-check'),
  ]);
  state.vault = vault.data;
  const go = (hash, text) => el('a', { class: 'go', href: hash, text });
  const step = (n, done, title, ...body) =>
    el('div', { class: 'card' }, el('h2', {}, el('span', { class: `step${done ? ' done' : ''}`, text: done ? '✓' : String(n) }), title), ...body);

  const accounts = state.accounts ?? [];
  const signedIn = accounts.length > 0 && accounts.every((a) => a.state === 'connected');
  const signInStep = step(1, signedIn, 'Sign in to Google',
    el('p', { text: 'NotesBook opens a Google sign-in in your browser. Choose your account and allow every permission it asks for (calendars and tasks).' }),
    el('p', { class: 'notice' }, 'Google warns that the app isn’t verified: it is your own Google Cloud project. Choose ', el('strong', { text: 'Continue' }), '. The account must be one of the project’s test users.'),
    accounts.map((a) => el('div', { class: 'row' }, el('strong', { class: 'grow', text: a.key }), pill(a.state),
      a.state !== 'connected' ? el('button', { type: 'button', text: a.state === 'permission' ? 'Grant permission' : 'Sign in', on: { click: () => signIn(a.key, a.state === 'permission' ? 'grant' : 'signin') } }) : null)),
    go('#/accounts', 'Accounts →'));

  const calendars = (state.settings.accounts ?? []).reduce((n, a) => n + (a.calendars ?? []).length, 0);
  const lists = (state.settings.taskLists ?? []).length;
  const calStep = step(2, calendars > 0, 'Choose your calendars',
    el('p', { text: calendars ? `${calendars} ${calendars === 1 ? 'calendar' : 'calendars'} in the agenda.` : 'Tick the calendars to show in the daily note’s agenda, and choose what their events do in the vault (a note in the inbox, in a folder, or none).' }),
    go('#/calendars', 'Calendars →'));
  const taskStep = step(3, lists > 0, 'Choose your task lists',
    el('p', { text: lists ? `${lists} task ${lists === 1 ? 'list' : 'lists'} synced.` : 'Each Google task list you sync gets a note in the vault; ticking a task there ticks it in Google, and the other way round. Optional.' }),
    go('#/tasks', 'Tasks →'));

  const warns = state.vault.filter((i) => i.status === 'warn');
  const fixable = warns.filter((i) => i.fix).length;
  // A folder Obsidian hasn't opened yet: the vault check stops there (it reads the plugins in .obsidian).
  const notOpened = warns.some((i) => i.title === 'The vault has an .obsidian folder');
  const vaultStep = step(4, warns.length === 0, 'Set up the vault',
    notOpened
      ? el('p', {}, 'First open this folder in Obsidian: ', el('strong', { text: 'Open folder as vault' }), `, and choose ${state.settings.vaultPath}. Then come back here: the vault check lists what to add.`)
      : el('p', { text: warns.length
          ? `The vault check found ${warns.length} ${warns.length === 1 ? 'thing' : 'things'} to set up${fixable ? `, ${fixable} with Fix` : ''}: the templates, the Home note, the habits note and the Obsidian plugins NotesBook uses. Fix shows every change before making it.`
          : '✅ The vault has everything NotesBook needs.' }),
    go('#/vault', 'Vault check →'));

  const s = status.data;
  const latest = s.updates?.result === 'ok' ? s.updates.latest : null;
  const p = phone.data;
  const phoneDone = !!p.status?.found;
  const qr = latest?.apkUrl ? await qrImage(latest.apkUrl) : null;
  const getApp = latest?.apkUrl
    ? el('div', {},
        el('p', {}, `Scan this with the phone’s camera to download the app (version ${latest.apkVersion}), or open `, el('a', { href: latest.apkUrl, text: 'the download link' }), ' on the phone.'),
        qr)
    : p.apk?.built
      ? el('div', {}, el('p', { text: `Copy the app (version ${p.apk.version}) to OneDrive, then open it on the phone from the OneDrive app.` }),
          el('button', { type: 'button', text: 'Copy the app to OneDrive', on: { click: copyApk } }))
      : el('p', { class: 'muted', text: 'The app’s download isn’t available here: see the Phone screen.' });
  const phoneStep = step(5, phoneDone, 'Set up the phone (optional)',
    el('p', { text: phoneDone ? `✅ The phone app has synced (version ${p.status.version ?? 'unknown'}).` : 'The NotesBook phone app (Android) writes your steps, workouts and sleep into the vault, for your habits.' }),
    phoneDone ? null : getApp,
    phoneDone ? null : el('ol', {}, PHONE_STEPS.map((t) => el('li', { text: t }))),
    go('#/help/phone-app', 'Phone app help →'));

  const allDone = signedIn && calendars > 0 && warns.length === 0;
  const doneCard = el('div', { class: 'card' }, el('h2', {}, el('span', { class: `step${allDone ? ' done' : ''}`, text: allDone ? '✓' : '6' }), 'Done'),
    el('p', { text: `NotesBook refreshes the vault every ${count(state.settings.refreshMinutes ?? 5, 'minute', 'minutes')} while this PC is on, and starts when you log in. Its tray icon shows when something needs you.` }),
    go('#/overview', 'Overview →'));
  box.replaceChildren(signInStep, calStep, taskStep, vaultStep, phoneStep, doneCard);
}

export async function updateNow(version) {
  const ok = await confirmDialog(`Update to NotesBook ${version}?`, [
    'NotesBook downloads the new version from GitHub, keeps this one, installs the new one and restarts. It takes about a minute, and this page stops answering meanwhile.',
    "If the new version doesn't start within 60 seconds, this one is put back by itself.",
  ], 'Update now');
  if (!ok) return;
  showBanner('Downloading the new version…');
  const r = await api('POST', '/api/update', { version });
  if (r.status === 202) showBanner(`Installing NotesBook ${version}. When the tray icon is back, open the settings again from it (or the Start menu): the Overview shows how the update went.`);
  else showBanner(`Could not update: ${r.data.error ?? 'unknown error'}`, 'err');
}
