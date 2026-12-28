// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// What Today has of the inbox: a line to write something down, which the inbox's own page has too, and the way to it.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';

/**
 * A line to write something down in the inbox.
 * @param {HTMLElement} says where it says what went wrong
 * @param {() => unknown} added is told when it's there
 */
export function writeDown(says, added) {
  const text = el('input', { type: 'text', 'aria-label': w.inboxHint, placeholder: w.inboxHint });
  let sending = '';
  return el('form', { class: 'inline', on: { submit: async (e) => {
    e.preventDefault();
    const sent = text.value;
    if (sent && sent === sending) return; // Enter twice is still one note
    sending = sent;
    try {
      await ask('/api/notebook/inbox', { text: sent });
      says.textContent = '';
      if (text.value === sent) text.value = '';
      await added();
    } catch (err) {
      says.textContent = problem(err);
    }
    if (sending === sent) sending = '';
  } } }, text, el('button', { class: 'button', text: w.add }));
}

/**
 * On Today: something to write down, and the way to all that waits.
 * @param {() => void} counted is told when one more waits, while the page is still this one
 */
export function inboxPart(mine, counted) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const wait = el('p', { role: 'status' });
  const show = () => wait.replaceChildren(el('a', { href: '#/inbox', text: `${book.waiting ? w.inboxWaits(book.waiting) : w.inboxEmpty} →` }));
  show();
  return el('section', {}, el('h2', { text: w.inbox }), book.readOnly ? null : writeDown(says, () => {
    book.waiting++;
    if (mine !== turn) return;
    show();
    counted();
  }), says, wait);
}
