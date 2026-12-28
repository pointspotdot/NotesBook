// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// What a note shows in place of its code for Obsidian's plugins: a year of a habit as a heatmap (notebookHeat.ts), the
// lists of the media hub (notebookMediaLists.ts) and the days a note is in (notebookDays.ts).

import { el } from './core.js';
import { w } from './notebookapp.js';
import { dayOf, localDay, locale, shortDay } from './notebookdates.js';
import { to } from './notebooklinks.js';
import { workedDays } from './notebookparts.js';

/**
 * @typedef {import('../../../notebookHeat.ts').Heat['heat']} Heat
 * @typedef {import('../../../notebookHeat.ts').HeatDay} HeatDay
 * @typedef {import('../../../notebookMediaLists.ts').MediaList['table']} Titles
 * @typedef {import('../../../notebookMediaLists.ts').ListPart} ListPart
 * @typedef {{ query: string, heat?: Heat, table?: Titles, days?: import('../../../notebookDays.ts').DayList['days'], withWhom?: string }} Drawn
 */

// --- A year of a habit ---------------------------------------------------------------------------------------

/** The year each heatmap shows, by its property: drawing it again doesn't take it back. @type {Map<string, number>} */
const heatYears = new Map();

/** @param {number} n */
const number = (n) => n.toLocaleString(locale(), { maximumFractionDigits: 1 });

/** @param {Heat} heat @param {HeatDay} d */
function daySaid(heat, d) {
  const what = d.value === undefined ? w.nothingThere : d.value === true ? `✓ ${heat.name}` : typeof d.value === 'number' ? `${heat.name}: ${number(d.value)}` : d.value;
  return `${localDay(d.date).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })} · ${what}`;
}

/**
 * The squares of a year, a column for each week, from Monday; the first and the last are cut by the year.
 * @param {Heat} heat
 * @param {number} year
 */
function yearGrid(heat, year) {
  const byDate = new Map(heat.days.map((d) => [d.date, d]));
  const lead = (new Date(year, 0, 1).getDay() + 6) % 7;
  const grid = el('div', { class: 'heat-grid', role: 'group', 'aria-label': `${heat.name} ${year}` });
  const column = (n) => Math.floor((n + lead) / 7) + 1;
  for (let m = 0; m < 12; m++) {
    const at = Math.round((Number(new Date(year, m, 1, 12)) - Number(new Date(year, 0, 1, 12))) / 86_400_000);
    const name = el('span', { class: 'heat-month soft', text: new Date(year, m, 1).toLocaleDateString(locale(), { month: 'short' }).replace('.', '') });
    name.style.setProperty('grid-column', `${column(at + 6)} / span 4`);
    grid.append(name);
  }
  /** @type {HTMLElement | null} */
  let last = null;
  for (let n = 0; ; n++) {
    const day = new Date(year, 0, 1 + n, 12);
    if (day.getFullYear() !== year) break;
    const date = dayOf(day);
    const d = byDate.get(date);
    const cell = d ? el('a', { class: `heat-day s${d.shade}`, href: to.note(d.note), tabindex: '-1', 'aria-label': daySaid(heat, d), 'data-date': date }) : el('span', { class: `heat-day${date > heat.today ? ' to-come' : ''}` });
    if (date === heat.today) cell.classList.add('is-today');
    cell.style.setProperty('grid-area', `${((n + lead) % 7) + 2} / ${column(n)}`);
    if (d) last = cell;
    grid.append(cell);
  }
  // One stop for Tab; the arrows go from day to day, and from week to week.
  last?.setAttribute('tabindex', '0');
  grid.addEventListener('keydown', dayKeys(grid));
  return { grid, last };
}

/** The arrows on a year's squares: up and down a day, left and right a week. @param {HTMLElement} grid */
const dayKeys = (grid) => (e) => {
  const by = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key];
  const from = e.target.dataset?.date;
  if (!by || !from) return;
  e.preventDefault();
  const all = [...grid.querySelectorAll('a')];
  const day = localDay(from);
  day.setDate(day.getDate() + by);
  const goal = dayOf(day);
  const next = by > 0 ? all.find((a) => (a.dataset.date ?? '') >= goal) : all.findLast((a) => (a.dataset.date ?? '') <= goal);
  if (!next) return;
  e.target.setAttribute('tabindex', '-1');
  next.setAttribute('tabindex', '0');
  next.focus();
};

