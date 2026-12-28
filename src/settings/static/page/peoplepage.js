// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The people's page (notebookPeople.ts, readPeople): the next birthdays, and a card for each person, changed right there.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { localDay, shortDay } from './notebookdates.js';
import { colour, divider, nameOf, to } from './notebooklinks.js';
import { picture } from './notebookparts.js';
import { birthdayText, inDays } from './personparts.js';

/**
 * @typedef {import('../../../notebookPeople.ts').PersonCard} PersonCard
 * @typedef {Awaited<ReturnType<typeof import('../../../notebookPeople.ts').readPeople>>} People
 */

/** How many birthdays are said above the cards. */
const NEXT = 5;

/**
 * The birthday and how you met, to fill in or to change; `extra` goes before them.
 * @param {(sent: { birthday: string, met: string }) => Promise<void>} send
 * @param {Partial<PersonCard>} value
 */
function personForm(label, send, value = {}, ...extra) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const field = (name, said, most) => el('input', { type: 'text', 'aria-label': name, placeholder: name, value: said ?? '', maxlength: most, autocomplete: 'off' });
  const birthday = field(w.birthdayField, value.birthday, 40);
  const met = field(w.howMet, value.met, 200);
  const save = el('button', { class: 'button main', text: label });
  return el('form', { class: 'inline adding person-form', on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    says.textContent = '';
    try {
      await send({ birthday: birthday.value, met: met.value });
    } catch (err) {
      says.textContent = problem(err);
    }
    save.disabled = false;
  } } }, extra, birthday, met, save, says);
}

/** The button of a new person, and their form. */
function personMaker() {
  const name = el('input', { type: 'text', 'aria-label': w.personName, placeholder: w.personName, maxlength: 80, autocomplete: 'off' });
  const form = personForm(w.create, async (sent) => { location.hash = to.note((await ask('/api/notebook/add-person', { name: name.value, ...sent })).note) ?? ''; }, {}, name);
  form.hidden = true;
  const add = el('button', { type: 'button', class: 'button main', text: w.addPerson, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    add.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) name.focus();
  } } });
  return { add, form };
}

/** @param {PersonCard} p */
const factsOf = (p) => el('div', { class: 'person-facts' },
  p.birthday ? el('p', { text: `🎂 ${birthdayText(p)}` }) : null, p.met ? el('p', { text: p.met }) : null,
  p.last ? el('p', { class: 'soft' }, `${w.lastTogether} `, el('a', { href: to.note(p.last.note), text: shortDay(localDay(p.last.date)) })) : null,
  p.remember.length ? el('p', { class: 'soft person-says', text: p.remember.join(' · ') }) : null);

/**
 * Someone's card. "Change" puts the form in place of what it says, and `changed` shows it after it was written.
 * @param {PersonCard} p
 * @param {() => Promise<void>} changed
 */
function personCard(p, changed) {
  const facts = factsOf(p);
  const edit = book.readOnly ? null : el('button', { type: 'button', class: 'plain', text: w.changeIt, 'aria-label': `${w.changeIt}: ${p.name}`, on: { click: () => {
    const form = personForm(w.save, async (sent) => {
      await ask('/api/notebook/person', { note: p.note, ...sent });
      await changed();
    }, p);
    form.append(el('button', { type: 'button', class: 'plain', text: w.cancel, on: { click: () => {
      form.replaceWith(facts);
      if (!edit) return;
      edit.hidden = false;
      edit.focus();
    } } }));
    facts.replaceWith(form);
    if (edit) edit.hidden = true;
    form.querySelector('input')?.focus();
  } } });
  return el('li', { class: 'person-card', 'data-note': p.note },
    el('span', { class: 'person-face' }, picture(p.cover, '', () => el('span', { 'aria-hidden': 'true', text: Array.from(p.name)[0].toUpperCase() }))),
    el('div', { class: 'person-body' }, el('a', { class: 'title', href: to.note(p.note), text: p.name }), facts), edit);
}

/**
 * The next birthdays, the first ones.
 * @param {PersonCard[]} people
 */
function birthdays(people) {
  const soon = people.flatMap((p) => (p.next ? [{ ...p, next: p.next }] : [])).sort((a, b) => a.next.date.localeCompare(b.next.date)).slice(0, NEXT);
  return soon.length ? el('section', {}, el('h2', { text: w.birthdays }), el('ul', { class: 'next-birthdays' }, soon.map((p) => el('li', {},
    el('a', { href: to.note(p.note), text: p.name }), el('span', { class: 'soft', text: ` · ${inDays(p.next.date)}${p.next.turns ? ` · ${w.turns(p.next.turns)}` : ''}` }))))) : null;
}

/**
 * `shell`: what notebook.js does for a page: puts it in place.
 * @param {{ turnTo: Function }} shell
 */
export async function showPeople(folder, mine, shell) {
  const body = el('div', {});
  /** False when another page was opened meanwhile. */
  const draw = async () => {
    /** @type {People} */
    const { people, notes } = await ask('/api/notebook/people');
    if (mine !== turn) return false;
    /** Drawn again, and back at the card that was changed. */
    const changed = async (note) => {
      if (!(await draw())) return;
      const cards = /** @type {HTMLElement[]} */ ([...body.querySelectorAll('[data-note]')]);
      /** @type {HTMLElement | null | undefined} */ (cards.find((x) => x.dataset.note === note)?.querySelector('.plain'))?.focus();
    };
    body.replaceChildren(...[
      notes.length ? el('p', { class: 'about' }, notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
      birthdays(people),
      people.length ? el('ul', { class: 'person-cards' }, people.map((p) => personCard(p, () => changed(p.note)))) : el('p', { class: 'soft', text: w.noPeople }),
    ].filter((x) => x !== null));
    return true;
  };
  if (!(await draw())) return;
  const maker = book.readOnly ? null : personMaker();
  shell.turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), maker?.add), maker?.form, body);
}
