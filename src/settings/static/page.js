// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page. Plain JavaScript; everything from Google or the vault is inserted as
// text (never as HTML), except the help pages, which the service renders from docs/ and escapes.
//
// Screens, one per hash route (#/overview, #/accounts, …, #/help/<doc>), so Back and reloading work.
// Calendars, Tasks, Vault structure, Habits and General each save their own part of the settings with their own Save button.
'use strict';

const $ = (sel) => document.querySelector(sel);
const SCREENS = ['welcome', 'overview', 'accounts', 'calendars', 'tasks', 'structure', 'habits', 'apps', 'notifications', 'general', 'vault', 'phone', 'log', 'help'];
const SCREEN_NAMES = { calendars: 'Calendars', tasks: 'Tasks', structure: 'Vault structure', habits: 'Habits', general: 'General' };
/** The inbox folder, from Vault structure: where calendar notes go by default. */
const inbox = () => state.roles?.inboxFolder ?? 'Inbox';

/** Creates an element: el('div', { class: 'x', text: 'hi' }, child, …). */
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'text') e.textContent = v;
    else if (k === 'class') e.className = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (k === 'checked' || k === 'disabled' || k === 'value') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  if (res.status === 403) {
    showBanner('This page has expired. Open Settings from the NotesBook tray icon again.', 'err');
    throw new Error('expired');
  }
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

function showBanner(text, kind = 'ok') {
  const b = $('#banner');
  b.textContent = text;
  b.className = `banner ${kind}`;
  b.hidden = false;
  b.scrollIntoView({ block: 'nearest' });
}
const hideBanner = () => ($('#banner').hidden = true);

/** A confirmation in the page's own dialog. Resolves true when confirmed. */
function confirmDialog(title, body, ok, danger = false) {
  return new Promise((resolve) => {
    const d = $('#confirm-dialog');
    $('#confirm-title').textContent = title;
    $('#confirm-body').replaceChildren(...[body].flat().filter(Boolean).map((b) => (typeof b === 'string' ? el('p', { text: b }) : b)));
    const okBtn = $('#confirm-ok');
    okBtn.textContent = ok;
    okBtn.className = danger ? 'danger solid' : '';
    const done = (v) => {
      d.onclose = null;
      d.close();
      resolve(v);
    };
    okBtn.onclick = () => done(true);
    $('#confirm-cancel').onclick = () => done(false);
    d.onclose = () => resolve(false); // Esc
    d.showModal();
  });
}

const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const fmtTime = (iso) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** "1 minute", "5 minutes": a count with its word, singular or plural. */
const count = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`;
function ago(hours) {
  if (hours < 1) return `${Math.round(hours * 60)} min ago`;
  if (hours < 48) return `${Math.round(hours)} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

// --- Theme -------------------------------------------------------------------------------------------

function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  try {
    localStorage.setItem('notesbook-os-theme', theme);
  } catch {
    // Only a convenience: the setting is in config.json.
  }
  document.querySelectorAll('[data-theme-choice]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeChoice === theme)));
}

async function chooseTheme(theme) {
  const before = state.settings?.theme ?? 'system';
  applyTheme(theme); // at once; saved in the background
  const r = await api('POST', '/api/theme', { theme });
  if (r.status === 200) {
    if (state.settings) state.settings.theme = theme;
  } else {
    applyTheme(before);
    showBanner('Could not save the theme.', 'err');
  }
}

// --- State ---------------------------------------------------------------------------------------------

const state = {
  settings: null, // the settings as stored (without the client secret)
  versions: {}, // per part: calendars, tasks, structure, habits, general
  roles: null, // the vault roles in effect (Vault structure), as stored
  roleWarnings: [], // folders and templates the stored roles name that aren't in the vault
  structure: null, // the Vault structure screen's values, as on the page
  habits: [], // the habits in effect, as stored
  habitCatalog: null, // the phone's data types and the choices, from the service
  habitsEdit: [], // the Habits screen's values, as on the page
  accounts: [], // from /api/accounts: key, state, email, taskSync, …
  google: {}, // account key → { calendars, taskLists } from Google
  folders: [],
  calendarRows: [], // { account, id, title, fromGoogle, agenda, name, notes: { kind, folder, recurring } }
  listRows: [], // { account, id, title, synced, key, note, recurring }
  taskSync: {}, // account key → the Tasks switch, as on the page
  syncNewLists: {}, // account key → "Sync new lists", as on the page
  general: {}, // the General screen's values, as on the page
  dirty: { calendars: false, tasks: false, structure: false, habits: false, general: false },
  vault: null, // the last vault check
};

function markDirty(part) {
  state.dirty[part] = true;
  const bar = document.querySelector(`.savebar[data-part="${part}"]`);
  bar.querySelector('.save').disabled = false;
  bar.querySelector('.save-status').textContent = 'Unsaved changes.';
}
function markClean(part, text = 'No changes.') {
  state.dirty[part] = false;
  const bar = document.querySelector(`.savebar[data-part="${part}"]`);
  bar.querySelector('.save').disabled = true;
  bar.querySelector('.save-status').textContent = text;
}
const anyDirty = () => Object.values(state.dirty).some(Boolean);

// --- Router ----------------------------------------------------------------------------------------------

let current = null;
let ignoreHash = false;

function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const screen = SCREENS.includes(parts[0]) ? parts[0] : 'overview';
  return { screen, sub: parts.slice(1).join('/') };
}

async function route() {
  if (ignoreHash) {
    ignoreHash = false;
    return;
  }
  const { screen, sub } = parseHash();
  if (current && current !== screen && state.dirty[current]) {
    const leave = await confirmDialog(
      `Unsaved changes on ${SCREEN_NAMES[current]}`,
      `Your changes on ${SCREEN_NAMES[current]} aren't saved. Leave the screen and discard them?`,
      'Discard changes',
      true,
    );
    if (!leave) {
      ignoreHash = true;
      location.hash = `#/${current}`;
      return;
    }
    discard(current);
  }
  current = screen;
  for (const s of SCREENS) $(`#screen-${s}`).hidden = s !== screen;
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.screen === screen));
  hideBanner();
  window.scrollTo(0, 0);
  clearInterval(logTimer);
  if (screen === 'overview') renderOverview();
  if (screen === 'welcome') renderWelcome();
  if (screen === 'accounts') refreshAccounts();
  if (screen === 'vault') loadVaultCheck();
  if (screen === 'general') loadObsidianPlugins();
  if (screen === 'phone') loadPhone();
  if (screen === 'log') loadLog(true).catch(() => {}), (logTimer = setInterval(() => loadLog().catch(() => {}), 10_000));
  if (screen === 'help') showHelp(sub);
}

/** Leaving a screen without saving: back to the stored settings. */
function discard(part) {
  if (part === 'calendars') buildCalendarRows(), renderCalendars();
  if (part === 'tasks') buildListRows(), renderLists();
  if (part === 'general') renderGeneral();
  if (part === 'structure') renderStructure();
  if (part === 'habits') renderHabits();
  if (part === 'apps') renderApps();
  if (part === 'notifications') renderNotifications();
  clearErrors();
  markClean(part);
}

// --- Loading ---------------------------------------------------------------------------------------------

async function loadSettings() {
  const r = await api('GET', '/api/settings');
  state.settings = r.data.settings;
  state.versions = r.data.versions;
  state.clientSecretSet = r.data.clientSecretSet;
  state.roles = r.data.roles;
  state.roleWarnings = r.data.roleWarnings ?? [];
  state.habits = r.data.habits ?? [];
  state.habitCatalog = r.data.habitCatalog;
  state.appTypes = r.data.appTypes ?? {};
  state.attentionKinds = r.data.attentionKinds ?? {};
  state.vaultSyncMethods = r.data.vaultSyncMethods ?? {};
  applyTheme(state.settings.theme ?? 'system');
}

async function loadAll() {
  await loadSettings();
  const [accounts, folders] = await Promise.all([api('GET', '/api/accounts'), api('GET', '/api/folders')]);
  state.accounts = accounts.data;
  state.folders = folders.data;
  renderGeneral();
  renderStructure();
  renderHabits();
  renderApps();
  renderNotifications();
  renderAccounts();
  if (current === 'overview') renderOverview();
  if (current === 'welcome') renderWelcome();
  const google = await Promise.all(state.accounts.map((a) => api('GET', `/api/google?account=${encodeURIComponent(a.key)}`)));
  state.google = {};
  state.accounts.forEach((a, i) => (state.google[a.key] = google[i].data));
  buildCalendarRows();
  buildListRows();
  renderCalendars();
  renderLists();
  if (current === 'welcome') renderWelcome();
  for (const p of ['calendars', 'tasks', 'structure', 'habits', 'apps', 'notifications', 'general']) markClean(p);
}

/** Calendar rows: everything Google has, plus what the settings have that Google didn't list. */
function buildCalendarRows() {
  state.calendarRows = [];
  for (const a of state.settings.accounts ?? []) {
    const gCals = state.google[a.key]?.calendars?.items ?? [];
    const seen = new Set();
    const calRow = (id, title, fromGoogle) => {
      const c = (a.calendars ?? []).find((x) => x.id === id);
      seen.add(id);
      const n = c?.notes;
      const notes = !c ? { kind: 'ignore' } : n === 'ignore' ? { kind: 'ignore' } : n === undefined || n === 'inbox' ? { kind: 'inbox' } : { kind: 'folder', folder: n.folder, recurring: n.recurring };
      const titleRules = structuredClone(c?.titleRules ?? []).map((r) => ({ match: r.match ?? 'contains', text: r.text ?? '', folder: r.folder ?? '', template: r.template ?? '', recurring: r.recurring ?? 'series' }));
      state.calendarRows.push({ account: a.key, id, title, fromGoogle, agenda: c ? c.agenda !== false : false, name: c?.name ?? title, notes, titleRules });
    };
    for (const c of gCals) calRow(c.id, c.title, true);
    for (const c of a.calendars ?? []) if (!seen.has(c.id)) calRow(c.id, c.name, false);
  }
}

