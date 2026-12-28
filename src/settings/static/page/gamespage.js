// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// Tabletop games (notebookSystems.ts), a part for each system, the last used first: its games and where each was left,
// its books, and the buttons that make a session, a character or another game.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { dayOf, localDay, shortDay, when } from './notebookdates.js';
import { colour, divider, nameOf, to } from './notebooklinks.js';
import { chapter, folded, row } from './notebookparts.js';
import { project } from './projectparts.js';
import { oracleChooser, oraclePick } from './gameparts.js';

/**
 * @typedef {import('../../../notebookSystems.ts').SystemsPage} SystemsPage
 * @typedef {import('../../../notebookSystems.ts').SystemPage} System
 * @typedef {import('../../../notebookSystems.ts').Game} Game
 * @typedef {SystemsPage['coming'][number]} Dated
 * @typedef {import('./craftparts.js').ShowFile} ShowFile
 * @typedef {(url: string, note: string, sent: object) => Promise<void>} Change writes in a game's note, and shows the page again
 * @typedef {{ name: string, sent: object, label?: string, title?: string, day?: string }} Make `day`: '' or the one it starts with; left out when it has none
 */

/** How many of a system's books are shown before all of them are asked for. */
const BOOKS = 3;

/** @param {Dated} n */
const datedRow = (n) => row(n, { when: n.date ? shortDay(localDay(n.date)) : when(n.changed), under: [n.cancelled && w.cancelled, n.time, n.place].filter(Boolean).join(' · ') });

/** A form that makes a note and opens it; `save` can't be pressed twice, and what fails is told to `wrong`. */
function making(wrong, url, sent, ...fields) {
  const save = el('button', { class: 'button main', text: w.create });
  return el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    wrong('');
    try {
      location.hash = to.note((await ask(url, sent())).note) ?? '';
    } catch (err) {
      wrong(problem(err));
    }
    save.disabled = false;
  } } }, fields, save);
}

/**
 * What a button opens: a name, a day when it has one, and Create. One at a time.
 * @param {Make[]} makes
 * @param {HTMLElement} says
 */
function maker(makes, says) {
  /** @type {Make | null} */
  let on = null;
  const title = el('input', { type: 'text', maxlength: 80, 'aria-label': w.noteName, placeholder: w.noteName, autocomplete: 'off' });
  const day = el('input', { type: 'date', 'aria-label': w.itsDay, title: w.itsDay });
  const form = making((why) => { says.textContent = why; }, '/api/notebook/add-play', () => ({ ...on?.sent, title: title.value, date: on?.day === undefined ? '' : day.value }), title, day);
  const buttons = makes.map((m) => {
    const b = el('button', { type: 'button', class: 'button small', text: `+ ${m.name}`, 'aria-label': m.label ?? null, 'aria-expanded': 'false', on: { click: () => {
      on = on === m ? null : m;
      for (const x of buttons) x.setAttribute('aria-expanded', String(x === b && on === m));
      form.hidden = !on;
      day.hidden = m.day === undefined;
      day.value = m.day ?? '';
      title.value = m.title ?? '';
      says.textContent = '';
      if (on) title.focus();
    } } });
    return b;
  });
  return { buttons, form };
}

/**
 * The button that makes a game, and its form.
 * @param {System} s
 * @param {HTMLElement} says
 */
function gameMaker(folder, s, says) {
  const title = el('input', { type: 'text', maxlength: 80, 'aria-label': w.gameName, placeholder: w.gameName, autocomplete: 'off' });
  const play = el('select', { 'aria-label': w.howPlayed, on: { change: () => { oracle.hidden = play.value !== 'solo'; } } }, ['solo', 'campaign'].map((x) => el('option', { value: x, text: w.plays[x] })));
  const { pick, ready } = oraclePick(folder, s.folder);
  const oracle = el('label', { class: 'small' }, w.oracle, pick);
  const form = making((why) => { says.textContent = why; }, '/api/notebook/add-game', () => ({ divider: folder, system: s.folder, title: title.value, play: play.value, oracle: pick.value }), title, play, oracle);
  const button = el('button', { type: 'button', class: 'button small', text: `+ ${w.game}`, 'aria-label': `${w.game}: ${s.name}`, 'aria-expanded': 'false', on: { click: async () => {
    form.hidden = !form.hidden;
    button.setAttribute('aria-expanded', String(!form.hidden));
    says.textContent = '';
    if (form.hidden) return;
    title.focus();
    await ready().catch((e) => { says.textContent = problem(e); });
  } } });
  return { button, form };
}

