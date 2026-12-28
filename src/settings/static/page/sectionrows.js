// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A section's row in the settings: what moves it, its colour, whether it shows, the page it opens on, and its form.

import { el, showToast } from './core.js';
import { ask, problem, w } from './notebookapp.js';
import { OWN_COLOURS, colour, colourClass, nameOf } from './notebooklinks.js';
import { changeForm, startIn } from './sectionforms.js';

/** What the rows ask of the page they are on: what scrolls, what follows a change, and what follows another order.
 * @typedef {{ scroller: HTMLElement, changed: () => Promise<void>, moved: (list: HTMLElement) => void }} Around */

const middle = (x) => {
  const r = x.getBoundingClientRect();
  return r.top + r.height / 2;
};

/** The folders of the rows that can be moved, in the order they have now. */
export const orderOf = (list) => [...list.querySelectorAll('[data-moves]')].map((x) => x.dataset.moves);

/** What moves a section's row: drawn up and down, or with the arrow keys. The others go around it, so it's never let go.
 * @param {any} d
 * @param {HTMLElement} row
 * @param {Around} around */
function gripOf(d, row, { scroller, moved }) {
  const by = (up) => {
    const other = /** @type {HTMLElement | null} */ (up ? row.previousElementSibling : row.nextElementSibling);
    return other?.dataset.moves ? other : null;
  };
  const step = (up) => {
    const other = by(up);
    if (other) row[up ? 'after' : 'before'](other);
    return Boolean(other);
  };
  const list = () => /** @type {HTMLElement} */ (row.parentNode);
  const order = () => orderOf(list()).join('\n');
  /** The order when the hand was put on it; null when it isn't.
   * @type {string | null} */
  let was = null;
  const end = () => {
    if (was === null) return;
    row.classList.remove('moving');
    if (order() !== was) moved(list());
    was = null;
  };
  return el('button', { type: 'button', class: 'grip', title: w.moveHow, 'aria-label': w.moveDivider(nameOf(d)), on: {
    pointerdown: (e) => {
      if (e.button) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      was = order();
      row.classList.add('moving');
    },
    pointermove: (e) => {
      if (was === null) return;
      // Near the edge, the page goes along.
      const box = scroller.getBoundingClientRect();
      if (e.clientY < box.top + 50) scroller.scrollBy(0, -12);
      else if (e.clientY > box.bottom - 50) scroller.scrollBy(0, 12);
      while (by(true) && e.clientY < middle(by(true))) step(true);
      while (by(false) && e.clientY > middle(by(false))) step(false);
    },
    pointerup: end, pointercancel: end,
    keydown: (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      if (step(e.key === 'ArrowUp')) { moved(list()); row.scrollIntoView({ block: 'nearest' }); }
    },
  } }, el('span', { 'aria-hidden': 'true', text: '⠿' }));
}

/** The colours to choose from, for under the section's row. Home and Today also have the one they come with.
 * @param {() => Promise<void>} chosen what follows, before it is said which one it has */
function colourPick(d, chosen) {
  // Grey, which is 0, comes last.
  const numbers = [...w.colourNames.keys()].sort((a, b) => (a || 99) - (b || 99));
  const pick = el('div', { class: 'colours', role: 'group', 'aria-label': w.colourOf(nameOf(d)) }, [...(d.own ? [null] : []), ...numbers].map((n) => {
    const name = n === null ? w.usualColour : w.colourNames[n];
    return el('button', { type: 'button', class: n === null ? OWN_COLOURS[d.own] : colourClass(n), title: name, 'aria-label': name, 'aria-pressed': String(d.colour === n), on: { click: async () => {
      try {
        await ask('/api/notebook/colour', { folder: d.folder, colour: n });
        await chosen();
        for (const b of pick.children) b.setAttribute('aria-pressed', String(b.className === colour(d.folder)));
      } catch (e) { showToast(problem(e), 'err'); }
    } } });
  }));
  return pick;
}

/** The button with the section's colour, which opens the others under its row.
 * @param {any} d
 * @param {HTMLElement} row
 * @param {Around} around */
