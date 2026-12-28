// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// Another kind of project (projectTypes.ts): asked for on a new project, and in the fields of one there is.

import { el } from './core.js';
import { ask, problem, w } from './notebookapp.js';
import { page } from './notebookparts.js';

/** What a kind's notes can be like: what each has. @typedef {{ id: string, name: string, fields: string[], leftOff: string[], parts: string[] }} Shape */

/**
 * Asks for its name, and what its notes are like.
 * @param {string} folder
 * @param {Shape[]} shapes
 * @param {(type: { name: string }) => unknown} done called when it's made
 */
export function typeDialog(folder, shapes, done) {
  const says = el('p', { class: 'status bad', role: 'alert' });
  const name = el('input', { type: 'text', maxlength: 40, autocomplete: 'off', required: true });
  const has = el('div', { class: 'shape', 'aria-live': 'polite' });
  /** @type {Shape | null} */
  let shape = null;
  // The name follows the shape until another is written.
  let own = false;
  name.addEventListener('input', () => { own = Boolean(name.value); });
  /** @param {string} label @param {string[]} all */
  const chips = (label, all) => (all.length ? [el('p', { class: 'soft small', text: label }), el('ul', { class: 'chips' }, all.map((x) => el('li', { text: x })))] : []);
  const picks = shapes.map((s) => el('button', { type: 'button', class: 'button small', 'aria-pressed': 'false', text: s.name, on: { click: () => choose(s) } }));
  /** @param {Shape} s */
  const choose = (s) => {
    shape = s;
    for (const [i, b] of picks.entries()) b.setAttribute('aria-pressed', String(shapes[i] === s));
    if (!own) name.value = s.id === 'simple' ? '' : s.name;
    has.replaceChildren(...chips(w.shapeFields, s.fields), ...chips(w.leftOff, s.leftOff), ...chips(w.shapeParts, s.parts));
  };
  const go = el('button', { class: 'button main', text: w.addDivider });
  const submit = async (e) => {
    e.preventDefault();
    if (go.disabled || !shape) return;
    go.disabled = true;
    try {
      const made = await ask('/api/notebook/add-project-type', { folder, name: name.value, shape: shape.id });
      box.close();
      await done(made);
    } catch (err) {
      says.textContent = problem(err);
      go.disabled = false;
    }
  };
  const box = el('dialog', { class: 'sure place-note add-type', 'aria-label': w.addType, on: { close: () => box.remove() } }, el('h2', { text: w.addType }),
    el('form', { on: { submit } }, el('label', {}, w.typeName, name),
      el('p', { class: 'soft', id: 'shapes-said', text: w.shapeOf }), el('div', { class: 'choices', role: 'group', 'aria-labelledby': 'shapes-said' }, picks), has,
      el('p', { class: 'soft', text: w.typeText }), says, el('div', { class: 'choices' }, go, el('button', { type: 'button', class: 'button', text: w.cancel, on: { click: () => box.close() } }))));
  page.append(box); // where the notebook's own look is
  if (shapes.length) choose(shapes[0]);
  box.showModal();
  name.select();
}
