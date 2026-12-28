// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// Who was there, on Today and on another day's page: the day's names, and a line to add one (notebookPeople.ts).

import { el } from './core.js';
import { ask, book, live, problem, turn, w } from './notebookapp.js';
import { to } from './notebooklinks.js';

/** @typedef {Awaited<ReturnType<typeof import('../../../notebookPeople.ts').readWith>>} DayPeople */

/**
 * `other`: on another day's page, whose `date` is the one asked for; today's is the service's.
 * @param {string} date
 * @param {number} mine
 */
export function peoplePart(date, mine, other = false) {
  const box = el('section', { hidden: true });
  const says = el('p', { class: 'soft', role: 'status' });
  const here = el('ul', { class: 'chips with-today', 'aria-label': w.withWhom });
  const planned = el('p', { class: 'soft small planned', hidden: true });
  const names = el('datalist', { id: 'people-names' });
  const name = el('input', { type: 'text', 'aria-label': w.personName, placeholder: w.personName, list: 'people-names', maxlength: 80, autocomplete: 'off' });
  let shown = '';
  let makes = false;
  let sending = false;

  /** @param {DayPeople['today'][number]} x */
  const person = (x) => el('li', {}, x.note ? el('a', { href: to.note(x.note), text: x.name }) : x.name,
    book.readOnly ? null : el('button', { type: 'button', class: 'take-out', 'aria-label': w.takeOutOfDay(x.name), title: w.takeOutOfDay(x.name), text: '×', on: { click: () => void send('without', { name: x.name }) } }));
  /** One of the day's events' people, to say they were there. @param {string} n */
  const comes = (n) => el('button', { type: 'button', class: 'plain', text: `+ ${n}`, on: { click: () => void send('with', { name: n, how: 'name' }) } });

  const show = async () => {
    /** @type {DayPeople | null} */
    const d = await ask(`/api/notebook/with?date=${other ? date : ''}`).catch(() => null);
    if (!d || mine !== turn) return;
    box.hidden = !d.there || (book.readOnly && !d.today.length);
    makes = d.makes;
    if (shown === (shown = JSON.stringify(d))) return;
    const inDay = new Set(d.today.map((x) => x.name.toLowerCase()));
    names.replaceChildren(...d.known.filter((n) => !inDay.has(n.toLowerCase())).map((n) => el('option', { value: n })));
    here.hidden = !d.today.length;
    here.replaceChildren(...d.today.map(person));
    const coming = d.planned ?? [];
    planned.hidden = book.readOnly || !coming.length;
    planned.replaceChildren(`${w.fromEvents} `, ...coming.flatMap((n, i) => [i ? ', ' : '', comes(n)]));
  };

  /** A name without a note asks what to do with it. @param {{ name: string, how?: string }} sent */
  const askHow = (sent) => {
    const as = (text, how) => el('button', { type: 'button', class: 'button small', text, on: { click: () => void send('with', { ...sent, how }) } });
    says.replaceChildren(el('span', { text: `${w.noPerson(sent.name.trim())} ` }), el('span', { class: 'choices' }, makes ? as(w.makePerson, 'make') : null, as(w.onlyName, 'name')));
  };
  /** @param {'with' | 'without'} what @param {{ name: string, how?: string }} sent */
  const send = async (what, sent) => {
    if (sending) return;
    sending = true;
    try {
      const { unknown } = await ask(`/api/notebook/${what}`, { date, other, ...sent });
      says.className = 'soft';
      if (unknown) askHow(sent);
      else {
        says.replaceChildren();
        if (what === 'with') name.value = '';
        await show();
        void live?.sync();
        name.focus();
      }
    } catch (e) {
      says.className = 'status bad';
      says.textContent = problem(e);
    }
    sending = false;
  };

  const form = book.readOnly ? [] : [el('form', { class: 'inline', on: { submit: (e) => {
    e.preventDefault();
    void send('with', { name: name.value });
  } } }, name, names, el('button', { class: 'button', text: w.add }))];
  box.append(el('h2', { text: w.withWhom }), here, planned, ...form, says);
  void show();
  return { box, show };
}
