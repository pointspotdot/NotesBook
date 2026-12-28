// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A book beside the notes: a PDF of the vault, or a note to read, open next to the page. It stays open while going from
// note to note of its section, until it's closed.

import { el } from './core.js';
import { ask, problem, w } from './notebookapp.js';
import { colour, divider, to, topOf } from './notebooklinks.js';
import { page } from './notebookparts.js';
import { titleOf } from './noteplace.js';

/**
 * The box a note's text is shown in (noteeditor.js): only to read.
 * @typedef {{ dom: HTMLElement, show: (text: string) => void, close: () => void }} Box
 * One that is open: `folder` is the section it's kept with, `at` the page a PDF was opened at.
 * @typedef {{ file: string, title: string, dom: HTMLElement, folder: string, at?: string, refresh?: () => Promise<void>, close?: () => void }} Open
 */

/** A PDF of the vault, in the browser's own reader. @param {string} file @param {string} [at] its page */
export const reader = (file, at) => el('iframe', { title: (file.split('/').at(-1) ?? '').replace(/\.pdf$/i, ''), src: `/api/notebook/book?book=${encodeURIComponent(file)}#${at ? `page=${at}&` : ''}view=FitH` });

// --- Where it is, and how much room it has -------------------------------------------------------------------

/** Where it opens, seen from the note. */
const SIDES = /** @type {const} */ (['left', 'right', 'top', 'bottom']);

/**
 * Its side and its part of the room, kept for the next time. Only the layout changes: a PDF moved in the page would be
 * read again from its start.
 * @param {HTMLElement} beside
 * @param {HTMLElement} between the line that gives one of the two more room
 * @param {HTMLElement} main where the page is
 */
function layout(beside, between, main) {
  const both = /** @type {HTMLElement} */ (beside.parentElement);
  /** @type {typeof SIDES[number]} */
  let side = 'right';
  /** Whether the two are side by side, with the line between them upright. */
  const upright = () => side === 'left' || side === 'right';
  const first = () => side === 'left' || side === 'top';

  /** @param {string | null} where */
  const toSide = (where) => {
    side = SIDES.find((s) => s === where) ?? 'right';
    both.setAttribute('data-side', side);
    between.setAttribute('aria-orientation', upright() ? 'vertical' : 'horizontal');
    localStorage.setItem('bookSide', side);
  };
  /** The book's part of the room, in %. @param {number} percent */
  const share = (percent) => {
    const n = Math.round(Math.min(75, Math.max(25, percent)));
    both.style.setProperty('--share', String(n / 100));
    between.setAttribute('aria-valuenow', String(n));
    localStorage.setItem('bookShare', String(n));
  };
  toSide(localStorage.getItem('bookSide'));
  share(Number(localStorage.getItem('bookShare')) || 50);

  between.addEventListener('pointerdown', (e) => {
    between.setPointerCapture(e.pointerId);
    document.body.classList.add('moving');
  });
  between.addEventListener('pointermove', (e) => {
    if (!between.hasPointerCapture(e.pointerId)) return;
    const [a, b] = [beside.getBoundingClientRect(), main.getBoundingClientRect()];
    const [from, end, at] = upright() ? [Math.min(a.left, b.left), Math.max(a.right, b.right), e.clientX] : [Math.min(a.top, b.top), Math.max(a.bottom, b.bottom), e.clientY];
    const before = ((at - from) / (end - from)) * 100;
    share(first() ? before : 100 - before);
  });
  between.addEventListener('lostpointercapture', () => document.body.classList.remove('moving'));
  between.addEventListener('keydown', (e) => {
    const way = (upright() ? { ArrowLeft: -5, ArrowRight: 5 } : { ArrowUp: -5, ArrowDown: 5 })[e.key];
    if (!way) return;
    e.preventDefault();
    share(Number(between.getAttribute('aria-valuenow')) + (first() ? way : -way));
  });

  /** The buttons that choose the side. */
  const sides = () => {
    const all = SIDES.map((s) => el('button', { type: 'button', class: s, title: w.sides[s], 'aria-label': w.sides[s], 'aria-pressed': String(s === side), on: { click: () => {
      toSide(s);
      for (const [i, b] of all.entries()) b.setAttribute('aria-pressed', String(SIDES[i] === s));
    } } }));
    return el('span', { class: 'sides', role: 'group', 'aria-label': w.sideOfNote }, all);
  };
  return { sides };
}

// --- What is open --------------------------------------------------------------------------------------------

/** A note to read beside another one: written on its own page. @param {string} note @param {(title: string, note: string, says: HTMLElement) => Box} noteBox */
function leaf(note, noteBox) {
  const title = titleOf(note);
  const says = el('p', { class: 'status bad', role: 'status' });
  const box = noteBox(title, note, says);
  const refresh = async () => {
    try {
      const { text } = await ask(`/api/notebook/note?note=${encodeURIComponent(note)}`);
      if (text === null) throw new Error(w.notThere);
      says.textContent = '';
      box.show(text);
    } catch (e) {
      says.textContent = problem(e);
    }
  };
  return { file: note, title, refresh, dom: el('div', { class: 'leaf', tabindex: 0, 'aria-label': title, role: 'region' }, says, box.dom), close: box.close };
}

