// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The top of a section's page: its title, and the button that asks for a new note's name and, where it matters, its kind.

import { el } from './core.js';
import { ask, book, problem, w } from './notebookapp.js';
import { divider, nameOf, to } from './notebooklinks.js';
import { ICONS } from './titleparts.js';
import { typeDialog } from './typedialog.js';

/** On a shelf, a new note that isn't a title: its hub, or a list. */
const PLAIN = 'note';
/** What a new title on a shelf is: it has to be said, as only a note with a type is among the covers. */
const titlePick = () => el('select', { 'aria-label': w.titleKind, required: true }, el('option', { value: '', text: w.titleKind }),
  Object.entries(w.oneMedia).map(([k, text]) => el('option', { value: k, text: `${ICONS[k]} ${text}` })), el('option', { value: PLAIN, text: w.justNote }));

/** The kinds a new project can be, and the way to one more. */
function typePick(folder) {
  const pick = el('select', { 'aria-label': w.projectType });
  /** What a new kind can be like.
   * @type {any[]} */
  let shapes = [];
  /** The one chosen, to go back to when a new kind isn't made after all. */
  let was = '';
  const draw = (types, now = '') => {
    pick.replaceChildren(el('option', { value: '', text: w.noType }), ...types.map((t) => el('option', { value: t.name, text: t.name })), el('option', { value: '+', 'data-add': 'yes', text: w.addTypeHere }));
    pick.value = was = now;
  };
  const read = async (now) => {
    const got = await ask(`/api/notebook/project-types?folder=${encodeURIComponent(folder)}`);
    shapes = got.shapes;
    draw(got.types, now);
  };
  draw([]);
  void read('').catch(() => {});
  pick.addEventListener('change', async () => {
    // By what the option is, and not by its value: a kind can have any name.
    if (!pick.selectedOptions[0]?.dataset.add) return void (was = pick.value);
    pick.value = was;
    if (!shapes.length) await read(was).catch(() => {});
    typeDialog(folder, shapes, (type) => read(type.name).then(() => pick.focus()));
  });
  return pick;
}

/** A section's title, with a button that asks for a new note's name.
 * @param {string} folder
 * @param {...(HTMLElement | null)} tools what is beside the title */
export function folderTop(folder, ...tools) {
  const title = el('h1', { text: nameOf(divider(folder)) });
  const says = el('p', { class: 'status bad', role: 'status' });
  if (book.readOnly) return [el('div', { class: 'top' }, title, ...tools), says];
  const { kind } = divider(folder);
  const type = kind === 'projects' ? typePick(folder) : null;
  const media = kind === 'shelf' ? titlePick() : null;
  const name = el('input', { type: 'text', 'aria-label': w.noteName, placeholder: w.noteName, maxlength: 80 });
  const create = el('button', { class: 'button main', text: w.create });
  const form = el('form', { class: 'inline', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (create.disabled) return;
    create.disabled = true;
    says.textContent = '';
    try {
      const { note } = await ask('/api/notebook/new', { folder, title: name.value, ...(type?.value ? { type: type.value } : {}), ...(media && media.value !== PLAIN ? { kind: media.value } : {}) });
      location.hash = to.note(note) ?? '';
    } catch (err) {
      says.textContent = problem(err);
    }
    create.disabled = false;
  } } }, name, type, media, create);
  const start = el('button', { type: 'button', class: 'button main', text: w.newNote, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    start.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) name.focus();
  } } });
  return [el('div', { class: 'top' }, title, ...tools, start), form, says];
}
