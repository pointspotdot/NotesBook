// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The page of Linear's issues (notebookIssues.ts), from their notes: in groups by state, in one list, or in columns to
// drag them between. What is changed here is written in the issue's note, and goes to Linear from there. showIssues, at
// the end, reads the page and puts its parts together.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { daysTo, longDay } from './notebookdates.js';
import { colour, divider, nameOf, to } from './notebooklinks.js';
import { boardLink, chapter, chooseAs } from './notebookparts.js';
import { dayPick, issueChoices, itsLink, newIssue, priorityPick } from './linearparts.js';
import { dayTag } from './taskparts.js';

/**
 * @typedef {Awaited<ReturnType<typeof import('../../../notebookIssues.ts').issuesPage>> & { board?: string | null }} Issues
 * @typedef {import('../../../notebookIssues.ts').IssueItem} Issue
 * @typedef {'groups' | 'list' | 'columns'} Way
 * @typedef {'state' | 'due' | 'priority'} What
 */
/**
 * What every part is given. `p`: the issues as they were last read; `moving` while a change is being written, and
 * `dragged` while an issue is held over the columns; `move` changes an issue, and then goes back to `from` in its line.
 * @typedef {{ p: Issues, folder: string, body: HTMLElement, moving: boolean, dragged: Issue | null, say: (text: string, bad?: boolean) => void, move: (i: Issue, value: string, what?: What, from?: string) => Promise<void> }} Page
 */

/** How the page was left: in groups, unless another way was chosen. @returns {Way} */
const wayOf = (folder) => (book.columns.includes(folder) ? 'columns' : book.lists.includes(folder) ? 'list' : 'groups');

// --- An issue ------------------------------------------------------------------------------------------------

/** Its day and its priority, under its words. */
function dayAndPriority({ move }, i) {
  if (i.closed || book.readOnly) return i.due && !i.closed ? dayTag(i.due, daysTo(i.due) < 0) : null;
  return el('div', { class: 'more' }, priorityPick(i.title, i.priority ?? '', (v) => void move(i, v, 'priority', '.priority')), dayPick(i.title, i.due ?? '', (v) => void move(i, v, 'due', '.its-day')));
}

function statePick({ move }, i) {
  const pick = el('select', { class: 'state', 'aria-label': w.statusOf(i.title), disabled: book.readOnly, on: { change: () => void move(i, pick.value) } },
    [...new Set([...i.states, i.state])].map((s) => el('option', { value: s, text: s })));
  pick.value = i.state;
  return pick;
}

/**
 * @param {Page} page
 * @param {Issue} i
 * @param {Way} as
 */
function issueRow(page, i, as) {
  const item = el('li', { class: 'issue', 'data-note': i.note, draggable: as === 'columns' && !book.readOnly ? 'true' : null },
    el('div', { class: 'what' }, el('a', { class: 'title', href: to.note(i.note), draggable: 'false', text: i.title }),
      el('span', { class: 'soft small', text: [i.issue, i.assignee].filter(Boolean).join(' · ') }), dayAndPriority(page, i)),
    // In columns, the column is its state: it's dragged to another.
    as === 'columns' ? null : statePick(page, i), itsLink({ url: i.url, title: `${i.issue} ${i.title}` }));
  item.addEventListener('dragstart', (e) => {
    if (e.dataTransfer) {
      e.dataTransfer.setData('text/plain', i.issue);
      e.dataTransfer.effectAllowed = 'move';
    }
    page.dragged = i;
    item.classList.add('dragged');
  });
  item.addEventListener('dragend', () => {
    page.dragged = null;
    item.classList.remove('dragged');
  });
  return item;
}

// --- The states ----------------------------------------------------------------------------------------------

const inState = (page, state) => page.p.items.filter((i) => i.state === state);

/** The issues of a state, under its name. */
const stateParts = (page, state, as) => {
  const its = inState(page, state);
  return [el('h2', {}, state || w.noStatus, el('span', { class: 'soft', text: ` ${its.length}` })), el('ul', { class: 'issues' }, its.map((i) => issueRow(page, i, as)))];
};

/** A state as a column, which takes an issue dragged to it only when its team has that state. */
function column(page, state) {
  const box = el('section', { class: 'column', 'aria-label': state || w.noStatus }, stateParts(page, state, 'columns'));
  const takes = () => page.dragged && page.dragged.states.includes(state);
  box.addEventListener('dragover', (e) => {
    if (!takes()) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    box.classList.add('over');
  });
  box.addEventListener('dragleave', (e) => { if (!box.contains(/** @type {Node | null} */ (e.relatedTarget))) box.classList.remove('over'); });
  box.addEventListener('drop', (e) => {
    if (!takes()) return;
    e.preventDefault();
    void page.move(page.dragged, state);
  });
  return box;
}

/**
 * The page's issues, the way it was left. The columns stay scrolled to where they were.
 * @param {Page} page
 */
