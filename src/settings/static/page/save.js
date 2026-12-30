// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: saving a screen's part of the settings, and showing what was refused.

import { $, api, count, el, inbox, markClean, SCREEN_NAMES, showToast, state, said, tr } from './core.js';
import { renderAccounts } from './accounts.js';
import { renderCalendars } from './calendars.js';
import { renderLists } from './tasks.js';
import { GENERAL, renderGeneral } from './general.js';
import { NOTIFICATIONS, notificationsToSave, renderNotifications } from './notifications.js';
import { renderStructure } from './structure.js';
import { renderApps } from './apps.js';
import { habitsToSave, renderHabits } from './habits.js';

/** One screen's part of the settings, and which row each array entry came from (for errors). */
export function buildPart(part) {
  const where = {}; // error path prefix → data-field prefix on the page
  const accounts = state.settings.accounts ?? [];
  if (part === 'calendars') {
    const value = {};
    accounts.forEach((acc, i) => {
      const rows = state.calendarRows.filter((r) => r.account === acc.key && (r.agenda || r.notes.kind !== 'ignore' || r.titleRules.length || r.appointments !== undefined || r.period !== undefined || r.workouts !== undefined));
      value[acc.key] = rows.map((r, j) => {
        where[`accounts[${i}].calendars[${j}]`] = `cal:${r.account}:${r.id}`;
        const notes = r.notes.kind === 'folder' ? { folder: r.notes.folder, recurring: r.notes.recurring } : r.notes.kind;
        const titleRules = r.titleRules.map((t) => ({ match: t.match, text: t.text.trim(), folder: t.folder, ...(t.template.trim() ? { template: t.template.trim() } : {}), recurring: t.recurring }));
        return { id: r.id, name: r.name, ...(r.agenda ? {} : { agenda: false }), notes, ...(titleRules.length ? { titleRules } : {}), ...(r.appointments === undefined ? {} : { appointments: r.appointments.trim() }), ...(r.period === undefined ? {} : { period: r.period.trim() }), ...(r.workouts === undefined ? {} : { workouts: r.workouts.trim(), ...(r.workoutsFrom === undefined ? {} : { workoutsFrom: r.workoutsFrom }) }) };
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
  if (part === 'apps') {
    const ig = state.igdbEdit;
    const newIgdbKey = ig?.id?.trim() && ig?.secret?.trim() ? `${ig.id.trim()}:${ig.secret.trim()}` : undefined;
    const extra = {
      newTmdbKey: state.tmdbEdit?.newKey?.trim() || undefined, clearTmdbKey: state.tmdbEdit?.clear || undefined,
      newIgdbKey, clearIgdbKey: ig?.clear || undefined,
    };
    return { value: state.appsEdit.map((a) => ({ name: a.name.trim(), type: a.type, url: a.url.trim() })), where, extra };
  }
  if (part === 'notifications') return { value: notificationsToSave(), where };
  const { newClientSecret, ...value } = state.general;
  return { value, where, newClientSecret };
}

/** After a save: the stored settings get the saved part. */
export function storeSaved(part, value) {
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

export function clearErrors() {
  document.querySelectorAll('.has-error').forEach((e) => e.classList.remove('has-error'));
  document.querySelectorAll('.error').forEach((e) => e.remove());
}

export function showErrors(errors, where, part) {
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
      unplaced.push(said(e.message));
      continue;
    }
    // A field in a closed part of the screen (a habit shown as one line) is opened first.
    target.closest('details:not([open])')?.setAttribute('open', '');
    // On another screen, which is hidden, the error would never be seen.
    if (!target.getClientRects().length) {
      unplaced.push(said(e.message));
      continue;
    }
    target.classList.add('has-error');
    target.insertAdjacentElement('afterend', el('div', { class: 'error', text: said(e.message) }));
  }
  const n = errors.length;
  const what = tr`${n} ${n === 1 ? tr`problem` : tr`problems`} to fix`;
  if (unplaced.length) showToast(`${part ? tr`Not saved: ` : ''}${unplaced.join(' ')}`, 'err');
  const first = document.querySelector('.has-error');
  if (first) first.scrollIntoView({ block: 'center' });
  if (part) document.querySelector(`.savebar[data-part="${part}"] .save-status`).textContent = tr`Not saved: ${what}.`;
}

export async function save(part) {
  const { value, where, newClientSecret, extra } = buildPart(part);
  const bar = document.querySelector(`.savebar[data-part="${part}"]`);
  bar.querySelector('.save').disabled = true;
  bar.querySelector('.save-status').textContent = tr`Saving…`;
  const r = await api('POST', '/api/settings', { part, value, version: state.versions[part], newClientSecret: newClientSecret || undefined, ...extra });
  if (r.status === 200) {
    clearErrors();
    state.versions = r.data.versions;
    state.roles = r.data.roles;
    state.roleWarnings = r.data.roleWarnings ?? [];
    storeSaved(part, value);
    if (newClientSecret) state.clientSecretSet = true;
    if (extra?.clearTmdbKey) state.tmdbKeySet = false;
    if (extra?.newTmdbKey) state.tmdbKeySet = true;
    if (extra?.clearIgdbKey) state.igdbKeySet = false;
    if (extra?.newIgdbKey) state.igdbKeySet = true;
    if (part === 'general') renderGeneral();
    if (part === 'tasks') renderLists();
    if (part === 'habits') renderHabits();
    if (part === 'apps') renderApps();
    if (part === 'notifications') renderNotifications();
    markClean(part, tr`Saved.`);
    if (part === 'structure') {
      renderStructure();
      const n = state.roleWarnings.length;
      if (n) document.querySelector('.savebar[data-part="structure"] .save-status').textContent = tr`Saved, with ${n} ${n === 1 ? tr`warning` : tr`warnings`}.`;
      renderCalendars(); // the inbox may have changed
    }
    showToast(tr`Saved. The previous settings are kept as config.json.bak. The service uses them at its next refresh (within ${count(state.settings.refreshMinutes ?? 5, tr`minute`, tr`minutes`)}).`);
    state.vault = null; // the check depends on the settings (mirror notes, habits note, folders)
    api('GET', '/api/accounts').then((a) => { state.accounts = a.data; renderAccounts(); if (part === 'calendars' && !state.dirty.calendars) renderCalendars(); }).catch(() => {});
  } else if (r.status === 409) {
    bar.querySelector('.save').disabled = false;
    bar.querySelector('.save-status').textContent = tr`Not saved.`;
    showToast(tr`Not saved: the ${SCREEN_NAMES[part]} settings were changed elsewhere since this page was opened. Reload the page and make your changes again.`, 'err');
  } else {
    bar.querySelector('.save').disabled = false;
    showErrors(r.data.errors ?? [{ field: '', message: r.data.error ?? tr`Unknown error.` }], where, part);
  }
}
