// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: shared by every screen: DOM and API helpers, toasts and dialogs, formatting, the theme, the state.

import { call, inWindow } from './connection.js';

export const $ = (sel) => document.querySelector(sel);
export const SCREENS = ['today', 'welcome', 'overview', 'accounts', 'calendars', 'tasks', 'linear', 'structure', 'habits', 'apps', 'notifications', 'general', 'vault', 'phone', 'log', 'help'];

// --- Language ----------------------------------------------------------------------------------------

// The screens are written in English; the notebook shows them in its own language (settingswords.js). The words are
// set before the screens' modules are read, as some keep theirs in constants.
let words = null;
let patterns = [];
export function speak(locale, { PAGE, HTML, SERVICE }) {
  words = { locale, PAGE, HTML };
  // The longest first: the more it says, the surer it is the right one.
  patterns = Object.entries(SERVICE)
    .sort(([a], [b]) => b.replace(/\{\d\}/g, '').length - a.replace(/\{\d\}/g, '').length)
    .map(([en, text]) => [new RegExp(`^${en.split(/\{\d\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([^]*?)')}$`), text]);
}
/** A phrase of the page's own, with its values put in: tr`Remove "${key}"?`. */
export const tr = (parts, ...values) => {
  const key = parts.reduce((all, p, i) => `${all}{${i - 1}}${p}`);
  return (words?.PAGE[key] ?? key).replace(/\{(\d)\}/g, (all, i) => (i in values ? String(values[i]) : all));
};
/** Back to the top: of the window, or of the notebook's paper, which scrolls by itself. */
export function toTop() {
  window.scrollTo(0, 0);
  for (const paper of document.querySelectorAll('.paper')) paper.scrollTop = 0;
}

/** A message from the service, which writes in English. What isn't known stays as it came. */
export function said(message) {
  for (const [en, text] of typeof message === 'string' ? patterns : []) {
    const m = en.exec(message);
    if (m) return text.replace(/\{(\d)(\*?)\}/g, (all, i, own) => (own ? said(m[Number(i) + 1]) : m[Number(i) + 1]) ?? all);
  }
  return message;
}
/** page.html's own words, before it's put in the page: whole elements where they're known, else the pieces of text. */
export function sayHtml(node) {
  if (!words) return;
  const known = (text) => words.HTML[text.replace(/\s+/g, ' ').trim()];
  for (const name of ['placeholder', 'aria-label']) {
    const text = known(node.getAttribute(name) ?? '');
    if (text) node.setAttribute(name, text);
  }
  const whole = known(node.innerHTML);
  if (whole) node.innerHTML = whole;
  else for (const c of node.childNodes) {
    if (c.nodeType === Node.ELEMENT_NODE) sayHtml(c);
    else if (c.nodeType === Node.TEXT_NODE && known(c.data)) c.data = c.data.replace(/\S[^]*\S|\S/, () => known(c.data));
  }
}
/** What dates are written in: the notebook's language, or the browser's. */
export const locale = () => words?.locale;
/** What to ask the service for the guides in the same language. */
export const helpLanguage = () => (words ? `?language=${words.locale.slice(0, 2)}` : '');

/** The screens that are saved, by name. */
export const SCREEN_NAMES = {
  get calendars() { return tr`Calendars`; },
  get tasks() { return tr`Tasks`; },
  get structure() { return tr`Folders and notes`; },
  get habits() { return tr`Habits`; },
  get apps() { return tr`Media apps`; },
  get notifications() { return tr`Notifications`; },
  get general() { return tr`General`; },
};
/** The inbox folder, from Folders and notes: where calendar notes go by default. */
export const inbox = () => state.roles?.inboxFolder ?? 'Inbox';

/**
 * Creates an element: el('div', { class: 'x', text: 'hi' }, child, …).
 * @template {keyof HTMLElementTagNameMap} T
 * @param {T} tag
 * @param {Record<string, any>} attrs
 * @returns {HTMLElementTagNameMap[T]}
 */
