// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A habit that is a text, as on Today and on the page of what is drawn: a field while it's empty, a card once it's filled in.

import { el } from './core.js';
import { book, w } from './notebookapp.js';
import { colour, noteOf, to, toPart, topOf } from './notebooklinks.js';
import { linkName, picture } from './notebookparts.js';

/**
 * @typedef {Pick<import('../../../today.ts').TodayView['habits'][number], 'name' | 'property' | 'typed' | 'card' | 'streak' | 'weeks'>} TextHabit
 * @typedef {Pick<import('../../../notebookDay.ts').Choice, 'name' | 'note' | 'mark' | 'cover' | 'link'>} Choice
 * @typedef {(what: 'habit', sent: { property?: string, value: string }, field: HTMLInputElement) => unknown} Change
 */

/** @param {TextHabit} h */
const streak = (h) => (h.streak > 0 ? el('span', { class: 'soft', title: w.inARow(h.streak, h.weeks), text: `🔥 ${h.streak}` }) : null);

/**
 * The field: Enter or leaving it saves. `close`, when it was opened from the card, puts that back.
 * @param {TextHabit} h
 * @param {Change} change
 * @param {Choice[]} known
 * @param {(() => void) | null} close
 */
function habitForm(h, change, known, close) {
  const typed = linkName(h.typed);
  const list = `choices-${h.property}`;
  const field = el('input', { type: 'text', 'aria-label': h.name, 'data-key': `habit ${h.property}`, value: typed, list: known.length ? list : null, autocomplete: 'off', on: { input: () => {
    save.hidden = !close && !field.value.trim();
  } } });
  const save = el('button', { class: 'button', text: w.save, hidden: !close });
  // What it had, for Today to tell what is being typed (notebook.js).
  Object.assign(field, { defaultSaid: typed });
  field.addEventListener('change', () => field.value.trim() !== typed && change('habit', { property: h.property, value: field.value }, field));
  const back = () => {
    field.value = typed;
    close?.();
  };
  return el('form', { class: `said${close ? ' open' : ''}`, on: { submit: (e) => {
    e.preventDefault();
    // Enter and the button have the field say it changed already, or nothing did.
    if (field.value.trim() === typed) close?.();
  }, keydown: (e) => {
    if (e.key !== 'Escape' || !close) return;
    e.stopPropagation();
    back();
  } } }, el('span', { class: 'name', text: h.name }), field, known.length ? el('datalist', { id: list }, known.map((k) => el('option', { value: k.name, label: k.mark ?? null }))) : null, save,
  close ? el('button', { type: 'button', class: 'plain', text: w.cancel, on: { click: back } }) : null, streak(h));
}

/**
 * Empty, a field with the notes it usually links to suggested. Filled in, a card with what the note says of itself, as
 * at the top of the day's note in Obsidian.
 * @param {TextHabit} h
 * @param {Change} change
 * @param {Record<string, Choice[]>} choices
 */
export function habitField(h, change, choices) {
  const typed = linkName(h.typed);
  const known = choices[h.property ?? ''] ?? [];
  if (!typed) return habitForm(h, change, known, null);
  const its = known.find((k) => k.name === typed);
  const note = h.card ? noteOf(h.card.uri) : its?.note;
  // The note's title nearly always starts with its sign, which has a place of its own here.
  const title = h.card?.title ?? typed;
  const mark = its?.mark;
  const name = mark && title.startsWith(mark) ? title.slice(mark.length).trim() || title : title;
  const again = el('button', { type: 'button', class: 'plain', 'data-key': `habit ${h.property}`, text: w.changeIt, 'aria-label': `${w.changeIt}: ${h.name}`, on: { click: () => {
    const open = habitForm(h, change, known, () => {
      open.replaceWith(card);
      again.focus();
    });
    card.replaceWith(open);
    const field = open.querySelector('input');
    field?.focus();
    field?.select();
  } } });
  const card = el('section', { class: `told ${note ? colour(note.split('/')[0]) : 'grey'}`, 'aria-label': h.name },
    mark ? el('span', { class: 'sign', 'aria-hidden': 'true', text: mark }) : picture(its?.cover, 'card-face', () => ''),
    el('div', { class: 'says' }, el('div', { class: 'soft small' }, h.name, streak(h)),
      note ? el('a', { class: 'title', href: to.note(note), text: name }) : el('span', { class: 'title', text: name }), h.card?.summary ? el('p', { text: h.card.summary }) : null),
    book.readOnly ? null : again);
  return card;
}

/**
 * The part a habit's own note has for the day (habitNote.ts), which opens the note there.
 * @param {string} name
 * @param {NonNullable<import('../../../today.ts').TodayView['habits'][number]['part']>} part
 */
export const habitPart = (name, part) => el('section', { class: `told ${colour(topOf(part.note))}`, 'aria-label': name },
  el('div', { class: 'says' }, el('div', { class: 'soft small', text: name }), el('a', { class: 'title', ...toPart(part.note, part.title), text: part.title }), part.says ? el('p', { text: part.says }) : null));

/** The way to the note with the habits' heatmaps, when there is one. */
export const habitsLink = (tag) => (book.habits ? el(tag, { class: 'to-habits' }, el('a', { href: to.note(book.habits), text: `📊 ${w.allHabits}` })) : null);
