// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A recipe to cook from: large letters, for as many as are eating, and what is missing for the shopping. The note stays
// as it is. Only that it was cooked is kept, in the day's note, when that's said.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { colour, divider, to, topOf } from './notebooklinks.js';
import { recipeFacts, recipeIn, scaled, servesOf } from './recipes.js';

/**
 * @typedef {import('./recipes.js').Line} Line
 * @typedef {Awaited<ReturnType<typeof import('../../../notebookRecipes.ts').shoppingLists>>} Shops
 */

/** Keeps the screen on while a recipe is being cooked.
 * @type {WakeLockSentinel | null} */
let awake = null;

/** The page was left: the screen can go off again. */
export function letSleep() {
  void awake?.release().catch(() => {});
  awake = null;
}

/**
 * The ingredients, each with a box to tick: as in the note, to begin with. `scale(times)` says them for that many times
 * as much; `missing()` gives the ones not ticked, as they are said.
 * @param {Line[]} ingredients
 */
function ingredientList(ingredients, ticked) {
  const comma = book.language === 'pt';
  let times = 1;
  const lines = ingredients.map((i) => {
    if (!i.text) return { text: '', dom: el('li', {}, el('h3', { text: i.head })) };
    const said = el('span');
    const box = el('input', { type: 'checkbox', checked: Boolean(i.done), on: { change: () => ticked() } });
    return { text: i.text, said, box, dom: el('li', {}, el('label', {}, box, said)) };
  });
  const scale = (by) => {
    times = by;
    for (const l of lines) if (l.said) l.said.textContent = scaled(l.text, times, comma);
  };
  scale(1);
  return { dom: el('ul', {}, lines.map((l) => l.dom)), scale, missing: () => lines.flatMap((l) => (l.box && !l.box.checked ? [scaled(l.text, times, comma)] : [])) };
}

/**
 * For how many or, when the note doesn't say how many it serves, how many times as much.
 * @param {number | null} usual
 * @param {(times: number) => void} chosen
 */
function servings(usual, chosen) {
  if (!usual) {
    const much = el('select', { 'aria-label': w.howMuch, on: { change: () => chosen(Number(much.value)) } },
      [['0.5', '½ ×'], ['1', '1 ×'], ['2', '2 ×'], ['3', '3 ×'], ['4', '4 ×']].map(([value, text]) => el('option', { value, text })));
    much.value = '1';
    return el('div', { class: 'count' }, el('span', { class: 'soft', text: w.howMuch }), much);
  }
  const said = () => {
    const n = Number(many.value);
    if (n > 0 && n <= 500) chosen(n / usual);
  };
  const many = el('input', { type: 'number', class: 'number', min: 1, max: 500, value: usual, 'aria-label': w.servesHow, on: { input: said } });
  const button = (by, text, label) => el('button', { type: 'button', class: 'button', text, 'aria-label': label, on: { click: () => {
    many.value = String(Math.min(500, Math.max(1, (Math.round(Number(many.value)) || usual) + by)));
    said();
  } } });
  return el('div', { class: 'count' }, el('span', { class: 'soft', text: w.servesHow }), button(-1, '−', w.fewer), many, button(1, '+', w.moreOf));
}

/**
 * The button that adds what is missing to a list of tasks. `count()` when it may be another number.
 * @param {Shops} shops
 * @param {() => string[]} missing
 */
function shopping(shops, missing) {
  const says = el('p', { class: 'status', role: 'status' });
  const count = () => {
    const n = missing().length;
    send.textContent = w.sendMissing(n);
    send.disabled = !n;
  };
  const send = el('button', { type: 'button', class: 'button', on: { click: async () => {
    send.disabled = true;
    says.className = 'status';
    const list = shops.lists.find((l) => l.key === pick.value);
    try {
      const { added, there } = await ask('/api/notebook/shop', { list: pick.value, items: missing() });
      says.textContent = w.shopped(added, there, list?.name);
    } catch (e) {
      says.className = 'status bad';
      says.textContent = problem(e);
    }
    count();
  } } });
  const pick = el('select', { 'aria-label': w.whichShopping, hidden: shops.lists.length < 2 }, shops.lists.map((l) => el('option', { value: l.key, text: l.name })));
  pick.value = shops.last;
  const dom = book.readOnly ? null : shops.lists.length ? el('div', { class: 'inline shopping' }, send, pick) : el('p', { class: 'soft small', text: w.noShopping });
  return { dom: [dom, says], count };
}

