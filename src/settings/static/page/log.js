// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Log screen: the end of the service's log.

import { $, api, count, el, showBanner } from './core.js';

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

/** The log as a table, one row per entry. As text: the lines have vault paths and note names in them, never HTML. */
export function renderLog(toEnd = true) {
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

export async function openLogFile() {
  const r = await api('POST', '/api/log/open');
  if (r.status !== 200) showBanner(`Could not open the log: ${r.data.error ?? 'unknown error'}`, 'err');
}