/** What each strength is: the habit's thresholds, or from less to more. @param {Heat} heat */
function heatKeys(heat) {
  const box = (shade, text) => el('span', { class: 'heat-key' }, el('span', { class: `heat-day s${shade}` }), text);
  const { marks } = heat;
  if (marks) return [box(1, `< ${number(marks[0])}`), ...marks.map((m, i) => box(1 + Math.round((3 * (i + 1)) / marks.length), `${number(m)}+`))];
  return heat.amount ? [el('span', { class: 'heat-key' }, w.less, [1, 2, 3, 4].map((s) => el('span', { class: `heat-day s${s}` })), w.more2)] : [];
}

/** A heatmap: a square for each day of a year, stronger the more there was, which opens its day. @param {Heat} heat */
function heatmap(heat) {
  const thisYear = Number(heat.today.slice(0, 4));
  const firstYear = Math.min(thisYear, Number(heat.days[0]?.date.slice(0, 4) ?? thisYear));
  let shown = Math.min(thisYear, Math.max(firstYear, heatYears.get(heat.property) ?? thisYear));
  const title = el('strong', { 'aria-live': 'polite' });
  const count = el('span', { class: 'soft' });
  const says = el('div', { class: 'heat-says soft', 'aria-hidden': 'true' });
  const room = el('div', { class: 'heat-room' });
  const arrow = (text, label, by) => el('button', { type: 'button', class: 'plain heat-arrow', 'aria-label': label, title: label, text, on: { click: () => draw(shown + by) } });
  const before = arrow('‹', w.yearBefore, -1);
  const after = arrow('›', w.yearAfter, 1);
  /** @param {number} year */
  const draw = (year) => {
    shown = year;
    heatYears.set(heat.property, year);
    title.textContent = String(year);
    before.disabled = year <= firstYear;
    after.disabled = year >= thisYear;
    const done = heat.days.filter((d) => d.done && d.date.startsWith(`${year}-`)).length;
    const streak = year === thisYear && heat.streak > 0;
    count.textContent = [w.daysCounted(done), streak && `🔥 ${heat.streak}`].filter(Boolean).join(' · ');
    count.title = streak ? w.inARow(heat.streak, heat.weeks) : '';
    const { grid, last } = yearGrid(heat, year);
    const tell = (e) => { says.textContent = e.target.dataset?.date ? e.target.getAttribute('aria-label') : ''; };
    for (const type of ['pointerover', 'focusin']) grid.addEventListener(type, tell);
    for (const type of ['pointerleave', 'focusout']) grid.addEventListener(type, () => { says.textContent = ''; });
    room.replaceChildren(grid);
    // Where there's no room for the whole year, the latest days are the ones in sight.
    requestAnimationFrame(() => {
      const end = /** @type {HTMLElement | null} */ (grid.querySelector('.is-today')) ?? last;
      if (end) room.scrollLeft = end.offsetLeft - room.clientWidth + 40;
    });
  };
  draw(shown);
  return el('div', { class: 'heatmap' }, el('div', { class: 'heat-top' }, before, title, after, count), room, el('div', { class: 'heat-foot soft' }, says, el('div', { class: 'heat-keys' }, heatKeys(heat))));
}

// --- Lists ---------------------------------------------------------------------------------------------------

const empty = (text) => el('span', { class: 'worked-days' }, el('span', { class: 'soft', text }));

/** A list of titles, in place of its code in the media hub: a table, in parts when it's by type. @param {Titles} table */
function titlesDrawn({ columns, groups }) {
  if (!groups.length) return empty(w.emptyList);
  /** @param {ListPart} p */
  const part = (p) => {
    const text = p.date ? shortDay(localDay(p.date)) : p.text ?? '';
    return p.note ? el('a', { href: to.note(p.note), text }) : p.url ? el('a', { href: p.url, target: '_blank', rel: 'noreferrer', text }) : text;
  };
  return el('div', { class: 'wide-table titles' }, el('table', { class: 'plain-table' },
    el('thead', {}, el('tr', {}, columns.map((c) => el('th', { scope: 'col', text: c })))),
    groups.map((g) => el('tbody', {}, g.name ? el('tr', {}, el('th', { scope: 'rowgroup', colspan: columns.length, text: g.name })) : null,
      g.rows.map((r) => el('tr', {}, r.map((parts) => el('td', {}, parts.flatMap((p, i) => [i ? ', ' : '', part(p)])))))))));
}

/** What the service answered for a piece of code; the days are a label for each, by month, with who was there. @param {Drawn} list */
export function drawn(list) {
  if (list.heat) return heatmap(list.heat);
  if (list.table) return titlesDrawn(list.table);
  return list.days?.length ? workedDays(list.days, list.withWhom) : empty(w.noDaysYet);
}
