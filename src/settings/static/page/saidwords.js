// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A line of a note shown on a page, with its links to click: [[a note]], [[a book.pdf#page=20|a page of it]],
// [words](https://…) or an address alone.

import { el } from './core.js';

const LINK = /!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|!?\[([^\]]+)\]\(<?([^\s()<>]+(?:\([^\s()]*\)[^\s()<>]*)*)>?\)|(?<![\w/])(https?:\/\/[^\s<>\])*]+)/g;
const WEB = /^(https?|obsidian):\/\//i;
const decoded = (/** @type {string} */ s) => { try { return decodeURIComponent(s); } catch { return s; } };

/**
 * @param {string} line
 * @param {(link: { url?: string, note?: string }) => unknown} open what a click does, as in a note's text (notewriting.js)
 * @returns {(string | HTMLElement)[]}
 */
export function saidWords(line, open) {
  /** @type {(string | HTMLElement)[]} */
  const out = [];
  let from = 0;
  for (const m of line.matchAll(LINK)) {
    const [, note, words, label, address] = m;
    const bare = m[5]?.replace(/[.,;:!?"']+$/, '');
    const url = bare ?? address;
    const inVault = note?.trim() ?? (url && !/^([a-z][a-z\d+.-]+:|#)/i.test(url) ? decoded(url).replace(/\.md(?=#|$)/i, '') : '');
    const text = (words ?? label ?? bare ?? note ?? '').trim();
    out.push(line.slice(from, m.index));
    if (url && WEB.test(url)) out.push(el('a', { href: url, target: '_blank', rel: 'noopener', text }));
    else if (inVault) out.push(el('button', { type: 'button', class: 'said-link', text, on: { click: () => open({ note: inVault }) } }));
    else out.push(text);
    from = m.index + (bare ?? m[0]).length;
  }
  return [...out, line.slice(from)].filter((x) => x !== '');
}
