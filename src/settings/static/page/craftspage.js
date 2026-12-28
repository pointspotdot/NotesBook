// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The page of the things made by hand (notebookCrafts.ts, readCrafts): what is on the go, with the row it's on, what is
// waiting, what is finished, and what to start from.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { localDay, shortDay } from './notebookdates.js';
import { colour, divider, nameOf, to } from './notebooklinks.js';
import { SHOWN, chapter, firstOnes, picture, row, sheet } from './notebookparts.js';
import { aboutCraft, leftOff, patternButton, photoButton } from './craftparts.js';
import { project, statePick } from './projectparts.js';

/**
 * @typedef {import('../../../notebookCrafts.ts').CraftsPage} CraftsPage
 * @typedef {import('../../../notebookCrafts.ts').Craft} Craft
 * @typedef {import('../../../notebookCrafts.ts').Pattern} Pattern
 * @typedef {import('./projectparts.js').Change} Change
 */

const day = (date) => shortDay(localDay(date));

/**
 * A project on the go: its photo, the row it's on, and its pattern at hand.
 * @param {Craft} p
 * @param {Change} change
 * @param {import('./craftparts.js').ShowFile} showFile
 */
function craftCard(p, folder, change, showFile) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const none = () => el('span', { class: 'photo none', 'aria-hidden': 'true', text: '🧶' });
  const about = aboutCraft(p);
  return el('li', { class: 'project craft', 'data-note': p.note },
    el('a', { class: 'photo', href: to.note(p.note), tabindex: -1, 'aria-hidden': 'true' }, picture(p.cover, '', none)),
    el('div', { class: 'inside' },
      el('a', { class: 'title', href: to.note(p.note), text: p.name }),
      about ? el('span', { class: 'soft small', text: about }) : null,
      p.still ? el('span', { class: 'still', text: w.still(p.still) }) : null,
      leftOff(p.note, p).dom(),
      p.leftOff.length ? el('div', { class: 'part' }, p.leftOff.map((l) => el('span', { text: l }))) : null,
      p.update ? el('div', { class: 'part' }, el('span', { class: 'soft small', text: `${w.lastUpdate} · ${day(p.update.date)}` }), el('span', { text: p.update.text })) : null,
      el('div', { class: 'foot' }, statePick(p, p.state, (state) => change('/api/notebook/project', p.note, { state }), (e) => { says.textContent = problem(e); }),
        el('span', { class: 'inline' }, patternButton(p.pattern, folder, 'button small', showFile), photoButton(p.note, (image) => change('/api/notebook/photo', p.note, { image }), says))),
      says));
}

/**
 * One that is finished: its photo and the day.
 * @param {Craft} p
 * @param {Change} change
 */
const madeCard = (p, change, wrong) => el('li', { 'data-note': p.note },
  el('a', { href: to.note(p.note) },
    el('span', { class: 'photo' }, picture(p.cover, '', () => el('span', { class: 'thumb', 'aria-hidden': 'true', text: '🧶' }))),
    el('span', { class: 'title', text: p.name }), el('span', { class: 'soft by', text: [p.finished && day(p.finished), p.craft].filter(Boolean).join(' · ') })),
  statePick(p, p.state, (state) => change('/api/notebook/project', p.note, { state }), wrong));

/**
 * A pattern or its PDF, with a button to start a project from it.
 * @param {Pattern} p
 * @param {((p: Pattern) => void) | null} start
 */
const patternRow = (p, start) => el('li', {}, el('div', { class: 'row' },
  el('div', { class: 'name' }, el('a', { href: /\.pdf$/i.test(p.at) ? to.book(p.at) : to.note(p.at), text: p.name }), el('span', { class: 'around', text: [p.craft, p.difficulty, p.designer].filter(Boolean).join(' · ') })),
  start ? el('button', { type: 'button', class: 'plain small', text: w.startIt, 'aria-label': `${w.startIt}: ${p.name}`, on: { click: () => start(p) } }) : null));

/**
 * The buttons that make a project, a pattern or an idea, and their form. `start(pattern)` opens the project's for a pattern.
 * @param {CraftsPage} p
 */