/**
 * @param {HTMLElement} beside where it's open
 * @param {HTMLElement} between the line between it and the page
 * @param {HTMLElement} main where the page is
 * @param {(title: string, note: string, says: HTMLElement) => Box} noteBox
 */
export function bookBeside(beside, between, main, noteBox) {
  /** In a narrow window a book takes the whole page. */
  const room = matchMedia('(min-width: 1001px)');
  const { sides } = layout(beside, between, main);
  /** A PDF and a note, one of each at most, so that a game's rules and its oracle are both at hand. @type {{ book: Open | null, note: Open | null }} */
  const held = { book: null, note: null };
  /** The one of them in sight. @type {Open | null} */
  let kept = null;
  /** The page shown, by its address. */
  let hash = '';

  /** @param {'book' | 'note'} kind */
  const letGo = (kind) => {
    held[kind]?.close?.();
    held[kind]?.dom.remove();
    held[kind] = null;
  };
  const all = () => [held.book, held.note].filter((x) => x !== null);
  /** Those kept with the page shown: its section, or a note of it. A note isn't shown beside itself. */
  const here = () => {
    const [, kind, ...rest] = hash.split('/');
    const what = decodeURIComponent(rest.join('/'));
    return all().filter((x) => (kind === 'in' && what === x.folder) || (kind === 'note' && topOf(what) === x.folder && what !== x.file));
  };

  /** Its name, or both to choose from, and what can be done with it. @param {Open} now @param {Open[]} its */
  const bar = (now, its) => el('div', { class: 'bar' },
    its.length > 1 ? el('span', { class: 'both' }, its.map((x) => el('button', { type: 'button', text: x.title, title: x.title, 'aria-pressed': String(x === now), on: { click: () => {
      kept = x;
      draw();
      /** @type {HTMLElement | null} */ (beside.querySelector('[aria-pressed="true"]'))?.focus();
    } } }))) : el('strong', { text: now.title }),
    sides(),
    el('a', { href: now === held.book ? to.book(now.file, now.at) : to.note(now.file), text: w.wholePage }),
    el('button', { type: 'button', text: w.closeBook, on: { click: () => {
      letGo(now === held.book ? 'book' : 'note');
      kept = null;
      draw();
      page.focus({ preventScroll: true });
    } } }));

  /** Shows it on the pages of its section, and only there; hidden, a PDF keeps the page it was on. */
  function draw() {
    const its = here();
    if (!kept || !its.includes(kept)) kept = its[0] ?? kept;
    beside.hidden = between.hidden = !its.length || !room.matches;
    if (beside.hidden || !kept) return;
    beside.className = `paper ${colour(divider(kept.folder) ? kept.folder : '/today')}`;
    beside.setAttribute('aria-label', kept.title);
    between.setAttribute('aria-label', w.roomBeside);
    for (const x of all()) x.dom.hidden = x !== kept;
    beside.querySelector('.bar')?.remove();
    beside.prepend(bar(kept, its));
    void kept.refresh?.();
  }
  room.addEventListener('change', draw);

  /** Opens a PDF or a note. Without `at`, a PDF open already stays where it is. @param {string} file @param {string | undefined} at @param {string} folder */
  const open = (file, at, folder) => {
    const kind = /\.pdf$/i.test(file) ? 'book' : 'note';
    let now = held[kind];
    if (now?.file !== file || (at !== undefined && now.at !== at)) {
      letGo(kind);
      const frame = kind === 'book' ? reader(file, at) : null;
      now = held[kind] = frame ? { file, at, title: frame.title, dom: frame, folder } : { ...leaf(file, noteBox), folder };
      beside.append(now.dom);
    }
    now.folder = folder;
    kept = now;
    draw();
  };

  return {
    open,
    hasRoom: () => room.matches,
    /** For each page shown, by its address. @param {string} now */
    place: (now) => {
      hash = now;
      draw();
    },
    /**
     * Opens a PDF beside the page or, in a narrow window, on its own. With `stay`, one that is open already stays on the
     * page it's on.
     * @param {string} file @param {string | undefined} at @param {string} folder
     */
    openBook: (file, at, folder, stay = false) => {
      if (!room.matches) location.hash = to.book(file, at);
      else open(file, stay && held.book?.file === file ? undefined : at, folder);
    },
    /**
     * Opens a note or a PDF beside the page or, in a narrow window, on its own: an oracle, a pattern.
     * @param {{ note?: string, book?: string }} file @param {string} folder
     */
    showFile: ({ note, book = '' }, folder) => {
      if (room.matches) open(note ?? book, undefined, folder);
      else location.hash = (note ? to.note(note) : to.book(book)) ?? '';
    },
  };
}
