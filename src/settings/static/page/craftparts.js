// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// What a thing made by hand shows, in its card and at the top of its note: the row it's on, what to remember, the
// pattern it follows and its photo.

import { el } from './core.js';
import { ask, book, keepImage, problem, turn, w } from './notebookapp.js';
import { localDay, shortDay } from './notebookdates.js';
import { topOf } from './notebooklinks.js';
import { picture } from './notebookparts.js';
import { statePick } from './projectparts.js';

/**
 * @typedef {import('../../../notebookCrafts.ts').Craft} Craft
 * @typedef {import('../../../notebookCrafts.ts').CraftNote} CraftNote
 * @typedef {import('../../../notebookCrafts.ts').LeftOff} LeftOff
 * @typedef {import('../../../notebookCrafts.ts').PatternLink} PatternLink
 */
/**
 * Opens a note or a PDF beside the page or, in a narrow window, on its own.
 * @typedef {(file: { note: string } | { book: string }, folder: string) => void} ShowFile
 */

/** The row as it's written ("12 of 40"), with its first number some rows on. */
const rowsOn = (row, by) => {
  const n = /\d+/.exec(row);
  const next = String(Math.max(0, Number(n?.[0] ?? 0) + by));
  return n ? row.slice(0, n.index) + next + row.slice(n.index + n[0].length) : next;
};

/**
 * The row a project is on and what to remember, as its note says. Each click counts, even before the last one was
 * written. `saved` is awaited after each change, for a note on the page to show it.
 * @param {string} note
 * @param {LeftOff} now
 */
export function leftOff(note, now, saved = async () => {}) {
  const says = el('p', { class: 'status bad', role: 'status' });
  let waiting = 0;
  let before = Promise.resolve();
  const set = (next) => {
    now = next;
    if (document.activeElement !== row) row.value = now.row ?? '';
    if (document.activeElement !== remember) remember.value = now.remember;
    count.hidden = now.row === null;
  };
  const send = (sent) => {
    waiting++;
    says.textContent = '';
    before = before.then(async () => {
      try {
        const { craft } = await ask('/api/notebook/left-off', { note, ...sent });
        waiting--;
        if (!waiting && craft) set(craft);
        await saved();
      } catch (e) {
        waiting--;
        set(now);
        says.textContent = problem(e);
      }
    });
    return before;
  };
  /** Shown at once, as the note will say it. */
  const step = (by) => {
    row.value = rowsOn(row.value, by);
    return send({ by });
  };
  const off = book.readOnly;
  const field = (name, key, attrs) => {
    const input = el('input', { type: 'text', 'aria-label': name, disabled: off, ...attrs, on: {
      change: () => input.value.trim() !== (now[key] ?? '') && send({ [key]: input.value }),
      keydown: (e) => e.key === 'Enter' && input.blur(),
    } });
    return input;
  };
  const row = field(w.row, 'row', { maxlength: 60, class: 'number' });
  const remember = field(w.remember, 'remember', { maxlength: 300, placeholder: w.rememberWhat });
  const button = (by, text, label) => el('button', { type: 'button', class: 'button', text, 'aria-label': label, disabled: off, on: { click: () => step(by) } });
  const count = el('div', { class: 'count' }, el('span', { class: 'soft small', text: w.row }), button(-1, '−', w.rowBack), row, button(1, '+', w.rowOn));
  set(now);
  const rest = [el('label', { class: 'remember' }, el('span', { class: 'soft small', text: w.remember }), remember), says];
  return { count, rest, dom: () => el('div', { class: 'left-off' }, count, rest), set };
}

/**
 * What a project follows: a button that opens a web page in the browser, or a note or a PDF beside the page; or only
 * its words.
 * @param {PatternLink | null} pattern
 * @param {ShowFile} showFile
 */
export function patternButton(pattern, folder, cls, showFile) {
  if (!pattern) return null;
  if ('text' in pattern) return el('span', { class: 'soft small', text: pattern.text });
  const web = 'url' in pattern;
  return el('button', { type: 'button', class: cls, text: w.openPattern, title: web ? pattern.url : pattern.name, on: {
    click: () => void (web ? window.open(pattern.url, '_blank', 'noopener') : showFile(pattern, folder)),
  } });
}

/** The button that keeps a photo of a project; `put(image)` writes it in its note. */
export function photoButton(note, put, says) {
  if (book.readOnly) return null;
  const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,image/avif', hidden: true, on: { change: async () => {
    const photo = file.files?.[0];
    file.value = '';
    if (!photo) return;
    says.textContent = '';
    try {
      await put(await keepImage(note, photo));
    } catch (e) {
      says.textContent = problem(e);
    }
  } } });
  return [file, el('button', { type: 'button', class: 'button small', text: w.addPhoto, on: { click: () => file.click() } })];
}

const day = (date) => shortDay(localDay(date));

/**
 * What a project is, in a line.
 * @param {Omit<CraftNote, keyof LeftOff> & { days?: number }} p
 */
export const aboutCraft = (p) => [p.craft, p.tools, p.materials, p.forWhom && w.forWhom(p.forWhom),
  p.finished ? w.finishedOn(day(p.finished)) : p.started && w.since(day(p.started)), p.days && p.days > 1 && w.daysOn(p.days)].filter(Boolean).join(' · ');

/**
 * At the top of a project's own note: the row, which stays in sight with the title (`count`), and what the project is
 * (`dom`). `saved` is awaited after each change, and `found` is told whether the note is a project's.
 * @param {{ saved: () => Promise<unknown>, found: (is: boolean) => void, showFile: ShowFile }} its
 */
export function noteCraft(note, mine, its) {
  const { saved, found, showFile } = its;
  const count = el('div', { class: 'left-off', hidden: true });
  const dom = el('section', { class: 'sheet-top', hidden: true });
  /** @type {ReturnType<typeof leftOff> | null} */
  let part = null;
  let was = '';
  const change = async (url, sent) => {
    await ask(url, { note, ...sent });
    await saved();
    await refresh();
  };
  /** @param {Omit<CraftNote, keyof LeftOff>} is */
  const draw = (is, rest) => {
    const says = el('p', { class: 'status bad', role: 'status' });
    const about = aboutCraft(is);
    dom.replaceChildren(...[
      is.cover ? el('span', { class: 'photo' }, picture(is.cover, '', () => '')) : null,
      el('div', { class: 'inside' },
        about ? el('p', { class: 'soft', text: about }) : null,
        el('div', { class: 'left-off' }, rest),
        el('div', { class: 'inline' }, statePick(is, is.state, (state) => change('/api/notebook/project', { state }), (e) => { says.textContent = problem(e); }),
          patternButton(is.pattern, topOf(note), 'button main', showFile), photoButton(note, (image) => change('/api/notebook/photo', { image }), says)),
        says),
    ].filter((x) => x !== null));
  };
  async function refresh() {
    const { craft } = await ask(`/api/notebook/craft?note=${encodeURIComponent(note)}`).catch(() => ({}));
    if (mine !== turn || craft === undefined) return;
    dom.hidden = count.hidden = !craft;
    found(Boolean(craft));
    if (!craft) return void (was = '');
    const { row, remember, ...is } = craft;
    if (part) part.set(craft);
    else {
      part = leftOff(note, craft, async () => void (await saved()));
      count.append(part.count);
    }
    // What is the same stays, with what is being written in it.
    const now = JSON.stringify(is);
    if (was === now) return;
    was = now;
    draw(is, part.rest);
  }
  return { count, dom, refresh };
}