function craftMaker(folder, p, says) {
  /** What is being made: only what it needs is asked for.
   * @type {CraftsPage['makes'][number] | null} */
  let on = null;
  const known = [...new Set([...p.crafts, ...w.someCrafts])];
  const list = el('datalist', { id: 'crafts-known' }, known.map((c) => el('option', { value: c })));
  const input = (name, attrs = {}) => el('input', { type: 'text', maxlength: 80, 'aria-label': name, placeholder: name, autocomplete: 'off', ...attrs });
  const title = input(w.noteName);
  const craft = input(w.whichCraft, { list: 'crafts-known' });
  const whom = input(w.forWho);
  const url = input(w.patternUrl, { maxlength: 300 });
  const pattern = el('select', { 'aria-label': w.pattern, on: { change: () => {
    url.hidden = pattern.value !== 'url';
    const chosen = p.patterns.find((x) => x.at === pattern.value);
    if (chosen?.craft && !craft.value) craft.value = chosen.craft;
    if (!url.hidden) url.focus();
  } } }, el('option', { value: '', text: w.noPattern }), el('option', { value: 'url', text: w.fromWeb }), p.patterns.length ? el('optgroup', { label: w.patterns }, p.patterns.map((x) => el('option', { value: x.at, text: x.name }))) : null);
  const said = () => {
    const web = !url.hidden;
    return { divider: folder, kind: on, title: title.value,
      ...(on === 'idea' ? {} : { craft: craft.value, url: web ? url.value : '' }),
      ...(on === 'project' ? { for: whom.value, pattern: web ? '' : pattern.value } : {}) };
  };
  const save = el('button', { class: 'button main', text: w.create });
  const form = el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    says.textContent = '';
    try {
      location.hash = to.note((await ask('/api/notebook/add-craft', said())).note) ?? '';
    } catch (err) {
      says.textContent = problem(err);
    }
    save.disabled = false;
  } } }, title, craft, whom, pattern, url, save, list);
  const show = (kind) => {
    on = kind;
    for (const [k, b] of buttons) b.setAttribute('aria-expanded', String(k === on));
    form.hidden = !on;
    craft.hidden = on === 'idea';
    whom.hidden = pattern.hidden = on !== 'project';
    url.hidden = on !== 'pattern' && !(on === 'project' && pattern.value === 'url');
    says.textContent = '';
    if (on) title.focus();
  };
  const buttons = new Map((book.readOnly ? [] : p.makes).map((k) => [k, el('button', { type: 'button', class: 'button small', text: `+ ${w.craftKinds[k]}`, 'aria-expanded': 'false', on: { click: () => show(on === k ? null : k) } })]));
  /** @param {Pattern} x */
  const start = (x) => {
    pattern.value = x.at;
    craft.value = x.craft;
    title.value = x.name;
    show('project');
    form.scrollIntoView({ block: 'center' });
    title.select();
  };
  return { buttons: [...buttons.values()], form, start: buttons.has('project') ? start : null };
}

/** A part of the page, with how many it has; nothing when it has none. */
const part = (name, all, inside) => (all.length ? el('section', {}, el('h2', {}, name, el('span', { class: 'soft', text: ` ${all.length}` })), inside) : null);

/**
 * `shell`: what notebook.js does for a page: puts it in place, and opens a file beside it.
 * @param {{ turnTo: Function, showFile: import('./craftparts.js').ShowFile }} shell
 */
export async function showCrafts(folder, mine, shell) {
  const { turnTo, showFile } = shell;
  const says = el('p', { class: 'status bad', role: 'status' });
  const wrong = (e) => { says.textContent = problem(e); };
  const body = el('div', {});
  /**
   * Changes a project's note, and shows it where it is now.
   * @type {Change}
   */
  const change = async (url, note, sent) => {
    await ask(url, { note, ...sent });
    const p = await read();
    if (!p) return;
    draw(p);
    const cards = /** @type {HTMLElement[]} */ ([...body.querySelectorAll('[data-note]')]);
    /** @type {HTMLElement | null | undefined} */ (cards.find((x) => x.dataset.note === note)?.querySelector('a:not([tabindex])'))?.focus();
  };
  /** Null when another page was opened meanwhile.
   * @returns {Promise<CraftsPage | null>} */
  const read = async () => {
    const p = await ask(`/api/notebook/crafts?folder=${encodeURIComponent(folder)}`);
    return mine === turn ? p : null;
  };
  /** @param {CraftsPage} p */
  const draw = (p) => {
    const by = (...states) => p.projects.filter((x) => states.includes(x.state));
    const [now, waiting, finished] = [by('now'), by('other', 'paused'), by('finished')];
    body.replaceChildren(...[
      p.notes.length ? el('p', { class: 'about' }, p.notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
      part(w.states.now, now, el('ul', { class: 'projects crafts' }, now.map((x) => craftCard(x, folder, change, showFile)))) ?? el('p', { class: 'soft', text: w.noProjectsOn }),
      part(w.waitingOnes, waiting, el('ul', { class: 'projects' }, waiting.map((x) => project(x, x.state, change)))),
      part(w.states.finished, finished, firstOnes(el('ul', { class: 'cards made' }), finished, (x) => madeCard(x, change, wrong))),
      p.patterns.length || p.materials.length ? el('div', { class: 'pair' },
        part(w.patterns, p.patterns, el('ul', { class: 'list' }, p.patterns.map((x) => patternRow(x, make.start)))),
        part(w.materials, p.materials, el('ul', { class: 'list' }, p.materials.map((n) => row(n))))) : null,
      part(w.ideas, p.ideas, el('ul', { class: 'sheets' }, p.ideas.slice(0, SHOWN).map((n) => sheet(n)))),
      ...p.others.map(chapter),
    ].filter((x) => x !== null));
  };
  const first = await read();
  if (!first) return;
  const make = craftMaker(folder, first, says);
  draw(first);
  turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), el('div', { class: 'makes' }, make.buttons)), make.form, says, body);
}
