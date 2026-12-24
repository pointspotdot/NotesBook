// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Notifications screen.

import { $, el, markDirty, state, said, tr } from './core.js';
import { save } from './save.js';

export const NOTIFICATIONS = ['notifications', 'phoneStaleHours', 'phoneFilesStaleHours'];
export const LEVEL_NAMES = { red: tr`Red`, amber: tr`Amber`, blue: tr`Blue` };
/** The groups left open, by title: kept while the page is open, as on Folders and notes. */
const opened = new Set();

/** The kinds (on unless in `off`), the balloons and the phone's hours, as the page edits them. */
export function renderNotifications() {
  const s = state.settings;
  const n = (state.notificationsEdit = {
    off: [...(s.notifications?.off ?? [])],
    balloons: s.notifications?.balloons !== false,
    updateChecks: s.notifications?.updateChecks !== false,
    morning: s.notifications?.morning ?? '',
    streakFrom: s.notifications?.streakFrom ?? '19:00',
    streakDays: s.notifications?.streakDays ?? 3,
    phoneStaleHours: s.phoneStaleHours,
    phoneFilesStaleHours: s.phoneFilesStaleHours,
  });
  /** Each group's summary line and how to write it, redone when a value changes. */
  const summaries = [];
  const changed = () => {
    markDirty('notifications');
    for (const [span, text] of summaries) span.textContent = text();
  };
  /** A group that folds, as on Folders and notes; `summary` says what's set, on its line. */
  const group = (title, summary, ...children) => {
    const line = el('span', { class: 'group-summary muted', text: summary() });
    summaries.push([line, summary]);
    const d = el('details', { class: 'group', open: opened.has(title), 'data-title': title },
      el('summary', {}, el('strong', { text: title }), line), ...children);
    d.addEventListener('toggle', () => (d.open ? opened.add(title) : opened.delete(title)));
    return d;
  };
  const hours = (key, def) =>
    el('input', { type: 'number', min: '1', id: `f-${key}`, 'data-field': key, value: s[key] ?? def, class: 'narrow', on: { input: (e) => { n[key] = e.target.value === '' ? undefined : Number(e.target.value); changed(); } } });
  const updates = el('input', { type: 'checkbox', id: 'f-notify-updateChecks', checked: n.updateChecks, on: { change: (e) => { n.updateChecks = e.target.checked; changed(); } } });
  /** Each kind's own setting, shown in its row. */
  const extra = {
    phoneFiles: () => el('div', { class: 'kind-setting' }, el('label', { for: 'f-phoneFilesStaleHours', text: tr`After` }), hours('phoneFilesStaleHours', 6), tr` hours`),
    phoneSync: () => el('div', { class: 'kind-setting' }, el('label', { for: 'f-phoneStaleHours', text: tr`After` }), hours('phoneStaleHours', 12), tr` hours`),
    streak: () => el('div', { class: 'kind-setting' },
      el('span', { 'data-field': 'notifications.streakDays' }, el('label', { for: 'f-notify-streakDays', text: tr`A streak of` }), ' ',
        el('input', { type: 'number', min: '1', max: '365', id: 'f-notify-streakDays', value: n.streakDays, class: 'narrow', on: { input: (e) => { n.streakDays = e.target.value === '' ? 3 : Number(e.target.value); changed(); } } }),
        tr` days or more, `),
      el('span', { 'data-field': 'notifications.streakFrom' }, el('label', { for: 'f-notify-streakFrom', text: tr`from` }), ' ',
        el('input', { type: 'time', id: 'f-notify-streakFrom', value: n.streakFrom, on: { input: (e) => { n.streakFrom = e.target.value || '19:00'; changed(); } } }),
        tr` until midnight`)),
    update: () => el('div', { class: 'kind-setting', 'data-field': 'notifications.updateChecks' },
      el('label', { for: updates.id }, updates, tr` Check for a new version once a day`),
      el('div', { class: 'hint', text: tr`NotesBook asks GitHub for its latest release, without signing in and without sending anything about you. Off: it never asks.` })),
  };
  const kinds = Object.entries(state.attentionKinds ?? {});
  const row = ([k, info]) => {
    const tr = el('tr', { class: 'kind' });
    const box = el('input', { type: 'checkbox', id: `f-notify-${k}`, checked: !n.off.includes(k), on: { change: (e) => {
      n.off = e.target.checked ? n.off.filter((x) => x !== k) : [...n.off, k];
      tr.classList.toggle('off', !e.target.checked);
      changed();
    } } });
    tr.classList.toggle('off', !box.checked);
    tr.append(
      el('td', { class: 'center' }, box),
      el('td', {}, el('label', { for: box.id, class: 'kind-label', text: said(info.label) }), el('div', { class: 'hint', text: said(info.detail) }), extra[k]?.() ?? ''));
    return tr;
  };
  const LEVELS = [['red', tr`Broken`, tr`Nothing gets updated until it's fixed.`], ['amber', tr`To do`, tr`Something for you to do.`], ['blue', tr`Ready`, tr`Something new for you.`]];
  const balloons = el('input', { type: 'checkbox', id: 'f-notify-balloons', checked: n.balloons, on: { change: (e) => { n.balloons = e.target.checked; changed(); } } });
  // The morning summary: a time turns it on; the box keeps the last time while it's off.
  const time = el('input', { type: 'time', id: 'f-notify-morning-time', value: n.morning || '08:30', disabled: !n.morning, on: { input: (e) => { n.morning = e.target.value; changed(); } } });
  const morning = el('input', { type: 'checkbox', id: 'f-notify-morning', checked: !!n.morning, on: { change: (e) => {
    n.morning = e.target.checked ? time.value || '08:30' : '';
    time.disabled = !e.target.checked;
    changed();
  } } });
  // One group per level, then the Windows notifications: each folds, its line says what's on.
  const shown = (these) => () => {
    const on = these.filter(([k]) => !n.off.includes(k)).length;
    return on === these.length ? (on === 1 ? tr`Shown` : tr`All ${on} shown`) : on === 0 ? tr`Off` : tr`${on} of ${these.length} shown`;
  };
  const levelGroups = LEVELS.map(([level, name, what]) => {
    const these = kinds.filter(([, info]) => info.level === level);
    if (!these.length) return null;
    const g = group(`${name} (${LEVEL_NAMES[level].toLowerCase()})`, shown(these),
      el('p', { class: 'hint', text: what }),
      el('table', { class: 'kinds', 'data-field': 'notifications.off' },
        el('thead', {}, el('tr', {}, el('th', { class: 'center', text: tr`Show` }), el('th', { text: tr`What needs attention` }))),
        el('tbody', {}, ...these.map(row))));
    // The level's dot before its name, as on the tray icon.
    g.querySelector('summary strong').prepend(el('span', { class: `dot dot-${level}` }), ' ');
    return g;
  }).filter(Boolean);
  const windowsLine = () => [n.balloons ? tr`For amber and red items` : tr`Off`, n.morning ? tr`morning summary at ${n.morning}` : tr`no morning summary`].join(' · ');
  const groups = [
    ...levelGroups,
    group(tr`Windows notifications`, windowsLine,
      el('div', { class: 'field', 'data-field': 'notifications.balloons' }, el('label', { for: balloons.id }, balloons, tr` A notification for each new amber or red item`),
        el('div', { class: 'hint', text: tr`Once per item: it shows again only if the item goes away and comes back. Off: the tray dot and menu still show them. Blue items only show as the dot and in the menu.` })),
      el('div', { class: 'field', 'data-field': 'notifications.morning' },
        el('div', { class: 'inline-field' }, el('label', { for: morning.id }, morning, tr` A morning summary at`), time),
        el('div', { class: 'hint', text: tr`Once a day: today's events, the tasks due today and overdue, and what needs attention. Clicking it opens today's note. It comes with the first refresh after this time, until noon; a PC that's off all morning gets none that day.` }))),
  ];
  const setAll = (open) => groups.forEach((g) => (g.open = open));
  $('#notifications-form').replaceChildren(
    el('div', { class: 'group-tools' },
      el('button', { type: 'button', class: 'link', text: tr`Open all`, on: { click: () => setAll(true) } }),
      el('button', { type: 'button', class: 'link', text: tr`Fold all`, on: { click: () => setAll(false) } })),
    ...groups,
  );
}

/** The notifications part to save: what's left at the default is left out of the file. */
export function notificationsToSave() {
  const n = state.notificationsEdit;
  const streak = { ...(n.streakFrom !== '19:00' ? { streakFrom: n.streakFrom } : {}), ...(n.streakDays !== 3 ? { streakDays: n.streakDays } : {}) };
  const block = n.off.length || !n.balloons || !n.updateChecks || n.morning || Object.keys(streak).length
    ? { ...(n.off.length ? { off: n.off } : {}), ...(n.balloons ? {} : { balloons: false }), ...(n.updateChecks ? {} : { updateChecks: false }), ...(n.morning ? { morning: n.morning } : {}), ...streak }
    : undefined;
  return { notifications: block, phoneStaleHours: n.phoneStaleHours, phoneFilesStaleHours: n.phoneFilesStaleHours };
}
