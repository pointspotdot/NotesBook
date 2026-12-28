// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The pages that are a list of notes: a section's, by name or as loose sheets, and what a search found.

import { el } from './core.js';
import { ask, turn, w } from './notebookapp.js';
import { colour } from './notebooklinks.js';
import { ON_SHELF, chapter, firstOnes, row, sheet } from './notebookparts.js';
import { chaptersLeft, filterBar, filtersOf } from './filterbar.js';

/** What these pages need of the notebook.
 * @typedef {{ turnTo: (on: string, cls: string, ...content: any[]) => void, folderTop: (folder: string, ...tools: any[]) => any }} Shell */

/** How many the service finds at most: it says so when there can be more. */
const FOUND_AT_MOST = 60;

/** A section's chapters under what they can be found by, each drawn with `part`.
 * @param {string} what what the service is asked for
 * @param {string} folder
 * @param {number} mine
 * @param {string} cls the box they are in
 * @param {(chapter: any) => HTMLElement} part
 * @param {Shell} shell */
async function chaptersPage(what, folder, mine, cls, part, { turnTo, folderTop }) {
  const [list, got] = await Promise.all([ask(`/api/notebook/${what}?folder=${encodeURIComponent(folder)}`), filtersOf(folder)]);
  if (mine !== turn) return;
  const body = el('div', { class: cls || null });
  const draw = () => body.replaceChildren(...chaptersLeft(list, bar).map(part));
  const bar = filterBar(folder, got, draw);
  draw();
  turnTo(`in:${folder}`, colour(folder), folderTop(folder), bar.dom, list.length ? body : el('p', { class: 'soft', text: w.empty }));
}

/** The notes and folders, by name.
 * @param {Shell} shell */
export const showList = (folder, mine, shell) => chaptersPage('divider', folder, mine, '', chapter, shell);

/** How each note begins, as loose sheets.
 * @param {Shell} shell */
export const showSheets = (folder, mine, shell) => chaptersPage('sheets', folder, mine, 'cards-here',
  (ch) => el('section', {}, ch.name ? el('h2', { text: ch.name }) : null, ...firstOnes(el('ul', { class: 'sheets' }), ch.notes, (n) => sheet(n), ON_SHELF)), shell);

/** The notes with the words looked for, from every section.
 * @param {string} query
 * @param {number} mine
 * @param {Pick<Shell, 'turnTo'>} shell */
export async function showFound(query, mine, { turnTo }) {
  const list = await ask(`/api/notebook/search?q=${encodeURIComponent(query)}`);
  if (mine !== turn) return;
  turnTo('find', 'settings', el('h1', { text: w.searchTitle }),
    el('p', { class: 'soft', role: 'status', text: !list.length ? w.none(query) : list.length >= FOUND_AT_MOST ? w.foundMany(list.length) : w.found(list.length) }),
    el('ul', { class: 'list' }, list.map((n) => row(n, { swatch: true }))));
}
