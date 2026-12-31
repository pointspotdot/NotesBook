// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A note's page: its text to write in, and around it what NotesBook knows of a note like it, a part each: its fields, its
// PDF, its game's oracle, the craft project, the recipe or the person it is, and what is linked. A day's and a week's
// notes have pages of their own (todaypage.js, weekpage.js), and are only here when everything in them is asked for.

import { el } from './core.js';
import { noteCraft } from './craftparts.js';
import { daysCameUp, definitionBox } from './deckparts.js';
import { dropDown } from './dropdown.js';
import { fieldsPart } from './fieldparts.js';
import { noteOracle } from './gameparts.js';
import { issueComment, NEW_COMMENT } from './linearparts.js';
import { ask, book, live, turn, w } from './notebookapp.js';
import { askedPart, closed, colour, divider, obsidian, to, topOf } from './notebooklinks.js';
import { page, row, SHOWN } from './notebookparts.js';
import { drawn } from './notedrawn.js';
import { signBefore } from './noteeditor.js';
import { reading } from './notepdf.js';
import { inInbox, isTemplate, titleOf } from './noteplace.js';
import { aboutPerson } from './personparts.js';
import { recipeTop } from './recipeparts.js';

/** The part of a note that says where its project was left off. */
const LEFT_OFF = /^#{1,6} +(?:where i left off|onde parei|onde fiquei)[ \t]*\n(?:(?!#{1,6} ).*\n?)*/im;
/** What a craft project's card says of its note's properties. */
const CRAFT_SAYS = ['status', 'craft', 'tools', 'materials', 'for', 'started', 'finished', 'pattern'];
/** The code Obsidian's plugins draw, which the page draws itself. */
const CODE = /^```(?:dataview|heatmap-tracker)[^]*?^```/gm;

// --- What is linked ------------------------------------------------------------------------------------------

/** @typedef {{ note: string, name: string, folder: string, locked?: false } | { file: string, name: string, locked: true }} Linked */

