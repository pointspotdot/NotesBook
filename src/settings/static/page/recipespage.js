// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The recipes' page (notebookRecipes.ts, readRecipes): their cards by status, and a new one from a link or by its name.

import { el } from './core.js';
import { chaptersLeft, filterBar, filtersOf } from './filterbar.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { colour, divider, nameOf, to, topOf } from './notebooklinks.js';
import { ON_SHELF, firstOnes, picture } from './notebookparts.js';

/**
 * @typedef {import('../../../notebookRecipes.ts').RecipeItem} RecipeItem
 * @typedef {import('../../../notebookRecipes.ts').RecipeGroup} RecipeGroup
 */

/** @param {RecipeItem} r */
function recipeCard(r) {
  const under = [r.dish, r.time].filter(Boolean).join(' · ');
  return el('li', {}, el('a', { href: to.note(r.note) },
    el('span', { class: 'photo' }, picture(r.cover, '', () => el('span', { class: 'thumb', 'aria-hidden': 'true', text: divider(topOf(r.note))?.icon || '🍲' }))),
    el('span', { class: 'title', text: r.name }),
    under ? el('span', { class: 'soft small by', text: under }) : null,
    r.rating ? el('span', { class: 'soft by', text: '★'.repeat(r.rating), role: 'img', 'aria-label': w.stars(r.rating) }) : null));
}

/** The button of a new recipe, its form, and what is said of it: a link takes a while to be read. */
function recipeMaker(folder, mine) {
  const says = el('p', { class: 'status', role: 'status' });
  const said = el('input', { type: 'text', 'aria-label': w.recipeSaid, placeholder: w.recipeSaid, maxlength: 2000 });
  const go = el('button', { class: 'button main', text: w.create });
  const make = async () => {
    says.className = 'status';
    says.textContent = /[./]/.test(said.value) ? w.readingRecipe : '';
    try {
      const made = await ask('/api/notebook/add-recipe', { folder, said: said.value });
      if (mine !== turn) return;
      if (made.read !== false && !made.there) return void (location.hash = to.note(made.note) ?? '');
      // One that was there, or that the site didn't tell: it says so here, with the way to its note.
      const name = made.note.split('/').at(-1).replace(/\.md$/i, '');
      says.replaceChildren(made.there ? w.recipeThere : w.recipeNotRead, ' ', el('a', { href: to.note(made.note), text: name }));
      said.value = '';
    } catch (err) {
      says.className = 'status bad';
      says.textContent = problem(err);
    }
    go.disabled = said.disabled = false;
    said.focus();
  };
  const form = el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (go.disabled) return;
    if (!said.value.trim()) return said.focus();
    go.disabled = said.disabled = true;
    await make();
  } } }, said, go);
  const start = el('button', { type: 'button', class: 'button main', text: w.newRecipe, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    start.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) said.focus();
  } } });
  return { start, form, says };
}

/**
 * The recipes of a status. One that is alone and has no name goes without a heading.
 * @param {RecipeGroup} g
 */
const group = (g, alone) => el('section', {},
  g.name || !alone ? el('h2', { class: 'its-status' }, g.name || w.noStatus, el('span', { class: 'soft', text: ` ${g.items.length}` })) : null,
  firstOnes(el('ul', { class: 'cards made recipes' }), g.items, recipeCard, ON_SHELF));

/**
 * `shell`: what notebook.js does for a page: puts it in place.
 * @param {{ turnTo: Function }} shell
 */
export async function showRecipes(folder, mine, shell) {
  /** @type {[{ groups: RecipeGroup[] }, Awaited<ReturnType<typeof filtersOf>>]} */
  const [{ groups }, got] = await Promise.all([ask(`/api/notebook/recipes?folder=${encodeURIComponent(folder)}`), filtersOf(folder)]);
  if (mine !== turn) return;
  const body = el('div', { class: 'cards-here' });
  const draw = () => {
    const some = chaptersLeft(groups, bar, 'items');
    body.replaceChildren(...some.map((g) => group(g, some.length === 1)));
  };
  const bar = filterBar(folder, got, draw);
  draw();
  const maker = book.readOnly ? null : recipeMaker(folder, mine);
  shell.turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), maker?.start), maker && [maker.form, maker.says],
    bar.dom, groups.length ? body : el('p', { class: 'soft', text: w.emptyRecipes }));
}
