// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// Appearance, in the settings: the language, the theme, where the notes are read, and the sections with their order and
// their colours.

import { api, chooseTheme, confirmDialog, el, showToast, state } from './core.js';
import { ask, book, problem, w } from './notebookapp.js';
import { divider } from './notebooklinks.js';
import { withOwn } from './settingsmap.js';
import { changeSections, moreSections } from './sectionforms.js';
import { orderOf, sectionRow } from './sectionrows.js';

/** The order chosen here (GET /api/notebook/places): whether there is one, what it would change in the folders' names, and
 * the colours in Obsidian: on, waiting for Obsidian to close, off; null where they can't be.
 * @typedef {{ ordered: boolean, renames: { from: string, to: string }[], colours: string | null }} Places */
/** The notebook's own address (GET /api/home): null while no browser is remembered.
 * @typedef {{ address: string | null }} Home */
/** What the page asks of the notebook: what scrolls, what draws the sections at the side again, what follows where the
 * notes are read, and what draws this page again.
 * @typedef {{ screens: HTMLElement, sides: () => void, readIn: () => void, again: () => Promise<void> }} Around */

/** The sections as they are now, after a change that can bring one out from behind More, or send it there. */
async function sectionsAgain() {
  const { dividers, own } = await ask('/api/notebook');
  const again = (all) => all.map((now) => Object.assign(divider(now.folder) ?? {}, now));
  Object.assign(book, { dividers: again(dividers), own: again(own) });
}

/** Under the sections: their order and their colours, for Obsidian too.
 * @param {Places} first */
function placesBox(first) {
  const box = el('div', { class: 'its-places' });
  /** @param {Places} p */
  const inNames = (p) => el('button', { type: 'button', class: 'secondary', text: w.orderThere, on: { click: async () => {
    const names = el('ul', {}, p.renames.map((m) => el('li', { text: `${m.from} → ${m.to}` })));
    if (await confirmDialog(w.orderAsk, [w.orderAskText, names, w.orderAskAfter], w.orderDo)) await changeSections([['number-divider', {}]], box, w.orderDone);
  } } });
  const byNames = () => el('button', { type: 'button', class: 'plain small', text: w.orderByNames, on: { click: async () => {
    try {
      await ask('/api/notebook/order', { folders: null });
      location.reload();
    } catch (e) { showToast(problem(e), 'err'); }
  } } });
  /** @param {Places} p */
  const inObsidian = (p) => {
    const colours = el('input', { type: 'checkbox', checked: p.colours !== 'off', on: { change: async () => {
      colours.disabled = true;
      try {
        draw({ ...p, ...(await ask('/api/notebook/obsidian-colours', { on: colours.checked })) });
      } catch (e) {
        colours.checked = !colours.checked;
        colours.disabled = false;
        showToast(problem(e), 'err');
      }
    } } });
    return [el('label', { class: 'switch' }, colours, w.coloursThere), el('p', { class: 'muted', role: 'status', text: p.colours === 'waiting' ? w.coloursWait : w.coloursText })];
  };
  /** @param {Places} p */
  const draw = (p) => box.replaceChildren(
    ...(p.ordered ? [el('p', { class: 'muted', text: p.renames.length ? w.orderHere : w.orderSame }), el('div', { class: 'actions' }, p.renames.length ? inNames(p) : null, byNames())] : []),
    ...(p.colours ? inObsidian(p) : []));
  draw(first);
  return { dom: box, again: async () => { if (box.isConnected) draw(await ask('/api/notebook/places')); } };
}

/** The orders to keep, one after the other. */
let ordering = Promise.resolve();

/** The sections, with a row each, a new one, and the ones in the Archive; and under them their order.
 * @param {{ folder: string, name: string, icon: string }[]} removed
 * @param {(import('./sectionforms.js').Choices & Places) | null} choices none when the notebook is only read
 * @param {Around} around */
function sectionsPart(removed, choices, { screens, sides }) {
  const places = choices && placesBox(choices);
  const changed = async () => {
    await sectionsAgain();
    sides();
  };
  const moved = (list) => {
    const folders = orderOf(list);
    ordering = ordering.then(async () => {
      try {
        await ask('/api/notebook/order', { folders });
        await changed();
        await places?.again();
      } catch (e) {
        showToast(problem(e), 'err');
      }
    });
  };
  return [
    el('div', { class: 'kinds' }, withOwn(book.dividers, book.own).map((d) => sectionRow(d, choices, { scroller: screens, changed, moved })), choices && moreSections(removed, choices)),
    places?.dom,
  ];
}