/** List rows and the Tasks switches, from the stored settings and Google. */
function buildListRows() {
  state.listRows = [];
  state.taskSync = {};
  state.syncNewLists = {};
  const lists = state.settings.taskLists ?? [];
  for (const a of state.settings.accounts ?? []) {
    state.taskSync[a.key] = a.taskSync !== false;
    state.syncNewLists[a.key] = a.syncNewLists === true;
    const seen = new Set();
    const listRow = (id, title, fromGoogle) => {
      const l = lists.find((x) => x.listId === id);
      seen.add(id);
      state.listRows.push({ account: a.key, id, title, fromGoogle, synced: !!l, key: l?.key ?? '', note: l?.note ?? '', recurring: l?.recurring === true });
    };
    for (const l of state.google[a.key]?.taskLists?.items ?? []) listRow(l.id, l.title, true);
    for (const l of lists) if (l.account === a.key && !seen.has(l.listId)) listRow(l.listId, l.note, false);
  }
}

// --- Overview --------------------------------------------------------------------------------------------

const STATE_PILL = {
  connected: ['ok', 'Connected'],
  permission: ['warn', 'Missing permission'],
  signin: ['err', 'Sign in needed'],
};
const pill = (s) => el('span', { class: `pill ${STATE_PILL[s]?.[0] ?? ''}`, text: STATE_PILL[s]?.[1] ?? s });

