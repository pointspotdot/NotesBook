// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: loading the settings and what goes with them.

import { $, api, applyTheme, markClean, state } from './core.js';
import { current } from './router.js';
import { renderOverview } from './overview.js';
import { renderWelcome } from './welcome.js';
import { renderAccounts } from './accounts.js';
import { loadLinear } from './linear.js';
import { renderCalendars } from './calendars.js';
import { renderLists } from './tasks.js';
import { renderGeneral } from './general.js';
import { renderNotifications } from './notifications.js';
import { renderStructure } from './structure.js';
import { renderApps } from './apps.js';
import { renderHabits } from './habits.js';
import { logData, renderLog } from './log.js';

export async function loadSettings() {
  const r = await api('GET', '/api/settings');
  state.settings = r.data.settings;
  state.versions = r.data.versions;
  state.clientSecretSet = r.data.clientSecretSet;
  state.tmdbKeySet = r.data.tmdbKeySet;
  state.igdbKeySet = r.data.igdbKeySet;
  state.roles = r.data.roles;
  state.roleWarnings = r.data.roleWarnings ?? [];
  state.habits = r.data.habits ?? [];
  state.habitCatalog = r.data.habitCatalog;
  state.appTypes = r.data.appTypes ?? {};
  state.attentionKinds = r.data.attentionKinds ?? {};
  state.vaultSyncMethods = r.data.vaultSyncMethods ?? {};
  applyTheme(state.settings.theme ?? 'system');
}

export async function loadAll() {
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
  loadLinear();
  if (current === 'overview') renderOverview();
  if (current === 'welcome') renderWelcome();
  // The log shortens the vault folder, which it knows from the settings: drawn before they came, it's drawn again.
  if (current === 'log' && logData) renderLog(false);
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
export function buildCalendarRows() {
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
      state.calendarRows.push({ account: a.key, id, title, fromGoogle, appointments: c?.appointments, period: c?.period, workouts: c?.workouts, workoutsFrom: c?.workoutsFrom, agenda: c ? c.agenda !== false : false, name: c?.name ?? title, notes, titleRules });
    };
    for (const c of gCals) calRow(c.id, c.title, true);
    for (const c of a.calendars ?? []) if (!seen.has(c.id)) calRow(c.id, c.name, false);
  }
}

/** List rows and the Tasks switches, from the stored settings and Google. */
export function buildListRows() {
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
