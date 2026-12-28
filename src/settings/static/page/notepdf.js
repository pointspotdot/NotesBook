// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A note's PDF and the page the reading is on (notebookReading.ts), above its text.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { topOf } from './notebooklinks.js';
import { plainly } from './notebookparts.js';
import { sendFile } from './notewriting.js';

/**
 * @typedef {{ book?: string, lost?: string, reads?: boolean, page?: number, pages?: number }} Reading `lost`: a PDF the note names that isn't in the vault
 * @typedef {{ book: string, name: string, folder: string }} Pdf
 */

/**
 * The PDFs of the vault to choose from, by words of their name or folder.
 * @param {Pdf[]} all
 * @param {(book: string) => unknown} chosen
 */
function pdfList(all, chosen) {
  const list = el('ul', { class: 'list' });
  const words = el('input', { type: 'text', 'aria-label': w.findPdf, placeholder: w.findPdf, on: { input: () => show() } });
  /** @param {Pdf} b */
  const line = (b) => el('li', {}, el('button', { class: 'row', type: 'button', on: { click: () => chosen(b.book) } }, el('span', { class: 'name' }, b.name, el('span', { class: 'around', text: b.folder }))));
  const says = (text) => el('li', { class: 'soft small', text });
  const show = () => {
    const wanted = plainly(words.value).split(/\s+/).filter(Boolean);
    const hits = all.filter((b) => wanted.every((x) => plainly(`${b.folder} ${b.name}`).includes(x)));
    list.replaceChildren(...hits.slice(0, 6).map(line), ...(hits.length > 6 ? [says(w.morePdfs(hits.length - 6))] : []), ...(hits.length ? [] : [says(w.noPdfs)]));
  };
  show();
  return { words, list };
}

/**
 * A button that opens the PDF beside the note, or a small one to give it one. `refresh` reads them again.
 * @param {string} note
 * @param {number} mine
 * @param {() => unknown} saved awaited after each change, for the note on the page to show it
 * @param {(book: string, page: string | undefined, folder: string, stay: boolean) => void} openBook `stay`: already open, it stays on the page it's on
 */
export function reading(note, mine, saved, openBook) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const line = el('div', { class: 'line' });
  const choose = el('section', { class: 'choose', hidden: true });
  const dom = el('div', { class: 'reading' }, line, choose, says);
  const here = `note=${encodeURIComponent(note)}`;
  /** @type {Reading | null} */
  let now = null;
  const open = () => {
    if (now?.book) openBook(now.book, now.page ? String(now.page) : undefined, topOf(note), true);
  };
  /** Does it and reads the note again; false when it couldn't. @param {() => Promise<unknown>} work */
  const doing = async (work) => {
    says.textContent = '';
    try {
      await work();
      if (mine !== turn) return false;
      await saved();
      await refresh();
      return true;
    } catch (e) {
      if (mine === turn) says.textContent = problem(e);
      return false;
    }
  };
  const close = () => {
    choose.hidden = true;
    choose.replaceChildren();
  };
  /** Another PDF, or none. @param {() => Promise<unknown>} work */
  const given = async (work) => {
    if (!(await doing(work))) return;
    close();
    open();
    line.querySelector('button')?.focus();
  };
  /** @param {string | null} its */
  const give = (its) => given(() => ask('/api/notebook/source', { note, book: its }));
  /** One from the computer, copied to the vault. @param {File | undefined} file */
  const ownPdf = async (file) => {
    if (!file) return;
    if (file.size > 300_000_000) return void (says.textContent = w.pdfTooBig);
    await given(async () => {
      says.textContent = w.copying;
      await sendFile(`/api/notebook/attach?${here}&name=${encodeURIComponent(file.name)}`, 'application/pdf', file);
      says.textContent = '';
    });
  };
  const chooser = async () => {
    if (!choose.hidden) return close();
    says.textContent = '';
    try {
      /** @type {Pdf[]} */
      const all = await ask(`/api/notebook/pdfs?${here}`);
      if (mine !== turn) return;
      const { words, list } = pdfList(all, give);
      const file = el('input', { type: 'file', accept: '.pdf,application/pdf', hidden: true, on: { change: () => ownPdf(file.files?.[0]) } });
      const fromPc = el('button', { class: 'button small', type: 'button', text: w.fromPc, on: { click: () => file.click() } });
      choose.replaceChildren(...(all.length ? [words, list] : []), el('div', { class: 'choices' }, file, fromPc,
        now?.book || now?.lost ? el('button', { class: 'button small', type: 'button', text: w.withoutPdf, on: { click: () => give(null) } }) : null,
        el('button', { class: 'plain', type: 'button', text: w.cancel, on: { click: close } })));
      choose.hidden = false;
      (all.length ? words : fromPc).focus();
    } catch (e) {
      says.textContent = problem(e);
    }
  };
  /** @param {Reading} its */
  const pageField = (its) => {
    const page = el('input', { type: 'text', inputmode: 'numeric', maxlength: 5, value: its.page ?? '', 'aria-label': w.pageNow, disabled: book.readOnly, on: {
      change: () => doing(() => ask('/api/notebook/page', { note, page: page.value.trim() })),
      keydown: (e) => e.key === 'Enter' && page.blur(),
    } });
    return el('label', { class: 'small' }, w.onPage, page, its.pages ? w.ofPages(its.pages, its.page && its.page <= its.pages ? Math.round((its.page / its.pages) * 100) : null) : null);
  };
  async function refresh() {
    /** @type {Reading | null} */
    const got = await ask(`/api/notebook/reading?${here}`).catch(() => null);
    if (mine !== turn || !got || JSON.stringify(got) === JSON.stringify(now)) return;
    now = got;
    // A page being typed is saved, not lost.
    const on = /** @type {HTMLElement | null} */ (document.activeElement);
    if (on && line.contains(on) && on.matches('input')) on.blur();
    line.replaceChildren(...[
      now.book ? el('button', { class: 'button main', type: 'button', text: w.openBook, title: now.book, on: { click: open } }) : null,
      now.lost ? el('span', { class: 'soft small', text: w.noBook(now.lost) }) : null,
      now.reads ? pageField(now) : null,
    ].filter((x) => x !== null));
  }
  return { dom, refresh, more: () => (book.readOnly || !now ? [] : [{ text: now.book || now.lost ? w.changePdf : w.addPdf, run: chooser }]) };
}
