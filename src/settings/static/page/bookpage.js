// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A PDF of the vault on a page of its own (#/book/<file>, or #/book/<file>/<its page>).

import { reader } from './bookbeside.js';
import { el } from './core.js';
import { w } from './notebookapp.js';
import { colour, divider, nameOf, obsidian, to, topOf } from './notebooklinks.js';
import { titleOf } from './noteplace.js';

/**
 * @param {string} what the PDF, with its page after it when it's asked for
 * @param {string} before the address of the page it was opened from: a note is its way back
 * @param {{ turnTo: Function, beside: { hasRoom: () => boolean, open: (file: string, at: string | undefined, folder: string) => void } }} shell
 */
export function showBook(what, before, { turnTo, beside }) {
  const [, file, at] = /^(.*\.pdf)(?:\/(\d+))?$/i.exec(what) ?? [];
  if (!file) throw new Error(w.notThere);
  const folder = topOf(file);
  const d = divider(folder);
  const note = before.startsWith('#/note/') ? decodeURIComponent(before.slice(7)) : null;
  const from = note !== null ? before : d ? to.folder(folder) : '#/today';
  const keepBeside = () => {
    beside.open(file, at, folder);
    location.hash = from;
  };
  turnTo(d ? `in:${folder}` : 'today', `book ${colour(d ? folder : '/today')}`,
    el('div', { class: 'top' }, el('a', { class: 'plain', href: from, text: `← ${note !== null ? titleOf(note) : d ? nameOf(d) : w.today}` }), el('span', { class: 'inline' },
      d && beside.hasRoom() ? el('button', { class: 'button small', type: 'button', text: w.besideNotes, on: { click: keepBeside } }) : null,
      el('a', { class: 'button small', href: obsidian(file), text: w.openObsidian }))),
    reader(file, at));
}