/**
 * A game's oracle: a button that opens it or, for one played alone without any, one to choose it.
 * @param {System} s
 * @param {Game} g
 * @param {Change} change
 * @param {ShowFile} showFile
 */
function gameOracle(folder, s, g, change, showFile) {
  const its = g.oracle;
  if (!its || (its === 'ask' && book.readOnly)) return '';
  if (its !== 'ask') return el('div', { class: 'oracle' }, el('button', { type: 'button', class: 'plain', text: w.openOracle, on: { click: () => showFile(its, folder) } }));
  const says = el('p', { class: 'status bad', role: 'status' });
  const { pick, use, open } = oracleChooser(folder, s.folder, (oracle) => change('/api/notebook/oracle', g.note, { divider: folder, system: s.folder, game: g.folder, oracle }), (e) => { says.textContent = problem(e); });
  const line = el('div', { class: 'inline', hidden: true }, pick, use);
  const add = el('button', { type: 'button', class: 'plain', text: `+ ${w.oracle}`, 'aria-expanded': 'false', on: { click: async () => {
    line.hidden = !line.hidden;
    add.setAttribute('aria-expanded', String(!line.hidden));
    if (!line.hidden) await open();
  } } });
  return el('div', { class: 'oracle' }, add, line, says);
}

/**
 * A system's books, the first ones and a button for the rest.
 * @param {System['books']} all
 */
function booksPart(all) {
  const ul = el('ul', { class: 'list' });
  const show = (many = all.length) => ul.replaceChildren(...all.slice(0, many).map((b) => el('li', {}, el('a', { class: 'row', href: to.book(b.book) }, el('span', { class: 'name', text: b.name })))));
  show(BOOKS);
  const rest = all.length > BOOKS ? el('button', { type: 'button', class: 'plain', text: w.allBooks(all.length), on: { click: () => {
    show();
    rest?.remove();
    ul.children[BOOKS].querySelector('a')?.focus();
  } } }) : null;
  return el('section', {}, el('h3', { text: w.books }), ul, rest);
}

/**
 * What can be made in a system: a session of each game, a character where there's a template for one, and a one-shot.
 * @param {System} s
 * @returns {Make[]}
 */
function makesOf(folder, s) {
  const sent = { divider: folder, system: s.folder };
  const only = s.games.length === 1 ? s.games[0] : null;
  const character = only?.makesCharacter ? { of: only.name, sent: { ...sent, game: only.folder, kind: 'character' } } : s.makesCharacter ? { of: s.name, sent: { ...sent, kind: 'character' } } : null;
  return [
    ...s.games.map((g) => ({ name: only ? w.makes.session : `${w.makes.session}: ${g.name}`, label: `${w.makes.session}: ${g.name}`, title: g.next.title, day: g.next.dated ? dayOf(new Date()) : undefined, sent: { ...sent, game: g.folder, kind: 'session' } })),
    ...(character ? [{ name: w.makes.character, label: `${w.makes.character}: ${character.of}`, sent: character.sent }] : []),
    { name: 'One-shot', label: `One-shot: ${s.name}`, day: '', sent: { ...sent, kind: 'oneshot' } },
  ];
}

/**
 * A system: what can be made in it, its games, its books and the rest of its notes.
 * @param {System} s
 * @param {Change} change
 * @param {ShowFile} showFile
 */