/** The notes this one links to, as labels. One that is locked opens in Obsidian. `show(text)` is told what the note says now. @param {string} note @param {number} mine */
function linksPart(note, mine) {
  const dom = el('div', {});
  let shown = '';
  /** @param {Linked} l */
  const label = (l) => (l.locked ? el('a', { class: colour(topOf(l.file)), href: obsidian(l.file), title: `${w.lockedNote} ${w.openObsidian}`, text: /^[🔒🔐]/u.test(l.name) ? l.name : `🔒 ${l.name}` })
    : el('a', { class: colour(l.folder), href: to.note(l.note), text: l.name }));
  /** @param {string} text */
  const show = async (text) => {
    const key = (text.match(/\[\[[^\]]+/g) ?? []).join();
    if (key === shown) return;
    shown = key;
    /** @type {Linked[]} */
    const found = key ? await ask('/api/notebook/links', { note, text }).catch(() => []) : [];
    if (mine !== turn || shown !== key) return;
    const open = found.filter((l) => l.locked || !closed(l.note));
    dom.replaceChildren(...(open.length ? [el('h2', { text: w.linked }), el('div', { class: 'links' }, open.map(label))] : []));
  };
  return { dom, show };
}

/** The notes that link to this one, each with the words around its link: a few, and the rest when asked. @param {string} note @param {number} mine */
function linksHere(note, mine) {
  const dom = el('section', { hidden: true });
  const show = async () => {
    /** @type {{ note: string, name: string, says: string }[]} */
    const all = (await ask(`/api/notebook/links-here?note=${encodeURIComponent(note)}`).catch(() => [])).filter((n) => !closed(n.note));
    if (!all.length || mine !== turn) return;
    const line = (n) => row(n, { swatch: true, under: n.says });
    const ul = el('ul', { class: 'list' }, all.slice(0, SHOWN).map(line));
    const rest = all.length > SHOWN ? el('button', { type: 'button', class: 'plain', text: w.showAll(all.length), on: { click: () => {
      ul.append(...all.slice(SHOWN).map(line));
      rest?.remove();
      ul.children[SHOWN].querySelector('a')?.focus();
    } } }) : null;
    dom.replaceChildren(el('h2', {}, w.linksHere, el('span', { class: 'soft', text: ` ${all.length}` })), ul, ...(rest ? [rest] : []));
    dom.hidden = false;
  };
  void show();
  return dom;
}

// --- The page ------------------------------------------------------------------------------------------------

/**
 * The box the note is written in (noteeditor.js), as far as the page goes.
 * @typedef {EventTarget & { dom: HTMLElement, value: string, headings: () => { text: string, level: number, at: number }[], goTo: (at: number) => void, writeAt: (at: number) => void, tidy: (options: object | null) => void }} Body
 */

/** The note's headings, to go to one. @param {Body} body */
const contentsOf = (body) => dropDown(w.contents, {}, () => {
  const all = body.headings();
  const top = Math.min(...all.map((h) => h.level));
  return all.map((h) => ({ text: h.text, deep: h.level - top, run: () => body.goTo(h.at) }));
});

/**
 * The properties as they're written, which open from the menu.
 */
function propertiesPart() {
  const yaml = el('textarea', { class: 'properties', 'aria-label': w.properties, spellcheck: 'false', rows: 2 });
  const dom = el('section', { class: 'details', hidden: true }, el('span', { class: 'soft small', text: w.properties }), yaml);
  const turned = () => {
    dom.hidden = !dom.hidden;
    if (dom.hidden) return;
    page.scrollTo(0, 0);
    yaml.focus({ preventScroll: true });
  };
  return { yaml, dom, turned };
}

/**
 * What notebook.js does for the page of a note, besides what it does for a day's and a week's.
 * @typedef {import('./weekpage.js').Shell & {
 *   showFile: (file: { note?: string, book?: string }, folder: string) => void,
 *   openBook: (book: string, page: string | undefined, folder: string, stay?: boolean) => void,
 * }} Shell
 */

/**
 * @param {string} note
 * @param {number} mine
 * @param {{ text: string, place: import('./noteplace.js').Place, days: import('./notedrawn.js').Drawn[] }} read what the service said of it
 * @param {() => Promise<import('./notedrawn.js').Drawn[]>} readDays asks again for what is drawn in place of its code
 * @param {Shell} shell
 */
export function showNotePage(note, mine, { text, place, days }, readDays, shell) {
  const folder = topOf(note);
  const d = divider(folder);
  const title = titleOf(note);
  const sign = signBefore(/^(?:---\r?\n[^]*?\n---\r?\n)?\s*# (.*)/.exec(text)?.[1] ?? '', title);
  const back = shell.wayBack(note);
  const status = el('span', { class: 'status', role: 'status' });
  const says = el('p', { class: 'status bad', role: 'status' });
  const question = el('section', { class: 'ask', hidden: true });
  const properties = propertiesPart();
  const { yaml } = properties;
  const body = /** @type {Body} */ (shell.writing(w.text, note, says, mine));

  // What the page shows by itself isn't said again in the text, until everything is asked for.
  const itsOwnPage = Boolean(place.date || place.week);
  let everything = itsOwnPage;
  let leftOff = false;
  let definition = false;
  let tidied = '';
  const tidy = () => {
    const now = JSON.stringify([everything, leftOff, definition, days]);
    if (tidied === now) return;
    tidied = now;
    body.tidy(everything ? null : { title, leftOff, definition, days, draw: drawn, part: book.linear && !book.readOnly ? NEW_COMMENT : '' });
  };
  const newDays = async () => {
    const now = await readDays();
    if (mine !== turn) return;
    days = now;
    tidy();
  };

  const meaning = place.drawn ? definitionBox((is) => {
    definition = is;
    tidy();
  }, body) : null;
  const saved = async () => live?.sync();
  const pdf = reading(note, mine, saved, shell.openBook);
  const oracle = noteOracle(note, mine, saved, /** @type {any} */ (shell.showFile));
  // A tasks list's own properties are its list's, a day's are its habits, and a template's would be filled in for every note.
  const fields = d && d.kind !== 'tasks' && !place.day ? fieldsPart(note, folder, mine, yaml, body, async () => {
    await newDays();
    if (mine === turn) await helps();
  }) : null;
  const craft = noteCraft(note, mine, { showFile: /** @type {any} */ (shell.showFile), saved, found: (is) => {
    leftOff = is;
    tidy();
    fields?.saidElsewhere(is ? CRAFT_SAYS : []);
  } });
  const person = aboutPerson(note, mine);
  const recipe = d?.kind === 'recipes' ? recipeTop(note) : null;
  const comment = issueComment(note);
  const links = linksPart(note, mine);
  /** Reads again what the parts say, after what they go by changed. */
  const helps = () => Promise.all([pdf.refresh(), oracle.refresh(), craft.refresh(), person.refresh(), fields?.refresh(), recipe?.refresh()]);

  const contents = contentsOf(body);
  const showEverything = () => {
    if (itsOwnPage) return shell.whole('');
    everything = !everything;
    if (meaning) meaning.dom.classList.toggle('told-below', everything);
    tidy();
  };
  const more = shell.more(() => [
    ...pdf.more(), ...oracle.more(), ...(book.readOnly || !fields ? [] : [{ text: w.addField, run: fields.add }]),
    ...(book.readOnly ? [] : [{ text: w.addImage, run: () => shell.askImages(body) }, { text: w.addFile, run: () => shell.askFiles(body) }, { text: w.addTime, run: () => body.dispatchEvent(new Event('stamp', { cancelable: true })) }]),
    ...(live?.parts.yaml === null ? [] : [{ text: w.properties, on: !properties.dom.hidden, run: properties.turned }]),
    { text: w.showEverything, on: everything, run: showEverything },
    { text: w.openObsidian, href: obsidian(note) },
    ...(book.readOnly ? [] : shell.places(note, back)),
  ]);
  tidy();
  const [on, cls] = d ? [`in:${folder}`, colour(folder)] : inInbox(note) ? ['inbox', 'inbox'] : [isTemplate(note) ? 'settings' : 'today', colour('/today')];
  shell.turnTo(on, `note ${cls}`,
    el('div', { class: 'head' }, el('div', { class: 'top' }, back, status, el('div', { class: 'tools' }, contents, more)),
      el('div', { class: 'named' }, el('h1', { text: [sign, title].filter(Boolean).join(' ') }), craft.count)), question, craft.dom, recipe?.dom, person.facts, el('div', { class: 'helps' }, pdf.dom, oracle.dom),
    properties.dom, fields?.dom, fields?.joins, meaning?.dom, body.dom, says, comment.dom, person.dom, daysCameUp(note, mine), links.dom, isTemplate(note) ? null : linksHere(note, mine));

  const headings = () => { contents.hidden = body.headings().length < 2; };
  /** What the parts go by, and the code that is drawn: read again only when they change. */
  let goneBy = '';
  /** @type {string | null} */
  let code = null;
  shell.keep({ note, text, body, yaml, status, ask: question, gone: () => { location.hash = back.hash; },
    changed: (/** @type {string} */ whole, /** @type {{ yaml: string | null, body: string }} */ parts) => {
      if (parts.yaml === null) properties.dom.hidden = true;
      fields?.show(parts.yaml, parts.body);
      recipe?.show(whole);
      meaning?.show(parts.body);
      comment.show(whole);
      headings();
      void links.show(whole);
      const by = `${parts.yaml}\n${LEFT_OFF.exec(parts.body)?.[0] ?? ''}\n${/!\[.*/.exec(parts.body)?.[0] ?? ''}`;
      if (goneBy !== by) void helps();
      goneBy = by;
      const its = (parts.body.match(CODE) ?? []).join();
      if (code !== null && code !== its) void newDays();
      code = its;
    } });
  body.addEventListener('change', () => {
    void links.show(live?.text() ?? '');
    headings();
  });
  yaml.addEventListener('change', () => void live?.sync().then(helps));
  const asked = askedPart(note);
  // Once the page is in its place: a new one begins at the top.
  if (asked) setTimeout(() => {
    const at = mine === turn && body.headings().find((h) => letters(h.text) === letters(asked));
    if (at) body.goTo(at.at);
  });
}

/** A heading's words, whatever its signs. @param {string} s */
const letters = (s) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
