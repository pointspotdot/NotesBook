// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The page with what is drawn, the wheel of the year, the practices and what is being studied (notebookSpirit.ts), a tab each.

import { el } from './core.js';
import { ask, book, problem, setLive, turn, w } from './notebookapp.js';
import { dayOf, daysTo, localDay, locale, shortDay, when } from './notebookdates.js';
import { colour, to } from './notebooklinks.js';
import { asking, firstOnes, keepsTyped, lastTab, row, tabLine } from './notebookparts.js';
import { deckPart } from './deckparts.js';

/**
 * @typedef {import('../../../notebookSpirit.ts').SpiritPage} SpiritPage
 * @typedef {import('../../../notebookSpirit.ts').Sabbat} Sabbat
 * @typedef {import('../../../today.ts').TodayView} Today
 * @typedef {Record<string, import('../../../notebookDay.ts').Choice[]>} Choices
 */

const input = (name, attrs = {}) => el('input', { type: 'text', maxlength: 200, 'aria-label': name, placeholder: name, autocomplete: 'off', ...attrs });
const made = async (what, sent) => { location.hash = to.note((await ask(`/api/notebook/${what}`, sent)).note) ?? ''; };

/** A note told in a few lines: what it's called and `says`, what it's `about` and its `last` time; `next` for the one to come. */
const told = (n, says, about, last = '', next = false) => el('li', { class: next ? 'next' : null },
  el('div', { class: 'each-top' }, el('a', { class: 'title', href: to.note(n.note), text: n.name }), el(next ? 'strong' : 'span', { class: next ? 'small' : 'soft small', text: says })),
  about ? el('p', { text: about }) : null, last ? el('span', { class: 'soft small', text: last }) : null);

/**
 * A new practice, on a day and with its moon.
 * @param {SpiritPage['moon']} its
 */
function practiceMaker(folder, its) {
  const title = input(w.practiceName, { maxlength: 80 });
  const date = el('input', { type: 'date', 'aria-label': w.itsDay, title: w.itsDay, value: dayOf(new Date()), required: true });
  const kind = input(w.practiceKind, { maxlength: 60 });
  const moon = el('select', { 'aria-label': w.moonPhase, title: w.moonPhase }, its.names.map((n) => el('option', { value: n, text: `🌙 ${n}` })));
  const what = input(w.practiceAbout, { maxlength: 1000, class: 'what-it-is' });
  moon.selectedIndex = its.today;
  date.addEventListener('change', async () => {
    const on = date.value;
    const said = on && await ask(`/api/notebook/moon?date=${on}`).catch(() => null);
    if (said && date.value === on) moon.selectedIndex = said.phase;
  });
  return asking(w.addPractice, () => made('add-practice', { divider: folder, title: title.value, date: date.value, type: kind.value, moon: moon.value, about: what.value }), title, date, kind, moon, what);
}

/** How many days a sabbat is from today, before or after.
 * @param {Sabbat} s */
const nearness = (s) => (s.next ? Math.min(daysTo(s.next), 365 - daysTo(s.next)) : 999);

/**
 * What was done on a sabbat, written in its note.
 * @param {Sabbat[]} wheel
 */
function celebrationMaker(wheel, again) {
  // The one most likely being written about: the one that has just been, or is about to be.
  const near = wheel.length ? wheel.reduce((a, b) => (nearness(b) < nearness(a) ? b : a)) : null;
  const which = el('select', { 'aria-label': w.whichSabbat }, wheel.map((s) => el('option', { value: s.note, text: s.name, selected: s === near })));
  const year = input(w.itsYear, { inputmode: 'numeric', maxlength: 4, value: String(near?.year ?? ''), class: 'its-year' });
  which.addEventListener('change', () => { year.value = String(wheel.find((s) => s.note === which.value)?.year ?? ''); });
  const did = input(w.whatDid);
  const how = el('textarea', { rows: 2, 'aria-label': w.howItWent, placeholder: w.howItWent, maxlength: 5000 });
  return asking(w.addCelebration, async () => {
    await ask('/api/notebook/celebration', { note: which.value, year: year.value, did: did.value, how: how.value });
    await again();
  }, which, year, did, how);
}

/**
 * The button that writes in the notes what is celebrated, for those that don't say it.
 * @param {Sabbat[]} offered
 */
function keepAbout(offered, again) {
  if (!offered.length || book.readOnly) return null;
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const button = el('button', { type: 'button', class: 'button small', text: w.keepAbout(offered.length), on: { click: async () => {
    button.disabled = true;
    wrong.textContent = '';
    try {
      for (const s of offered) await ask('/api/notebook/explain', { note: s.note });
      await again();
    } catch (e) {
      wrong.textContent = problem(e);
      button.disabled = false;
    }
  } } });
  return el('div', { class: 'keep-about' }, button, el('p', { class: 'soft small', text: w.keepAboutWhy }), wrong);
}

/** The day of a sabbat; as written when none could be read in it.
 * @param {Sabbat} s */
const itsDay = (s) => (s.next ? `${s.around ? `${w.around} ` : ''}${localDay(s.next).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })}` : s.when);

/**
 * The wheel of the year, from the next sabbat on: which day it is, how far away the next one is, and what is celebrated.
 * @param {Sabbat[]} wheel
 */
