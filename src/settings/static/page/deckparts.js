// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// What is drawn on a day, runes, tarot or oracle cards (notebookDecks.ts): a folder of them, and the days one came up.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { localDay, shortDay } from './notebookdates.js';
import { topOf, to } from './notebooklinks.js';
import { asking, picture, workedDays } from './notebookparts.js';
import { habitField } from './habitparts.js';
import { definitionIn } from './noteeditor.js';

/**
 * @typedef {import('../../../notebookSpirit.ts').Deck} Deck
 * @typedef {import('../../../notebookSpirit.ts').Drawn} Drawn
 * @typedef {import('../../../notebookDay.ts').Choice} Choice
 * @typedef {import('../../../today.ts').TodayView} Today
 */

/** How many of the last days are said. */
const LATELY = 7;
/** With all of them there already, there is nothing to add. */
const WHOLE = { runes: 24, tarot: 78 };

/**
 * The field of the day's, as on Today: in the first of the decks kept in the same habit.
 * @param {Deck} d
 * @param {Deck[]} all
 * @param {Today | null} today
 */
const daysHabit = (d, all, today) => (d.habit && all.find((x) => x.habit === d.habit)?.folder === d.folder ? today?.habits.find((x) => x.property === d.habit && x.input === 'text') : undefined);

/**
 * What its field offers: the names of these folders, linked as Today does for those it knows.
 * @param {Deck} d
 * @param {Deck[]} all
 * @param {Choice[]} choices
 * @returns {Choice[]}
 */
function offered(d, all, choices) {
  const sharing = all.filter((x) => x.habit === d.habit);
  const linked = new Map(choices.map((k) => [k.note, k]));
  if (sharing.length === 1 && linked.size && d.all.every((x) => linked.has(x.note))) return choices;
  return sharing.flatMap((s) => s.all.map((x) => linked.get(x.note) ?? { name: x.name, note: x.note, mark: x.sign || undefined, cover: x.cover, link: `[[${x.name}]]` }));
}

/** A sign, or its picture, or a tarot card's number, or its first letter; an emoji whole.
 * @param {Drawn} x */
const face = (x) => picture(x.sign ? null : x.cover, 'card-face', () => el('span', { class: 'rune-sign', text: x.sign || (x.number ?? Array.from(x.name.replace(/^\d+\W+/, '') || x.name)[0]) }));

/** @param {Drawn} x */
const drawn = (x) => el('li', {}, el('a', { href: to.note(x.note), 'aria-label': x.days ? `${x.name}, ${w.cameUp(x.days)}` : x.name, title: x.days ? w.cameUp(x.days) : null },
  face(x), el('span', { class: 'rune-name', text: x.name }), x.days ? el('span', { class: 'rune-days', text: `×${x.days}` }) : null));

/**
 * The last days, each with the one drawn.
 * @param {Deck} d
 * @param {string | null} but a day that is said elsewhere
 */
function latelyDrawn(d, but) {
  const its = new Map(d.all.map((x) => [x.note, x]));
  const lately = d.drawn.filter((x) => x.date !== but).slice(0, LATELY);
  return lately.length ? el('p', { class: 'runes-lately' }, el('span', { class: 'soft small', text: w.runesLately }), lately.map((x) => {
    const one = its.get(x.note);
    const day = shortDay(localDay(x.date));
    return el('a', { href: to.note(x.day), 'aria-label': `${day}: ${one?.name}` }, el('span', { class: 'soft small', text: day }), ` ${[one?.sign, one?.name].filter(Boolean).join(' ')}`);
  })) : null;
}

/**
 * The button that makes the cards a tarot doesn't have yet, each with its explanation.
 * @param {Deck} d
 * @param {() => Promise<void>} changed
 */
function fillTarot(d, changed) {
  const left = WHOLE.tarot - new Set(d.all.filter((x) => x.suit).map((x) => x.name)).size;
  if (d.kind !== 'tarot' || left <= 0 || book.readOnly) return null;
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const button = el('button', { type: 'button', class: 'button small', text: w.fillTarot(left), on: { click: async () => {
    button.disabled = true;
    wrong.textContent = '';
    try {
      await ask('/api/notebook/fill-tarot', { divider: topOf(d.folder), deck: d.folder });
      await changed();
    } catch (e) {
      wrong.textContent = problem(e);
    }
    button.disabled = false;
  } } });
  return el('div', { class: 'keep-about' }, button, el('p', { class: 'soft small', text: w.fillTarotWhy }), wrong);
}

/**
 * A folder things are drawn from: the day's, as on Today, and on how many days each one came up.
 * @param {Deck} d
 * @param {Deck[]} all the page's decks; those kept in the same habit share its field
 * @param {Today | null} today
 * @param {Record<string, Choice[]>} choices
 * @param {() => Promise<void>} changed
 */
