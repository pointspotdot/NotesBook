// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A note's properties as boxes, on its page (notefields.js draws them): what is chosen goes to the note, one more can be
// asked for, and a project given another kind can take what that kind's notes have.

import { el } from './core.js';
import { ask, book, live, turn, w } from './notebookapp.js';
import { dayOf } from './notebookdates.js';
import { page } from './notebookparts.js';
import { fieldSaid, isFieldName, noteFields, offersIn, withField, withNewField, withShape } from './notefields.js';
import { typeDialog } from './typedialog.js';

/**
 * Asks for one more field: one its kind of note has, or another.
 * @param {{ name: string, kind: string }[]} offers
 * @param {(name: string, value: string) => boolean} add false when the note can't take it
 */
export function newField(offers, add) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const name = el('input', { type: 'text', maxlength: 40, autocomplete: 'off' });
  const kind = el('select', {}, ['text', 'number', 'date', 'check'].map((k) => el('option', { value: k, text: w.fieldKinds[k] })));
  const put = (what, value) => {
    if (add(what, value)) box.close();
    else says.textContent = w.fieldThere;
  };
  const submit = (e) => {
    e.preventDefault();
    const what = name.value.replace(/\s+/g, ' ').trim();
    if (!isFieldName(what)) return void (says.textContent = w.fieldNameIs);
    put(what, kind.value === 'check' ? 'false' : kind.value === 'date' ? dayOf(new Date()) : '');
  };
  const box = el('dialog', { class: 'sure place-note', 'aria-label': w.newField, on: { close: () => box.remove() } }, el('h2', { text: w.newField }),
    offers.length ? el('div', { class: 'choices offers' }, offers.map((o) => el('button', { type: 'button', class: 'button small', text: `${o.kind === 'stars' ? '★ ' : ''}${fieldSaid(o.name, w)}`, on: { click: () => put(o.name, o.kind === 'check' ? 'false' : '') } }))) : null,
    el('form', { on: { submit } }, el('label', {}, offers.length ? w.otherField : w.fieldName, name), el('label', {}, w.fieldKind, kind), says,
      el('div', { class: 'choices' }, el('button', { class: 'button main', text: w.addDivider }), el('button', { type: 'button', class: 'button', text: w.cancel, on: { click: () => box.close() } }))));
  page.append(box); // where the notebook's own look is
  box.showModal();
  if (!offers.length) name.focus();
}

/** What the service knows of the fields a note like it can have (notebookFields.ts). @typedef {{ types?: { name: string, text: string }[], [more: string]: any }} Known */

/**
 * The boxes (`dom`) and, below, what another kind of project offers to put in (`joins`).
 * @param {string} note
 * @param {string} folder its section
 * @param {number} mine
 * @param {HTMLTextAreaElement} yaml where the properties are written: what is chosen goes there
 * @param {{ value: string }} body the note's text
 * @param {() => Promise<unknown>} joined called when what a kind has was put in, and the note is saved
 */
export function fieldsPart(note, folder, mine, yaml, body, joined) {
  /** @param {string} next */
  const written = (next) => {
    yaml.value = next;
    yaml.dispatchEvent(new Event('input', { bubbles: true }));
    yaml.dispatchEvent(new Event('change', { bubbles: true }));
  };
  /** @returns {Promise<Known | null>} */
  const read = () => ask(`/api/notebook/fields?note=${encodeURIComponent(note)}`).catch(() => null);
  const joins = el('div', { class: 'joins', hidden: true });

  /** After another kind is chosen: what its notes have and this one hasn't, to put in when asked. @param {string} type */
  const offerShape = (type) => {
    const its = /** @type {Known} */ (fields.known).types?.find((x) => x.name === type)?.text;
    const adds = its ? withShape(yaml.value, body.value, its).adds : [];
    joins.hidden = !adds.length;
    if (!its || !adds.length) return;
    const join = () => {
      const next = withShape(yaml.value, body.value, its);
      live?.write(next.yaml, next.body);
      joins.hidden = true;
      fields.show(next.yaml, next.body);
      fields.focus('category');
      void live?.sync().then(joined);
    };
    const notNow = () => {
      joins.hidden = true;
      fields.focus('category');
    };
    joins.replaceChildren(el('p', { text: w.shapeHas(type, adds.map((a) => (w.projectFields[a] ?? a).toLowerCase() === a.toLowerCase() ? a : w.projectFields[a])) }), el('div', { class: 'choices' },
      el('button', { type: 'button', class: 'button small', text: w.joinShape, on: { click: join } }), el('button', { type: 'button', class: 'plain', text: w.notNow, on: { click: notNow } })));
  };

  const add = () => {
    if (!live) return;
    const { yaml: now, body: text } = live.parts;
    newField(offersIn(now === null ? null : yaml.value, text, fields.known), (name, value) => {
      const next = live?.begin() ? withNewField(yaml.value, name, value) : null;
      if (next === null) return false;
      written(next);
      fields.show(next, text);
      fields.focus(name);
      return true;
    });
  };

  const addType = async () => {
    const { shapes } = await ask(`/api/notebook/project-types?folder=${encodeURIComponent(folder)}`).catch(() => ({ shapes: [] }));
    if (mine !== turn || !shapes.length) return;
    typeDialog(folder, shapes, async (type) => {
      const known = await read();
      if (mine !== turn) return;
      if (known) fields.known = known;
      written(withField(yaml.value, 'category', type.name));
      fields.show(yaml.value, body.value);
      offerShape(type.name);
      fields.focus('category');
    });
  };

  const fields = noteFields({ words: () => w, readOnly: book.readOnly, set: (name, value) => {
    written(withField(yaml.value, name, value));
    if (name === 'category' && /** @type {Known} */ (fields.known).types) offerShape(value);
  }, add, addType });

  let typeFor = '-';
  /** Asks what a note of its kind can have, again when its kind changed. */
  const refresh = async () => {
    const type = /^(?:type|tipo|category):.*$/m.exec(yaml.value)?.[0] ?? '';
    if (typeFor === type) return;
    typeFor = type;
    const known = await read();
    if (mine !== turn || !known) return;
    fields.known = known;
    fields.again();
  };
  return {
    dom: fields.dom, joins, add, refresh,
    /** @param {string | null} yaml @param {string} text */
    show: (yaml, text) => fields.show(yaml, text),
    /** These wait behind a button: another part of the page says them. @param {string[]} names */
    saidElsewhere: (names) => {
      fields.said = /** @type {any} */ (names);
      fields.again();
    },
  };
}