function wheelPart(wheel, again) {
  const adding = celebrationMaker(wheel, again);
  return el('section', {}, el('ol', { class: 'each-one' }, wheel.map((s, i) => (i === 0 && s.next
    ? told(s, `${w.nextUp} · ${itsDay(s)} · ${w.toGo(daysTo(s.next))}`, s.about, s.last, true) : told(s, itsDay(s), s.about, s.last)))),
  wheel.length ? [adding.button, adding.form, adding.wrong] : null, keepAbout(wheel.filter((s) => s.offered), again));
}

/**
 * @param {NonNullable<SpiritPage['practices']>} practices
 * @param {SpiritPage['moon']} moon
 */
function practicesPart(folder, practices, moon) {
  const adding = practiceMaker(folder, moon);
  /** @param {NonNullable<SpiritPage['practices']>[number]} n */
  const one = (n) => told({ ...n, name: n.name.replace(/^\d{4}-\d{2}-\d{2}\s*/, '') || n.name },
    [n.date ? shortDay(localDay(n.date)) : when(n.changed), n.type, n.moon && `🌙 ${n.moon}`].filter(Boolean).join(' · '), n.about);
  return el('section', {}, practices.length ? firstOnes(el('ul', { class: 'each-one' }), practices, one) : null, adding.button, adding.form, adding.wrong);
}

/**
 * What is being studied, in a line that can be changed, and its notes.
 * @param {SpiritPage} p
 * @param {ReturnType<typeof keepsTyped>} typed
 * @param {HTMLElement} says how the last change went
 */
function studyPart(folder, p, typed, says) {
  const { study, studying } = p;
  const name = input(w.noteName, { maxlength: 80 });
  const adding = study && asking(w.addStudy, () => made('add-study', { divider: folder, title: name.value }), name);
  return el('section', {},
    studying && (studying.text || !book.readOnly) ? el('label', { class: 'studying' }, el('span', { class: 'soft', text: w.studying }),
      typed.field(w.studying, studying.text, (value, was) => ask('/api/notebook/studying', { note: studying.note, value, was }))) : null, says,
    study?.length ? firstOnes(el('ul', { class: 'list' }), study, (n) => row(n)) : null, adding ? [adding.button, adding.form, adding.wrong] : null);
}

/**
 * The parts one at a time, by their tabs. All of them are on the page: what is being typed in one stays while another is
 * looked at. `parts`: each one's key, name and element.
 * @param {[string, string, HTMLElement][]} parts
 */
function inTabs(folder, parts) {
  const body = el('div', { id: 'parts', role: 'tabpanel' }, parts.map(([, , dom]) => dom));
  const go = (key) => {
    lastTab.set(folder, key);
    for (const [k, , dom] of parts) dom.hidden = k !== key;
    tabs.show(key);
  };
  const tabs = tabLine(w.whichPart, body, parts, go);
  if (parts.length) go(parts.some(([k]) => k === lastTab.get(folder)) ? lastTab.get(folder) : parts[0][0]);
  return [tabs.dom, body];
}

/**
 * `shell`: what notebook.js does for a page: puts it in place, its top with the new note, and opens it again.
 * @param {{ turnTo: Function, folderTop: Function, again: () => Promise<unknown> }} shell
 */
export async function showSpirit(folder, mine, shell) {
  /** @returns {Promise<[SpiritPage, Today | null, Choices]>} */
  const read = () => Promise.all([ask(`/api/notebook/spirit?folder=${encodeURIComponent(folder)}`), ask('/api/today').catch(() => null), ask('/api/notebook/choices').catch(() => ({}))]);
  const first = await read();
  if (mine !== turn) return;
  const [p] = first;
  const says = el('p', { class: 'status', role: 'status' });
  const typed = keepsTyped(says);
  const again = async () => {
    if (await typed.settle()) await shell.again();
  };

  const drawnFrom = p.decks.map(() => el('section', {}));
  /** @param {[SpiritPage, Today | null, Choices]} now */
  const drawDecks = ([{ decks }, today, choices]) => decks.forEach((d, i) => drawnFrom[i]?.replaceChildren(...deckPart(d, decks, today, choices, async () => {
    const next = await read();
    if (mine === turn) drawDecks(next);
  })));
  drawDecks(first);

  /** @type {[string, string, HTMLElement][]} */
  const parts = p.decks.map((d, i) => [d.folder, d.kind === 'runes' ? w.runes : d.name, drawnFrom[i]]);
  if (p.wheel) parts.push(['wheel', w.celebrations, wheelPart(p.wheel, again)]);
  if (p.practices) parts.push(['practices', w.practices, practicesPart(folder, p.practices, p.moon)]);
  if (p.study || p.studying) parts.push(['study', w.study, studyPart(folder, p, typed, says)]);
  shell.turnTo(`in:${folder}`, colour(folder), shell.folderTop(folder),
    p.notes.length ? el('p', { class: 'about' }, p.notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
    ...inTabs(folder, parts),
    p.others.length ? el('section', {}, el('h2', { text: w.otherNotes }), el('ul', { class: 'list' }, p.others.map((n) => row(n)))) : null);
  setLive(typed.live);
}
