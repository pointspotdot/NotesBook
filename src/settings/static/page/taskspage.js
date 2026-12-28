// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The tasks page (notebookTasks.ts): every synced list together, by when it's due, with a form to add one. showTasks, at
// the end, reads the page and puts its parts together.

import { el } from './core.js';
import { ask, book, problem, turn, w } from './notebookapp.js';
import { localDay, shortDay } from './notebookdates.js';
import { colour, divider, nameOf, to } from './notebooklinks.js';
import { chapter } from './notebookparts.js';
import { issueChoices, itsPage, newIssue } from './linearparts.js';
import { bin, dayTag, listDot, nearDays, pencil, taskMark, taskWords, whoWith } from './taskparts.js';

/**
 * @typedef {import('../../../notebookTasks.ts').TaskPage} TaskPage
 * @typedef {import('../../../notebookTasks.ts').PageTask} Task
 * @typedef {'overdue' | 'today' | 'next' | 'noDate' | 'old' | 'done'} When
 */
/**
 * What every part is given. `p`: the lists as they were last read; `draw` shows them again, `show` other ones; `count`
 * brings the numbers beside the names up to date, `counts` being what does it for each group shown.
 * @typedef {{ p: TaskPage, names: Map<string, string>, says: HTMLElement, body: HTMLElement, counts: (() => void)[], draw: () => void, show: (now: TaskPage) => void, count: () => void }} Page
 */

/** Which list the page was left on, and the list and the day of what is added. */
let onlyList = '';
let addsTo = '';
let addsOn = 0;
/** The page will open on this list alone. */
export function seeList(key) {
  onlyList = key;
}

/** In the select of the lists: a new issue, and not a task. */
const LINEAR = 'linear:';

const wrong = (page, e) => { page.says.textContent = problem(e); };

// --- A task --------------------------------------------------------------------------------------------------

/** What a task says, with its box: one that Google hasn't yet can't be ticked. */
function tickLine(page, t) {
  const what = taskWords(t, page.names.get(t.list) ?? t.listName, t.list, t.repeats, [!t.id && ` · ${w.notSent}`]);
  if (!t.id || book.readOnly) return el('div', { class: `line${t.checked ? ' ticked' : ''}` }, taskMark(t), what);
  const box = el('input', { type: 'checkbox', on: { change: async () => {
    const checked = box.checked;
    box.disabled = true;
    try {
      // One from a list without a note is only in the day.
      await ask(`/api/notebook/${t.list ? 'tick' : 'task'}`, { date: page.p.date, list: t.list, id: t.id, title: t.title, checked });
      t.checked = checked;
      page.says.textContent = '';
      page.count();
      /** @type {any} */ (line.closest('ul'))?.sorts?.();
    } catch (e) {
      box.checked = t.checked;
      wrong(page, e);
    }
    box.disabled = false;
    box.focus();
    line.classList.toggle('ticked', t.checked);
  } } });
  box.checked = t.checked;
  const line = el('label', { class: `line can${t.checked ? ' ticked' : ''}` }, box, what);
  return line;
}

