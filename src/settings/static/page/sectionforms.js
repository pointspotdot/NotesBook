// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The forms of the sections, in the settings: a new one, changes to one, and the ones in the Archive to have back.

import { confirmDialog, el, showToast } from './core.js';
import { ask, problem, w } from './notebookapp.js';
import { nameOf } from './notebooklinks.js';

/** What can be chosen for a section (GET /api/notebook/divider-choices): the pages a new one can open on, the ones whose
 * notes follow a template, the templates, the folders each page counts on, the ones only made when asked for, the
 * sections with no folders yet, and for the others the folders each page would still find missing.
 * @typedef {{ kinds: string[], withTemplate: string[], templates: { template: string, name: string }[],
 *   folders: Record<string, string[]>, asked: Record<string, string[]>, bare: string[], missing: Record<string, Record<string, string[]>> }} Choices */
/** One request that changes a section: its name, and what is sent.
 * @typedef {[string, object]} Step */

/** A form's field, by its name.
 * @returns {HTMLInputElement} */
const field = (form, name) => form.querySelector(`[name="${name}"]`);

/** Where the writing starts, in a section's form. */
export const startIn = (form) => field(form, 'name').focus();

/** Changes to a section, one after the other. The page starts again after them: the settings and the notes can have other paths.
 * @param {Step[]} steps
 * @param {HTMLElement} box what can't be used meanwhile
 * @param {string} done what is said once the page is back */
export async function changeSections(steps, box, done) {
  const controls = /** @type {NodeListOf<HTMLButtonElement>} */ (box.querySelectorAll('button, input, select'));
  for (const x of controls) x.disabled = true;
  const wait = el('p', { class: 'muted', role: 'status', text: w.changingFolders });
  box.append(wait);
  try {
    let left = [];
    for (const [what, sent] of steps) left = (await ask(`/api/notebook/${what}`, sent)).left ?? left;
    sessionStorage.setItem('said', JSON.stringify({ text: done, left }));
    location.reload();
  } catch (e) {
    wait.remove();
    for (const x of controls) x.disabled = false;
    showToast(problem(e), 'err');
  }
}

/** Says what was done before the page started again. */
export function sayAfter() {
  const said = JSON.parse(sessionStorage.getItem('said') ?? 'null');
  sessionStorage.removeItem('said');
  if (said) showToast(said.left.length ? `${said.text} ${w.linksLeft(said.left)}` : said.text, 'ok', { stay: said.left.length > 0 });
}

/** NotesBook's own templates, and the page each one is for. */
const OWN_TEMPLATES = { project: 'projects', recipe: 'recipes' };

/** The template of the new notes. `value()`: what was chosen; undefined on a page that has its own for each kind of note.
 * @param {Choices} choices */
function templatePick(choices, chosen = '') {
  const gone = chosen && !(chosen in OWN_TEMPLATES) && !choices.templates.some((t) => t.template === chosen);
  const pick = el('select', { name: 'template' },
    el('option', { value: '', text: w.blankNote }), el('option', { value: 'project', text: w.simpleProject }), el('option', { value: 'recipe', text: w.simpleRecipe }),
    choices.templates.map((t) => el('option', { value: t.template, text: t.name })),
    gone ? el('option', { value: chosen, text: w.templateGone, disabled: true }) : null);
  pick.value = chosen;
  let touched = false;
  pick.addEventListener('change', () => { touched = true; });
  const box = el('label', {}, w.newNotesFrom, pick);
  const own = el('p', { class: 'muted', text: w.ownTemplates });
  const forKind = (kind) => {
    box.hidden = !choices.withTemplate.includes(kind);
    own.hidden = !box.hidden;
  };
  return {
    nodes: [box, own], forKind,
    /** The usual one of a new section's page, until one is chosen: a project needs a status to show among the projects, and a recipe its two parts. */
    usualFor: (kind) => {
      forKind(kind);
      if (!touched) pick.value = Object.keys(OWN_TEMPLATES).find((t) => OWN_TEMPLATES[t] === kind) ?? '';
    },
    value: () => (box.hidden ? undefined : pick.value),
  };
}

/** The folders a page counts on, to make in the section.
 * @param {Choices} choices */
function folderPick(choices, ticked) {
  const box = el('fieldset', { class: 'its-folders' });
  return {
    box,
    forKind: (kind, names = choices.folders[kind] ?? []) => {
      box.hidden = !names.length;
      box.replaceChildren(el('legend', { text: w.itsFolders }), ...names.map((n) => el('label', { class: 'switch' }, el('input', { type: 'checkbox', value: n, checked: ticked && !choices.asked[kind].includes(n) }), n)));
    },
    value: () => [.../** @type {NodeListOf<HTMLInputElement>} */ (box.querySelectorAll('input'))].filter((x) => x.checked).map((x) => x.value),
  };
}

/** The form of a section, new or not. `send`: the requests that do what was chosen; none, when nothing changed.
 * @param {{ name?: string, icon?: string, text: string, ok: string, close: () => void, send: (said: { name: string, icon: string }) => { steps: Step[], done: string } }} its
 * @param {(HTMLElement | null)[]} inside
 * @param {...HTMLElement} more */
