// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: shared by every screen: DOM and API helpers, toasts and dialogs, formatting, the theme, the state.


export const $ = (sel) => document.querySelector(sel);
export const SCREENS = ['welcome', 'overview', 'accounts', 'calendars', 'tasks', 'structure', 'habits', 'apps', 'notifications', 'general', 'vault', 'phone', 'log', 'help'];
export const SCREEN_NAMES = { calendars: 'Calendars', tasks: 'Tasks', structure: 'Vault structure', habits: 'Habits', general: 'General' };
/** The inbox folder, from Vault structure: where calendar notes go by default. */
export const inbox = () => state.roles?.inboxFolder ?? 'Inbox';

/** Creates an element: el('div', { class: 'x', text: 'hi' }, child, …). */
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
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  if (res.status === 403) {
    showToast('This page has expired. Open Settings from the NotesBook tray icon again.', 'err');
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
    el('button', { type: 'button', class: 'toast-close', 'aria-label': 'Close', text: '×', on: { click: clearToast } }));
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

export const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
export const fmtTime = (iso) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** "1 minute", "5 minutes": a count with its word, singular or plural. */
export const count = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`;
export function ago(hours) {
  if (hours < 1) return `${Math.round(hours * 60)} min ago`;
  if (hours < 48) return `${Math.round(hours)} h ago`;
  return `${Math.round(hours / 24)} days ago`;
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
    showToast('Could not save the theme.', 'err');
  }
}

// --- State ---------------------------------------------------------------------------------------------

export const state = {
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

export function markDirty(part) {
  state.dirty[part] = true;
  const bar = document.querySelector(`.savebar[data-part="${part}"]`);
  bar.querySelector('.save').disabled = false;
  bar.querySelector('.save-status').textContent = 'Unsaved changes.';
}
export function markClean(part, text = 'No changes.') {
  state.dirty[part] = false;
  const bar = document.querySelector(`.savebar[data-part="${part}"]`);
  bar.querySelector('.save').disabled = true;
  bar.querySelector('.save-status').textContent = text;
}
export const anyDirty = () => Object.values(state.dirty).some(Boolean);
