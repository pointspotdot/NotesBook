// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// What a recipe shows at the top of its note: its picture, the way to cook it and where it's from.

import { el } from './core.js';
import { w } from './notebookapp.js';
import { to } from './notebooklinks.js';
import { picture } from './notebookparts.js';
import { recipeFacts, recipeIn } from './recipes.js';

/** The address of a recipe's picture: one on the web, or an image of the vault. */
const recipePicture = (note, cover) => (!cover ? null : /^https:\/\//i.test(cover) ? { url: cover }
  : { url: `/api/notebook/note-image?note=${encodeURIComponent(note)}&name=${encodeURIComponent(cover.replace(/^!?\[\[([^\]|#]+).*$/, '$1').trim())}` });

/** Where a recipe is from, as a link when it's an address. */
const recipeSource = (source) => {
  const url = /https?:\/\/[^\s<>")\]]+/i.exec(source ?? '')?.[0];
  return url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: new URL(url).hostname.replace(/^www\./, '') }) : null;
};

/** Above a recipe's note: its picture, and the way to cook it. `show(text)` is told what the note says now. */
export function recipeTop(note) {
  const dom = el('section', { class: 'sheet-top recipe-top', hidden: true });
  let was = '';
  const show = (text) => {
    const { cover, source } = recipeFacts(text);
    const its = recipeIn(text);
    const cooks = its.ingredients.some((i) => i.text) || its.steps.some((s) => s.text);
    // Drawn again only for these: the picture would blink at each letter.
    const now = JSON.stringify([cover, source, cooks]);
    if (was === now) return;
    was = now;
    const pic = recipePicture(note, cover);
    const from = recipeSource(source);
    dom.hidden = !pic && !cooks && !from;
    dom.replaceChildren(...[
      pic ? el('span', { class: 'photo' }, picture(pic, '', () => '')) : null,
      el('div', { class: 'inside' }, cooks ? el('div', { class: 'inline' }, el('a', { class: 'button main', href: to.cook(note), text: w.cook }), el('span', { class: 'soft', text: w.cookText })) : null,
        from ? el('p', { class: 'soft' }, `${w.recipeFrom} `, from) : null),
    ].filter((x) => x !== null));
  };
  return { dom, show };
}
