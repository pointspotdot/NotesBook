// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// What waits to be filed, in the vault's inbox and in each area's (notebookInbox.ts): every note goes to its place, or
// to the trash.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { localDay, shortDay } from './notebookdates.js';
import { colour, divider, nameOf, to } from './notebooklinks.js';
import { sayHere, sureTo } from './notebookparts.js';
import { fileDialog } from './filedialog.js';
import { writeDown } from './inboxparts.js';

/**
 * @typedef {import('../../../notebookInbox.ts').InboxPage} InboxPage
 * @typedef {InboxPage['areas'][number]} AreaInbox
 * @typedef {{ note: string, name: string, date?: string }} Waiting a note that waits
 */

/**
 * What the lines of the page do.
 * @typedef {object} Page
 * @property {(work: () => Promise<unknown>, n: Waiting) => Promise<void>} doing does something with a note and reads the page again, or says what went wrong
 * @property {() => Promise<void>} again
 * @property {(place: string, note: string, name: string) => void} went says where a note went
 * @property {() => void} toFiled puts the focus where that is said
 * @property {() => void} unsaid takes away what was said of the last one
 */

/**
 * Sends a note to the trash, after asking when others link to it, and offers to undo it.
 * @param {Page} page
 * @param {Waiting} n
 */
const drop = (page, n) => page.doing(async () => {
  const { count } = await ask(`/api/notebook/links-to?note=${encodeURIComponent(n.note)}`);
  if (count && !(await sureTo(w.deleteNoteAsk(n.name), [`${w.deleteNoteText} ${w.deleteNoteLinks(count)}`], w.inboxDelete))) return;
  const { trash } = await ask('/api/notebook/delete-note', { note: n.note });
  page.unsaid();
  sayHere(w.noteDeleted(n.name), false, () => page.doing(async () => {
    await ask('/api/notebook/undo-delete', { note: n.note, trash });
    sayHere(w.noteIsBack(n.name));
  }, n));
}, n);

/**
 * @param {Page} page
 * @param {Waiting} n
 * @param {HTMLElement | null} file the button that files it
 * @param {HTMLElement | null} [places] what the button opens under it
 */
const line = (page, n, file, places = null) => el('li', {}, el('div', { class: 'row' },
  el('div', { class: 'name' }, el('a', { href: to.note(n.note), text: n.name }), n.date ? el('span', { class: 'around', text: shortDay(localDay(n.date)) }) : null),
  book.readOnly ? null : el('div', { class: 'inline tidy' }, file, el('button', { type: 'button', class: 'button', text: w.inboxDelete, 'aria-label': `${w.inboxDelete}: ${n.name}`, on: { click: () => void drop(page, n) } }))), places);

/**
 * One of the vault's inbox goes to any section.
 * @param {Page} page
 * @param {Waiting} n
 */
function ownLine(page, n) {
  const places = el('div', { class: 'links', role: 'group', 'aria-label': w.file(n.name), hidden: true }, book.dividers.filter((d) => d.folder && !d.hidden).map((d) =>
    el('button', { type: 'button', class: colour(d.folder), text: nameOf(d), on: { click: () => void page.doing(async () => {
      const { note } = await ask('/api/notebook/file', { note: n.note, folder: d.folder });
      page.went(nameOf(d), note, n.name);
    }, n) } })));
  const where = el('button', { type: 'button', class: 'button', text: w.inboxFile, 'aria-label': `${w.fileIn} ${n.name}`, 'aria-expanded': 'false', on: { click: () => {
    places.hidden = !places.hidden;
    where.setAttribute('aria-expanded', String(!places.hidden));
    if (!places.hidden) places.querySelector('button')?.focus();
  } } });
  return line(page, n, where, places);
}

/**
 * One of an area goes to a folder of it.
 * @param {Page} page
 * @param {AreaInbox} a
 * @param {Waiting} n
 */
function areaLine(page, a, n) {
  const file = () => fileDialog(w.file(n.name), [n], a.places, async (_, place) => {
    const { note } = await ask('/api/notebook/sort', { divider: a.divider, area: a.area, note: n.note, to: place.folder });
    page.went(place.name, note, n.name);
    await page.again();
    return page.toFiled;
  }, a.eventsIn);
  return line(page, n, a.places.length ? el('button', { type: 'button', class: 'button', text: w.inboxFile, 'aria-label': `${w.fileIn} ${n.name}`, on: { click: file } }) : null);
}

/**
 * One inbox: its name, how many wait and their lines.
 * @param {string} name empty when it's the only one
 * @param {HTMLElement[]} lines
 */
const part = (name, lines) => el('section', {}, name ? el('h2', {}, name, el('span', { class: 'soft', text: ` ${lines.length}` })) : null, el('ul', { class: 'list' }, lines));

/**
 * `shell`: what notebook.js does for a page: puts it in place, and draws the tabs.
 * @param {{ turnTo: Function, tabs: Function }} shell
 */
export async function showInbox(mine, shell) {
  /** @type {InboxPage} */
  let p = await ask('/api/notebook/inboxes');
  if (mine !== turn) return;
  const says = el('p', { class: 'status bad', role: 'status' });
  const filed = el('p', { class: 'soft just-filed', role: 'status', tabindex: -1 });
  const body = el('div', {});

  /** @type {Page} */
  const page = {
    doing: async (work, n) => {
      const links = () => [...body.querySelectorAll('.row')].map((r) => r.querySelector('a'));
      const find = () => links().findIndex((a) => a?.getAttribute('href') === to.note(n.note));
      const at = find();
      says.textContent = '';
      try {
        await work();
        if (mine !== turn) return;
        await page.again();
        if (mine !== turn) return;
        // The buttons are new: the focus goes to the note or, when it's gone, to the one that took its place.
        const all = links();
        (all[find()] ?? all[Math.min(Math.max(at, 0), all.length - 1)] ?? filed).focus();
      } catch (e) {
        says.textContent = problem(e);
      }
    },
    again: async () => {
      const next = await ask('/api/notebook/inboxes');
      if (mine !== turn) return;
      p = next;
      draw();
      shell.tabs('inbox');
    },
    went: (place, note, name) => filed.replaceChildren(`${w.filed(place)} `, el('a', { href: to.note(note), text: name })),
    toFiled: () => filed.querySelector('a')?.focus(),
    unsaid: () => filed.replaceChildren(),
  };
  const draw = () => {
    const own = p.own ?? [];
    book.waiting = own.length + p.areas.reduce((n, a) => n + a.notes.length, 0);
    body.replaceChildren(
      ...(own.length ? [part(p.areas.length ? w.inboxOwn : '', own.map((n) => ownLine(page, n)))] : []),
      ...p.areas.map((a) => part([nameOf(divider(a.divider)), a.name].filter(Boolean).join(' / '), a.notes.map((n) => areaLine(page, a, n)))),
      ...(book.waiting ? [] : [el('p', { class: 'soft', text: w.inboxEmpty })]));
  };
  draw();
  shell.turnTo('inbox', 'inbox', el('div', { class: 'top' }, el('h1', { text: w.inbox })), book.readOnly || !p.own ? null : writeDown(says, page.again), says, filed, body);
}
