// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// Above a section's notes: what they can be found by, and their order (notefilters.js has what is left).

import { el } from './core.js';
import { ask, book, problem, w } from './notebookapp.js';
import { obsidian } from './notebooklinks.js';
import { fieldSaid } from './notefields.js';
import { asksOf, left } from './notefilters.js';

/** @typedef {import('../../../notebookFilters.ts').Filters} Filters */

/** What a section's notes can be found by; a list is never kept from showing by it.
 * @type {(folder: string) => Promise<Partial<Filters> & Pick<Filters, 'fields' | 'values' | 'chosen'>>} */
export const filtersOf = (folder) => ask(`/api/notebook/filters?folder=${encodeURIComponent(folder)}`).catch(() => ({ fields: [], values: {}, chosen: { by: {}, sort: '' } }));
/** How many of them are in sight; the others wait behind a button. */
const FILTERS = 3;

/**
 * Above a list: its fields to choose by, and the order. `changed()` when another was chosen; `see(notes)` gives the ones
 * left. What is chosen stays for the next time. `find`: a field to look for words with, on the same line.
 * @param {Awaited<ReturnType<typeof filtersOf>>} got
 * @param {HTMLElement | null} find
 */
export function filterBar(folder, got, changed, usual = w.latest, find = null) {
  const { fields, values, chosen, takesBase } = got;
  let { base } = got;
  const now = { by: { ...chosen.by }, sort: chosen.sort };
  const asked = fields.filter((f) => asksOf(f).length);
  const ordered = fields.filter((f) => f.kind === 'stars' || f.kind === 'date');
  const said = (f, v) => (f.kind === 'stars' ? w.starsUp(Number(v)) : f.kind === 'check' ? `${titled(f)}: ${v === 'true' ? w.yes : w.no}` : v);
  const named = (f) => fieldSaid(f.name, w);
  const titled = (f) => named(f).replace(/^./u, (c) => c.toUpperCase());
  const valid = (f) => asksOf(f).includes(now.by[f.name]);
  const choose = () => {
    draw();
    changed();
    ask('/api/notebook/filters', { folder, ...now }).catch(() => {});
  };
  const picks = asked.map((f) => el('select', { 'aria-label': named(f), value: '', on: { change: (e) => {
    if (e.target.value) now.by[f.name] = e.target.value;
    else delete now.by[f.name];
    choose();
  } } }, el('option', { value: '', text: `${titled(f)}: ${w.anyOf}` }), asksOf(f).map((v) => el('option', { value: v, text: said(f, v) }))));
  const sort = el('select', { 'aria-label': w.order, on: { change: () => {
    now.sort = sort.value;
    choose();
  } } }, [['', usual], ['name', w.byName], ...ordered.map((f) => [`by:${f.name}`, w.orderBy(named(f), f.kind)])].map(([v, text]) => el('option', { value: v, text: `${w.order}: ${text}` })));
  const rest = picks.slice(FILTERS);
  const more = el('button', { type: 'button', class: 'plain', text: w.moreFilters, hidden: !rest.length || asked.slice(FILTERS).some(valid), on: { click: () => {
    more.hidden = true;
    for (const p of rest) p.hidden = false;
    rest[0].focus();
  } } });
  const clear = el('button', { type: 'button', class: 'plain', text: w.clearFilters, on: { click: () => {
    now.by = {};
    choose();
    (picks[0] ?? sort).focus();
  } } });
  const count = el('p', { class: 'soft count', role: 'status' });
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const inObs = () => (base ? el('a', { class: 'plain', href: obsidian(base), text: w.openBase }) : el('button', { type: 'button', class: 'plain', text: w.makeBase, title: w.baseText, on: { click: async (e) => {
    e.target.disabled = true;
    try {
      const { base: made } = await ask('/api/notebook/base', { folder });
      base = made;
      const link = inObs();
      e.target.replaceWith(link);
      link.focus();
      count.textContent = w.baseMade(made.split('/').at(-1));
    } catch (err) {
      wrong.textContent = problem(err);
      e.target.disabled = false;
    }
  } } }));
  const own = takesBase && (base || !book.readOnly) ? inObs() : null;
  const draw = () => {
    for (const [i, f] of asked.entries()) {
      picks[i].value = valid(f) ? now.by[f.name] : '';
      picks[i].classList.toggle('on', valid(f));
    }
    sort.value = now.sort;
    if (sort.selectedIndex < 0) sort.value = '';
    clear.hidden = !asked.some(valid);
  };
  for (const p of rest) p.hidden = !more.hidden;
  draw();
  return {
    dom: find ? el('div', { class: 'filters' }, el('div', { class: 'one-line' }, find, picks, sort), clear, count, wrong)
      : fields.length ? el('div', { class: 'filters' }, picks, more, clear, sort, own, count, wrong) : null,
    on: () => asked.some(valid),
    see: (notes) => left(notes, { fields, values }, now),
    count: (n, looking = asked.some(valid)) => { count.textContent = looking ? w.notesLeft(n) : ''; },
  };
}

/** The groups with only the notes left, which are each one's `its`; the bar says how many. */
export const chaptersLeft = (list, bar, its = 'notes') => {
  const some = list.map((g) => ({ ...g, [its]: bar.see(g[its]) })).filter((g) => g[its].length);
  bar.count(some.reduce((n, g) => n + g[its].length, 0));
  return some;
};
