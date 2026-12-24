// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Today screen: the day, read from the vault and the last refresh. It changes nothing.

import { $, api, count, el, fmtDate } from './core.js';

let todayTimer;

/** Shows the day, and again every minute while the screen is open (events pass, notes change). */
export function startToday() {
  stopToday();
  loadToday();
  todayTimer = setInterval(() => document.hidden || loadToday(), 60_000);
}

export function stopToday() {
  clearInterval(todayTimer);
}

// Back to the window after a while: the day as it is now, not at the next minute.
document.addEventListener('visibilitychange', () => !document.hidden && !$('#screen-today').hidden && loadToday());

export async function loadToday() {
  const r = await api('GET', '/api/today').catch(() => null);
  // A failed read says so, instead of leaving an old day that looks current.
  if (r?.status !== 200) return $('#today').replaceChildren(el('p', { class: 'notice', text: `Could not read the day: ${r?.data?.error ?? 'is NotesBook still running?'}` }));
  renderToday(r.data);
}

/** A day (YYYY-MM-DD) as a local date: a plain date would be read as UTC. */
const day = (date) => new Date(`${date}T12:00:00`);
const link = (uri, text) => (uri ? el('a', { href: uri, title: 'Open in Obsidian', text }) : el('span', { text }));

function eventItem(e) {
  const from = e.since ? `since ${fmtDate(day(e.since))}` : e.start;
  const when = e.state === 'allDay' ? 'All day' : e.end ? `${from}–${e.end}` : from;
  return el('li', { class: `event-${e.state}` },
    el('span', { class: 'when', text: when }),
    el('span', { class: 'what' }, link(e.uri, e.title.trim() || '(no title)'), el('span', { class: 'muted', text: ` · ${e.calendar}` })),
    e.state === 'next' ? el('span', { class: 'pill ok', text: 'Next' }) : e.state === 'over' ? el('span', { class: 'muted', text: 'Over' }) : null);
}

const taskItem = (late) => (t) => el('li', { class: t.checked ? 'task-done' : '' },
  el('span', { class: 'mark', role: 'img', 'aria-label': t.checked ? 'Done' : 'To do', text: t.checked ? '✓' : '○' }),
  el('span', { class: 'what' }, el('span', { class: 'title', text: t.title }),
    el('span', { class: 'muted', text: ` · ${t.list}${late ? ` · ${fmtDate(day(t.due))}` : ''}${t.recurring ? ' 🔁' : ''}` })));

function habitChip(h) {
  const [mark, says] = h.done ? ['✓', 'Done'] : h.rest ? ['💤', 'Rest day'] : ['○', 'Not yet'];
  const value = h.value === undefined ? '' : ` ${h.value}${h.target === undefined ? '' : ` / ${h.target}`}`;
  return el('li', { class: `habit-chip${h.done ? ' done' : ''}` },
    el('span', { role: 'img', 'aria-label': says, text: mark }), ` ${h.name}`,
    value ? el('span', { class: 'muted', text: value }) : null,
    h.streak > 0 ? el('span', { title: `${count(h.streak, h.weeks ? 'week' : 'day', h.weeks ? 'weeks' : 'days')} in a row`, text: ` 🔥 ${h.streak}${h.weeks ? ' wk' : ''}` }) : null);
}

function mediaItem(m, today) {
  const days = m.start ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${m.start}T12:00:00Z`)) / 86_400_000) : null;
  const since = days === null || days < 0 ? '' : ` · ${days === 0 ? 'since today' : count(days, 'day', 'days')}`;
  return el('li', {}, el('span', { class: 'what' }, link(m.uri, m.name), el('span', { class: 'muted', text: ` · ${m.status}${since}` })));
}

const projectItem = (p) => el('li', {}, el('span', { class: 'what' }, link(p.uri, p.name),
  p.lastUpdate ? el('div', { class: 'hint', text: `${fmtDate(day(p.lastUpdate.date))}: ${p.lastUpdate.text}` }) : null,
  p.leftOff.map((l) => el('div', { class: 'hint', text: l }))));

const list = (items, cls = '') => el('ul', { class: `day-list ${cls}` }, items);
const card = (title, ...body) => el('div', { class: 'card' }, el('h2', { text: title }), ...body);
const none = (text) => el('p', { class: 'muted', text });

export function renderToday(d) {
  $('#today-date').textContent = day(d.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const g = d.google;
  const waiting = () => none("Not read from Google yet. They show here after the next refresh that can.");

  const openLate = g?.overdue.filter((t) => !t.checked).length;
  const tasksCard = card('Tasks', !g ? waiting() : !g.overdue.length && !g.dueToday.length ? none('Nothing due today.') : [
    g.overdue.length ? [el('h3', { text: openLate ? `Overdue · ${openLate}` : 'Overdue' }), list(g.overdue.map(taskItem(true)))] : null,
    g.dueToday.length ? [g.overdue.length ? el('h3', { text: 'Today' }) : null, list(g.dueToday.map(taskItem(false)))] : null,
  ].flat());

  const more = d.media.total - d.media.shown.length;
  $('#today').replaceChildren(...[
    el('p', { class: 'today-links' },
      d.note ? link(d.note.uri, "Today's note") : el('span', { class: 'muted', text: "Today's note isn't there yet" }),
      d.links.map((l) => link(l.uri, l.label)),
      el('span', { class: 'muted', text: `${count(d.inbox, 'note', 'notes')} in the inbox` })),
    g?.missing.length ? el('p', { class: 'notice' }, `Without the events and tasks of ${g.missing.join(', ')}: sign in again. `, el('a', { href: '#/accounts', text: 'Accounts →' })) : null,
    d.habits.length ? el('ul', { class: 'habit-chips', 'aria-label': 'Habits' }, d.habits.map(habitChip)) : null,
    el('div', { class: 'cards today-cards' },
      card('Events', !g ? waiting() : g.events.length ? list(g.events.map(eventItem)) : none('No events today.')),
      tasksCard,
      d.projects.length ? card('Projects', list(d.projects.map(projectItem))) : null,
      d.media.shown.length ? card('Reading, watching, playing', list(d.media.shown.map((m) => mediaItem(m, d.date))), more > 0 ? none(`And ${more} more.`) : null) : null),
    g ? el('p', { class: 'hint', text: `Events and tasks as read from Google at ${new Date(g.readAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}.` }) : null,
  ].filter(Boolean));
}