function swatchOf(d, row, { changed }) {
  const swatch = el('button', { type: 'button', class: `swatch ${colour(d.folder)}`, title: w.colourOf(nameOf(d)), 'aria-label': w.colourOf(nameOf(d)), 'aria-expanded': 'false', on: { click: () => {
    const open = row.querySelector('.colours');
    if (open) open.remove();
    else row.append(colourPick(d, async () => {
      await changed();
      swatch.className = `swatch ${colour(d.folder)}`;
    }));
    swatch.setAttribute('aria-expanded', String(!open));
  } } });
  return swatch;
}

/** The pages a section can open on: the tasks' and the issues' are only for the folders with their notes. */
const kindsOf = (d) => Object.entries(w.kinds).filter(([kind]) => (kind !== 'tasks' || d.tasks) && (kind !== 'issues' || d.issues));

/** A section in the settings: its place, its colour, whether it shows, and the page it opens on. Home and Today have the
 * first three, and the loose notes only whether they show.
 * @param {any} d
 * @param {import('./sectionforms.js').Choices | null} choices none when the notebook is only read
 * @param {Around} around */
export function sectionRow(d, choices, around) {
  const folder = Boolean(d.folder && !d.own);
  const row = el('div', { class: `kind-row${d.hidden ? ' off' : ''}` });
  const says = el('span', { class: 'muted' });
  const tell = () => { says.textContent = d.own ? (d.hidden ? w.ownHidden : w.ownTexts)[d.own] : d.hidden ? w.hiddenText : d.folder ? w.kindTexts[d.kind] : w.looseText; };
  tell();
  /** Keeps a change; when it can't be, the box says again what it was. */
  const saved = async (box, change, back) => {
    box.disabled = true;
    try {
      await change();
    } catch (e) {
      back();
      showToast(problem(e), 'err');
    }
    box.disabled = false;
    tell();
  };

  const edit = folder && choices ? el('button', { type: 'button', class: 'plain small', text: w.changeIt, 'aria-label': w.changeDivider(nameOf(d)), 'aria-expanded': 'false', on: { click: () => {
    if (form()) return close();
    openForm();
    startIn(form());
  } } }) : null;
  const form = () => row.querySelector('form');
  const close = () => { form()?.remove(); edit?.setAttribute('aria-expanded', 'false'); edit?.focus(); };
  const openForm = () => {
    if (!edit || !choices) return;
    form()?.remove();
    row.append(changeForm(d, choices, close));
    edit.setAttribute('aria-expanded', 'true');
  };

  const kind = folder ? el('select', { 'aria-label': w.pageOf(nameOf(d)), hidden: d.hidden, on: { change: (e) => saved(e.target, async () => {
    await ask('/api/notebook/kind', { folder: d.folder, kind: e.target.value });
    d.kind = e.target.value;
    // The form follows the page; and it shows when the page counts on folders and there are none.
    if (form() || (choices?.folders[d.kind] && choices.bare.includes(d.folder))) openForm();
  }, () => { e.target.value = d.kind; }) } }, kindsOf(d).map(([value, text]) => el('option', { value, selected: value === d.kind, text }))) : null;
  const show = el('input', { type: 'checkbox', checked: !d.hidden, on: { change: () => saved(show, async () => {
    await ask('/api/notebook/show', { folder: d.folder, shown: show.checked });
    d.hidden = !show.checked;
    row.classList.toggle('off', d.hidden);
    if (kind) kind.hidden = d.hidden;
    await around.changed();
  }, () => { show.checked = !d.hidden; }) } });

  // The Archive is always behind More.
  const moves = choices && d.folder && !d.archive;
  if (moves) row.setAttribute('data-moves', d.folder);
  row.append(el('div', { class: 'kind-line' },
    !choices ? null : moves ? gripOf(d, row, around) : el('span', { class: 'grip' }),
    choices && d.folder ? swatchOf(d, row, around) : el('span', { class: `swatch ${colour(d.folder)}` }),
    el('label', { class: 'switch' }, show, el('span', { class: 'named' }, el('span', { text: nameOf(d) }), says)), kind, edit));
  return row;
}
