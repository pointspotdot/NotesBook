// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The notebook's places: the addresses of its pages, and the sections with their names and colours.

import { book, w } from './notebookapp.js';

/** The files the phone app writes over can't be edited, so they don't open: their links go nowhere. */
export const closed = (note) => (book?.closed ?? []).some((p) => new RegExp(p, 'i').test(note.normalize('NFC')));

export const to = {
  folder: (folder) => `#/in/${encodeURIComponent(folder)}`,
  note: (note) => (closed(note) ? null : `#/note/${encodeURIComponent(note)}`),
  cook: (note) => `#/cook/${encodeURIComponent(note)}`,
  book: (book, at = '') => `#/book/${encodeURIComponent(book)}${at ? `/${encodeURIComponent(at)}` : ''}`,
};

/** @type {{ note: string, heading: string } | null} */
let part = null;
/** A link to a part of a note: its page opens at that heading. */
export const toPart = (note, heading) => ({ href: to.note(note), on: { click: () => { part = { note, heading }; } } });
/** The heading the note was opened for, asked once. @param {string} note */
export const askedPart = (note) => {
  const heading = part?.note === note ? part.heading : null;
  part = null;
  return heading;
};

export const topOf = (note) => (note.includes('/') ? note.split('/')[0] : '');

/** One of the vault's folders, or Home and Today ('/home', '/today'), which are at the side with them. */
export const divider = (folder) => [...book.dividers, ...book.own].find((d) => d.folder === folder);

export const nameOf = (d) => (d.own ? w[d.own] : d.folder === '' ? w.loose : d.name);

/** A divider's colour, the same one everywhere. */
export const colourClass = (n) => (n ? `c${n}` : 'grey');

/** The one Home and Today come with. */
export const OWN_COLOURS = { home: 'at-home', today: 'c0' };

export const colour = (folder) => {
  const d = divider(folder);
  return d?.own && d.colour === null ? OWN_COLOURS[d.own] : colourClass(d?.colour);
};

export const obsidian = (note) => `obsidian://open?vault=${encodeURIComponent(book.vaultName)}&file=${encodeURIComponent(note.replace(/\.md$/i, ''))}`;

/** The note an obsidian:// link opens. */
export const noteOf = (uri) => `${new URL(uri).searchParams.get('file')}.md`;