/**
 * The ingredients' side: for how many, what there is already, and the shopping.
 * @param {Line[]} ingredients
 * @param {number | null} usual
 * @param {Shops} shops
 */
function ingredientsPart(ingredients, usual, shops) {
  const list = ingredientList(ingredients, () => shop.count());
  const shop = shopping(shops, list.missing);
  const changed = el('p', { class: 'soft small', text: w.amountsOnly, hidden: true });
  const serves = servings(usual, (times) => {
    list.scale(times);
    changed.hidden = times === 1;
  });
  shop.count();
  return el('section', { class: 'its-ingredients' }, el('h2', { text: w.ingredients }), serves, changed, el('p', { class: 'soft', text: w.tickHave }), list.dom, shop.dom);
}

/**
 * The steps, each one crossed out with a click; a heading begins the count again.
 * @param {Line[]} steps
 */
function stepsPart(steps) {
  let n = 0;
  return el('section', { class: 'its-steps' }, el('h2', { text: w.steps }), el('ol', {}, steps.map((s) => {
    if (s.head) {
      n = 0;
      return el('li', {}, el('h3', { text: s.head }));
    }
    const line = el('button', { type: 'button', class: 'step', 'aria-pressed': 'false', on: { click: () => line.setAttribute('aria-pressed', String(line.getAttribute('aria-pressed') !== 'true')) } },
      el('span', { class: 'n', text: String(++n) }), el('span', { text: s.text }));
    return el('li', {}, line);
  })));
}

/** Says that it was cooked, in today's note. @param {string} note @param {string} name */
function cookedPart(note, name) {
  const says = el('p', { class: 'status', role: 'status' });
  const button = el('button', { type: 'button', class: 'button', text: w.cookedThis, on: { click: async () => {
    button.disabled = true;
    says.className = 'status';
    try {
      await ask('/api/notebook/media', { kind: 'recipe', title: name, note });
      says.replaceChildren(w.cookedToday, ' ', el('a', { href: '#/today', text: w.openToday }));
    } catch (e) {
      says.className = 'status bad';
      says.textContent = problem(e);
      button.disabled = false;
    }
  } } });
  return el('div', { class: 'inline cooked' }, button, says);
}

/**
 * `shell`: what notebook.js does for a page: puts it in place.
 * @param {{ turnTo: Function }} shell
 */
export async function showCook(note, mine, shell) {
  const [{ text }, shops] = await Promise.all([ask(`/api/notebook/note?note=${encodeURIComponent(note)}`), ask('/api/notebook/shopping').catch(() => ({ lists: [], last: '' }))]);
  if (text === null) throw new Error(w.notThere);
  if (mine !== turn) return;
  const { time, serves } = recipeFacts(text);
  const { ingredients, steps } = recipeIn(text);
  const d = divider(topOf(note));
  const name = note.split('/').at(-1).replace(/\.md$/i, '');
  shell.turnTo(d ? `in:${d.folder}` : '', `cook ${d ? colour(d.folder) : colour('/today')}`,
    el('div', { class: 'top' }, el('a', { class: 'plain', href: to.note(note), text: `← ${w.toRecipe}` })),
    el('h1', { text: name }),
    time ? el('p', { class: 'soft', text: `${w.takes} ${time}` }) : null,
    el('div', { class: 'cooking' }, ingredients.length ? ingredientsPart(ingredients, servesOf(serves), shops) : null, steps.length ? stepsPart(steps) : null),
    ingredients.length || steps.length ? null : el('p', { class: 'soft', text: w.nothingToCook }),
    book.readOnly ? null : cookedPart(note, name));
  const lock = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
  // Another page was opened meanwhile: this one keeps nothing.
  if (mine !== turn) return void lock?.release().catch(() => {});
  awake = lock;
}
