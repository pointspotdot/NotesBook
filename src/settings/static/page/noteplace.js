// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// Another name or place for the open note, or the trash: the end of its menu, and what is asked before each. The service
// changes the links to it (notebookPlace.ts).

import { el } from './core.js';
import { ask, book, live, problem, setLive, turn, w } from './notebookapp.js';
import { divider, nameOf, to, topOf } from './notebooklinks.js';
import { page, sayHere } from './notebookparts.js';

/**
 * Where a note is, as the service says it: `stays` for one that can't be moved, `from` where it was before the Archive.
 * @typedef {{ stays?: boolean, archived?: boolean, from?: string, date?: string, week?: unknown, day?: boolean, drawn?: boolean }} Place
 * @typedef {{ folder: string, name: string, icon?: string, inside: { folder: string, name: string, deep: number }[] }} Folders
 * @typedef {(again: boolean) => Promise<unknown>} Route shows the page the address says; `again`, even when it's the one shown
 */

const inside = (folder, note) => note.normalize('NFC').startsWith(`${folder.normalize('NFC')}/`);
/** @param {string} note */
export const isTemplate = (note) => Boolean(book.templatesFolder) && inside(book.templatesFolder, note);
/** @param {string} note */
export const inInbox = (note) => Boolean(book.inbox) && !divider(topOf(note)) && inside(book.inbox, note);

/** @param {string} note */
export const titleOf = (note) => (note.split('/').at(-1) ?? '').replace(/\.md$/i, '');

const failedHere = (err) => sayHere(problem(err), true);

/**
 * Reads what a dialog needs before it opens, and opens it: not over another page, when this one was left meanwhile.
 * @template T
 * @param {Promise<T>} reads
 * @param {(got: T) => void} open
 */
async function openWith(reads, open) {
  const mine = turn;
  try {
    const got = await reads;
    if (mine === turn) open(got);
  } catch (err) {
    if (mine === turn) failedHere(err);
  }
}

/**
 * @param {string} note
 * @param {Place} place
 * @param {{ hash: string }} back the page to go to when the note isn't there any more
 * @param {Route} route
 */
export function placeItems(note, place, back, route) {
  if (place.stays) return [{ says: w.noteStays }];
  const name = titleOf(note);
  const was = place.from?.split('/').slice(0, -1);
  const where = was?.length ? was.map((f, i) => (i || !divider(f) ? f : nameOf(divider(f)))).join(' / ') : w.loose;
  const archive = { text: w.archiveNote, run: () => placeDialog({ title: w.archiveNoteAsk(name), text: w.archiveNoteText, ok: w.archiveNote, route,
    send: () => ['archive-note', { note }], then: () => back.hash, done: () => w.noteArchived(name) }) };
  const putBack = { text: w.noteBack, run: () => placeDialog({ title: w.noteBackAsk(name), text: w.noteBackText(where), ok: w.noteBack, route,
    send: () => ['back-note', { note }], then: to.note, done: () => w.noteIsBack(name) }) };
  return [
    { text: w.renameNote, run: () => renameDialog(note, name, route) },
    { text: w.moveNote, run: () => void openWith(ask('/api/notebook/note-folders'), (all) => moveDialog(note, name, all, route)) },
    ...(place.archived ? [] : [archive]),
    ...(place.from ? [putBack] : []),
    { text: w.deleteNote, run: () => void openWith(ask(`/api/notebook/links-to?note=${encodeURIComponent(note)}`), ({ count }) => deleteDialog(note, name, count, back, route)) },
  ];
}

/** @param {string} note @param {string} name @param {Route} route */
function renameDialog(note, name, route) {
  const input = el('input', { type: 'text', name: 'name', value: name, maxlength: 120, required: true, autocomplete: 'off' });
  const now = () => input.value.trim();
  placeDialog({ title: w.renameNote, text: w.renameNoteText, fields: [el('label', {}, w.newName, input)], ok: w.save, route,
    send: () => (now() === name ? null : ['rename-note', { note, name: now() }]), then: to.note, done: () => w.noteRenamed(now()) });
  input.select();
}

