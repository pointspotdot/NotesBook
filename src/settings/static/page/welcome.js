// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Getting started screen, and Update now.

import { $, api, confirmDialog, count, el, showToast, state } from './core.js';
import { pill } from './overview.js';
import { signIn } from './accounts.js';
import { copyApk } from './phone.js';
import { previewFix } from './vault.js';

/** The phone app's install steps (docs/phone-app.md has the details); `sync` names the vault sync chosen. */
export const PHONE_STEPS = (sync) => [
  `Install Obsidian on the phone, and let the vault sync to it (${sync}; Vault sync, under General).`,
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
  /**
   * A step: done, it folds to its title and `doneLine` (click to open it again); the first step not done is marked as
   * the next one. `link` is where it's done, at the right of its title.
   */
  let next = null;
  const step = (n, done, title, { doneLine = '', link = null, optional = false } = {}, ...body) => {
    const isNext = !done && next === null && !optional;
    if (isNext) next = n;
    const head = [el('span', { class: `step${done ? ' done' : ''}`, text: done ? '✓' : String(n) }), el('span', { class: 'step-title', text: title }),
      optional && !done ? el('span', { class: 'pill off', text: 'optional' }) : null,
      isNext ? el('span', { class: 'pill warn', text: 'next' }) : null,
      done && doneLine ? el('span', { class: 'muted step-done-line', text: doneLine }) : null,
      link ? el('span', { class: 'step-link' }, link) : null];
    return el('details', { class: `card step-card${done ? ' done' : ''}${isNext ? ' next' : ''}`, open: !done },
      el('summary', {}, el('h2', {}, ...head)), ...body);
  };

  const accounts = state.accounts ?? [];
  const signedIn = accounts.length > 0 && accounts.every((a) => a.state === 'connected');
  const signInStep = step(1, signedIn, 'Sign in to Google', { doneLine: count(accounts.length, 'account connected', 'accounts connected'), link: go('#/accounts', 'Accounts →') },
    el('p', { text: 'NotesBook opens a Google sign-in in your browser. Choose your account and allow every permission it asks for (calendars and tasks).' }),
    el('p', { class: 'notice' }, 'Google warns that the app isn’t verified: it is your own Google Cloud project. Choose ', el('strong', { text: 'Continue' }), '. The account must be one of the project’s test users.'),
    accounts.map((a) => el('div', { class: 'row' }, el('strong', { class: 'grow', text: a.key }), pill(a.state),
      a.state !== 'connected' ? el('button', { type: 'button', text: a.state === 'permission' ? 'Grant permission' : 'Sign in', on: { click: () => signIn(a.key, a.state === 'permission' ? 'grant' : 'signin') } }) : null)));

  const calendars = (state.settings.accounts ?? []).reduce((n, a) => n + (a.calendars ?? []).length, 0);
  const lists = (state.settings.taskLists ?? []).length;
  const afterSignIn = signedIn ? null : el('p', { class: 'muted', text: 'Google lists them once the account has signed in (step 1).' });
  const calStep = step(2, calendars > 0, 'Choose your calendars', { doneLine: `${count(calendars, 'calendar', 'calendars')} in the agenda`, link: go('#/calendars', 'Calendars →') },
    el('p', { text: 'Tick the calendars to show in the daily note’s agenda, and choose what their events do in the vault (a note in the inbox, in a folder, or none). Title rules send some events elsewhere: a book club’s to its own folder, say.' }),
    afterSignIn);
  const taskStep = step(3, lists > 0, 'Choose your task lists', { doneLine: `${count(lists, 'task list', 'task lists')} synced`, link: go('#/tasks', 'Tasks →'), optional: true },
    el('p', { text: 'Each Google task list you sync gets a note in the vault; ticking a task there ticks it in Google, and the other way round. Tasks you tag in any note go to the list too.' }),
    afterSignIn);

  const warns = state.vault.filter((i) => i.status === 'warn');
  const fixable = warns.filter((i) => i.fix).length;
  // A folder Obsidian hasn't opened yet: the vault check stops there (it reads the plugins in .obsidian).
  const notOpened = warns.some((i) => i.title === 'The vault has an .obsidian folder');
  const vaultStep = step(4, warns.length === 0, 'Set up the vault', { doneLine: 'everything NotesBook needs is there', link: go('#/vault', 'Vault check →') },
    notOpened
      ? el('p', {}, 'First open this folder in Obsidian: ', el('strong', { text: 'Open folder as vault' }), `, and choose ${state.settings.vaultPath}. Then come back here: the vault check lists what to add.`)
      : el('p', { text: warns.length
          ? `The vault check found ${warns.length} ${warns.length === 1 ? 'thing' : 'things'} to set up${fixable ? `, ${fixable} with Fix` : ''}: the templates, the Home note, the habits note and the Obsidian plugins NotesBook uses. Fix shows every change before making it.`
          : '✅ The vault has everything NotesBook needs.' }),
    !notOpened && fixable ? el('button', { type: 'button', text: `Fix ${fixable === 1 ? 'it' : `all ${fixable}`}…`, on: { click: () => previewFix(warns.filter((i) => i.fix).map((i) => i.fix), renderWelcome) } }) : null,
    !notOpened && warns.length > fixable ? el('p', { class: 'muted', text: `The other ${warns.length - fixable} (plugins to install in Obsidian, say) are done by hand: the vault check says how.` }) : null);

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
      ? el('div', {}, el('p', { text: `Copy the app (version ${p.apk.version}) to ${p.apkFolder}, then open it on the phone from there.` }),
          el('button', { type: 'button', text: 'Copy the app', on: { click: copyApk } }))
      : el('p', { class: 'muted', text: 'The app’s download isn’t available here: see the Phone screen.' });
  const syncName = state.vaultSyncMethods?.[state.settings.vaultSync ?? 'syncthing']?.label ?? 'the vault sync';
  const phoneStep = step(5, phoneDone, 'Set up the phone', { doneLine: `the phone app has synced (version ${p.status?.version ?? 'unknown'})`, link: go('#/phone', 'Phone →'), optional: true },
    el('p', { text: phoneDone ? `✅ The phone app has synced (version ${p.status.version ?? 'unknown'}).` : 'The NotesBook phone app (Android) writes your steps, workouts and sleep into the vault, for your habits.' }),
    phoneDone ? null : getApp,
    phoneDone ? null : el('ol', {}, PHONE_STEPS(syncName).map((t) => el('li', { text: t }))),
    el('p', { class: 'muted' }, 'All of it, with Samsung’s and Play Protect’s screens: ', go('#/help/phone-app', 'Phone app help →')));

  const allDone = signedIn && calendars > 0 && warns.length === 0;
  const doneCard = el('div', { class: `card step-card${allDone ? ' next' : ''}` }, el('h2', {}, el('span', { class: `step${allDone ? ' done' : ''}`, text: allDone ? '✓' : '6' }), el('span', { class: 'step-title', text: allDone ? 'All set' : 'Then' }), el('span', { class: 'step-link' }, go('#/overview', 'Overview →'))),
    el('p', { text: `NotesBook refreshes the vault every ${count(state.settings.refreshMinutes ?? 5, 'minute', 'minutes')} while this PC is on, and starts when you log in. Each day’s note gets its agenda and tasks; on Sunday, the weekly review. The tray icon shows when something needs you.` }),
    el('p', { class: 'muted' }, 'What else it does, and how: ', go('#/help/how-it-works', 'How NotesBook works →')));
  // The progress: the steps that aren't optional, done or not.
  const needed = [signedIn, calendars > 0, warns.length === 0];
  const doneCount = needed.filter(Boolean).length;
  const progress = el('div', { class: 'progress-line' },
    el('span', { text: allDone ? 'All set: the optional steps are below.' : `${doneCount} of ${needed.length} steps done` }),
    el('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(needed.length), 'aria-valuenow': String(doneCount) },
      el('div', { class: `progress-bar w${Math.round((doneCount / needed.length) * 100)}` })));
  box.replaceChildren(progress, signInStep, calStep, taskStep, vaultStep, phoneStep, doneCard);
}

export async function updateNow(version) {
  const ok = await confirmDialog(`Update to NotesBook ${version}?`, [
    'NotesBook downloads the new version from GitHub, keeps this one, installs the new one and restarts. It takes about a minute, and this page stops answering meanwhile.',
    "If the new version doesn't start within 60 seconds, this one is put back by itself.",
  ], 'Update now');
  if (!ok) return;
  showToast('Downloading the new version…', 'ok', { stay: true });
  const r = await api('POST', '/api/update', { version });
  if (r.status === 202) showToast(`Installing NotesBook ${version}. When the tray icon is back, open the settings again from it (or the Start menu): the Overview shows how the update went.`, 'ok', { stay: true });
  else showToast(`Could not update: ${r.data.error ?? 'unknown error'}`, 'err');
}
