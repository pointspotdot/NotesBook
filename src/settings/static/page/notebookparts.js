// SPDX-License-Identifier: GPL-3.0-or-later
// The pieces that more than one of the notebook's pages is made of: a note in a list, a month, a habit, a small form,
// and what is typed straight into a note.

import { el } from './core.js';
import { ask, book, w } from './notebookapp.js';
import { dayOf, locale, longDay, when } from './notebookdates.js';
import { colour, to } from './notebooklinks.js';

export const failed = (e) => {
  console.error(e); // a mistake in the page says the same as no answer: this tells them apart
  return el('p', { class: 'soft', text: e instanceof TypeError ? w.failed : e.message });
};

export const row = (n, extra = {}) => el('li', {}, el('a', { class: 'row', href: to.note(n.note) },
  extra.before ?? null,
  extra.swatch ? el('span', { class: `swatch ${colour(n.folder)}` }) : null,
  el('span', { class: 'name' }, n.name, n.around ? el('span', { class: 'around', text: `…${n.around}…` }) : extra.under ? el('span', { class: 'around', text: extra.under }) : null),
  el('span', { class: 'when', text: extra.when ?? when(n.changed) })));

export const folded = (name, list, inside = (n) => row(n)) => (list.length ? el('details', { class: 'fold' }, el('summary', { text: `${name} ${list.length}` }), el('ul', { class: 'list' }, list.map(inside))) : null);

/** The month each calendar was left on: coming back from a note finds it again. */
export const months = new Map();

/** A month, Monday first. A day with a note opens it; one without says so, and offers to make it. */
export function monthGrid(month, days, pickEmpty) {
  const [y, m] = month.split('-').map(Number);
  const known = new Map(days.map((d) => [d.date, d]));
  const today = dayOf(new Date());
  // 1 January 2024 was a Monday.
  const heads = [1, 2, 3, 4, 5, 6, 7].map((d) => new Date(2024, 0, d));
  const cell = (n) => {
    const d = new Date(y, m - 1, n);
    if (d.getMonth() !== m - 1) return el('td', { class: 'out' });
    const date = dayOf(d);
    const { note, text, said = text, others = [] } = known.get(date) ?? {};
    const inside = [el('span', { class: 'number', text: String(n) }), text ? el('span', { class: 'words', text }) : null];
    const label = `${longDay(date)}${said ? `: ${said}` : ''}`;
    return el('td', { class: [note ? 'has' : '', others.length ? 'more-notes' : '', date === today ? 'today' : ''].join(' ').trim(), 'aria-current': date === today ? 'date' : null },
      note ? el('a', { class: 'day', href: to.note(note), 'aria-label': label, title: said || null }, inside)
        : el('button', { type: 'button', class: 'day', 'aria-label': `${label}, ${w.noNoteYet}`, on: { click: () => pickEmpty(date) } }, inside),
      others.map((o) => el('a', { class: 'other', href: to.note(o.note), text: o.name.replace(date, '').replace(/^[\s._-]+|[\s._-]+$/g, '') || o.name, title: o.name })));
  };
  const first = 2 - (new Date(y, m - 1, 1).getDay() || 7);
  const weeks = [];
  for (let n = first; new Date(y, m - 1, Math.max(n, 1)).getMonth() === m - 1; n += 7) weeks.push(el('tr', {}, [0, 1, 2, 3, 4, 5, 6].map((i) => cell(n + i))));
  return el('table', { class: 'calendar' },
    el('thead', {}, el('tr', {}, heads.map((d) => el('th', { scope: 'col', abbr: d.toLocaleDateString(locale(), { weekday: 'long' }), text: d.toLocaleDateString(locale(), { weekday: 'long' }).slice(0, 3) })))),
    el('tbody', {}, weeks));
}

export function emptyDay(date) {
  const says = el('span', { class: 'status bad', role: 'status' });
  return el('div', { class: 'empty-day' }, el('span', { role: 'status', text: `${longDay(date)}: ${w.noNoteYet}.` }),
    book.readOnly ? null : el('button', { type: 'button', class: 'button', text: w.makeDay, on: { click: async () => {
      try {
        location.hash = to.note((await ask('/api/notebook/day', { date })).note);
      } catch (e) {
        says.textContent = e instanceof TypeError ? w.failed : e.message;
      }
    } } }), says);
}