function sectionForm({ name = '', icon = '', text, ok, close, send }, inside, ...more) {
  const form = el('form', { class: 'divider-form', on: {
    submit: (e) => {
      e.preventDefault();
      const said = { name: field(form, 'name').value.trim(), icon: field(form, 'icon').value.trim() };
      if (!said.name) return startIn(form);
      const { steps, done } = send(said);
      if (!steps.length) return close();
      return changeSections(steps, form, done);
    },
    keydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } },
  } },
  el('div', { class: 'fields' },
    el('label', { class: 'emoji' }, w.dividerIcon, el('input', { name: 'icon', value: icon, maxlength: 16, autocomplete: 'off' })),
    el('label', {}, w.dividerName, el('input', { name: 'name', value: name, maxlength: 60, required: true, autocomplete: 'off' }))),
  el('p', { class: 'muted', text }), ...inside,
  el('div', { class: 'actions' }, el('button', { type: 'submit', text: ok }), el('button', { type: 'button', class: 'secondary', text: w.cancel, on: { click: close } })), ...more);
  return form;
}

/** @param {Choices} choices */
function newForm(choices, close) {
  const template = templatePick(choices);
  const folders = folderPick(choices, true);
  const about = el('p', { class: 'muted' });
  const kind = el('select', { name: 'kind', on: { change: () => show() } }, choices.kinds.map((k) => el('option', { value: k, text: w.kinds[k] })));
  const show = () => {
    about.textContent = w.kindTexts[kind.value];
    folders.forKind(kind.value);
    template.usualFor(kind.value);
  };
  show();
  return sectionForm({ text: w.newDividerText, ok: w.addDivider, close,
    send: (said) => ({ steps: [['add-divider', { ...said, kind: kind.value, folders: folders.value(), template: template.value() }]], done: w.dividerAdded(said.name) }) },
  [el('label', {}, w.itsPage, kind), about, folders.box, ...template.nodes]);
}

/** Changes to a section: its name and its emoji, its template, the folders its page counts on, and removing it.
 * @param {any} d
 * @param {Choices} choices */
export function changeForm(d, choices, close) {
  const template = templatePick(choices, d.template);
  template.forKind(d.kind);
  const folders = folderPick(choices, false);
  // Where there are some already, only those its page knows and doesn't find: any others are the person's own way of keeping them.
  folders.forKind(d.kind, choices.bare.includes(d.folder) ? undefined : choices.missing[d.folder]?.[d.kind] ?? []);
  const form = sectionForm({ name: d.name, icon: d.icon, text: w.renameText, ok: w.save, close, send: (said) => {
    /** @type {Step[]} */
    const steps = [];
    if (template.value() !== undefined && template.value() !== d.template) steps.push(['template', { folder: d.folder, template: template.value() }]);
    if (folders.value().length) steps.push(['divider-folders', { folder: d.folder, kind: d.kind, folders: folders.value() }]);
    const renamed = said.name !== d.name || said.icon !== d.icon;
    // The last one: from then on the section has another path.
    if (renamed) steps.push(['rename-divider', { folder: d.folder, ...said }]);
    return { steps, done: renamed ? w.dividerRenamed(said.name) : w.dividerSaved(said.name) };
  } }, [folders.box, ...(d.archive ? [] : template.nodes)],
  d.used || d.archive ? el('p', { class: 'muted', text: d.archive ? w.archiveStays : w.usedText })
    : el('button', { type: 'button', class: 'danger', text: w.removeDivider, on: { click: async () => {
      if (await confirmDialog(w.removeAsk(nameOf(d)), w.removeText, w.removeDivider)) await changeSections([['archive-divider', { folder: d.folder }]], form, w.dividerRemoved(nameOf(d)));
    } } }));
  return form;
}

/** A section in the Archive, with what brings it back. */
function removedRow(d) {
  const row = el('div', { class: 'kind-row' });
  row.append(el('div', { class: 'kind-line' }, el('span', { class: 'named', text: [d.icon, d.name].filter(Boolean).join(' ') }),
    el('button', { type: 'button', class: 'plain small', text: w.backAsDivider, 'aria-label': `${w.backAsDivider}: ${d.name}`, on: { click: () => changeSections([['restore-divider', { folder: d.folder }]], row, w.dividerBack(d.name)) } })));
  return row;
}

/** Under the sections: a new one, and the ones in the Archive, to have back.
 * @param {{ folder: string, name: string, icon: string }[]} removed
 * @param {Choices} choices */
export function moreSections(removed, choices) {
  const add = el('button', { type: 'button', class: 'secondary', text: w.newDivider, on: { click: () => {
    const form = newForm(choices, () => { form.replaceWith(add); add.focus(); });
    add.replaceWith(form);
    startIn(form);
  } } });
  return el('div', { class: 'more-dividers' }, add,
    removed.length ? el('details', { class: 'removed' }, el('summary', { text: w.inArchive(removed.length) }), el('p', { class: 'muted', text: w.inArchiveText }), removed.map(removedRow)) : null);
}