function draw(page) {
  const { p, folder, body } = page;
  const as = wayOf(folder);
  const left = body.querySelector('.columns')?.scrollLeft ?? 0;
  const states = [...new Set([...p.columns, ...p.items.map((i) => i.state)])];
  const all = () => {
    if (as === 'columns') return [el('div', { class: 'columns', tabindex: '0', role: 'group', 'aria-label': w.columns }, states.map((s) => column(page, s)))];
    if (as === 'list') return [el('ul', { class: 'issues' }, p.items.map((i) => issueRow(page, i, as)))];
    return states.filter((s) => inState(page, s).length).map((s) => el('section', {}, stateParts(page, s, as)));
  };
  body.replaceChildren(...boardLink(folder, { board: p.board, groups: [] }), ...(p.items.length ? all() : [el('p', { class: 'soft', text: w.noIssues })]),
    ...(p.others.length ? [el('h2', { text: w.otherNotes }), ...p.others.map(chapter)] : []));
  const columns = body.querySelector('.columns');
  if (columns) columns.scrollLeft = left;
}

/**
 * Changes an issue here at once, and in its note; when that fails it's as it was, and the reason is said.
 * @param {Page} page
 * @param {Issue} i
 * @param {string} value
 * @param {What} what
 */
async function change(page, i, value, what, from) {
  if (page.moving || (i[what] ?? '') === value) return;
  page.moving = true;
  page.say('');
  const was = i[what];
  Object.assign(i, { [what]: value });
  draw(page);
  try {
    await ask('/api/notebook/issue-change', { note: i.note, what, value });
    page.say(w.issueMoved(i.issue, what === 'due' ? value ? longDay(value) : w.noDate : what === 'priority' ? w.priorities[value] : value));
  } catch (e) {
    Object.assign(i, { [what]: was });
    page.say(problem(e), true);
    draw(page);
  }
  page.moving = false;
  const rows = /** @type {HTMLElement[]} */ ([...page.body.querySelectorAll('[data-note]')]);
  const goes = rows.find((x) => x.dataset.note === i.note)?.querySelector(wayOf(page.folder) === 'columns' && what === 'state' ? '.title' : from);
  /** @type {HTMLElement | null | undefined} */ (goes)?.focus({ preventScroll: true });
}

// --- A new one -----------------------------------------------------------------------------------------------

/** The button and the fields of a new issue; `done` is given the one made. */
function issueForm(done) {
  const make = newIssue();
  const goes = issueChoices();
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const title = el('input', { type: 'text', maxlength: 500, 'aria-label': w.whatIssue, placeholder: w.whatIssue, autocomplete: 'off' });
  const due = el('input', { type: 'date', 'aria-label': w.dueOn });
  const add = el('button', { class: 'button main', text: w.addIt });
  const say = (e) => { wrong.textContent = problem(e); };
  const box = el('form', { class: 'inline adding', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (add.disabled) return;
    if (due.validity.badInput) return void due.reportValidity();
    add.disabled = true;
    wrong.textContent = '';
    try {
      await goes.read();
      const made = await make({ title: title.value, due: due.value, ...goes.chosen() });
      title.value = due.value = '';
      void done(made);
    } catch (err) {
      say(err);
    }
    add.disabled = false;
    title.focus();
  } } }, title, goes.box, due, add, wrong);
  const start = el('button', { type: 'button', class: 'button main', text: w.newIssue, 'aria-expanded': 'false', on: { click: () => {
    box.hidden = !box.hidden;
    start.setAttribute('aria-expanded', String(!box.hidden));
    if (box.hidden) return;
    title.focus();
    goes.read().catch(say);
  } } });
  return { start, box };
}

/**
 * After making one: its note comes with the refresh that has just begun, so the page is read until it's there.
 * @param {Page} page
 */
async function waitsFor(page, mine, made, read) {
  page.say(w.issueMade(made.issue));
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    if (mine !== turn || page.moving) return;
    page.p = await read().catch(() => page.p);
    if (page.p.items.some((x) => x.issue === made.issue)) break;
  }
  if (mine === turn && !page.moving) draw(page);
}

// --- The page ------------------------------------------------------------------------------------------------

/**
 * `shell`: what notebook.js does for a page: puts it in place, and gives it its top.
 * @param {{ turnTo: Function, folderTop: Function }} shell
 */
export async function showIssues(folder, mine, shell) {
  /** @returns {Promise<Issues>} */
  const read = () => ask(`/api/notebook/issues?folder=${encodeURIComponent(folder)}`);
  const p = await read();
  if (mine !== turn) return;
  const says = el('p', { class: 'status', role: 'status' });
  /** @type {Page} */
  const page = {
    p, folder, body: el('div', {}), moving: false, dragged: null,
    say: (text, bad = false) => {
      says.className = bad ? 'status bad' : 'status';
      says.textContent = text;
    },
    move: (i, value, what = 'state', from = '.state') => change(page, i, value, what, from),
  };
  const form = book.readOnly || !book.linear ? null : issueForm((made) => waitsFor(page, mine, made, read));
  const as = chooseAs(() => wayOf(folder), (way) => {
    book.lists = [...book.lists.filter((x) => x !== folder), ...(way === 'list' ? [folder] : [])];
    book.columns = [...book.columns.filter((x) => x !== folder), ...(way === 'columns' ? [folder] : [])];
    draw(page);
    ask('/api/notebook/going', { page: folder, going: way === 'groups' ? 'cards' : way }).catch(() => {});
  }, ['groups', 'list', 'columns']);
  draw(page);
  shell.turnTo(`in:${folder}`, colour(folder), form ? [el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), form.start), form.box] : shell.folderTop(folder), el('div', { class: 'view-as' }, as), says, page.body);
}