/** Compares two versions (1.2.10 > 1.2.9), as updates.ts does. */
function versionCompare(a, b) {
  const parts = (v) => String(v).replace(/^v/i, '').split(/[-+]/)[0].split('.').map((x) => Number.parseInt(x, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return Math.sign((x[i] ?? 0) - (y[i] ?? 0));
  return 0;
}

/** The Overview's Check now: asks GitHub for the latest release, then shows the Overview again. */
async function checkUpdatesNow(button) {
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

async function renderOverview() {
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
  const updatesCard = el('div', { class: 'card' },
    el('h2', { text: 'Version' }),
    el('p', { text: `This PC: NotesBook ${s.version}.` }),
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

// --- Getting started -------------------------------------------------------------------------------------

/** The phone app's install steps (docs/phone-app.md has the details). */
const PHONE_STEPS = [
  'Install Obsidian and its OneDrive Sync plugin on the phone, and let it sync this vault.',
  "Open the app's file on the phone. Samsung: turn off Auto Blocker first (Settings → Security and privacy); Play Protect may ask you to confirm, since the app isn't from the Play Store.",
  'In the app: choose the vault folder, and allow Health Connect (steps, exercise, and what your habits use).',
  'Set its battery use to Unrestricted, so it can sync in the background.',
];

let qrLoading = null;
/** The QR code encoder (vendored, MIT), loaded when a code is needed. Resolves false if it isn't there. */
function loadQr() {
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
async function qrImage(text) {
  if (!(await loadQr())) return null;
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return el('span', { class: 'qr' }, el('img', { src: qr.createDataURL(4, 2), alt: `QR code: ${text}` }));
}

async function renderWelcome() {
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

async function updateNow(version) {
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

// --- Accounts ----------------------------------------------------------------------------------------------

let pollTimer = null;

async function refreshAccounts() {
  const r = await api('GET', '/api/accounts');
  const changed = JSON.stringify(r.data.map((a) => [a.key, a.state])) !== JSON.stringify(state.accounts.map((a) => [a.key, a.state]));
  state.accounts = r.data;
  renderAccounts();
  if (current === 'overview') renderOverview();
  if (current === 'welcome' && changed) renderWelcome();
  return changed;
}

/** After a sign-in starts: check every few seconds for 5 minutes, and show the new state when it comes. */
function pollAfterSignIn(account) {
  clearInterval(pollTimer);
  const until = Date.now() + 5 * 60_000;
  pollTimer = setInterval(async () => {
    if (Date.now() > until) return clearInterval(pollTimer);
    const changed = await refreshAccounts().catch(() => false);
    const a = state.accounts.find((x) => x.key === account);
    if (changed && a?.state === 'connected') {
      clearInterval(pollTimer);
      showBanner(`"${account}" is connected.`);
      // Its calendars and lists can be listed now.
      const g = await api('GET', `/api/google?account=${encodeURIComponent(account)}`);
      state.google[account] = g.data;
      if (!state.dirty.calendars) buildCalendarRows(), renderCalendars();
      if (!state.dirty.tasks) buildListRows(), renderLists();
    }
  }, 4000);
}

function renderAccounts() {
  const box = $('#accounts-list');
  if (!state.accounts.length) return box.replaceChildren(el('p', { class: 'muted', text: 'No accounts.' }));
  box.replaceChildren(...state.accounts.map((a) => {
    const note = [];
    let action = null;
    if (a.state === 'connected') {
      if (a.expiresAt) note.push(`Sign-in expires ${a.estimated ? 'around' : 'on'} ${fmtDate(a.expiresAt)} (7 days after signing in, while the Google app is in Testing).`);
      if (a.checkError) note.push(`Couldn't check with Google just now: ${a.checkError}`);
    } else if (a.state === 'permission') {
      note.push(`Missing: ${(a.missingNames ?? []).join('; ')}.`);
      action = el('button', { type: 'button', text: 'Grant permission', on: { click: () => signIn(a.key, 'grant') } });
    } else {
      note.push('The sign-in expired or was revoked.');
      action = el('button', { type: 'button', text: 'Sign in', on: { click: () => signIn(a.key, 'signin') } });
    }
    return el('div', { class: 'row' },
      el('div', { class: 'grow' },
        el('strong', { text: a.key }), a.email ? el('span', { class: 'muted', text: `  ${a.email}` }) : null,
        el('div', { class: 'hint', text: note.join(' ') }),
        el('div', { class: 'hint', text: `Tasks ${a.taskSync ? 'on' : 'off'} (see Tasks).` })),
      pill(a.state),
      action,
      a.state !== 'signin' ? el('button', { type: 'button', class: 'secondary', text: 'Disconnect', on: { click: () => disconnectAccount(a.key) } }) : null,
      el('button', { type: 'button', class: 'danger', text: 'Remove account', on: { click: () => removeAccount(a.key) } }));
  }));
}

async function signIn(account, why) {
  const r = await api('POST', `/api/signin?account=${encodeURIComponent(account)}`);
  if (r.status === 202) {
    showBanner(why === 'grant'
      ? `A browser tab opened to sign in "${account}". Choose that Google account and tick every permission. This page updates by itself.`
      : `A browser tab opened to sign in "${account}". Choose that Google account and allow every permission. This page updates by itself.`);
    pollAfterSignIn(account);
  } else {
    showBanner(`Could not start signing in "${account}".`, 'err');
  }
}

/** Account changes rewrite the settings: unsaved changes on other screens would then be refused. */
function blockedByUnsaved() {
  const dirty = Object.keys(state.dirty).filter((p) => state.dirty[p]);
  if (!dirty.length) return false;
  showBanner(`Save or discard your changes on ${dirty.map((p) => SCREEN_NAMES[p]).join(' and ')} first.`, 'err');
  return true;
}

async function addAccount() {
  if (blockedByUnsaved()) return;
  const input = $('#new-account');
  clearErrors();
  const key = input.value.trim();
  const r = await api('POST', '/api/accounts/add', { key });
  if (r.status !== 200) {
    showErrors(r.data.errors ?? [{ field: '', message: r.data.error ?? 'Unknown error.' }], {});
    return;
  }
  input.value = '';
  await loadAll();
  showBanner(r.data.signingIn
    ? `"${key}" was added. A browser tab opened to sign in: choose the Google account and allow every permission. Its calendars and lists then appear here, all off.`
    : `"${key}" was added. Sign in from the list above.`);
  pollAfterSignIn(key);
}

async function disconnectAccount(key) {
  const ok = await confirmDialog(`Disconnect "${key}"?`,
    ['NotesBook stops reading this account: its sign-in is revoked at Google and deleted from this PC. Its settings stay, so you can sign in again later.'],
    'Disconnect', true);
  if (!ok) return;
  const r = await api('POST', '/api/accounts/disconnect', { key });
  await refreshAccounts();
  showBanner(r.data.revoked ? `"${key}" is disconnected.` : `"${key}" is disconnected on this PC. Google couldn't be told: remove the app under your Google account's third-party access if you want.`);
}

async function removeAccount(key) {
  if (blockedByUnsaved()) return;
  const usage = (await api('GET', `/api/accounts/usage?account=${encodeURIComponent(key)}`)).data;
  if (usage.onlyAccount) return showBanner("The only account can't be removed: add another one first.", 'err');
  const uses = [];
  if (usage.calendars.length) uses.push(el('p', {}, 'Its calendar settings: ', el('strong', { text: usage.calendars.join(', ') }), '.'));
  if (usage.taskLists.length) uses.push(el('p', {}, 'Its synced task lists: ', el('strong', { text: usage.taskLists.join(', ') }), '. They stop syncing; their mirror notes and tagged lines stay in the vault as they are.'));
  const ok = await confirmDialog(`Remove "${key}"?`, [
    uses.length ? el('p', { text: 'This account is used by:' }) : el('p', { text: 'No calendar or task list uses this account.' }),
    ...uses,
    el('p', { text: 'Its sign-in is revoked and deleted, and its settings are removed. Nothing changes in Google or in the vault.' }),
  ], 'Remove account', true);
  if (!ok) return;
  const r = await api('POST', '/api/accounts/remove', { key });
  if (r.status !== 200) return showBanner(`Not removed: ${(r.data.errors ?? []).map((e) => e.message).join(' ') || r.data.error}`, 'err');
  await loadAll();
  showBanner(`"${key}" was removed. The previous settings are kept as config.json.bak.`);
}

// --- Calendars ---------------------------------------------------------------------------------------------

function folderSelect(value, onChange) {
  const sel = el('select', { on: { change: (e) => onChange(e.target.value) } });
  const options = state.folders.includes(value) || !value ? state.folders : [value, ...state.folders];
  for (const f of options) sel.append(el('option', { value: f, text: f }));
  sel.value = value || inbox();
  return sel;
}

function accountNotice(key, what) {
  const a = state.accounts.find((x) => x.key === key);
  const g = state.google[key] ?? {};
  const err = what === 'calendars' ? g.calendars?.error : g.taskLists?.error;
  const link = () => el('a', { href: '#/accounts', text: 'Accounts' });
  if (a?.state === 'signin' || err === 'sign-in') return el('p', { class: 'notice' }, `This account must sign in before its ${what} can be listed (`, link(), ').');
  if (err === 'permission' || (what === 'calendars' && a?.state === 'permission')) {
    return el('p', { class: 'notice' }, `To list all of this account's ${what}, grant the missing permission (`, link(), '). Until then, only those already in the settings are shown.');
  }
  if (err) return el('p', { class: 'notice', text: `Could not list the ${what}: ${err}` });
  return null;
}

function renderCalendars() {
  const box = $('#calendars-list');
  box.replaceChildren();
  for (const a of state.settings.accounts ?? []) {
    box.append(el('h2', { text: a.key }), accountNotice(a.key, 'calendars') ?? '');
    const rows = state.calendarRows.filter((r) => r.account === a.key);
    if (!rows.length) {
      box.append(el('p', { class: 'muted', text: 'No calendars.' }));
      continue;
    }
    const tbody = el('tbody');
    for (const r of rows) {
      const rule = el('div', { class: 'rule' });
      const drawRule = () => {
        const kind = el('select', { 'aria-label': 'Notes for its events', on: { change: (e) => { r.notes.kind = e.target.value; if (r.notes.kind === 'folder') { r.notes.folder ??= inbox(); r.notes.recurring ??= 'series'; } drawRule(); markDirty('calendars'); } } },
          el('option', { value: 'ignore', text: 'No notes' }),
          el('option', { value: 'inbox', text: 'Notes in the Inbox (one per series)' }),
          el('option', { value: 'folder', text: 'Notes in a folder…' }));
        kind.value = r.notes.kind;
        kind.dataset.field = `cal:${r.account}:${r.id}:notes`;
        const parts = [kind];
        if (r.notes.kind === 'folder') {
          const f = folderSelect(r.notes.folder, (v) => { r.notes.folder = v; markDirty('calendars'); });
          f.dataset.field = `cal:${r.account}:${r.id}:notes.folder`;
          const rec = el('select', { on: { change: (e) => { r.notes.recurring = e.target.value; markDirty('calendars'); } } },
            el('option', { value: 'series', text: 'one note per series' }),
            el('option', { value: 'occurrence', text: 'one note per occurrence' }));
          rec.value = r.notes.recurring;
          rec.dataset.field = `cal:${r.account}:${r.id}:notes.recurring`;
          parts.push(f, rec);
        }
        rule.replaceChildren(...parts);
      };
      drawRule();
      const rules = el('div', { class: 'title-rules' });
      const drawRules = () => {
        const f = (k, sub) => `cal:${r.account}:${r.id}:titleRules[${k}].${sub}`;
        rules.replaceChildren(
          ...r.titleRules.map((t, k) => {
            const set = (key) => (e) => { t[key] = e.target.value; markDirty('calendars'); };
            const match = el('select', { 'aria-label': 'How the title matches', 'data-field': f(k, 'match'), on: { change: set('match') } },
              el('option', { value: 'contains', text: 'Title contains' }), el('option', { value: 'startsWith', text: 'Title starts with' }));
            match.value = t.match;
            const folder = folderSelect(t.folder, (v) => { t.folder = v; markDirty('calendars'); });
            folder.dataset.field = f(k, 'folder');
            const rec = el('select', { 'aria-label': 'Recurring events', 'data-field': f(k, 'recurring'), on: { change: set('recurring') } },
              el('option', { value: 'series', text: 'one note per series' }), el('option', { value: 'occurrence', text: 'one note per occurrence' }));
            rec.value = t.recurring;
            return el('div', { class: 'title-rule' },
              el('span', { class: 'muted', text: `${k + 1}.` }), match,
              el('input', { type: 'text', size: 16, value: t.text, placeholder: 'RPG', 'aria-label': 'Words in the title', 'data-field': f(k, 'text'), on: { input: set('text') } }),
              el('span', { class: 'muted', text: '→' }), folder, rec,
              el('input', { type: 'text', size: 24, value: t.template, placeholder: 'the event template', 'aria-label': 'Template', title: 'The template its notes are made from. Empty: the event template (Vault structure).', 'data-field': f(k, 'template'), on: { input: set('template') } }),
              el('button', { type: 'button', class: 'small', text: '↑', title: 'Check this rule earlier', disabled: k === 0, on: { click: () => { r.titleRules.splice(k - 1, 0, ...r.titleRules.splice(k, 1)); drawRules(); markDirty('calendars'); } } }),
              el('button', { type: 'button', class: 'small', text: 'Remove', on: { click: () => { r.titleRules.splice(k, 1); drawRules(); markDirty('calendars'); } } }),
            );
          }),
          el('button', { type: 'button', class: 'small', text: 'Add a title rule', title: 'Events whose title matches go to their own folder, with their own template', on: { click: () => { r.titleRules.push({ match: 'contains', text: '', folder: inbox(), template: '', recurring: 'series' }); drawRules(); markDirty('calendars'); } } }),
        );
      };
      drawRules();
      const name = el('input', { type: 'text', value: r.name, 'aria-label': 'Name', on: { input: (e) => { r.name = e.target.value; markDirty('calendars'); } } });
      name.dataset.field = `cal:${r.account}:${r.id}:name`;
      tbody.append(el('tr', {},
        el('td', { class: 'center' }, el('input', { type: 'checkbox', checked: r.agenda, title: 'Show in the agenda', 'aria-label': 'Show in the agenda', on: { change: (e) => { r.agenda = e.target.checked; markDirty('calendars'); } } })),
        el('td', {}, name, el('div', { class: 'muted', text: r.fromGoogle ? (r.title !== r.name ? `In Google: ${r.title}` : '') : 'Not listed by Google' })),
        el('td', {}, rule, rules)));
    }
    box.append(el('table', {}, el('thead', {}, el('tr', {}, el('th', { class: 'center', text: 'Agenda' }), el('th', { text: 'Name' }), el('th', { text: 'Notes for its events' }))), tbody));
  }
  box.append(
    el('p', { class: 'hint', text: 'Title rules: the first rule whose words are in an event\'s title (case and accents don\'t matter) picks its folder and template; other events follow the calendar\'s choice. They apply when a note is made: notes already made stay where they are.' }),
    el('button', { type: 'button', text: 'Preview the next 14 days', on: { click: previewCalendars } }),
    el('div', { id: 'calendars-preview' }),
  );
}

/** Where the next 14 days' events would get their notes, with the screen's settings as they are now (saved or not). */
async function previewCalendars() {
  const out = $('#calendars-preview');
  out.replaceChildren(el('p', { class: 'muted', text: 'Reading the calendars…' }));
  const { value, where } = buildPart('calendars');
  const r = await api('POST', '/api/calendars/preview', { calendars: value });
  if (r.status === 400) {
    showErrors(r.data.errors, where);
    return out.replaceChildren(el('p', { class: 'notice', text: 'Correct the marked fields to see the preview.' }));
  }
  clearErrors();
  const { rows, failed, warnings } = r.data;
  const place = (x) => {
    if (!x.folder) return el('span', { class: 'muted', text: 'no note' });
    const how = x.rule >= 0 ? `title rule ${x.rule + 1}` : 'the calendar\'s rule';
    return el('span', {}, x.folder, el('span', { class: 'muted', text: ` · ${how}${x.series ? ' · one note for the series' : ''}${x.template ? ` · ${x.template}` : ''}` }));
  };
  const warn = (w) => {
    let field = w.field;
    for (const [prefix, page] of Object.entries(where)) if (field.startsWith(prefix + '.')) field = page + ':' + field.slice(prefix.length + 1);
    const target = document.querySelector(`[data-field="${CSS.escape(field)}"]`);
    if (target) target.insertAdjacentElement('afterend', el('div', { class: 'field-warning', text: `⚠️ ${w.message}` }));
    return el('li', { text: w.message });
  };
  document.querySelectorAll('#calendars-list .field-warning').forEach((e) => e.remove());
  out.replaceChildren(
    warnings.length ? el('div', { class: 'notice' }, el('p', { text: 'Not blocking, but no notes are made for these until they exist:' }), el('ul', {}, warnings.map(warn))) : '',
    ...failed.map((f) => el('p', { class: 'notice', text: `${f.account} · ${f.calendar}: couldn't be read (${f.message}).` })),
    rows.length
      ? el('table', {},
          el('thead', {}, el('tr', {}, el('th', { text: 'Date' }), el('th', { text: 'Calendar' }), el('th', { text: 'Event' }), el('th', { text: 'Its note' }))),
          el('tbody', {}, rows.map((x) => el('tr', {}, el('td', { text: x.date }), el('td', { text: x.calendar }), el('td', { text: x.title }), el('td', {}, place(x))))))
      : el('p', { class: 'muted', text: 'No events in the next 14 days in calendars with notes or title rules.' }),
  );
}

// --- Tasks -------------------------------------------------------------------------------------------------

async function toggleTasks(key, on, input) {
  if (!on) {
    const synced = state.listRows.filter((r) => r.account === key && r.synced);
    if (synced.length) {
      const ok = await confirmDialog(`Turn Tasks off for "${key}"?`, [
        el('p', {}, 'These lists will stop syncing: ', el('strong', { text: synced.map((r) => r.note || r.title).join(', ') }), '.'),
        el('p', { text: 'Their mirror notes and the tagged lines in your notes stay in the vault untouched, and nothing changes in Google. This account\'s tasks also leave the daily agenda.' }),
        el('p', { class: 'muted', text: 'It takes effect when you save this screen.' }),
      ], 'Turn off');
      if (!ok) {
        input.checked = true;
        return;
      }
      for (const r of synced) r.synced = false;
    }
    state.syncNewLists[key] = false;
  }
  state.taskSync[key] = on;
  renderLists();
  markDirty('tasks');
}

function renderLists() {
  const box = $('#tasklists-list');
  box.replaceChildren();
  for (const a of state.settings.accounts ?? []) {
    const on = state.taskSync[a.key];
    const sw = el('input', { type: 'checkbox', role: 'switch', checked: on, on: { change: (e) => toggleTasks(a.key, e.target.checked, e.target) } });
    box.append(el('h2', {}, a.key, el('label', { class: 'switch' }, sw, el('span', { text: 'Tasks' }))));
    if (!on) box.append(el('p', { class: 'muted', text: 'Tasks are off: this account\'s lists aren\'t in the daily agenda and can\'t be synced. Turning them on doesn\'t sync any list by itself.' }));
    else box.append(newListsOption(a.key));
    box.append(accountNotice(a.key, 'task lists') ?? '');
    const rows = state.listRows.filter((r) => r.account === a.key);
    if (!rows.length) {
      box.append(el('p', { class: 'muted', text: 'No task lists.' }));
      continue;
    }
    const tbody = el('tbody');
    for (const r of rows) {
      const input = (prop, placeholder) => {
        const i = el('input', { type: 'text', value: r[prop], placeholder, 'aria-label': placeholder, disabled: !on || !r.synced, on: { input: (e) => { r[prop] = e.target.value; markDirty('tasks'); } } });
        i.dataset.field = `list:${r.id}:${prop}`;
        return i;
      };
      const rec = el('input', { type: 'checkbox', checked: r.recurring, 'aria-label': 'Recurring', disabled: !on || !r.synced, on: { change: (e) => { r.recurring = e.target.checked; markDirty('tasks'); } } });
      const synced = el('input', {
        type: 'checkbox', checked: r.synced, disabled: !on, 'aria-label': 'Synced',
        on: { change: (e) => {
          r.synced = e.target.checked;
          if (r.synced && !r.key) r.key = suggestKey(r.title);
          if (r.synced && !r.note) r.note = r.title.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[\\/:*?"<>|#^[\]]/g, '').trim() || r.key;
          renderLists();
          markDirty('tasks');
        } },
      });
      synced.dataset.field = `list:${r.id}:account`;
      tbody.append(el('tr', { class: on ? '' : 'disabled' },
        el('td', { class: 'center' }, synced),
        el('td', { text: r.title }),
        el('td', {}, el('span', { class: 'muted', text: '#gtask/' }), input('key', 'tag')),
        el('td', {}, input('note', 'mirror note')),
        el('td', { class: 'center' }, rec)));
    }
    box.append(el('table', {}, el('thead', {}, el('tr', {},
      el('th', { class: 'center', text: 'Synced' }), el('th', { text: 'List in Google' }), el('th', { text: 'Tag' }), el('th', { text: 'Mirror note' }), el('th', { class: 'center', text: 'Recurring' }))), tbody));
  }
}

/** "Sync new lists": turning it on also ticks the account's lists that are there now (untick the ones to leave out). */
function newListsOption(key) {
  const box = el('input', {
    type: 'checkbox', checked: state.syncNewLists[key], 'aria-label': 'Sync new lists',
    on: { change: (e) => {
      state.syncNewLists[key] = e.target.checked;
      if (e.target.checked) {
        for (const r of state.listRows) {
          if (r.account !== key || r.synced || !r.fromGoogle) continue;
          r.synced = true;
          if (!r.key) r.key = suggestKey(r.title);
          if (!r.note) r.note = r.title.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[\\/:*?"<>|#^[\]]/g, '').trim() || r.key;
        }
      }
      renderLists();
      markDirty('tasks');
    } },
  });
  box.dataset.field = `syncNewLists:${key}`;
  return el('div', { class: 'field' },
    el('label', {}, box, ' Sync new lists'),
    el('div', { class: 'hint', text: 'Lists added to this account in Google later are synced as they appear, each with a tag and a mirror note from its name. Turning this on ticks the lists that are there now; untick any you want to leave out.' }));
}

function suggestKey(title) {
  const k = title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return k && !/^\d+$/.test(k) ? k : 'lista';
}

// --- General -----------------------------------------------------------------------------------------------

const GENERAL = ['vaultPath', 'refreshMinutes', 'tray', 'language', 'apkFolder', 'vaultSync', 'syncCommand'];
const LANGUAGE_NAMES = { en: 'English', pt: 'Português' };

function renderGeneral() {
  const s = state.settings;
  const g = (state.general = { ...Object.fromEntries(GENERAL.map((k) => [k, s[k]])), clientId: s.oauth?.clientId, newClientSecret: '' });
  const field = (label, path, input, hint) => {
    input.dataset.field = path;
    const control = input.matches('input, select') ? input : input.querySelector('input, select');
    control.id = `f-${path}`;
    return el('div', { class: 'field' }, el('label', { text: label, for: control.id }), input, hint ? el('div', { class: 'hint', text: hint }) : null);
  };
  const text = (key, value, type = 'text') =>
    el('input', { type, value: value ?? '', size: 60, on: { input: (e) => { g[key] = type === 'number' ? (e.target.value === '' ? undefined : Number(e.target.value)) : e.target.value; markDirty('general'); } } });
  const tray = el('input', { type: 'checkbox', checked: s.tray !== false, on: { change: (e) => { g.tray = e.target.checked; markDirty('general'); } } });
  // Vault sync: the method, and the command the phone app runs (empty: the method's own, shown as the placeholder).
  const methods = state.vaultSyncMethods ?? {};
  const syncAbout = el('div', { class: 'hint' });
  const command = text('syncCommand', s.syncCommand ?? '');
  const showSync = () => {
    const m = methods[g.vaultSync ?? 'onedrive'] ?? {};
    syncAbout.textContent = `${m.about ?? ''} Changeable any time: NotesBook.json tells the phone app at the next refresh.`;
    command.placeholder = m.command ?? 'None: Open Home only opens Obsidian';
  };
  const sync = el('select', { on: { change: (e) => { g.vaultSync = e.target.value; showSync(); markDirty('general'); } } },
    ...Object.entries(methods).map(([v, m]) => el('option', { value: v, text: m.label, selected: (s.vaultSync ?? 'onedrive') === v })));
  showSync();
  const secret = el('input', { type: 'password', value: '', size: 40, autocomplete: 'new-password', placeholder: state.clientSecretSet ? 'Leave empty to keep the current one' : 'Required', on: { input: (e) => { g.newClientSecret = e.target.value; markDirty('general'); } } });
  $('#general-form').replaceChildren(
    field('Vault folder', 'vaultPath', text('vaultPath', s.vaultPath), 'The folder that has the .obsidian folder.'),
    field('Refresh every (minutes)', 'refreshMinutes', text('refreshMinutes', s.refreshMinutes ?? 5, 'number')),
    field('Tray icon', 'tray', el('label', {}, tray, ' Show the tray icon'), 'Turning it off doesn\'t stop the service.'),
    field('Language of what NotesBook writes', 'language',
      el('select', { on: { change: (e) => { g.language = e.target.value; markDirty('general'); } } },
        ...Object.entries(LANGUAGE_NAMES).map(([v, label]) => el('option', { value: v, text: label, selected: (s.language ?? 'en') === v }))),
      "The agenda, event notes, the review and the warnings, from the next refresh. Notes already written keep their text, and the event notes' property names don't change."),
    field('Vault sync', 'vaultSync', el('div', {}, sync, syncAbout)),
    field('Sync now command', 'syncCommand', command,
      'What the phone app\'s Open Home runs in Obsidian (with the Advanced URI plugin) to send its files to the PC: a command id, "plugin:command". Empty: the one shown, for the vault sync chosen.'),
    field('APK folder', 'apkFolder', text('apkFolder', s.apkFolder ?? ''), 'Where "Copy the app" puts the phone app. Outside the vault; empty: OneDrive\\NotesBook-os.'),
    field('Google OAuth client ID', 'oauth.clientId', text('clientId', s.oauth?.clientId)),
    field('Google OAuth client secret', 'oauth.clientSecret', secret, 'Never shown here. Only to replace it.'),
  );
}

// --- Moving the settings to another PC ----------------------------------------------------------------------

/** Downloads the settings as a file (what's saved: unsaved changes on the screens aren't in it). */
async function exportSettingsFile() {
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
const obsidianDifference = (d) =>
  el('li', {}, el('strong', { text: d.about }), `: ${d.message}`,
    d.settings ? el('div', { class: 'hint', text: d.settings.slice(0, 12).join(', ') + (d.settings.length > 12 ? `, and ${d.settings.length - 12} more` : '') }) : null);

/** Reads the chosen file, shows what importing it would change, and imports it when confirmed. */
async function importSettingsFile(file) {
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
async function loadObsidianPlugins() {
  const box = $('#obsidian-plugins');
  const r = await api('GET', '/api/obsidian');
  if (r.status !== 200) return box.replaceChildren(el('p', { class: 'error', text: r.data.error ?? 'Could not read them.' }));
  const o = r.data;
  if (!o) return box.replaceChildren(el('p', { class: 'muted', text: 'This vault has no .obsidian folder: open it in Obsidian once.' }));
  const json = (v) => el('pre', {}, el('code', { text: JSON.stringify(v, null, 2) }));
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

// --- Notifications -----------------------------------------------------------------------------------------

const NOTIFICATIONS = ['notifications', 'phoneStaleHours', 'phoneFilesStaleHours'];
const LEVEL_NAMES = { red: 'Red', amber: 'Amber', blue: 'Blue' };

/** The kinds (on unless in `off`), the balloons and the phone's hours, as the page edits them. */
function renderNotifications() {
  const s = state.settings;
  const n = (state.notificationsEdit = {
    off: [...(s.notifications?.off ?? [])],
    balloons: s.notifications?.balloons !== false,
    updateChecks: s.notifications?.updateChecks !== false,
    phoneStaleHours: s.phoneStaleHours,
    phoneFilesStaleHours: s.phoneFilesStaleHours,
  });
  const changed = () => markDirty('notifications');
  const kinds = Object.entries(state.attentionKinds ?? {});
  const rows = kinds.map(([k, info]) => {
    const box = el('input', { type: 'checkbox', id: `f-notify-${k}`, checked: !n.off.includes(k), on: { change: (e) => {
      n.off = e.target.checked ? n.off.filter((x) => x !== k) : [...n.off, k];
      changed();
    } } });
    return el('div', { class: 'field' },
      el('label', { for: box.id }, box, ' ', el('span', { class: `dot dot-${info.level}`, title: LEVEL_NAMES[info.level] }), ' ', info.label),
      el('div', { class: 'hint', text: info.detail }));
  });
  const hours = (key, def) =>
    el('input', { type: 'number', min: '1', id: `f-${key}`, 'data-field': key, value: s[key] ?? def, class: 'narrow', on: { input: (e) => { n[key] = e.target.value === '' ? undefined : Number(e.target.value); changed(); } } });
  const balloons = el('input', { type: 'checkbox', id: 'f-notify-balloons', checked: n.balloons, on: { change: (e) => { n.balloons = e.target.checked; changed(); } } });
  const updates = el('input', { type: 'checkbox', id: 'f-notify-updateChecks', checked: n.updateChecks, on: { change: (e) => { n.updateChecks = e.target.checked; changed(); } } });
  $('#notifications-form').replaceChildren(
    el('fieldset', { class: 'group', 'data-field': 'notifications.off' }, el('legend', { text: 'Show' }), ...rows),
    el('fieldset', { class: 'group' }, el('legend', { text: 'Windows notifications' }),
      el('div', { class: 'field', 'data-field': 'notifications.balloons' }, el('label', { for: balloons.id }, balloons, ' A notification for each new amber or red item'),
        el('div', { class: 'hint', text: 'Once per item: it shows again only if the item goes away and comes back. Off: the tray dot and menu still show them.' }))),
    el('fieldset', { class: 'group' }, el('legend', { text: 'Phone' }),
      el('div', { class: 'field' }, el('label', { for: 'f-phoneFilesStaleHours', text: "The phone's files haven't reached this PC for more than (hours)" }), hours('phoneFilesStaleHours', 6),
        el('div', { class: 'hint', text: 'With background sync on, the app rewrites its status file every few hours.' })),
      el('div', { class: 'field' }, el('label', { for: 'f-phoneStaleHours', text: 'The phone app last synced more than (hours) ago' }), hours('phoneStaleHours', 12))),
    el('fieldset', { class: 'group' }, el('legend', { text: 'Updates' }),
      el('div', { class: 'field', 'data-field': 'notifications.updateChecks' }, el('label', { for: updates.id }, updates, ' Check for a new version once a day'),
        el('div', { class: 'hint', text: "NotesBook asks GitHub for its latest release, without signing in and without sending anything about you. Off: it never asks." }))),
  );
}

/** The notifications part to save: what's left at the default is left out of the file. */
function notificationsToSave() {
  const n = state.notificationsEdit;
  const block = n.off.length || !n.balloons || !n.updateChecks
    ? { ...(n.off.length ? { off: n.off } : {}), ...(n.balloons ? {} : { balloons: false }), ...(n.updateChecks ? {} : { updateChecks: false }) }
    : undefined;
  return { notifications: block, phoneStaleHours: n.phoneStaleHours, phoneFilesStaleHours: n.phoneFilesStaleHours };
}

// --- Vault structure ---------------------------------------------------------------------------------------

/** The roles as the page edits them: a copy of the stored ones. */
function renderStructure() {
  const v = (state.structure = structuredClone(state.roles));
  const changed = () => markDirty('structure');
  const field = (label, path, input, hint) => {
    input.dataset.field = `vault.${path}`;
    input.id = `f-vault-${path}`;
    return el('div', { class: 'field' }, el('label', { text: label, for: input.id }), input, hint ? el('div', { class: 'hint', text: hint }) : null);
  };
  /** A text box bound to obj[key]. */
  const text = (obj, key, placeholder = '') =>
    el('input', { type: 'text', value: obj[key] ?? '', size: 60, placeholder, on: { input: (e) => { obj[key] = e.target.value; changed(); } } });
  const group = (title, ...children) => el('fieldset', { class: 'group' }, el('legend', { text: title }), ...children);

  const monthlyList = el('div');
  const drawMonthly = () => {
    monthlyList.replaceChildren(
      ...v.monthlyNotes.map((m, i) =>
        el('div', { class: 'monthly' },
          field(`Monthly note ${i + 1}`, `monthlyNotes[${i}].note`, text(m, 'note', 'Health/YYYY-MM Health.md'), 'YYYY-MM is the month. Its folder must exist.'),
          field('Its template', `monthlyNotes[${i}].template`, text(m, 'template', 'Templates/Health month.md')),
          el('button', { type: 'button', class: 'small', text: 'Remove this monthly note', on: { click: () => { v.monthlyNotes.splice(i, 1); drawMonthly(); changed(); } } }),
        )),
      el('button', { type: 'button', class: 'small', text: 'Add a monthly note', on: { click: () => { v.monthlyNotes.push({ note: '', template: '' }); drawMonthly(); changed(); } } }),
    );
    showRoleWarnings();
  };

  $('#structure-form').replaceChildren(
    group('Daily notes',
      field('Folder', 'dailyFolder', text(v, 'dailyFolder')),
      field('File name format', 'dailyFormat', text(v, 'dailyFormat'),
        'As in Obsidian\'s Daily notes plugin (moment.js), e.g. YYYY-MM-DD. A / makes subfolders: YYYY/MM/YYYY-MM-DD.'),
      field('Template', 'dailyTemplate', text(v, 'dailyTemplate'), 'New daily notes are made from it.'),
    ),
    group('Folders',
      field('Templates folder', 'templatesFolder', text(v, 'templatesFolder'), 'As set in Obsidian\'s Templates plugin. Tagged tasks in it are never synced.'),
      field('Inbox', 'inboxFolder', text(v, 'inboxFolder'), 'Where Obsidian puts new notes, and calendar event notes by default.'),
      field('Tasks folder', 'tasksFolder', text(v, 'tasksFolder'), 'Where the synced task lists\' mirror notes are.'),
    ),
    group('Notes',
      field('Calendar event template', 'eventTemplate', text(v, 'eventTemplate'), 'Notes for calendar events are made from it.'),
      field('Habits note', 'habitsNote', text(v, 'habitsNote'), "Its properties are the habits' targets and level thresholds (see Habits)."),
      field('Home note', 'homeNote', text(v, 'homeNote'), "The vault's start page: Open Home in the tray menu and the phone app opens it."),
    ),
    group('Weekly review',
      el('p', { class: 'hint', text: 'On Sunday from 06:00, a note for the week is made in this folder (e.g. 2026-W49 Review), with a summary of the week that is kept current until the end of the day. Leave the folder empty for no review.' }),
      field('Folder', 'reviewsFolder', text(v, 'reviewsFolder')),
      field('Template', 'reviewTemplate', text(v, 'reviewTemplate'), 'The review is made from it. The summary goes where its review markers are; the vault check\'s Fix adds them.'),
    ),
    group('Media',
      el('p', { class: 'hint', text: 'Films, books, series, games: list the day\'s titles in the daily note\'s media property. A title\'s note shows the days it appears and who you were with; the hub shows this week\'s and this month\'s. Leave the folder empty for none of it.' }),
      field('Folder', 'mediaFolder', text(v, 'mediaFolder')),
      field('Hub note', 'mediaHub', text(v, 'mediaHub'), 'The media\'s start page.'),
      field('Template', 'mediaTemplate', text(v, 'mediaTemplate'), 'A title\'s note is made from it.'),
      field('People folder', 'peopleFolder', text(v, 'peopleFolder'), 'Optional: where people\'s notes are, so a title\'s note lists only people.'),
    ),
    group('Training log',
      field('Note', 'trainingLog.note', text(v.trainingLog, 'note'), 'One per month (YYYY-MM is the month). The daily notes\' treino property reads the workouts from it.'),
      field('Template', 'trainingLog.template', text(v.trainingLog, 'template'), 'It\'s created each month from this template. Empty: never created, only read.'),
    ),
    group('Monthly notes',
      el('p', { class: 'hint', text: 'Created on the first refresh of each month, from their template: {{title}} is the note\'s name, {{date}} the first of the month.' }),
      monthlyList,
    ),
    group('Phone app',
      field('Folder', 'phone.folder', text(v.phone, 'folder'), 'Where the NotesBook phone app writes its files. It reads this from NotesBook.json in the vault.'),
      field('Monthly file name', 'phone.logFile', text(v.phone, 'logFile'), 'Steps and workouts. YYYY-MM is the month.'),
      field('Data file name', 'phone.dataFile', text(v.phone, 'dataFile'), 'Each other data type a habit uses (sleep, water…) gets one per month. {type} is the type, YYYY-MM the month.'),
      field('Status file name', 'phone.statusFile', text(v.phone, 'statusFile')),
    ),
  );
  drawMonthly();
}

/** The stored roles' warnings, under their fields (only while the screen shows the stored values). */
function showRoleWarnings() {
  document.querySelectorAll('#structure-form .field-warning').forEach((e) => e.remove());
  if (state.dirty.structure) return;
  for (const w of state.roleWarnings) {
    const target = document.querySelector(`#structure-form [data-field="${CSS.escape(w.field)}"]`);
    if (target) target.insertAdjacentElement('afterend', el('div', { class: 'field-warning', text: `⚠️ ${w.message}` }));
  }
}

// --- Apps --------------------------------------------------------------------------------------------------

/** The apps as the page edits them: a copy of the stored ones. */
function renderApps() {
  const apps = (state.appsEdit = structuredClone(state.settings.apps ?? []));
  const form = $('#apps-form');
  const changed = () => markDirty('apps');
  const draw = () => {
    form.replaceChildren(
      ...apps.map((a, i) => {
        const id = (k) => `f-apps-${i}-${k}`;
        const input = (k, attrs) => el('input', { id: id(k), 'data-field': `apps[${i}].${k}`, value: a[k] ?? '', ...attrs, on: { input: (e) => { a[k] = e.target.value; changed(); } } });
        return el('fieldset', { class: 'group' },
          el('legend', { text: a.name.trim() || `App ${i + 1}` }),
          el('div', { class: 'field' }, el('label', { text: 'Name', for: id('name') }), input('name', { type: 'text', size: 30, placeholder: 'StoryGraph' })),
          el('div', { class: 'field' }, el('label', { text: 'Type', for: id('type') }),
            el('select', { id: id('type'), 'data-field': `apps[${i}].type`, on: { change: (e) => { a.type = e.target.value; changed(); } } },
              ...Object.entries(state.appTypes).map(([v, label]) => el('option', { value: v, text: label, selected: a.type === v })))),
          el('div', { class: 'field' }, el('label', { text: 'Your profile\'s address', for: id('url') }), input('url', { type: 'url', size: 60, placeholder: 'https://app.thestorygraph.com/profile/…' }),
            el('div', { class: 'hint', text: 'https:// or http:// only.' })),
          el('button', { type: 'button', class: 'small', text: 'Remove this app', on: { click: () => { apps.splice(i, 1); draw(); changed(); } } }),
        );
      }),
      el('button', { type: 'button', class: 'small', text: 'Add an app', on: { click: () => { apps.push({ name: '', type: 'books', url: '' }); draw(); changed(); } } }),
    );
  };
  draw();
}

// --- Habits ------------------------------------------------------------------------------------------------

const SOURCE_KINDS = { manual: 'Typed in the note', phone: 'Phone (Health Connect)', vault: 'Training log' };
const SUMMARY_NAMES = { total: 'Total of the day', duration: 'Duration', last: 'Last reading', average: 'Average of the day', exists: 'Any data (yes/no)' };
const COMBINE_NAMES = { highest: 'The highest value', sum: 'The sum', any: 'Any: ticked if any source is (or the first value)' };
const DONE_NAMES = { ticked: 'Ticked', filled: 'Filled in', atLeast: 'At least the target', atMost: 'At most the target', equals: 'Equal to the target' };
const TYPE_NAMES = { checkbox: 'Checkbox', number: 'Number', text: 'Text' };
const NEEDS_TARGET = ['atLeast', 'atMost', 'equals'];

/** A <select> of choices (value → label), bound to obj[key]. */
function choice(obj, key, names, onChange, field) {
  const s = el('select', { 'data-field': field, on: { change: (e) => { obj[key] = e.target.value; onChange(); } } },
    ...Object.entries(names).map(([v, label]) => el('option', { value: v, text: label, selected: obj[key] === v })));
  return s;
}

/** The habits as the page edits them: a copy of the stored ones. */
function renderHabits() {
  const habits = (state.habitsEdit = structuredClone(state.habits));
  const cat = state.habitCatalog;
  if (!cat) return;
  const form = $('#habits-form');
  const changed = () => markDirty('habits');
  const redraw = () => { draw(); changed(); };
  const phoneNames = Object.fromEntries(Object.entries(cat.phoneTypes).map(([k, t]) => [k, t.label]));
  const field = (label, path, input, hint) => {
    input.dataset.field ??= path;
    input.id = `f-${path}`;
    return el('div', { class: 'field' }, el('label', { text: label, for: input.id }), input, hint ? el('div', { class: 'hint', text: hint }) : null);
  };
  const text = (obj, key, path, placeholder = '', size = 30) =>
    el('input', { type: 'text', value: obj[key] ?? '', size, placeholder, 'data-field': path, on: { input: (e) => { obj[key] = e.target.value; changed(); } } });
  const number = (obj, key, path) =>
    el('input', { type: 'number', step: 'any', min: '0', value: obj[key] ?? '', 'data-field': path, class: 'narrow', on: { input: (e) => { obj[key] = e.target.value === '' ? undefined : Number(e.target.value); changed(); } } });
  /** A threshold: the habits note's property, and the number used while it's missing there. */
  const threshold = (t, path) => el('span', { class: 'inline' },
    text(t, 'property', `${path}.property`, 'property in the habits note', 22), ' default ', number(t, 'default', `${path}.default`));

  const sourceRow = (h, s, i, j) => {
    const path = `habits[${i}].sources[${j}]`;
    const kind = choice(s, 'kind', SOURCE_KINDS, () => {
      for (const k of ['dataType', 'summary', 'filter', 'from']) delete s[k];
      if (s.kind === 'phone') Object.assign(s, { dataType: 'steps', summary: 'total' });
      if (s.kind === 'vault') s.from = 'trainingLog';
      redraw();
    }, `${path}.kind`);
    const parts = [kind];
    if (s.kind === 'phone') {
      const type = cat.phoneTypes[s.dataType];
      parts.push(choice(s, 'dataType', phoneNames, () => { s.summary = cat.phoneTypes[s.dataType].summaries[0]; delete s.filter; redraw(); }, `${path}.dataType`));
      parts.push(choice(s, 'summary', Object.fromEntries((type?.summaries ?? []).map((k) => [k, SUMMARY_NAMES[k] + (k !== 'exists' && type.unit ? ` (${type.unit})` : '')])), changed, `${path}.summary`));
      if (s.dataType === 'exercise') {
        s.filter ??= {};
        parts.push(text(s.filter, 'name', `${path}.filter`, 'workout name contains', 18), text(s.filter, 'app', `${path}.filter.app`, 'app contains (e.g. Hevy)', 18));
      }
    }
    parts.push(el('button', { type: 'button', class: 'small secondary', text: 'Remove', disabled: h.sources.length === 1, on: { click: () => { h.sources.splice(j, 1); redraw(); } } }));
    return el('div', { class: 'source-row' }, ...parts);
  };

  const levelRow = (h, l, i, k) => {
    const path = `habits[${i}].levels[${k}]`;
    const side = l.max && !l.min ? 'max' : 'min';
    const t = l[side] ?? (l[side] = { property: '', default: undefined });
    const which = el('select', { 'data-field': path, on: { change: (e) => { const v = l[side]; delete l[side]; l[e.target.value] = v; redraw(); } } },
      el('option', { value: 'min', text: 'at or above', selected: side === 'min' }), el('option', { value: 'max', text: 'below', selected: side === 'max' }));
    return el('div', { class: 'source-row' },
      text(l, 'name', `${path}.name`, 'level name', 12), which, threshold(t, `${path}.${side}`),
      el('button', { type: 'button', class: 'small secondary', text: 'Remove', on: { click: () => { h.levels.splice(k, 1); redraw(); } } }));
  };

  /** Who writes what, in a sentence. */
  const ownership = (h) => {
    const auto = h.sources.some((s) => s.kind !== 'manual');
    const typed = h.sources.some((s) => s.kind === 'manual');
    const p = h.property || '…';
    if (!auto) return `You fill in ${p}; NotesBook never changes it.`;
    const level = h.levels?.length && h.levelProperty ? ` and ${h.levelProperty} (the level reached: 0 none, 1 ${h.levels[0].name || 'the first'}…)` : '';
    return `NotesBook writes ${p}${level}.` + (typed ? ` What you type goes in ${p}_manual, which it only reads.` : '') +
      ` A value you type in ${p} itself is moved to ${p}_manual, never lost.`;
  };

  const habitBox = (h, i) => {
    const path = `habits[${i}]`;
    const box = el('fieldset', { class: 'group', 'data-field': path }, el('legend', { text: h.name || `Habit ${i + 1}` }));
    const isNumber = h.type === 'number';
    // What "done" can mean for this type: a checkbox ticked, a text filled in, a number filled in or against a target.
    const fits = h.type === 'checkbox' ? ['ticked'] : h.type === 'text' ? ['filled'] : ['filled', ...NEEDS_TARGET];
    if (!fits.includes(h.done.when)) h.done = { when: fits[0] };
    const doneChoices = Object.fromEntries(fits.map((k) => [k, DONE_NAMES[k]]));
    box.append(
      el('div', { class: 'row' },
        field('Name', `${path}.name`, text(h, 'name', `${path}.name`, 'e.g. Sleep', 20)),
        field('Property', `${path}.property`, text(h, 'property', `${path}.property`, 'e.g. sleep', 20)),
        field('Type', `${path}.type`, choice(h, 'type', TYPE_NAMES, () => { if (h.type !== 'number') { delete h.levels; delete h.levelProperty; } redraw(); }, `${path}.type`)),
      ),
      el('div', { class: 'field', 'data-field': `${path}.sources` }, el('label', { text: 'Where the value comes from' }),
        ...h.sources.map((s, j) => sourceRow(h, s, i, j)),
        el('button', { type: 'button', class: 'small', text: 'Add a source', on: { click: () => { h.sources.push({ kind: 'manual' }); redraw(); } } })),
    );
    if (h.sources.length > 1) box.append(field('With more than one value, use', `${path}.combine`, choice(h, 'combine', COMBINE_NAMES, changed, `${path}.combine`)));
    const done = field('Done when', `${path}.done.when`, choice(h.done, 'when', doneChoices, () => {
      if (NEEDS_TARGET.includes(h.done.when)) h.done.target ??= { property: '', default: undefined };
      else delete h.done.target;
      redraw();
    }, `${path}.done.when`));
    if (h.done.target) done.append(el('div', { 'data-field': `${path}.done.target` }, 'Target: ', threshold(h.done.target, `${path}.done.target`)));
    box.append(done);
    if (isNumber) {
      const levels = el('div', { class: 'field', 'data-field': `${path}.levels` }, el('label', { text: 'Levels (optional, e.g. for a heatmap)' }),
        ...(h.levels ?? []).map((l, k) => levelRow(h, l, i, k)),
        el('button', { type: 'button', class: 'small', text: 'Add a level', on: { click: () => { (h.levels ??= []).push({ name: '', min: { property: '', default: undefined } }); h.levelProperty ??= h.property ? `${h.property}_level` : ''; redraw(); } } }));
      box.append(levels);
      if (h.levels?.length) box.append(field('Level property', `${path}.levelProperty`, text(h, 'levelProperty', `${path}.levelProperty`, 'e.g. sleep_level', 20), 'The level reached each day: 0 none, 1 the first level, 2 the second…'));
    }
    box.append(
      el('p', { class: 'hint', text: ownership(h) }),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'small secondary', text: 'Move up', disabled: i === 0, on: { click: () => { habits.splice(i - 1, 0, ...habits.splice(i, 1)); redraw(); } } }),
        el('button', { type: 'button', class: 'small secondary', text: 'Move down', disabled: i === habits.length - 1, on: { click: () => { habits.splice(i + 1, 0, ...habits.splice(i, 1)); redraw(); } } }),
        el('button', { type: 'button', class: 'small secondary', text: 'Remove this habit', on: { click: async () => {
          if (!(await confirmDialog('Remove this habit?', `"${h.name || h.property}" is no longer filled in or counted. Its property stays in your notes as it is.`, 'Remove'))) return;
          habits.splice(i, 1);
          redraw();
        } } }),
      ),
    );
    return box;
  };

  function draw() {
    form.replaceChildren(
      ...habits.map(habitBox),
      el('button', { type: 'button', text: 'Add a habit', on: { click: () => { habits.push({ name: '', property: '', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'highest', done: { when: 'ticked' } }); redraw(); } } }),
    );
  }
  draw();
}

/** The Habits screen's list as the settings store it: empty extras left out, numbers as numbers. */
function habitsToSave() {
  return state.habitsEdit.map((h) => {
    const out = { name: h.name.trim(), property: h.property.trim(), type: h.type, sources: h.sources.map((s) => {
      if (s.kind !== 'phone') return s.kind === 'vault' ? { kind: 'vault', from: 'trainingLog' } : { kind: 'manual' };
      const filter = Object.fromEntries(Object.entries(s.filter ?? {}).filter(([, v]) => v?.trim()).map(([k, v]) => [k, v.trim()]));
      return { kind: 'phone', dataType: s.dataType, summary: s.summary, ...(Object.keys(filter).length ? { filter } : {}) };
    }), combine: h.combine ?? 'highest', done: { when: h.done.when, ...(h.done.target ? { target: h.done.target } : {}) } };
    if (h.levels?.length) {
      out.levels = h.levels;
      out.levelProperty = h.levelProperty ?? '';
    }
    return out;
  });
}

// --- Saving ------------------------------------------------------------------------------------------------

/** One screen's part of the settings, and which row each array entry came from (for errors). */
function buildPart(part) {
  const where = {}; // error path prefix → data-field prefix on the page
  const accounts = state.settings.accounts ?? [];
  if (part === 'calendars') {
    const value = {};
    accounts.forEach((acc, i) => {
      const rows = state.calendarRows.filter((r) => r.account === acc.key && (r.agenda || r.notes.kind !== 'ignore' || r.titleRules.length));
      value[acc.key] = rows.map((r, j) => {
        where[`accounts[${i}].calendars[${j}]`] = `cal:${r.account}:${r.id}`;
        const notes = r.notes.kind === 'folder' ? { folder: r.notes.folder, recurring: r.notes.recurring } : r.notes.kind;
        const titleRules = r.titleRules.map((t) => ({ match: t.match, text: t.text.trim(), folder: t.folder, ...(t.template.trim() ? { template: t.template.trim() } : {}), recurring: t.recurring }));
        return { id: r.id, name: r.name, ...(r.agenda ? {} : { agenda: false }), notes, ...(titleRules.length ? { titleRules } : {}) };
      });
    });
    return { value, where };
  }
  if (part === 'tasks') {
    const synced = state.listRows.filter((r) => r.synced && state.taskSync[r.account]);
    const taskLists = synced.map((r, k) => {
      where[`taskLists[${k}]`] = `list:${r.id}`;
      return { key: r.key.trim(), account: r.account, listId: r.id, note: r.note.trim(), ...(r.recurring ? { recurring: true } : {}) };
    });
    return { value: { taskSync: { ...state.taskSync }, syncNewLists: { ...state.syncNewLists }, taskLists }, where };
  }
  if (part === 'structure') return { value: state.structure, where };
  if (part === 'habits') return { value: habitsToSave(), where };
  if (part === 'apps') return { value: state.appsEdit.map((a) => ({ name: a.name.trim(), type: a.type, url: a.url.trim() })), where };
  if (part === 'notifications') return { value: notificationsToSave(), where };
  const { newClientSecret, ...value } = state.general;
  return { value, where, newClientSecret };
}

/** After a save: the stored settings get the saved part. */
function storeSaved(part, value) {
  const s = state.settings;
  if (part === 'calendars') for (const a of s.accounts) a.calendars = value[a.key] ?? a.calendars;
  else if (part === 'tasks') {
    for (const a of s.accounts) {
      a.taskSync = value.taskSync[a.key];
      if (value.syncNewLists[a.key]) a.syncNewLists = true;
      else delete a.syncNewLists;
    }
    s.taskLists = value.taskLists;
  } else if (part === 'habits') {
    s.habits = value;
    state.habits = structuredClone(value);
  } else if (part === 'apps') {
    if (value.length) s.apps = value; else delete s.apps;
  } else if (part === 'notifications') {
    for (const k of NOTIFICATIONS) if (value[k] === undefined || value[k] === '') delete s[k]; else s[k] = value[k];
  } else if (part === 'structure') {
    s.vault = value;
  } else {
    for (const k of GENERAL) if (value[k] === undefined || value[k] === '') delete s[k]; else s[k] = value[k];
    s.oauth = { ...(s.oauth ?? {}), clientId: value.clientId };
  }
}

function clearErrors() {
  document.querySelectorAll('.has-error').forEach((e) => e.classList.remove('has-error'));
  document.querySelectorAll('.error').forEach((e) => e.remove());
}

function showErrors(errors, where, part) {
  clearErrors();
  const unplaced = [];
  for (const e of errors) {
    let field = e.field;
    for (const [prefix, page] of Object.entries(where)) {
      if (field === prefix || field.startsWith(prefix + '.')) field = page + ':' + field.slice(prefix.length + 1);
    }
    field = field.replace(/:$/, '');
    let target = document.querySelector(`[data-field="${CSS.escape(field)}"]`);
    // Fall back to the nearest known field (e.g. "notes" for "notes.folder").
    for (let f = field; !target && f.includes('.'); ) {
      f = f.slice(0, f.lastIndexOf('.'));
      target = document.querySelector(`[data-field="${CSS.escape(f)}"]`);
    }
    if (!target) {
      unplaced.push(e.message);
      continue;
    }
    target.classList.add('has-error');
    target.insertAdjacentElement('afterend', el('div', { class: 'error', text: e.message }));
  }
  const n = errors.length;
  const what = `${n} ${n === 1 ? 'problem' : 'problems'} to fix`;
  if (unplaced.length) showBanner(`${part ? 'Not saved: ' : ''}${unplaced.join(' ')}`, 'err');
  const first = document.querySelector('.has-error');
  if (first) first.scrollIntoView({ block: 'center' });
  if (part) document.querySelector(`.savebar[data-part="${part}"] .save-status`).textContent = `Not saved: ${what}.`;
}

async function save(part) {
  const { value, where, newClientSecret } = buildPart(part);
  const bar = document.querySelector(`.savebar[data-part="${part}"]`);
  bar.querySelector('.save').disabled = true;
  bar.querySelector('.save-status').textContent = 'Saving…';
  const r = await api('POST', '/api/settings', { part, value, version: state.versions[part], newClientSecret: newClientSecret || undefined });
  if (r.status === 200) {
    clearErrors();
    state.versions = r.data.versions;
    state.roles = r.data.roles;
    state.roleWarnings = r.data.roleWarnings ?? [];
    storeSaved(part, value);
    if (newClientSecret) state.clientSecretSet = true;
    if (part === 'general') renderGeneral();
    if (part === 'tasks') renderLists();
    if (part === 'habits') renderHabits();
    if (part === 'apps') renderApps();
    if (part === 'notifications') renderNotifications();
    markClean(part, 'Saved.');
    if (part === 'structure') {
      renderStructure();
      const n = state.roleWarnings.length;
      if (n) document.querySelector('.savebar[data-part="structure"] .save-status').textContent = `Saved, with ${n} ${n === 1 ? 'warning' : 'warnings'}.`;
      renderCalendars(); // the inbox may have changed
    }
    showBanner(`Saved. The previous settings are kept as config.json.bak. The service uses them at its next refresh (within ${count(state.settings.refreshMinutes ?? 5, 'minute', 'minutes')}).`);
    state.vault = null; // the check depends on the settings (mirror notes, habits note, folders)
    api('GET', '/api/accounts').then((a) => { state.accounts = a.data; renderAccounts(); }).catch(() => {});
  } else if (r.status === 409) {
    bar.querySelector('.save').disabled = false;
    bar.querySelector('.save-status').textContent = 'Not saved.';
    showBanner(`Not saved: the ${SCREEN_NAMES[part]} settings were changed elsewhere since this page was opened. Reload the page and make your changes again.`, 'err');
  } else {
    bar.querySelector('.save').disabled = false;
    showErrors(r.data.errors ?? [{ field: '', message: r.data.error ?? 'Unknown error.' }], where, part);
  }
}

// --- Vault check -------------------------------------------------------------------------------------------

function updateVaultCount() {
  const link = document.querySelector('#nav a[data-screen="vault"]');
  link.querySelector('.count')?.remove();
  const n = state.vault?.filter((i) => i.status === 'warn').length ?? 0;
  if (n) link.append(el('span', { class: 'count', text: `⚠️ ${n}`, title: `${n} to fix` }));
}

async function loadVaultCheck() {
  const box = $('#vault-list');
  const r = await api('GET', '/api/vault-check');
  state.vault = r.data;
  updateVaultCount();
  const icon = { ok: '✅', warn: '⚠️', info: 'ℹ️' };
  const groups = [...new Set(r.data.map((i) => i.group))];
  const fixable = r.data.filter((i) => i.fix).map((i) => i.fix);
  box.replaceChildren(...groups.flatMap((g) => [
    el('h2', { text: g }),
    ...r.data.filter((i) => i.group === g).map((i) =>
      el('div', { class: 'check' },
        el('span', { text: icon[i.status] }),
        el('span', {}, i.title, i.fix ? el('button', { type: 'button', class: 'small fix', text: 'Fix', on: { click: () => previewFix([i.fix]) } }) : null),
        i.detail ? el('span', { class: 'detail', text: i.detail }) : null)),
  ]));
  const warns = r.data.filter((i) => i.status === 'warn').length;
  box.prepend(el('p', {},
    warns ? `${warns} ${warns === 1 ? 'thing' : 'things'} to fix${fixable.length ? `, ${fixable.length} of them with Fix. ` : '.'}` : 'Everything looks right.',
    fixable.length > 1 ? el('button', { type: 'button', class: 'small', text: 'Fix all', on: { click: () => previewFix(fixable) } }) : null));
}

/** Shows exactly what the fixes would add, file by file; applies them only when confirmed. */
async function previewFix(ids) {
  const r = await api('POST', '/api/fix/preview', { ids });
  const files = r.data;
  const dialog = $('#fix-dialog');
  if (!files.length) {
    showBanner('Nothing to fix any more: the vault check was out of date.', 'ok');
    loadVaultCheck();
    return;
  }
  const renames = files.some((f) => f.changes?.some((c) => c.removed));
  $('#fix-body').replaceChildren(
    el('p', { text: renames
      ? 'Only these lines are added, and the property names marked − become the ones marked +: only the name changes, the value stays. Nothing else in the files is changed, moved or removed. Each file is copied to the backups folder first.'
      : 'Only these lines are added. Nothing already in the files is changed, moved or removed. Each file is copied to the backups folder first.' }),
    ...files.map((f) => el('div', { class: 'fixfile' },
      el('h3', { text: `${f.action === 'create' ? 'New note' : 'Change in'} ${f.path}` }),
      f.action === 'create'
        ? el('pre', { class: 'diff' }, ...f.content.replace(/\n$/, '').split('\n').map((l) => el('div', { class: 'add', text: `+ ${l}` })))
        : el('pre', { class: 'diff' }, ...f.changes.flatMap((c, i) => [
            i > 0 ? el('div', { class: 'gap', text: '…' }) : null,
            el('div', { class: 'line', text: `line ${c.line}` }),
            c.before !== undefined ? el('div', { class: 'ctx', text: `  ${c.before}` }) : null,
            ...(c.removed ?? []).map((l) => el('div', { class: 'del', text: `− ${l}` })),
            ...c.added.map((l) => el('div', { class: 'add', text: `+ ${l}` })),
            c.after !== undefined ? el('div', { class: 'ctx', text: `  ${c.after}` }) : null,
          ].filter(Boolean))))),
  );
  const versions = Object.fromEntries(files.map((f) => [f.path, f.version]));
  $('#fix-apply').onclick = async () => {
    dialog.close();
    const a = await api('POST', '/api/fix/apply', { ids, versions });
    await loadVaultCheck();
    if (a.status === 200) {
      showBanner(`Fixed: ${a.data.applied.join(', ')}.${a.data.backupDir ? ` The previous versions are in ${a.data.backupDir}.` : ''}`);
    } else {
      showBanner(`Nothing was changed: ${(a.data.changed ?? []).join(', ') || 'a file'} changed since the preview. Look at it again, then use Fix again.`, 'err');
    }
  };
  $('#fix-cancel').onclick = () => dialog.close();
  dialog.showModal();
}

// --- Phone -------------------------------------------------------------------------------------------------

async function loadPhone() {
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

async function copyApk() {
  const r = await api('POST', '/api/apk/copy');
  if (r.status === 200) showBanner(`Copied to ${r.data.copiedTo}.`);
  else showBanner(`Could not copy the app: ${r.data.error ?? 'unknown error'}`, 'err');
}

// --- Log -------------------------------------------------------------------------------------------------

let logTimer = null;
let logData = null;

/** Reads the end of the log again; stays at the bottom if it was there (or `toEnd`). */
async function loadLog(toEnd = false) {
  const wrap = $('#log-info .log-scroll');
  const atEnd = toEnd || !wrap || wrap.scrollTop + wrap.clientHeight >= wrap.scrollHeight - 4;
  logData = (await api('GET', '/api/log')).data;
  renderLog(atEnd);
}

/** The log's lines as entries: a line without a time (a stack trace, say) belongs to the entry before it. */
function logEntries(lines) {
  const entries = [];
  for (const l of lines) {
    if (l.time || !entries.length) entries.push({ time: l.time, level: l.level, text: [l.text] });
    else entries.at(-1).text.push(l.text);
  }
  return entries;
}

/** The log as a table, one row per entry. As text: the lines have vault paths and note names in them, never HTML. */
function renderLog(toEnd = true) {
  const box = $('#log-info');
  const d = logData;
  if (!d) return;
  $('#log-open').disabled = !d.exists;
  if (!d.exists) return box.replaceChildren(el('p', { class: 'muted', text: `There is no log yet: NotesBook writes ${d.path} as it runs.` }));
  const onlyWarnings = $('#log-warnings').checked;
  const entries = logEntries(d.lines).filter((e) => !onlyWarnings || e.level !== 'INFO');
  const kind = (level) => (level === 'INFO' ? 'info' : level === 'WARN' ? 'warn' : 'err');
  const when = (t) => {
    if (!t) return '';
    const date = new Date(t);
    const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return date.toDateString() === new Date().toDateString() ? time : `${date.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`;
  };
  const wrap = el('div', { class: 'log-scroll' },
    el('table', { class: 'log' },
      el('thead', {}, el('tr', {}, el('th', { text: 'Time' }), el('th', { text: 'Level' }), el('th', { text: 'Message' }))),
      el('tbody', {}, ...entries.map((e) => el('tr', { class: `log-${kind(e.level)}` },
        el('td', { class: 'log-time', text: when(e.time), title: e.time ? new Date(e.time).toLocaleString() : undefined }),
        el('td', { class: 'log-level' }, el('span', { class: `log-badge ${kind(e.level)}`, text: e.level })),
        el('td', { class: 'log-text', text: e.text.join('\n') }))))));
  const note = el('p', { class: 'muted', text: `${d.more ? `The last ${d.lines.length} lines` : `${count(d.lines.length, 'line', 'lines')}`} of ${d.path}.` });
  box.replaceChildren(entries.length ? wrap : el('p', { class: 'muted', text: onlyWarnings ? 'No warnings or errors in these lines.' : 'The log is empty.' }), note);
  if (toEnd) wrap.scrollTop = wrap.scrollHeight;
}

async function openLogFile() {
  const r = await api('POST', '/api/log/open');
  if (r.status !== 200) showBanner(`Could not open the log: ${r.data.error ?? 'unknown error'}`, 'err');
}

// --- Help --------------------------------------------------------------------------------------------------

let helpDocs = null;

async function showHelp(name) {
  helpDocs ??= (await api('GET', '/api/help')).data;
  const nav = $('#help-nav');
  if (!nav.children.length) nav.replaceChildren(...helpDocs.map((d) => el('a', { href: `#/help/${d.name}`, text: d.title, 'data-name': d.name })));
  const doc = helpDocs.find((d) => d.name === name) ?? helpDocs[0];
  if (!doc) return;
  $('#help-doc').innerHTML = doc.html; // rendered and escaped by the service, from docs/
  nav.querySelectorAll('a').forEach((a) => a.classList.toggle('active', a.dataset.name === doc.name));
}

// --- Start -------------------------------------------------------------------------------------------------

document.querySelectorAll('.savebar').forEach((bar) => bar.querySelector('.save').addEventListener('click', () => save(bar.dataset.part)));
document.querySelectorAll('[data-theme-choice]').forEach((b) => b.addEventListener('click', () => chooseTheme(b.dataset.themeChoice)));
$('#add-account').addEventListener('click', addAccount);
$('#new-account').addEventListener('keydown', (e) => e.key === 'Enter' && addAccount());
$('#vault-refresh').addEventListener('click', loadVaultCheck);
$('#obsidian-refresh').addEventListener('click', loadObsidianPlugins);
$('#export-settings').addEventListener('click', exportSettingsFile);
$('#import-settings').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  e.target.value = ''; // the same file can be chosen again
  if (f) importSettingsFile(f);
});
$('#phone-refresh').addEventListener('click', loadPhone);
$('#log-refresh').addEventListener('click', () => loadLog(true));
$('#log-warnings').addEventListener('change', () => renderLog());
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
loadAll().catch((e) => e.message !== 'expired' && showBanner(`Could not load the settings: ${e.message}`, 'err'));
if (current !== 'vault') api('GET', '/api/vault-check').then((r) => { state.vault = r.data; updateVaultCount(); }).catch(() => {});
