// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The window that asks where the notes of an inbox go, on an area's page and on the inbox's own.

import { el } from './core.js';
import { problem, w } from './notebookapp.js';
import { localDay, shortDay } from './notebookdates.js';
import { page } from './notebookparts.js';

/**
 * @typedef {{ note: string, name: string, date?: string }} ToFile
 * @typedef {{ folder: string, name: string }} Place
 */

/**
 * Asks where notes go or, when there is only one place, whether they do.
 * @template {ToFile} N
 * @param {N[]} notes
 * @param {Place[]} places
 * @param {(notes: N[], place: Place) => Promise<() => void>} sort files them; what it gives back is done once the window has closed
 * @param {string | false} [first] the folder chosen to begin with
 */
export function fileDialog(title, notes, places, sort, first) {
  const says = el('p', { class: 'status bad', role: 'alert' });
  const where = places.length > 1 ? el('select', {}, places.map((p, i) => el('option', { value: i, text: p.name, selected: p.folder === first }))) : null;
  const go = el('button', { class: 'button main', text: notes.length > 1 ? w.fileAll(notes.length, places[0].name) : w.fileIt });
  const cancel = el('button', { type: 'button', class: 'button', text: w.cancel, on: { click: () => box.close() } });
  const submit = async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    go.disabled = cancel.disabled = true;
    try {
      const found = await sort(notes, places[Number(where?.value ?? 0)]);
      box.close();
      found();
    } catch (err) {
      says.textContent = problem(err);
      go.disabled = cancel.disabled = false;
    }
  };
  const box = el('dialog', { class: 'sure place-note', 'aria-label': title, on: { cancel: (e) => go.disabled && e.preventDefault(), close: () => box.remove() } },
    el('h2', { text: title }), el('form', { on: { submit } },
      where ? el('label', {}, w.fileWhere, where) : [el('p', { text: w.fileAllText(places[0].name) }), el('ul', { class: 'to-file' }, notes.map((n) => el('li', { text: n.date ? `${shortDay(localDay(n.date))} · ${n.name}` : n.name })))],
      says, el('div', { class: 'choices' }, go, cancel)));
  page.append(box); // where the notebook's own look is
  box.showModal();
}