const choose = (label, value, options, pick) => el('label', { class: 'pick' }, label, el('select', { on: { change: (e) => pick(e.target.value, e.target) } },
  options.map(([v, text]) => el('option', { value: v, selected: v === value, text }))));

/** Where the notes are read, and what NotesBook opens in; the page follows the first at once.
 * @param {Around} around
 * @param {Home | null} home */
function opensPart({ readIn, again }, home) {
  const keep = async (choice) => {
    const r = await api('POST', '/api/opens', choice).catch(() => null);
    if (r?.status !== 200) {
      // Said after the page is drawn again, which takes the messages away.
      await again();
      return showToast(w.failed, 'err');
    }
    Object.assign(book, choice);
    if (choice.notesIn) readIn();
    showToast(w.opens.saved, 'ok');
  };
  return [el('h2', { text: w.opens.title }),
    choose(w.opens.notesIn, book.notesIn, Object.entries(w.opens.notesIns), (notesIn) => keep({ notesIn })), el('p', { class: 'muted', text: w.opens.notesInText }),
    choose(w.opens.openIn, book.openIn, Object.entries(w.opens.openIns), (openIn) => keep({ openIn })), el('p', { class: 'muted', text: w.opens.openInText }), home && homeBox(home)];
}

/** The notebook's own address in the browser: what it is, and the browsers that open it without the icon.
 * @param {Home} first */
function homeBox(first) {
  const box = el('div', { class: 'its-address' });
  const send = async (what) => {
    try {
      return await ask(`/api/home/${what}`, {});
    } catch {
      showToast(w.homeAt.failed, 'err');
      return null;
    }
  };
  const remember = async () => {
    const r = await send('remember');
    if (!r) return;
    // From NotesBook's window it opens in the browser; from a browser, in another tab of the same one.
    window.open(r.link, '_blank', 'noopener');
    draw(r);
  };
  const forget = async () => {
    if (!(await confirmDialog(w.homeAt.forget, w.homeAt.forgetText, w.homeAt.forgetDo))) return;
    const r = await send('forget');
    if (!r) return;
    draw(r);
    showToast(w.homeAt.forgotten, 'ok');
  };
  /** @param {Home} home */
  const draw = ({ address }) => box.replaceChildren(...[
    el('p', { class: 'muted', text: w.homeAt.text }),
    address && el('p', { role: 'status' }, `${w.homeAt.address} `, el('strong', { text: address })),
    el('div', { class: 'actions' },
      el('button', { type: 'button', class: 'secondary', text: w.homeAt.remember, on: { click: remember } }),
      address ? el('button', { type: 'button', class: 'plain small', text: w.homeAt.forget, on: { click: forget } }) : null),
  ].filter((x) => x !== null));
  draw(first);
  return box;
}

/** Draws Appearance in its screen. What only it needs is read when it's the one to show: the settings' search finds its words from any.
 * @param {HTMLElement} box
 * @param {{ removed: any[], choices: any, home?: Home | null }} its
 * @param {Around} around */
export function drawLook(box, { removed, choices, home = null }, around) {
  box.replaceChildren(...[el('h1', { text: w.entries.look }),
    choose(w.language, book.language, [['en', 'English'], ['pt', 'Português']], async (language, select) => {
      try {
        await ask('/api/notebook/language', { language });
        location.reload();
      } catch (e) {
        select.value = book.language;
        showToast(problem(e), 'err');
      }
    }),
    el('p', { class: 'muted', text: w.languageText }),
    choose(w.theme, /** @type {any} */ (state.settings)?.theme ?? book.theme ?? 'system', Object.entries(w.themes), chooseTheme),
    ...(book.readOnly ? [] : opensPart(around, home)),
    el('h2', { text: w.pages }), el('p', { class: 'muted', text: w.pagesText }),
    ...sectionsPart(removed, choices, around),
    book.readOnly ? null : el('ul', { class: 'places' }, el('li', {}, el('a', { href: '#/templates' }, el('strong', { text: w.places.templates }), el('span', { class: 'muted', text: w.placeTexts.templates })))),
  ].filter((x) => x !== null && x !== undefined));
}

/** What Appearance needs from the service; nothing when it's another screen that shows, or the notebook is only read. */
export async function readLook(shown) {
  if (!shown || book.readOnly) return { removed: [], choices: null, home: null };
  const [removed, choices, home] = await Promise.all([ask('/api/notebook/archived').catch(() => []), ask('/api/notebook/divider-choices').catch(() => null), ask('/api/home').catch(() => null)]);
  return { removed, choices, home };
}
