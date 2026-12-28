// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A project's card, the same among the projects, the things made by hand and the games of a system: where it was left,
// its last update, its tasks and its issues in Linear, with its status and a line to add.

import { el } from './core.js';
import { ask, book, problem, w } from './notebookapp.js';
import { localDay, shortDay } from './notebookdates.js';
import { to } from './notebooklinks.js';
import { linearPick } from './linearparts.js';

/**
 * @typedef {import('../../../notebook.ts').ProjectItem} Project
 * @typedef {import('../../../notebook.ts').ProjectState} State
 */
/**
 * Writes a change in a project's note, and shows it as it is then.
 * @typedef {(url: string, note: string, sent: Record<string, unknown>) => Promise<void>} Change
 */

/** The status of a project, to change it. */
export function statePick(p, state, change, wrong) {
  const pick = el('select', { 'aria-label': w.statusOf(p.name), on: { change: () => change(pick.value).catch((e) => { pick.value = state; wrong(e); }) } },
    state === 'other' ? el('option', { value: 'other', text: p.status, disabled: true }) : state === 'none' ? el('option', { value: 'none', text: w.noStatus, disabled: true }) : null,
    ['now', 'paused', 'finished'].map((s) => el('option', { value: s, text: w.states[s] })));
  pick.value = state;
  pick.disabled = book.readOnly;
  return pick;
}

const day = (date) => shortDay(localDay(date));
const part = (name, ...what) => el('div', { class: 'part' }, el('span', { class: 'soft small' }, name), ...what);
const outside = (url, text) => el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text });

/**
 * Its open issues in Linear, the first ones by name.
 * @param {NonNullable<Project['linear']>} linear
 */
const inLinear = ({ url, open, more, issues }) => part(outside(url, `Linear · ${w.openIssues(open, more)} ↗`),
  ...issues.slice(0, 3).map((i) => el('span', {}, outside(i.url, i.id), ` ${i.title}`, i.says ? el('span', { class: 'soft', text: ` · ${i.says}` }) : null)));

/**
 * Where it goes: nothing of this is said of one that is finished.
 * @param {Project} p
 */
const whereItGoes = (p) => [
  p.leftOff.length ? part(w.leftOff, p.leftOff.map((l) => el('span', { text: l }))) : null,
  p.update ? part(`${w.lastUpdate} · ${day(p.update.date)}`, el('span', { text: p.update.text })) : null,
  p.tasks ? part(w.tasksDone(p.tasks.done, p.tasks.all), el('progress', { value: p.tasks.done, max: p.tasks.all, 'aria-hidden': 'true' }), p.tasks.next ? el('span', { text: w.nextTask(p.tasks.next) }) : null) : null,
  p.linear ? inLinear(p.linear) : null,
];

/** The button and the line of a new update. */
function updateForm(send, wrong) {
  const said = el('input', { type: 'text', maxlength: 500, 'aria-label': w.whatDone, placeholder: w.whatDone });
  const save = el('button', { class: 'button main', text: w.addIt });
  const form = el('form', { class: 'inline', hidden: true, on: { submit: async (e) => {
    e.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    await send(said.value).catch(wrong);
    save.disabled = false;
  } } }, said, save);
  const button = el('button', { type: 'button', class: 'plain', text: w.addUpdate, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    button.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) said.focus();
  } } });
  return { button, form };
}

/** To link one to its project in Linear, whose issues then show in its card. */
const toLinear = (p) => linearPick(w.toLinear, p.name, async () => (await ask('/api/notebook/linear-projects')).projects,
  (l) => ask('/api/notebook/linear-project', { note: p.note, url: l.url }), w.linkedTo);

/**
 * `extra`: what only a game has, after the rest; its status is then written as a game's.
 * @param {Project} p
 * @param {State | 'none'} state `none`: a game whose note doesn't say
 * @param {Change} change
 */
export function project(p, state, change, ...extra) {
  const game = extra.length > 0;
  const finished = state === 'finished';
  const says = el('p', { class: 'status bad', role: 'status' });
  const wrong = (e) => { says.textContent = problem(e); };
  const pick = statePick(p, state, (now) => change(game ? '/api/notebook/game' : '/api/notebook/project', p.note, { state: now }), wrong);
  const update = updateForm((text) => change('/api/notebook/update', p.note, { text }), wrong);
  const under = [p.category, finished ? p.finished && day(p.finished) : p.started && w.since(day(p.started))].filter(Boolean).join(' · ');
  return el('li', { class: `project ${state === 'other' ? '' : state}`, 'data-note': p.note },
    el('a', { class: 'title', href: to.note(p.note), text: p.name }),
    under ? el('span', { class: 'soft small', text: under }) : null,
    p.still ? el('span', { class: 'still', text: w.still(p.still) }) : null,
    finished ? null : whereItGoes(p), extra,
    book.linear && !p.linear && !game && !finished && !book.readOnly ? toLinear(p) : null,
    el('div', { class: 'foot' }, pick, finished || book.readOnly ? null : update.button), update.form, says);
}