/** What is only shown when asked for: a button in the task's line, and what it opens under it. */
function opens(t, name, inside) {
  inside.hidden = true;
  const button = el('button', { type: 'button', class: 'plain', text: name, 'aria-label': `${name}: ${t.title}`, 'aria-expanded': 'false', on: { click: () => {
    inside.hidden = !inside.hidden;
    button.setAttribute('aria-expanded', String(!inside.hidden));
  } } });
  return [button, inside];
}
const olderDays = (t) => opens(t, w.older(t.older.length), el('p', { class: 'extra soft', text: w.olderOf(t.older.map((d) => shortDay(localDay(d))).join(' · ')) }));
const details = (t) => opens(t, w.details, el('p', { class: 'extra' }, t.details.split(/(https?:\/\/[^\s<>"]+)/).map((x, i) => (i % 2 ? el('a', { href: x, target: '_blank', rel: 'noopener noreferrer', text: x }) : x))));

/** What can be done to a task, by where it is kept: Linear's are changed there, and one that repeats only ticked. */
function changes(page, t) {
  if (!t.id || book.readOnly) return [];
  const open = !t.from && !t.checked;
  const after = (now) => {
    page.show(now);
    /** @type {HTMLElement | null} */ (page.body.querySelector(`[data-key="pencil ${t.id}"]`))?.focus();
  };
  return [
    open && !t.url ? whoWith({ date: page.p.date, id: t.id, title: t.title }, t.title, t.with, t.repeats, async () => page.show(await ask('/api/notebook/tasks'))) : null,
    open && t.list ? pencil({ ...t, title: t.raw ?? t.title }, t.title, after) : null,
    !t.repeats && !t.url ? bin(t, page.show) : null,
  ];
}

/**
 * @param {Page} page
 * @param {Task} t
 * @param {When} at
 */
function taskRow(page, t, at) {
  const more = [t.older ? olderDays(t) : null, t.details ? details(t) : null].filter((x) => x !== null);
  return el('li', {}, el('div', { class: 'one task' }, tickLine(page, t), itsPage(t), t.from ? el('a', { class: 'small', href: to.note(t.from.note), text: t.from.name }) : null, more.map(([button]) => button),
    changes(page, t), at !== 'today' && t.due ? dayTag(t.due, at === 'overdue') : null), more.map(([, inside]) => inside));
}

// --- The groups ----------------------------------------------------------------------------------------------

/**
 * The tasks of one time, of the list chosen. What is ticked goes to the end, and stays in it until the page is opened again.
 * @param {Page} page
 * @param {When} at
 */
function group(page, at) {
  const all = page.p[at].filter((t) => !onlyList || t.list === onlyList);
  if (!all.length) return null;
  const rows = all.map((t) => taskRow(page, t, at));
  const ul = el('ul', { class: 'tasks' }, rows);
  if (at === 'old' || at === 'done') {
    return el('details', { class: 'fold' }, el('summary', {}, w.when[at], el('span', { class: 'soft', text: ` ${all.length}` })), at === 'old' ? el('p', { class: 'soft small', text: w.oldText }) : null, ul);
  }
  // The ones done last, and the others as they were.
  Object.assign(ul, { sorts: () => ul.append(...[false, true].flatMap((done) => rows.filter((_, i) => all[i].checked === done))) });
  const n = el('span', { class: 'soft how-done' });
  page.counts.push(() => {
    const done = all.filter((t) => t.checked).length;
    n.textContent = at === 'today' && done ? ` ${w.doneOf(done, all.length)}` : ` ${all.length - done || ''}`;
  });
  return el('section', {}, el('h2', {}, w.when[at], n), ul);
}

/**
 * The lists to see one of, each with how many it still has to do. `chosen` is given the list.
 * @param {Page} page
 */
function listChoices(page, chosen) {
  const buttons = [{ key: '', name: w.allLists }, ...page.p.lists].map(({ key, name }) => {
    const n = el('span', { class: 'soft' });
    return { key, n, button: el('button', { type: 'button', class: 'button small', value: key, on: { click: () => {
      onlyList = key;
      if (key) chosen(key);
      page.draw();
    } } }, key ? listDot(key) : null, name, n) };
  });
  return {
    box: el('div', { class: 'choices of-lists', role: 'group', 'aria-label': w.whichList }, buttons.map((b) => b.button)),
    press: () => { for (const b of buttons) b.button.setAttribute('aria-pressed', String(b.key === onlyList)); },
    count: () => {
      const { overdue, today, next, noDate } = page.p;
      const open = [...overdue, ...today, ...next, ...noDate].filter((t) => !t.checked);
      for (const b of buttons) b.n.textContent = String(open.filter((t) => !b.key || t.list === b.key).length || '');
    },
  };
}

// --- A new one -----------------------------------------------------------------------------------------------

/** The day of a new task: one of the near ones, or another in a field. */
function daysToAdd() {
  const due = el('input', { type: 'date', 'aria-label': w.otherDay, hidden: true });
  const days = el('select', { 'aria-label': w.dueOn, on: { change: () => {
    due.hidden = days.value !== 'other';
    if (!due.hidden) return due.focus();
    addsOn = days.selectedIndex;
  } } }, nearDays().map(([text], i) => el('option', { value: String(i), text })), el('option', { value: 'other', text: w.otherDay }));
  days.selectedIndex = addsOn;
  return {
    days, due,
    value: () => (due.hidden ? nearDays()[Number(days.value)][1] : due.value),
    /** Another day chosen and not written, or half written, isn't no day: this says so. */
    missing: () => {
      if (due.hidden || due.value) return false;
      due.setCustomValidity(due.validity.badInput ? '' : w.chooseDay);
      due.reportValidity();
      due.setCustomValidity('');
      return true;
    },
    again: () => {
      due.value = '';
      due.hidden = true;
      days.selectedIndex = addsOn;
    },
  };
}

/**
 * The form for a new task, in one of the lists or as an issue in Linear.
 * @param {Page} page
 */
function addForm(page) {
  const make = newIssue();
  const issue = issueChoices();
  issue.box.hidden = true;
  const list = el('select', { 'aria-label': w.toList, on: { change: () => {
    issue.box.hidden = list.value !== LINEAR;
    if (issue.box.hidden) addsTo = list.value;
    else issue.read().catch((e) => wrong(page, e));
  } } }, page.p.lists.map((l) => el('option', { value: l.key, selected: l.key === addsTo, text: l.name })), book.linear ? el('option', { value: LINEAR, text: 'Linear' }) : null);
  const title = el('input', { type: 'text', maxlength: 500, 'aria-label': w.newTask, placeholder: w.newTask, autocomplete: 'off' });
  const day = daysToAdd();
  const add = el('button', { class: 'button main', text: w.addIt });
  const made = (said) => {
    title.value = '';
    day.again();
    page.says.textContent = said;
  };
  const send = async () => {
    const due = day.value();
    if (list.value === LINEAR) {
      await issue.read();
      return made(w.issueMade((await make({ title: title.value, due, ...issue.chosen() })).issue));
    }
    const now = await ask('/api/notebook/add-task', { list: list.value, title: title.value, due });
    // Not hidden by the list being seen.
    if (onlyList && onlyList !== list.value) onlyList = '';
    made('');
    page.show(now);
  };
  const form = el('form', { class: 'inline adding', on: { submit: async (e) => {
    e.preventDefault();
    if (add.disabled || day.missing()) return;
    add.disabled = true;
    try {
      await send();
    } catch (err) {
      wrong(page, err);
    }
    add.disabled = false;
    title.focus();
  } } }, title, list, issue.box, day.days, day.due, add);
  form.classList.add('new-task');
  return { form, chooses: (key) => { list.value = addsTo = key; } };
}

// --- The page ------------------------------------------------------------------------------------------------

/**
 * `shell`: what notebook.js does for a page: puts it in place.
 * @param {{ turnTo: Function }} shell
 */
export async function showTasks(folder, mine, shell) {
  /** @type {[TaskPage, any[]]} */
  const [p, notes] = await Promise.all([ask('/api/notebook/tasks'), ask(`/api/notebook/divider?folder=${encodeURIComponent(folder)}`)]);
  if (mine !== turn) return;
  const names = new Map(p.lists.map((l) => [l.key, l.name]));
  if (!names.has(onlyList)) onlyList = '';
  if (!names.has(addsTo)) addsTo = p.lists[0]?.key ?? '';
  /** @type {Page} */
  const page = {
    p, names, says: el('p', { class: 'status bad', role: 'status' }), body: el('div', {}), counts: [],
    count: () => {
      for (const c of page.counts) c();
      only.count();
    },
    draw: () => {
      page.counts = [];
      const groups = /** @type {When[]} */ (['overdue', 'today', 'next', 'noDate', 'old', 'done']).map((at) => group(page, at)).filter((x) => x !== null);
      page.body.replaceChildren(...(groups.length ? groups : [el('p', { class: 'soft', text: w.noTasksHere })]));
      only.press();
      page.count();
    },
    show: (now) => {
      page.p = now;
      page.says.textContent = '';
      page.draw();
    },
  };
  const adding = addForm(page);
  const only = listChoices(page, adding.chooses);
  page.draw();
  shell.turnTo(`in:${folder}`, colour(folder), el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) })), p.lists.length > 1 ? only.box : null,
    book.readOnly || !p.lists.length ? null : adding.form, page.says, page.body,
    notes.length ? el('details', { class: 'fold' }, el('summary', { text: w.listNotes }), notes.map(chapter)) : null);
}