export function deckPart(d, all, today, choices, changed) {
  const h = daysHabit(d, all, today);
  const known = h ? offered(d, all, choices[d.habit ?? ''] ?? []) : [];
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const card = !h || (book.readOnly && !h.typed) ? null : habitField(h, async (_, sent) => {
    try {
      await ask('/api/notebook/habit', { date: today?.date, ...sent, value: known.find((k) => k.name.toLowerCase() === sent.value.trim().toLowerCase())?.link ?? sent.value });
      wrong.textContent = '';
      await changed();
    } catch (e) {
      wrong.textContent = problem(e);
    }
  }, { [d.habit ?? '']: known });
  const groups = Map.groupBy(d.all, (x) => (x.suit ? w.suits[x.suit] : x.group && d.kind === 'runes' ? w.aett(x.group) : x.group));
  const name = el('input', { type: 'text', maxlength: 80, 'aria-label': w.noteName, placeholder: w.noteName, autocomplete: 'off' });
  const adding = d.all.length >= (WHOLE[d.kind] ?? Infinity) ? null : asking(w.addDrawn[d.kind], async () => {
    location.hash = to.note((await ask('/api/notebook/add-drawn', { divider: topOf(d.folder), deck: d.folder, title: name.value })).note) ?? '';
  }, name);
  return [
    card, wrong,
    d.habit || book.readOnly ? null : el('p', { class: 'soft small' }, `${w.keepDrawn(d.name)} `, el('a', { href: '#/habits', text: w.toHabits })),
    latelyDrawn(d, h && today ? today.date : null),
    ...[...groups].flatMap(([group, those]) => [group ? el('h3', { class: 'aett soft small', text: group }) : null, el('ul', { class: 'rune-grid' }, those.map(drawn))]),
    d.all.some((x) => x.days) ? el('p', { class: 'soft small', text: w.runeCount }) : null,
    d.all.length ? null : el('p', { class: 'soft', text: w.noneToDraw[d.kind] }),
    ...(adding ? [adding.button, adding.form, adding.wrong] : []),
    fillTarot(d, changed),
  ].filter((x) => x !== null);
}

/** Some words with their bold and their italics; a link in them is only its words. @param {string} text */
const worded = (text) => text.replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]|\[([^\]]*)\]\([^)]*\)/g, (_, a, b) => a ?? b).split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/)
  .map((s) => (/^\*\*[^*]+\*\*$/.test(s) ? el('strong', { text: s.slice(2, -2) }) : /^\*[^*]+\*$/.test(s) ? el('em', { text: s.slice(1, -1) }) : s));

/**
 * What the note of a rune or a card says it is, in a box: it's to be read, and changes only after asking to.
 * `boxed(is)` is told when the text starts or stops being in the box.
 * @param {(is: boolean) => void} boxed
 * @param {{ value: string, writeAt: (at: number) => void }} body where the note is written
 */
export function definitionBox(boxed, body) {
  const says = el('div', { class: 'says' });
  let text = '';
  let writing = false;
  const change = el('button', { type: 'button', class: 'plain small', on: { click: () => {
    writing = !writing;
    text = body.value;
    draw();
    if (writing) body.writeAt(definitionIn(text)?.at ?? 0);
  } } });
  const dom = el('section', { class: 'definition', hidden: true, 'aria-label': w.definition }, says, book.readOnly ? null : change);
  const draw = () => {
    const its = definitionIn(text);
    dom.hidden = !its && !writing;
    dom.classList.toggle('open', writing);
    change.textContent = writing ? w.definitionDone : w.changeIt;
    says.replaceChildren(...(writing ? [el('p', { class: 'soft small', text: w.definitionOpen })]
      : its ? [its.title ? el('p', { class: 'soft small', text: its.title }) : null, ...its.says.map((p) => el('p', {}, ...worded(p)))].filter((x) => x !== null) : []));
    boxed(Boolean(its) && !writing);
  };
  return { dom, /** @param {string} now the note's text, without its properties */ show: (now) => {
    text = now;
    draw();
  } };
}

/** In the note of one that is drawn: the days it was. */
export function daysCameUp(note, mine) {
  const dom = el('div', {});
  const show = async () => {
    /** @type {{ date: string, note: string }[] | null} */
    const days = await ask(`/api/notebook/drawn?note=${encodeURIComponent(note)}`).catch(() => null);
    if (!days || mine !== turn) return;
    dom.replaceChildren(el('h2', {}, w.daysDrawn, days.length ? el('span', { class: 'soft', text: ` ${days.length}` }) : null), days.length ? workedDays(days) : el('p', { class: 'soft', text: w.notDrawn }));
  };
  void show();
  return dom;
}
