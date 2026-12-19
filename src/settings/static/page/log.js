// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Log screen: the end of the service's log.

import { $, api, count, el, showBanner, state } from './core.js';

export let logTimer = null;
export let logData = null;

/** While the Log screen shows: reloaded every 10 seconds. */
export function startLog() {
  loadLog(true).catch(() => {});
  logTimer = setInterval(() => loadLog().catch(() => {}), 10_000);
}

export function stopLog() {
  clearInterval(logTimer);
}

/** Reads the end of the log again; stays at the bottom if it was there (or `toEnd`). */
export async function loadLog(toEnd = false) {
  const wrap = $('#log-info .log-scroll');
  const atEnd = toEnd || !wrap || wrap.scrollTop + wrap.clientHeight >= wrap.scrollHeight - 4;
  logData = (await api('GET', '/api/log')).data;
  renderLog(atEnd);
}

/** The log's lines as entries: a line without a time (a stack trace, say) belongs to the entry before it. */
export function logEntries(lines) {
  const entries = [];
  for (const l of lines) {
    if (l.time || !entries.length) entries.push({ time: l.time, level: l.level, text: [l.text] });
    else entries.at(-1).text.push(l.text);
  }
  return entries;
}

/** What the Log screen shows: every level, warnings and errors, or errors only; and the text searched for. */
export const logFilter = { level: 'all', search: '' };
const LEVEL_FILTERS = { all: 'All', warnings: 'Warnings and errors', errors: 'Errors' };
const kind = (level) => (level === 'INFO' ? 'info' : level === 'WARN' ? 'warn' : 'err');
const shows = { all: () => true, warnings: (e) => e.level !== 'INFO', errors: (e) => kind(e.level) === 'err' };

/** The vault folder, shortened to ‹vault› (the full line is in the row's tooltip and the file). */
const shortPaths = (text) => {
  const vault = state.settings?.vaultPath;
  return vault ? text.split(vault).join('‹vault›') : text;
};

/** A day's heading: Today, Yesterday, or the date. */
const dayName = (date) => {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
};

/** The level buttons, with how many entries each shows. */
function drawLevelFilter(entries) {
  $('#log-level').replaceChildren(...Object.entries(LEVEL_FILTERS).map(([k, label]) => {
    const n = entries.filter(shows[k]).length;
    return el('button', { type: 'button', role: 'radio', 'aria-checked': String(logFilter.level === k), text: `${label} (${n})`,
      on: { click: () => { logFilter.level = k; renderLog(); } } });
  }));
}

/** The log as a table, one row per entry, under a line for each day. As text: the lines have vault paths and note names in them, never HTML. */
export function renderLog(toEnd = true) {
  const box = $('#log-info');
  const d = logData;
  if (!d) return;
  $('#log-open').disabled = !d.exists;
  if (!d.exists) return box.replaceChildren(el('p', { class: 'muted', text: `There is no log yet: NotesBook writes ${d.path} as it runs.` }));
  const all = logEntries(d.lines);
  drawLevelFilter(all);
  const search = logFilter.search.trim().toLowerCase();
  const entries = all.filter((e) => shows[logFilter.level](e) && (!search || e.text.join('\n').toLowerCase().includes(search)));
  const time = (t) => (t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
  const rows = [];
  let day = null;
  for (const e of entries) {
    const date = e.time ? new Date(e.time) : null;
    if (date && date.toDateString() !== day) {
      day = date.toDateString();
      rows.push(el('tr', { class: 'log-day' }, el('td', { colspan: '3', text: dayName(date) })));
    }
    const full = e.text.join('\n');
    const start = /^Started \(pid \d+\)/.test(full);
    rows.push(el('tr', { class: `log-${kind(e.level)}${start ? ' log-start' : ''}` },
      el('td', { class: 'log-time', text: time(e.time), title: e.time ? new Date(e.time).toLocaleString() : undefined }),
      el('td', { class: 'log-level' }, el('span', { class: `log-badge ${kind(e.level)}`, text: start ? 'START' : e.level })),
      el('td', { class: 'log-text', text: shortPaths(full), title: full === shortPaths(full) ? undefined : full })));
  }
  const wrap = el('div', { class: 'log-scroll' },
    el('table', { class: 'log' },
      el('thead', {}, el('tr', {}, el('th', { text: 'Time' }), el('th', { text: 'Level' }), el('th', { text: 'Message' }))),
      el('tbody', {}, ...rows)));
  const note = el('p', { class: 'muted', text: `${d.more ? `The last ${d.lines.length} lines` : `${count(d.lines.length, 'line', 'lines')}`} of ${d.path}.` });
  const none = search ? `Nothing matches "${logFilter.search.trim()}"${logFilter.level === 'all' ? '' : ` in ${LEVEL_FILTERS[logFilter.level].toLowerCase()}`}.`
    : logFilter.level === 'errors' ? 'No errors in these lines.' : logFilter.level === 'warnings' ? 'No warnings or errors in these lines.' : 'The log is empty.';
  box.replaceChildren(entries.length ? wrap : el('p', { class: 'muted', text: none }), note);
  if (toEnd) wrap.scrollTop = wrap.scrollHeight;
}

export async function openLogFile() {
  const r = await api('POST', '/api/log/open');
  if (r.status !== 200) showBanner(`Could not open the log: ${r.data.error ?? 'unknown error'}`, 'err');
}
