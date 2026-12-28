// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A section's notes on a calendar, as the daily notes': a month at a time, and under it the notes of no day.

import { el } from './core.js';
import { ask, book, turn, w } from './notebookapp.js';
import { dayOf, localDay, longDay, monthName, shortDay } from './notebookdates.js';
import { colour, topOf } from './notebooklinks.js';
import { chapter, emptyDay, failed, monthGrid, months, row } from './notebookparts.js';
import { habitsLink } from './habitparts.js';

/** @typedef {Awaited<ReturnType<typeof import('../../../notebook.ts').calendarMonth>>} Month */

/** The month's notes as a list, for a window too narrow for words in the days: notebook.css shows one or the other.
 * @param {Month['days']} days */
const asList = (days) => el('ul', { class: 'list days' }, days.flatMap((d) => [
  ...(d.note ? [row({ note: d.note, name: longDay(d.date), around: '' }, { when: d.text ?? '' })] : []),
  ...d.others.map((o) => row(o, { when: shortDay(localDay(d.date)) }))]));

/**
 * `shell`: what notebook.js does for a page: puts it in place, and its top with the new note.
 * @param {{ turnTo: Function, folderTop: Function }} shell
 */
export async function showCalendar(folder, mine, shell) {
  const thisMonth = dayOf(new Date()).slice(0, 7);
  const title = el('h2', { 'aria-live': 'polite' });
  const [grid, under, rest] = [el('div', {}), el('div', {}), el('div', {})];
  let asked = 0;
  /** @param {string} month */
  const show = async (month) => {
    const now = ++asked;
    /** @type {Month} */
    const m = await ask(`/api/notebook/month?folder=${encodeURIComponent(folder)}&month=${month}`);
    if (mine !== turn || now !== asked) return false;
    months.set(folder, month);
    title.textContent = monthName(month);
    back.disabled = month === thisMonth;
    grid.replaceChildren(monthGrid(month, m.days, (date) => under.replaceChildren(emptyDay(date))));
    under.replaceChildren();
    rest.replaceChildren(asList(m.days), ...(m.undated.length ? [el('h2', { text: w.otherNotes }), ...m.undated.map(chapter)] : []));
    return true;
  };
  /** @param {string} month */
  const go = (month) => void show(month).catch((e) => under.replaceChildren(failed(e)));
  const by = (n) => () => {
    const [y, mo] = months.get(folder).split('-').map(Number);
    go(dayOf(new Date(y, mo - 1 + n, 1)).slice(0, 7));
  };
  const arrow = (text, label, n) => el('button', { type: 'button', class: 'button arrow', 'aria-label': label, title: label, text, on: { click: by(n) } });
  const back = el('button', { type: 'button', class: 'button', text: w.thisMonth, on: { click: () => go(thisMonth) } });
  if (!(await show(months.get(folder) ?? thisMonth))) return;
  shell.turnTo(`in:${folder}`, colour(folder), shell.folderTop(folder), topOf(book.today) === folder ? habitsLink('p') : null,
    el('div', { class: 'month' }, arrow('‹', w.monthBefore, -1), title, arrow('›', w.monthAfter, 1), back), grid, under, rest);
}
