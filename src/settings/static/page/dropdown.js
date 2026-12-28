// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A button with a list under it, as a note's menu and its contents.

import { el } from './core.js';

/**
 * One line of the list: words only (`says`), a link (`href`) or something to do (`run`). `deep`: how far it's set in;
 * `on`: whether it's turned on, for one that can be.
 * @typedef {{ says?: string, text?: string, href?: string, run?: () => unknown, deep?: number, on?: boolean }} Item
 */

/** @param {Item} x @param {() => void} close */
function itemLine(x, close) {
  if (x.says) return el('p', { text: x.says });
  if (x.href) return el('a', { href: x.href, text: x.text });
  return el('button', { type: 'button', text: x.text, class: x.deep ? `deep${Math.min(x.deep, 4)}` : null, ...(x.on === undefined ? {} : { 'aria-pressed': String(x.on) }), on: { click: () => {
    close();
    x.run?.();
  } } });
}

/**
 * The arrows go up and down the list and Escape closes it; so does a click elsewhere, or Tab out of it.
 * @param {string} name
 * @param {Record<string, string>} attrs of the button
 * @param {() => Item[]} items asked for each time it opens
 */
export function dropDown(name, attrs, items) {
  const list = el('ul', { class: 'drop', hidden: true });
  const outside = (e) => { if (!dom.contains(e.target)) close(); };
  /** @param {boolean} [back] whether the keyboard goes back to the button */
  const close = (back) => {
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside);
    if (back) button.focus({ preventScroll: true });
  };
  const open = () => {
    list.replaceChildren(...items().map((x) => el('li', {}, itemLine(x, () => close(true)))));
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside);
    /** @type {HTMLElement | null} */ (list.querySelector('a, button'))?.focus({ preventScroll: true });
  };
  const button = el('button', { type: 'button', class: 'button small', text: name, 'aria-expanded': 'false', ...attrs, on: { click: () => (list.hidden ? open() : close()) } });
  const dom = el('div', { class: 'dropping', on: {
    focusout: (e) => !list.hidden && e.relatedTarget && !dom.contains(e.relatedTarget) && close(),
    keydown: (e) => {
      if (list.hidden) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        return close(true);
      }
      const way = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!way) return;
      e.preventDefault();
      const all = /** @type {HTMLElement[]} */ ([...list.querySelectorAll('a, button')]);
      if (all.length) all[(all.indexOf(/** @type {HTMLElement} */ (document.activeElement)) + way + all.length) % all.length].focus();
    },
  } }, button, list);
  return dom;
}