function systemPart(folder, s, change, showFile) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const make = maker(book.readOnly ? [] : makesOf(folder, s), says);
  // A system that is a single game: the same note is both.
  const alone = s.games.length === 1 && s.games[0].note === s.note;
  const game = book.readOnly || alone ? null : gameMaker(folder, s, says);
  const more = [
    folded('One-shots', s.oneShots, datedRow), folded(w.characters, s.characters),
    folded('Liveplays', s.liveplays, (n) => row(n, { under: n.status })),
    folded(w.otherNotes, s.notes), folded(w.forGm, s.gm),
  ].filter((x) => x !== null);
  /** @param {Game} g */
  const one = (g) => project(g, g.state, change,
    g.leftOff.length || g.state === 'finished' ? '' : el('span', { class: 'soft small', text: w.notLeft }),
    folded(w.sessions, g.sessions, datedRow) ?? '', folded(w.characters, g.characters) ?? '', folded(w.otherNotes, g.notes) ?? '', folded(w.forGm, g.gm) ?? '', gameOracle(folder, s, g, change, showFile));
  return el('section', { class: 'system' },
    el('div', { class: 'top' }, el('h2', {}, alone ? s.name : el('a', { href: to.note(s.note), text: s.name }), el('span', { class: 'soft small', text: ` ${w.lastUsed(when(`${s.used}T12:00:00`))}` })), el('div', { class: 'makes' }, make.buttons, game?.button)),
    make.form, game?.form, says,
    s.games.length ? el('ul', { class: 'projects' }, s.games.map(one)) : null,
    s.books.length || more.length ? el('div', { class: 'pair' }, s.books.length ? booksPart(s.books) : null, more.length ? el('div', {}, more) : null) : null);
}

/**
 * A game that was played and is still outside a system's folder, with the box to file it in one.
 * @param {Dated} n
 * @param {System[]} systems
 * @param {(n: Dated, s: System) => Promise<void>} file
 * @param {HTMLElement} says
 */
function toFileRow(n, systems, file, says) {
  const pick = el('select', { 'aria-label': w.file(n.name), on: { change: async () => {
    const s = systems.find((x) => x.folder === pick.value);
    if (!s) return;
    pick.disabled = true;
    says.textContent = '';
    try {
      await file(n, s);
    } catch (e) {
      says.textContent = problem(e);
      pick.value = '';
      pick.disabled = false;
    }
  } } }, el('option', { value: '', text: w.fileIn }), systems.map((s) => el('option', { value: s.folder, text: s.name })));
  return el('li', {}, el('div', { class: 'row' }, el('div', { class: 'name' }, el('a', { href: to.note(n.note), text: n.name }), el('span', { class: 'around', text: n.date ? shortDay(localDay(n.date)) : '' })), book.readOnly ? null : pick));
}

/**
 * `shell`: what notebook.js does for a page: puts it in place, and opens a note or a PDF beside it.
 * @param {{ turnTo: Function, showFile: ShowFile }} shell
 */
export async function showGames(folder, mine, shell) {
  const body = el('div', {});
  const says = el('p', { class: 'status bad', role: 'status' });
  const filed = el('p', { class: 'soft', role: 'status' });
  /** @returns {Promise<SystemsPage | null>} null when another page was opened meanwhile */
  const draw = async () => {
    /** @type {SystemsPage} */
    const p = await ask(`/api/notebook/systems?folder=${encodeURIComponent(folder)}`);
    if (mine !== turn) return null;
    body.replaceChildren(...[
      p.notes.length ? el('p', { class: 'about' }, p.notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
      el('section', {}, el('h2', { text: w.coming }), p.coming.length ? el('ul', { class: 'list' }, p.coming.map(datedRow)) : el('p', { class: 'soft', text: w.noGames })),
      p.toFile.length ? el('section', {}, el('h2', { text: w.toFile }), el('ul', { class: 'list' }, p.toFile.map((n) => toFileRow(n, p.systems, file, says)))) : null,
      ...p.systems.map((s) => systemPart(folder, s, change, shell.showFile)),
      ...p.others.map((ch) => chapter(ch)),
    ].filter((x) => x !== null));
    return p;
  };
  /** @type {(n: Dated, s: System) => Promise<void>} */
  const file = async (n, s) => {
    const { note } = await ask('/api/notebook/sort-play', { divider: folder, note: n.note, to: s.folder });
    const link = el('a', { href: to.note(note), text: n.name });
    filed.replaceChildren(`${w.filed(s.name)} `, link);
    await draw();
    link.focus();
  };
  /** @type {Change} */
  const change = async (url, note, sent) => {
    await ask(url, { note, ...sent });
    if (!(await draw())) return;
    const games = /** @type {HTMLElement[]} */ ([...body.querySelectorAll('.project')]);
    games.find((x) => x.dataset.note === note)?.querySelector('a')?.focus();
  };
  const first = await draw();
  if (!first) return;
  const make = maker(first.ideas && !book.readOnly ? [{ name: w.makes.ideas, sent: { divider: folder, kind: 'idea' } }] : [], says);
  shell.turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), make.buttons), make.form, says, filed, body);
}
