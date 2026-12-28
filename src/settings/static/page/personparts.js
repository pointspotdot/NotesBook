// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// What is said of someone, among the people and under their note: the birthday, what is to do and to come with them,
// the days together and the notes that speak of them.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { dayOf, daysTo, localDay, locale, shortDay } from './notebookdates.js';
import { row, workedDays } from './notebookparts.js';
import { dayTag, taskMark, taskWords } from './taskparts.js';

/**
 * @typedef {import('../../../notebookPeople.ts').PersonCard} PersonCard
 * @typedef {import('../../../notebookPeople.ts').PersonPage} PersonPage
 */

/** "17 November", with the year when it's said; what can't be read as a day, as it was written.
 * @param {PersonCard} p */
export function birthdayText(p) {
  if (!p.on) return p.birthday;
  const year = /\d{4}/.exec(p.birthday)?.[0];
  // Without a year, one that has a 29 February.
  return localDay(`${year ?? 2000}-${p.on}`).toLocaleDateString(locale(), { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
}

/** "in 5 days", and the day itself when it's two weeks away or more. */
export const inDays = (date) => (daysTo(date) < 14 ? new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(daysTo(date), 'day') : shortDay(localDay(date)));

/**
 * A task on the page of someone it's with: ticked there, it stays until the page is opened again.
 * @param {NonNullable<PersonPage['tasks']>[number]} t
 */
function taskWith(t, note) {
  const about = taskWords({ ...t, with: t.with && { who: t.with.who.filter((x) => x.note !== note) } }, t.listName, t.list, t.repeats);
  const today = dayOf(new Date());
  const day = t.due ? dayTag(t.due, t.due < today) : null;
  if (!t.id || book.readOnly) return el('div', { class: 'one task' }, el('div', { class: 'line' }, taskMark(t), about), day);
  const says = el('p', { class: 'status bad', role: 'status' });
  const box = el('input', { type: 'checkbox', on: { change: async () => {
    box.disabled = true;
    try {
      await ask(`/api/notebook/${t.list ? 'tick' : 'task'}`, { date: dayOf(new Date()), list: t.list, id: t.id, title: t.title, checked: box.checked });
      line.classList.toggle('ticked', box.checked);
      says.textContent = '';
    } catch (e) {
      box.checked = !box.checked;
      says.textContent = problem(e);
    }
    box.disabled = false;
  } } });
  const line = el('label', { class: 'line can' }, box, about);
  return el('div', { class: 'one task' }, line, day, says);
}

/**
 * An event with them, and who else it is with.
 * @param {NonNullable<PersonPage['events']>[number]} e
 */
const eventWith = (e) => el('div', { class: 'line event' },
  el('span', { class: 'time', text: [e.date === dayOf(new Date()) ? w.today : shortDay(localDay(e.date)), e.start].filter(Boolean).join(' ') }),
  el('span', { class: 'what' }, el('span', { text: e.title.trim() || w.noTitle }), e.others.length ? el('span', { class: 'soft small of-whom', text: w.andWith(e.others.join(', ')) }) : null));

/** @param {PersonCard} p */
const inALine = (p) => [p.birthday && `🎂 ${birthdayText(p)}`, p.next?.turns && w.turnsOn(p.next.turns, inDays(p.next.date)), p.met].filter(Boolean).join(' · ');

/** @param {PersonPage} p */
const parts = (p, note) => [
  p.tasks ? el('section', {}, el('h2', {}, w.toDoWith), p.tasks.map((t) => taskWith(t, note))) : null,
  p.events ? el('section', {}, el('h2', {}, w.nextWith), p.events.map(eventWith)) : null,
  p.days.length ? el('section', {}, el('h2', {}, w.daysTogether, el('span', { class: 'soft', text: ` ${p.days.length}` })), workedDays(p.days)) : null,
  p.mentions.length ? el('section', {}, el('h2', { text: w.speaksOf }), el('ul', { class: 'list' }, p.mentions.map((n) => row(n, { swatch: true })))) : null,
].filter((x) => x !== null);

/** With a person's note: a line under its title (`facts`), and what the rest of the notebook says of them (`dom`). */
export function aboutPerson(note, mine) {
  const facts = el('p', { class: 'soft person-line', hidden: true });
  const dom = el('div', {});
  let shown = '';
  const refresh = async () => {
    /** @type {PersonPage | null | undefined} */
    const p = await ask(`/api/notebook/person?note=${encodeURIComponent(note)}`).catch(() => undefined);
    // What is the same stays, with what was just ticked.
    if (p === undefined || mine !== turn || shown === (shown = JSON.stringify(p))) return;
    facts.textContent = p ? inALine(p.person) : '';
    facts.hidden = !facts.textContent;
    dom.replaceChildren(...(p ? parts(p, note) : []));
  };
  return { facts, dom, refresh };
}
