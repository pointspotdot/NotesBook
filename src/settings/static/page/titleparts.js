// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A title that is read, watched, played or listened to: its sign, and its cover on a shelf.

import { el } from './core.js';
import { w } from './notebookapp.js';
import { localDay, shortDay } from './notebookdates.js';
import { divider, to, topOf } from './notebooklinks.js';
import { picture } from './notebookparts.js';

/** The sign of each kind, in the order the kinds are shown. */
export const ICONS = { book: '📖', film: '🎬', series: '📺', game: '🎮', ttrpg: '🎲', liveplay: '🎭', music: '🎵', podcast: '🎙️', artist: '🎤', project: '🧶', recipe: '🍲', other: '✨' };
/** The sign of a title or, for a project or a recipe, of the section it's in. */
export const iconOf = (i) => ((i.kind === 'project' || i.kind === 'recipe') && i.note && divider(topOf(i.note))?.icon) || ICONS[i.kind];

/**
 * On a shelf: its cover, or one drawn. `says`: what is said below it, in place of its stars, its day or whose it is.
 * @param {Pick<import('../../../notebook.ts').ShelfItem, 'note' | 'name' | 'cover' | 'creator' | 'rating' | 'day'> & { kind: string }} i
 * @param {string} shelf
 * @param {((i: any) => string) | undefined} says
 */
export function onShelf(i, shelf, says = undefined) {
  const drawn = () => el('span', { class: 'cover drawn', 'aria-hidden': 'true' }, el('span', { text: i.name }), el('span', { class: 'icon', text: iconOf(i) }));
  const cover = picture(i.cover, 'cover', drawn);
  const day = says ? says(i) : i.day && (shelf === 'now' ? w.since(shortDay(localDay(i.day))) : shelf === 'done' || shelf === 'dropped' ? shortDay(localDay(i.day)) : '');
  // An album's name is without its artist: always said, on a line of its own.
  const whose = i.kind === 'music' && i.creator && ((i.rating && !says) || day) ? el('span', { class: 'whose', text: i.creator }) : null;
  return el('li', {}, el('a', { href: to.note(i.note), class: whose ? 'album' : null, title: [i.name, i.creator].filter(Boolean).join(', ') },
    el('span', { class: 'stand' }, cover),
    el('span', { class: 'title', text: i.name }),
    el('span', { class: 'soft by' }, whose,
      i.rating && !says ? el('span', { text: '★'.repeat(i.rating), 'aria-label': w.stars(i.rating), role: 'img' }) : day || i.creator || '')));
}
