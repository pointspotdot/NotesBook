// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The projects' page (notebook.ts, projects): a section's notes with a status, in groups by it, and its other notes after.

import { el } from './core.js';
import { ask, turn, w } from './notebookapp.js';
import { colour } from './notebooklinks.js';
import { SHOWN, boardLink, chapter } from './notebookparts.js';
import { project } from './projectparts.js';

/** @typedef {Awaited<ReturnType<typeof import('../../../notebook.ts').projects>> & { board?: string | null }} Projects */

/**
 * The projects of a status: the first ones, and the rest when asked for.
 * @param {Projects['groups'][number]} g
 * @param {import('./projectparts.js').Change} change
 */
function group(g, change) {
  const cards = (items) => items.map((i) => project(i, g.state, change));
  const ul = el('ul', { class: 'projects' }, cards(g.items.slice(0, SHOWN)));
  const all = g.items.length > SHOWN ? el('button', { type: 'button', class: 'plain', text: w.showAll(g.items.length), on: { click: () => {
    ul.append(...cards(g.items.slice(SHOWN)));
    all?.remove();
    ul.children[SHOWN].querySelector('a')?.focus();
  } } }) : null;
  return el('section', {}, el('h2', {}, g.state === 'other' ? g.status : w.states[g.state], el('span', { class: 'soft', text: ` ${g.items.length}` })), ul, all);
}

/**
 * `shell`: what notebook.js does for a page: puts it in place, and gives it its top.
 * @param {{ turnTo: Function, folderTop: Function }} shell
 */
export async function showProjects(folder, mine, shell) {
  const body = el('div', {});
  /** False when another page was opened meanwhile. */
  const draw = async () => {
    /** @type {Projects} */
    const p = await ask(`/api/notebook/projects?folder=${encodeURIComponent(folder)}`);
    if (mine !== turn) return false;
    body.replaceChildren(...boardLink(folder, p),
      ...(p.groups.length ? p.groups.map((g) => group(g, change)) : [el('p', { class: 'soft', text: w.emptyProjects })]),
      ...(p.others.length ? [el('h2', { text: w.otherNotes }), ...p.others.map(chapter)] : []));
    return true;
  };
  /**
   * Changes a project's note, and shows it where it is now.
   * @type {import('./projectparts.js').Change}
   */
  const change = async (url, note, sent) => {
    await ask(url, { note, ...sent });
    if (!(await draw())) return;
    const cards = /** @type {HTMLElement[]} */ ([...body.querySelectorAll('.project')]);
    cards.find((x) => x.dataset.note === note)?.querySelector('a')?.focus();
  };
  if (await draw()) shell.turnTo(`in:${folder}`, colour(folder), shell.folderTop(folder), body);
}