export function el(tag, attrs = {}, ...children) {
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

export async function api(method, url, body) {
  const res = await call(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  if (res.status === 403) {
    showToast(inWindow() || location.pathname !== '/notebook' ? tr`This page has expired. Open Settings from the NotesBook tray icon again.`
      : tr`This page has expired. Open the notebook again from the NotesBook icon, next to the clock. So that it doesn’t happen again, choose “Remember the browser” there, in Settings → Appearance.`, 'err');
    throw new Error('expired');
  }
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

/**
 * A message in the corner, in place of the one before. An 'ok' one goes away by itself, once there was time to read it
 * (not while the pointer or the focus is on it); an 'err' one, or one with `stay`, only when it's closed, at the next
 * message or on another screen.
 */
export function showToast(text, kind = 'ok', { stay = kind === 'err' } = {}) {
  clearToast();
  const toast = el('div', { class: `toast ${kind}`, role: kind === 'err' ? 'alert' : null },
    el('span', { class: 'toast-text', text }),
    el('button', { type: 'button', class: 'toast-close', 'aria-label': tr`Close`, text: '×', on: { click: clearToast } }));
  $('#toasts').append(toast);
  if (stay) return;
  const start = () => {
    clearTimeout(toastTimer);
    toastTimer = setTimeout(clearToast, Math.max(5000, text.length * 70));
  };
  const hold = () => clearTimeout(toastTimer);
  for (const e of ['pointerenter', 'focusin']) toast.addEventListener(e, hold);
  for (const e of ['pointerleave', 'focusout']) toast.addEventListener(e, start);
  start();
}
let toastTimer;
export function clearToast() {
  clearTimeout(toastTimer);
  $('#toasts').replaceChildren();
}

/** A confirmation in the page's own dialog. Resolves true when confirmed. */
export function confirmDialog(title, body, ok, danger = false) {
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

export const fmtDate = (iso) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
export const fmtTime = (iso) => new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** Whether the phone app's last sync failed: its result starts with "OK: " when it went well, with "Failed: " when not. */
export const syncFailed = (result) => Boolean(result) && !/^ok\b/i.test(result);
/** "1 minute", "5 minutes": a count with its word, singular or plural. */
/** Compares two versions (1.2.10 > 1.2.9), as updates.ts does. */
export function versionCompare(a, b) {
  const parts = (v) => String(v).replace(/^v/i, '').split(/[-+]/)[0].split('.').map((x) => Number.parseInt(x, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return Math.sign((x[i] ?? 0) - (y[i] ?? 0));
  return 0;
}

export const count = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`;
export function ago(hours) {
  if (hours < 1) return tr`${Math.round(hours * 60)} min ago`;
  if (hours < 48) return tr`${Math.round(hours)} h ago`;
  return tr`${Math.round(hours / 24)} days ago`;
}

// --- Theme -------------------------------------------------------------------------------------------

export function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  try {
    localStorage.setItem('notesbook-os-theme', theme);
  } catch {
    // Only a convenience: the setting is in config.json.
  }
  document.querySelectorAll('[data-theme-choice]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.themeChoice === theme)));
}

export async function chooseTheme(theme) {
  const before = state.settings?.theme ?? 'system';
  applyTheme(theme); // at once; saved in the background
  const r = await api('POST', '/api/theme', { theme });
  if (r.status === 200) {
    if (state.settings) state.settings.theme = theme;
  } else {
    applyTheme(before);
    showToast(tr`Could not save the theme.`, 'err');
  }
}

// --- State ---------------------------------------------------------------------------------------------

export const state = {
  settings: null, // the settings as stored (without the client secret)
  versions: {}, // per part: calendars, tasks, structure, habits, general
  roles: null, // the vault roles in effect (Folders and notes), as stored
  roleWarnings: [], // folders and templates the stored roles name that aren't in the vault
  structure: null, // the Folders and notes screen's values, as on the page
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

export function markDirty(part) {
  state.dirty[part] = true;
  const bar = document.querySelector(`.savebar[data-part="${part}"]`);
  bar.querySelector('.save').disabled = false;
  bar.querySelector('.save-status').textContent = tr`Unsaved changes.`;
}
export function markClean(part, text = tr`No changes.`) {
  state.dirty[part] = false;
  const bar = document.querySelector(`.savebar[data-part="${part}"]`);
  bar.querySelector('.save').disabled = true;
  bar.querySelector('.save-status').textContent = text;
}
export const anyDirty = () => Object.values(state.dirty).some(Boolean);
