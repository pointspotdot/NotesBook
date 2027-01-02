// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// What the box a note is written in does with the vault (noteeditor.js draws it): it keeps the images and files put in
// it, opens its links, and writes the time.

import { call } from './connection.js';
import { el } from './core.js';
import { ask, expired, keepImage, problem, turn, w } from './notebookapp.js';
import { closed, obsidian, to, topOf } from './notebooklinks.js';

/** The images shown in a text; what sounds or moves, which Obsidian plays there; and what has a file's ending. */
const DRAWN = /^image\/(png|jpeg|gif|webp|avif)$/;
const PLAYS = /\.(mp3|m4a|wav|ogg|oga|opus|flac|mp4|m4v|mov|mkv|webm|3gp)$/i;
const FILE = /\.(?=\w*[a-z])[a-z\d]{2,12}$/i;

/** Sends a file of the computer's as it is. @param {string} address @param {string} type @param {File} file */
export async function sendFile(address, type, file) {
  const res = await call(address, { method: 'POST', headers: { 'Content-Type': type }, body: file });
  const got = await res.json().catch(() => ({ error: expired() }));
  if (!res.ok) throw new Error(w[got.error] ?? got.error);
  return got;
}

/** Keeps any file next to a note, and gives its link: an image is shown in the text, another is a name to click. @param {string} note @param {File} file */
async function keepFile(note, file) {
  if (DRAWN.test(file.type)) return `![[${await keepImage(note, file)}]]`;
  if (file.size > 300_000_000) throw new Error(w.fileTooBig);
  const got = await sendFile(`/api/notebook/add-file?note=${encodeURIComponent(note)}&name=${encodeURIComponent(file.name)}`, 'application/octet-stream', file);
  return `${PLAYS.test(got.file) ? '!' : ''}[[${got.file}]]`;
}

/**
 * What a NoteBox asks of the page it's in. A link opens its note here, and a web address in the browser.
 * @param {string} note
 * @param {HTMLElement} says where it's said what couldn't be done
 * @param {number | null} mine the page's turn; null for a note that stays when the page turns
 * @param {(book: string, page: string | undefined, folder: string) => void} openBook
 */
export function forWriting(note, says, mine, openBook) {
  const gone = () => mine !== null && mine !== turn;
  /** @param {string} name @param {string} [part] */
  const openPdf = async (name, part = '') => {
    const { book } = await ask(`/api/notebook/find-book?name=${encodeURIComponent(name)}`);
    if (gone()) return;
    if (book) openBook(book, /page=(\d+)/.exec(part)?.[1], topOf(note));
    else says.textContent = w.noBook(name);
  };
  /** @param {string} name */
  const openNote = async (name) => {
    const [found] = await ask('/api/notebook/links', { note, text: `[[${name}]]` });
    if (gone()) return;
    if (found?.locked) el('a', { href: obsidian(found.file) }).click();
    else if (found && closed(found.note)) says.textContent = w.phoneOwn;
    else if (found) location.hash = to.note(found.note) ?? '';
    else if (FILE.test(name.replace(/#.*$/, ''))) {
      const { opens } = await ask('/api/notebook/open-file', { note, name });
      if (!opens && !gone()) says.textContent = w.inItsFolder;
    } else says.textContent = w.noNote(name);
  };
  return {
    pictures: {
      from: note,
      /** @param {string} name */
      none: (name) => w.noImage(name),
      /** @param {string} name */
      src: (name) => `/api/notebook/note-image?note=${encodeURIComponent(note)}&name=${encodeURIComponent(name)}`,
    },
    /** @param {File} file @param {boolean} first */
    keep: async (file, first) => {
      // One that couldn't be kept is still said while the others go in.
      if (first) says.textContent = '';
      try {
        return await keepFile(note, file);
      } catch (e) {
        says.textContent = [says.textContent, `${file.name}: ${problem(e)}`].filter(Boolean).join(' ');
        says.scrollIntoView({ block: 'nearest' });
        return null;
      }
    },
    /** @param {{ url?: string, note?: string }} link */
    open: async (link) => {
      says.textContent = '';
      if (link.url) return void window.open(link.url, '_blank', 'noopener');
      const name = link.note ?? '';
      const pdf = /^(.*\.pdf)(?:#(.*))?$/i.exec(name);
      try {
        await (pdf ? openPdf(pdf[1], pdf[2]) : openNote(name));
      } catch (e) {
        says.textContent = problem(e);
      }
    },
  };
}

/** Asks for files from the computer, for a text: images only, or any. @param {{ files: (all: File[]) => unknown }} body */
export function askFiles(body, accept = '') {
  const file = el('input', { type: 'file', ...(accept ? { accept } : {}), multiple: true, on: { change: () => body.files([...file.files ?? []]) } });
  file.click();
}

/** @param {{ files: (all: File[]) => unknown }} body */
export const askImages = (body) => askFiles(body, 'image/png,image/jpeg,image/gif,image/webp,image/avif');

/**
 * Has Ctrl+; write the time where the cursor is; so does the "stamp" event, for a button.
 * @template {EventTarget & { write: (text: string) => unknown }} T
 * @param {T} body
 * @param {string} note
 * @param {HTMLElement} says
 */
export function timed(body, note, says) {
  body.addEventListener('stamp', (e) => {
    e.preventDefault();
    ask(`/api/notebook/stamp?note=${encodeURIComponent(note)}`).then(({ text }) => body.write(text)).catch((err) => { says.textContent = problem(err); });
  });
  return body;
}