/** Its section, and a folder in it when it has any. @param {string} note @param {string} name @param {Folders[]} all @param {Route} route */
function moveDialog(note, name, all, route) {
  const now = note.split('/').slice(0, -1).join('/');
  const inner = el('select', { name: 'inside' });
  const folders = el('label', {}, w.noteFolder, inner);
  const top = el('select', { name: 'divider', on: { change: () => show() } }, all.map((d) => el('option', { value: d.folder, text: [d.icon, d.name].filter(Boolean).join(' ') })));
  const show = () => {
    const its = all.find((d) => d.folder === top.value)?.inside ?? [];
    folders.hidden = !its.length;
    inner.replaceChildren(el('option', { value: top.value, text: w.noFolder }), ...its.map((f) => el('option', { value: f.folder, text: `${'\u2003'.repeat(f.deep)}${f.name}` })));
  };
  if (all.some((d) => d.folder === topOf(note))) top.value = topOf(note);
  show();
  if ([...inner.options].some((o) => o.value === now)) inner.value = now;
  placeDialog({ title: w.moveNoteTitle(name), text: w.moveNoteText, fields: [el('label', {}, w.noteDivider, top), folders], ok: w.moveNoteOk, route,
    send: () => (inner.value === now ? null : ['move-note', { note, folder: inner.value }]), then: to.note, done: () => w.noteMoved(name) });
}

/** To the vault's trash, with a way back for a moment. @param {string} note @param {string} name @param {number} count how many notes link to it @param {{ hash: string }} back @param {Route} route */
function deleteDialog(note, name, count, back, route) {
  const undo = ({ trash }) => async () => {
    try {
      await ask('/api/notebook/undo-delete', { note, trash });
      history.pushState(null, '', to.note(note));
      await route(true);
      sayHere(w.noteIsBack(name));
    } catch (err) {
      failedHere(err);
    }
  };
  placeDialog({ title: w.deleteNoteAsk(name), text: [w.deleteNoteText, count ? w.deleteNoteLinks(count) : ''].filter(Boolean).join(' '), ok: w.deleteNote, doing: w.deletingNote, route,
    send: () => ['delete-note', { note }], then: () => back.hash, done: () => w.noteDeleted(name), undo });
}

/**
 * Asks, and does it with the note saved and still. Whatever goes wrong is said here, and the note goes on as it was.
 * @param {object} it
 * @param {string} it.title
 * @param {string} it.text
 * @param {HTMLElement[]} [it.fields]
 * @param {string} it.ok
 * @param {string} [it.doing] said while it's done
 * @param {() => [string, object] | null} it.send what is asked of the service, or null when nothing changes
 * @param {(note: string) => string | null} it.then the address after it, by where the note is now
 * @param {() => string} it.done
 * @param {(got: any) => () => Promise<void>} [it.undo]
 * @param {Route} it.route
 */
function placeDialog({ title, text, fields = [], ok, doing = w.changingNote, send, then, done, undo, route }) {
  const says = el('p', { class: 'status', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'button', text: w.cancel, on: { click: () => box.close() } });
  const go = el('button', { type: 'submit', class: 'button main', text: ok });
  let busy = false;
  const still = (is) => { busy = go.disabled = cancel.disabled = is; };
  const submit = async (e) => {
    e.preventDefault();
    const what = send();
    if (busy) return;
    if (!what || !live) return box.close();
    const open = live;
    still(true);
    says.classList.remove('bad');
    says.textContent = doing;
    try {
      // What can't be saved is asked about in the note itself.
      if (!(await open.saveAll())) return box.close();
      open.held = true;
      await open.running?.catch(() => {});
      const got = await ask(`/api/notebook/${what[0]}`, what[1]);
      const said = done();
      open.close();
      if (live === open) setLive(null);
      box.close();
      history.replaceState(null, '', then(got.note));
      await route(true);
      sayHere(got.left?.length ? `${said} ${w.noteLinksLeft(got.left)}` : said, got.left?.length > 0, undo?.(got));
    } catch (err) {
      open.held = false;
      still(false);
      says.classList.add('bad');
      says.textContent = problem(err);
    }
  };
  const box = el('dialog', { class: 'sure place-note', 'aria-label': title, on: { cancel: (e) => busy && e.preventDefault(), close: () => box.remove() } },
    el('h2', { text: title }), el('form', { on: { submit } }, fields, el('p', { class: 'soft', text }), says, el('div', { class: 'choices' }, go, cancel)));
  page.append(box); // where the notebook's own look is
  box.showModal();
}