/** What is typed straight into a note, a field at a time: kept when it's left, and before the page is. */
export function keepsTyped(says) {
  let saves = Promise.resolve();
  let wrong = null;
  let told = false;
  /** `save` is given the new text and the one before; `long` for one with lines. */
  const field = (label, value, save, long = false) => {
    if (book.readOnly) return value ? el('p', { class: 'typed-here', text: value }) : null;
    const box = el(long ? 'textarea' : 'input', { ...(long ? { rows: 1 } : { type: 'text', autocomplete: 'off', maxlength: 200 }), class: 'typed-here', 'aria-label': label, placeholder: long ? label : null });
    box.value = value;
    let was = value;
    box.addEventListener('change', () => {
      saves = saves.then(async () => {
        const next = box.value.trim();
        if (next === was) {
          if (wrong === box) wrong = null;
          return;
        }
        try {
          await save(next, was);
          was = next;
          if (wrong === box) wrong = null;
          says.className = 'status';
          says.textContent = w.savedIt;
        } catch (e) {
          wrong = box;
          told = false;
          says.className = 'status bad';
          says.textContent = e instanceof TypeError ? w.failed : e.message;
          box.after(says);
        }
      });
    });
    return box;
  };
  /** False once for what couldn't be saved: the reason is next to it, and the text can still be copied. */
  const settle = async () => {
    if (document.activeElement?.matches('.typed-here')) document.activeElement.blur();
    await saves;
    if (!wrong?.isConnected || told) return true;
    told = true;
    wrong.scrollIntoView({ block: 'center' });
    return false;
  };
  return { field, settle, live: { leave: settle, close() {}, get stuck() { return Boolean(wrong?.isConnected); } } };
}

/** A button that opens a small form; `send` does what it's for. */
export function asking(label, send, ...fields) {
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const save = el('button', { class: 'button main', text: w.save });
  const form = el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    wrong.textContent = '';
    try {
      await send();
    } catch (err) {
      wrong.textContent = err instanceof TypeError ? w.failed : err.message;
    }
    save.disabled = false;
  } } }, fields, save);
  const button = book.readOnly ? null : el('button', { type: 'button', class: 'button small adds', text: label, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    button.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) form.querySelector('input:not([type="date"]), select').focus();
  } } });
  return { button, form, wrong };
}

/** A number of the notes' as the language writes it: 0,9 in Portuguese. */
export const decimal = (n) => (locale().startsWith('pt') && /^-?\d+\.\d+$/.test(String(n)) ? String(n).replace('.', ',') : String(n ?? ''));

/** "[[Runes/Algiz|the elk]]" as its note's name; anything else as it is. */
export const linkName = (text = '') => /^\[\[([^|\]#]+)[^\]]*\]\]$/.exec(text)?.[1].split('/').at(-1) ?? text;

/** A habit: a tick is a click, a number opens a field; one filled in by itself only shows. */
export function habit(h, change) {
  const [mark, says] = h.done ? ['✓', w.done] : h.rest ? ['💤', w.rest] : ['○', w.notYet];
  const value = h.input === 'text' ? linkName(h.typed) : decimal(h.value);
  const inside = () => [el('span', { role: 'img', 'aria-label': says, text: mark }), h.name,
    value ? el('span', { class: 'soft', text: `${value}${h.target === undefined ? '' : ` / ${decimal(h.target)}`}` }) : null,
    h.streak > 0 ? el('span', { class: 'soft', title: w.inARow(h.streak, h.weeks), text: `🔥 ${h.streak}` }) : null];
  const item = el('li', { class: h.done ? 'done' : '' });
  if (!h.input || book.readOnly) {
    item.append(...inside().filter(Boolean));
    return item;
  }
  const key = { type: 'button', 'data-key': `habit ${h.property}` };
  if (h.input === 'checkbox') {
    const button = el('button', { ...key, 'aria-pressed': String(h.ticked), on: { click: () => change('habit', { property: h.property, value: String(!h.ticked) }, button) } }, inside());
    item.append(button);
    return item;
  }
  const button = el('button', { ...key, title: w.fillIn, on: { click: () => {
    const field = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': h.name, value: h.input === 'text' ? h.typed : decimal(h.typed), autocomplete: 'off' });
    const close = () => {
      item.replaceChildren(button);
      button.focus();
    };
    item.replaceChildren(el('form', { on: { submit: (e) => {
      e.preventDefault();
      void change('habit', { property: h.property, value: field.value }, field);
    }, keydown: (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    } } }, h.name, field, el('button', { text: w.save }), el('button', { type: 'button', text: w.cancel, on: { click: close } })));
    field.focus();
    field.select();
  } } }, inside());
  item.append(button);
  return item;
}
