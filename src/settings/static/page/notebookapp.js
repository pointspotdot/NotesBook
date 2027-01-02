// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// What every page of the notebook shares: the notebook as it was last read, its words, the page being shown, and the
// requests to the service. Who imports `book`, `w`, `turn` or `live` always sees them as they are now; they change only here.

import { call, inWindow } from './connection.js';
import { WORDS } from './notebookwords.js';

/** The notebook as the service gave it: its sections, their colours, whether it only reads… (GET /api/notebook)
 * @type {any} */
export let book = null;
/** The words, in the notebook's language. Its type is written out so that a word that isn't there is a mistake: of an
 * object made in JavaScript, TypeScript lets any name be asked for.
 * @type {{ [K in keyof typeof WORDS.en]: (typeof WORDS.en)[K] }} */
export let w = WORDS.en;
/** What is being written in the page shown, which must be saved before leaving it; null when there is nothing.
 * @type {{ leave: () => Promise<boolean>, close: () => void, stuck: boolean, [more: string]: any } | null} */
export let live = null;
/** Which page is being shown: an answer that comes for an older one is dropped. */
export let turn = 0;

export function setBook(now) {
  book = now;
}
export function setLanguage(language) {
  w = WORDS[language] ?? WORDS.en;
}
export function setLive(now) {
  live = now;
}
/** Another page begins: its turn. */
export function nextTurn() {
  return ++turn;
}

/** What to say when something fails: no answer from the service, or its own words. */
export const problem = (e) => (e instanceof TypeError ? w.failed : e.message);

/** What to say when the session ended: a browser can be remembered, and then it doesn't end. */
export const expired = () => (inWindow() ? w.expired : w.expiredBrowser);

export async function ask(url, sent) {
  const res = await call(url, sent && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sent) });
  const got = await res.json().catch(() => ({ error: expired() }));
  if (!res.ok) throw new Error(w[got.error] ?? got.error);
  return got;
}

/** Keeps an image next to a note, and gives what its link says. */
export async function keepImage(note, file) {
  if (!/^image\//.test(file.type)) throw new Error(w.onlyImages);
  if (file.size > 50_000_000) throw new Error(w.imageTooBig);
  // What is pasted has no name of its own.
  const name = file.name === 'image.png' ? '' : file.name;
  const res = await call(`/api/notebook/add-image?note=${encodeURIComponent(note)}&name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
  const got = await res.json().catch(() => ({ error: expired() }));
  if (!res.ok) throw new Error(w[got.error] ?? got.error);
  return got.image;
}

/** Whether anything fills the day's agenda: Google, or Linear's issues. */
export const plans = () => book.google || book.linear;
