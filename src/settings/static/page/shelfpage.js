// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The page of a shelf (notebookPlays.ts, shelfPage): what was read, watched, played or listened to lately and, in a tab
// for each kind, all of its titles by how they stand.

import { el } from './core.js';
import { filterBar, filtersOf } from './filterbar.js';
import { ask, turn, w } from './notebookapp.js';
import { daysTo, localDay, locale } from './notebookdates.js';
import { colour } from './notebooklinks.js';
import { ON_SHELF, chapter, firstOnes, folding, lastTab, plainly, tabLine } from './notebookparts.js';
import { ICONS, onShelf } from './titleparts.js';

/**
 * @typedef {Awaited<ReturnType<typeof import('../../../notebook.ts').shelves>>} Shelves
 * @typedef {Shelves['shelves'][number]['items'][number] & { shelf: Shelves['shelves'][number]['shelf'] }} Title
 */

/** The day a title was last used, in the last week.
 * @param {Title} i */
function usedOn(i) {
  if (!i.used) return '';
  const ago = -daysTo(i.used);
  const done = i.shelf === 'done' && i.day === i.used;
  // A long day's name doesn't fit beside "Finished" under a cover.
  const day = ago === 0 ? w.today : ago === 1 ? w.yesterday : localDay(i.used).toLocaleDateString(locale(), { weekday: done ? 'short' : 'long' });
  return done ? w.finishedThen(day) : day.replace(/^./u, (c) => c.toUpperCase());
}

/** @type {(some: Title[], says?: (i: Title) => string) => HTMLElement[]} */
const covers = (some, says) => firstOnes(el('ul', { class: 'shelf' }), some, (i) => onShelf(i, i.shelf, says), ON_SHELF);
const many = (some) => el('span', { class: 'soft', text: ` ${some.length}` });
/** @type {(name: string, some: Title[], says?: (i: Title) => string) => HTMLElement[]} */
const part = (name, some, says) => (some.length ? [el('section', {}, el('h2', {}, name, many(some)), covers(some, says))] : []);
const named = (kind) => `${ICONS[kind]} ${w.media[kind]}`;

/** What was used in the last days, the latest first. */
const lately = (all, left) => {
  const some = left(all.filter((i) => i.used).sort((a, b) => b.used.localeCompare(a.used) || a.name.localeCompare(b.name)));
  return some.length ? part(w.lastDays, some, usedOn) : [el('p', { class: 'soft', text: w.noneRecent })];
};

/** A kind's titles, by how they stand: only what there is. What is looked for shows, also in a folded part. */
const ofKind = (kind, all, left, standing, looking) => standing.flatMap((shelf) => {
  const some = left(all.filter((i) => i.kind === kind && i.shelf === shelf));
  if (looking || !some.length) return part(w.shelves[shelf], some);
  return [folding(`shelf:${kind}:${shelf}`, [w.shelves[shelf], many(some)], 0, covers(some)).box];
});

/**
 * `shell`: what notebook.js does for a page: puts it in place, and gives it its top.
 * @param {{ turnTo: Function, folderTop: Function }} shell
 */
export async function showShelf(folder, mine, shell) {
  /** @type {[Shelves, Awaited<ReturnType<typeof filtersOf>>]} */
  const [s, got] = await Promise.all([ask(`/api/notebook/shelf?folder=${encodeURIComponent(folder)}`), filtersOf(folder)]);
  if (mine !== turn) return;
  const all = s.shelves.flatMap(({ shelf, items }) => items.map((i) => ({ ...i, shelf })));
  const kinds = Object.keys(ICONS).filter((k) => all.some((i) => i.kind === k));
  if (!kinds.includes(lastTab.get(folder))) lastTab.delete(folder);
  const body = el('div', { id: 'titles', role: 'tabpanel', class: all.length ? 'cards-here' : null });
  const find = el('input', { type: 'search', maxlength: 100, autocomplete: 'off', on: { input: () => draw() } });
  const draw = () => {
    const only = lastTab.get(folder);
    const words = plainly(find.value).split(/\s+/).filter(Boolean);
    const looking = words.length > 0 || bar.on();
    let count = 0;
    /** Of these, the ones looked for. */
    const left = (some) => {
      const its = bar.see(some.filter((i) => words.every((x) => plainly(`${i.name} ${i.creator ?? ''}`).includes(x))));
      count += its.length;
      return its;
    };
    body.replaceChildren(...(only ? ofKind(only, all, left, s.shelves.map((x) => x.shelf), looking)
      : looking ? kinds.flatMap((k) => part(named(k), left(all.filter((i) => i.kind === k))))
        : lately(all, left)));
    bar.count(count, looking);
    find.placeholder = only ? w.findIn(w.media[only]) : w.findTitles;
    find.setAttribute('aria-label', find.placeholder);
    tabs.show(only ?? '');
  };
  const tabs = tabLine(w.whichKind, body, kinds.length ? [['', `🕒 ${w.recent}`], ...kinds.map((k) => [k, named(k)])] : [], (kind) => {
    if (kind) lastTab.set(folder, kind);
    else lastTab.delete(folder);
    draw();
  });
  const bar = filterBar(folder, got, draw, w.usualOrder, kinds.length ? find : null);
  if (kinds.length) draw();
  shell.turnTo(`in:${folder}`, colour(folder), shell.folderTop(folder), tabs.dom, bar.dom, body,
    kinds.length ? null : el('p', { class: 'soft', text: w.emptyShelf }),
    s.others.length ? [el('h2', { text: w.otherNotes }), ...s.others.map(chapter)] : null);
}
