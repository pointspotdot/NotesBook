// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// Reference: short notes to look things up in, with what each one says; an encrypted one is a lock that opens Obsidian.

import { el } from './core.js';
import { ask, setLive, turn, w } from './notebookapp.js';
import { colour, divider, nameOf, obsidian, to } from './notebooklinks.js';
import { asking, sheet } from './notebookparts.js';

/** @typedef {import('../../../notebookMisc.ts').MiscPage} MiscPage */

/** With more notes than these, there is a field to look for words in them. */
const LOOK_FROM = 12;

const lockedSheet = (l) => el('li', { class: 'sheet locked-sheet' }, el('a', { class: 'title', href: obsidian(l.file), text: l.name }),
  el('div', { class: 'says' }, el('p', { class: 'soft', text: `🔒 ${w.lockedNote}` })), el('span', { class: 'soft small', text: w.openObsidian }));

/** The notes by folder, or that there are none with what was looked for.
 * @param {MiscPage['groups']} groups */
function groupsOf(groups, looked) {
  const shown = groups.filter((g) => g.notes.length || g.locked.length);
  if (!shown.length) return [el('p', { class: 'soft', role: 'status', text: looked ? w.none(looked) : w.empty })];
  return shown.map((g) => el('section', {}, g.name ? el('h2', { text: g.name }) : null,
    el('ul', { class: 'sheets' }, g.notes.map((n) => sheet(n, { dated: false })), g.locked.map(lockedSheet))));
}

/** The field to look for words in the notes, asked for once the typing stops.
 * @param {(q: string) => Promise<MiscPage>} read
 * @param {(page: MiscPage, q: string) => void} found */
function lookField(read, found) {
  let asked = 0;
  const dom = el('input', { type: 'text', role: 'searchbox', class: 'look-here', 'aria-label': w.lookHere, placeholder: w.lookHere, autocomplete: 'off', on: { input: async () => {
    const now = ++asked;
    const q = dom.value.trim();
    await new Promise((done) => setTimeout(done, 150));
    if (now !== asked) return;
    const page = await read(q).catch(() => null);
    if (page && now === asked) found(page, q);
  } } });
  /** Empty again: an answer on its way is for nothing. */
  const clear = () => {
    dom.value = '';
    asked++;
  };
  return { dom, clear };
}

/** What is written down: its title, its folder when there is more than one, and its text.
 * @param {MiscPage['groups']} groups
 * @param {() => Promise<void>} kept what follows */
function addForm(folder, groups, kept) {
  // Whether it was said that what is written isn't saved: the second time, the page turns.
  let told = false;
  const title = el('input', { type: 'text', 'aria-label': w.noteName, placeholder: w.noteName, maxlength: 80, autocomplete: 'off' });
  const where = groups.length < 2 ? null : el('select', { 'aria-label': w.whichFolder }, groups.map((g) => el('option', { value: g.folder, text: g.name || nameOf(divider(folder)) })));
  const text = el('textarea', { rows: 3, 'aria-label': w.text, placeholder: w.whatToKeep, maxlength: 20000, on: { input: () => { told = false; } } });
  const { button, form, wrong } = asking(w.addNote, async () => {
    await ask('/api/notebook/add-misc', { divider: folder, folder: where?.value ?? folder, title: title.value, text: text.value });
    title.value = text.value = '';
    button?.click();
    button?.focus();
    await kept();
  }, title, where, text);
  if (button) button.className = 'button main';
  const unsaved = () => Boolean(!form.hidden && text.value.trim());
  return {
    button, form, wrong,
    /** What was typed and not saved isn't lost by turning the page without a word. */
    live: {
      leave: async () => {
        if (!unsaved() || told) return true;
        told = true;
        wrong.textContent = w.notKept;
        text.focus();
        return false;
      },
      close() {},
      get stuck() { return unsaved() && text.isConnected; },
    },
  };
}

/** The page.
 * @param {string} folder
 * @param {number} mine
 * @param {{ turnTo: (on: string, cls: string, ...content: any[]) => void }} shell */
export async function showMisc(folder, mine, { turnTo }) {
  /** @returns {Promise<MiscPage>} */
  const read = (q = '') => ask(`/api/notebook/misc?folder=${encodeURIComponent(folder)}&q=${encodeURIComponent(q)}`);
  const first = await read();
  if (mine !== turn) return;
  const all = el('div', {});
  /** @param {MiscPage} p */
  const draw = (p, q = '') => { if (mine === turn) all.replaceChildren(...groupsOf(p.groups, q)); };
  draw(first);
  const look = first.all > LOOK_FROM ? lookField(read, draw) : null;
  const adding = addForm(folder, first.groups, async () => {
    look?.clear();
    draw(await read());
  });
  turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), adding.button), adding.form, adding.wrong,
    first.guides.length ? el('p', { class: 'about' }, first.guides.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null, look?.dom, all);
  setLive(adding.live);
}
