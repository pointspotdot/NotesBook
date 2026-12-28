// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A game's oracle (notebookGames.ts), what answers in the game master's place: chosen, and opened beside a game's notes.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { topOf } from './notebooklinks.js';

/**
 * @typedef {import('./craftparts.js').ShowFile} ShowFile
 * @typedef {import('../../../notebookGames.ts').NoteOracle} NoteOracle
 * @typedef {import('../../../notebookGames.ts').OracleChoice} OracleChoice
 * @typedef {{ notes: OracleChoice[], pdfs: OracleChoice[], simple: string | null }} Oracles
 */

/** A box to choose an oracle from: a simple one made here, what the vault has, or none. `ready` fills it, once. */
export function oraclePick(folder, system) {
  const pick = el('select', { 'aria-label': w.oracle });
  /** @param {OracleChoice[]} list */
  const group = (label, list) => (list.length ? el('optgroup', { label }, list.map((x) => el('option', { value: x.at, text: x.name }))) : null);
  const fill = async () => {
    /** @type {Oracles} */
    const o = await ask(`/api/notebook/oracles?folder=${encodeURIComponent(folder)}&system=${encodeURIComponent(system)}`);
    pick.replaceChildren(...[o.simple ? el('option', { value: 'new', text: w.simpleOracle }) : null, group(w.notesHere, o.notes), group('PDFs', o.pdfs), el('option', { value: 'none', text: w.noOracle })].filter((x) => x !== null));
    pick.selectedIndex = 0;
  };
  /** @type {Promise<void> | null} */
  let asked = null;
  const ready = () => (asked ??= fill().catch((e) => {
    asked = null;
    throw e;
  }));
  return { pick, ready };
}

/**
 * The box and its button. `chosen` is given what was picked; `wrong` is told what fails.
 * @param {(oracle: string) => Promise<unknown>} chosen
 * @param {(e: unknown) => void} wrong
 */
export function oracleChooser(folder, system, chosen, wrong) {
  const { pick, ready } = oraclePick(folder, system);
  const use = el('button', { type: 'button', class: 'button main', text: w.useIt, on: { click: async () => {
    if (!pick.value) return;
    use.disabled = true;
    await chosen(pick.value).catch(wrong);
    use.disabled = false;
  } } });
  return { pick, use, open: () => ready().then(() => pick.focus(), wrong) };
}

/**
 * The oracle of a note's game: a button that opens it beside the note and, in the game's own note or while there is
 * none, one to choose it.
 * @param {() => unknown} saved what was typed in the note is written first
 * @param {ShowFile} showFile
 */
export function noteOracle(note, mine, saved, showFile) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const line = el('div', { class: 'line' });
  const choose = el('div', { class: 'inline', hidden: true });
  /** @type {NoteOracle | null} */
  let now = null;
  /** @type {{ text: string, run: () => Promise<void> }[]} */
  let more = [];
  const wrong = (e) => { if (mine === turn) says.textContent = problem(e); };

  /** @param {NonNullable<NoteOracle['game']>} game */
  const chooser = (game) => async () => {
    choose.hidden = !choose.hidden;
    says.textContent = '';
    if (choose.hidden) return;
    const { pick, use, open } = oracleChooser(game.divider, game.system, async (oracle) => {
      await ask('/api/notebook/oracle', { ...game, oracle });
      if (mine !== turn) return;
      await saved();
      await refresh();
      choose.hidden = true;
      if (now?.oracle && now.oracle !== 'ask') showFile(now.oracle, topOf(note));
      line.querySelector('button')?.focus();
    }, wrong);
    choose.replaceChildren(pick, use);
    await open();
  };

  async function refresh() {
    /** @type {NoteOracle | null} */
    const got = await ask(`/api/notebook/note-oracle?note=${encodeURIComponent(note)}`).catch(() => null);
    if (mine !== turn || !got || JSON.stringify(got) === JSON.stringify(now)) return;
    now = got;
    choose.hidden = true;
    const { oracle, game } = now;
    const there = oracle && oracle !== 'ask' ? oracle : null;
    const change = !book.readOnly && game && (oracle === 'ask' || (there && game.own));
    more = change ? [{ text: there ? w.changeOracle : `+ ${w.oracle}`, run: chooser(game) }] : [];
    line.replaceChildren(...(there ? [el('button', { type: 'button', class: 'button main', text: w.openOracle, on: { click: () => showFile(there, topOf(note)) } })] : []));
  }
  return { dom: el('div', { class: 'reading' }, line, choose, says), refresh, more: () => more };
}
