// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The page of an area, an association or a job (notebookArea.ts), or of several: what's coming, what waits in its inbox,
// its projects and roles, what happened and what was written.

import { el } from './core.js';
import { ask, book, turn, w } from './notebookapp.js';
import { dayOf, localDay, locale, shortDay, when } from './notebookdates.js';
import { colour, divider, nameOf, to } from './notebooklinks.js';
import { cardsOrList, chapter, creating, firstOnes, row } from './notebookparts.js';
import { fileDialog } from './filedialog.js';
import { seeList } from './taskspage.js';

/**
 * @typedef {import('../../../notebookArea.ts').AreaPage} AreaPage
 * @typedef {import('../../../notebookArea.ts').Area} Area
 * @typedef {import('../../../notebookArea.ts').AreaCard} AreaCard
 * @typedef {import('../../../notebookArea.ts').DatedNote} DatedNote
 * @typedef {import('./filedialog.js').Place} Place
 * @typedef {'events' | 'meetings' | 'writing' | 'ideas'} Kind
 * @typedef {(notes: DatedNote[], place: Place) => Promise<() => void>} Sort files notes, and gives back what is done once the window has closed
 * @typedef {(role: string, note: string) => Promise<void>} Added is told of the task added to a role's note
 */

/** The days shown before the rest is asked for. */
const DAYS_AHEAD = 3;
/** The notes named on a project or a role before the rest is asked for. */
const NAMED = 4;
/** What happened or was written, before the rest is asked for. */
const FEW = 6;
/** @type {Record<Kind, string>} */
const WENT_BY = { events: '📅', meetings: '💬', writing: '✍️', ideas: '💡' };

/** Notes as small links, the first few and the rest when asked for.
 * @param {{ note: string, name: string }[]} list */
function named(list) {
  const link = (n) => el('a', { href: to.note(n.note), text: n.name });
  const box = el('div', { class: 'named' }, list.slice(0, NAMED).map(link));
  if (list.length > NAMED) {
    const all = el('button', { type: 'button', class: 'plain', text: w.moreNotes(list.length - NAMED), on: { click: () => {
      const more = list.slice(NAMED).map(link);
      all.replaceWith(...more);
      more[0].focus();
    } } });
    box.append(all);
  }
  return list.length ? box : null;
}

/** The button that asks where a note goes, when it can go anywhere.
 * @param {Area} a
 * @param {Sort} sort */
const filing = (a, sort) => (book.readOnly || !a.places.length ? null
  : (/** @type {DatedNote} */ n, small = false) => el('button', { type: 'button', class: small ? 'plain to-place' : 'button', text: w.fileIn, 'aria-label': w.file(n.name), on: { click: () => fileDialog(w.file(n.name), [n], a.places, sort, n.date && a.eventsIn) } }));

/** A day of the ones to come, as a leaf of a calendar. */
function leaf(date) {
  const d = localDay(date);
  const now = date === dayOf(new Date());
  const part = (o) => d.toLocaleDateString(locale(), o).replace('.', '');
  return el('div', { class: `date${now ? ' now' : ''}`, role: 'img', 'aria-label': d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }) },
    el('span', { text: now ? w.today.toLowerCase() : part({ weekday: 'short' }).slice(0, 3) }), el('strong', { text: d.getDate() }), el('span', { text: part({ month: 'short' }) }));
}

/**
 * What's coming, once each, by day; and a button to file together what waits in the inbox and has a day.
 * @param {Area} a
 * @param {Sort} sort
 */
function comingPart(a, sort) {
  const waiting = new Set(a.inbox.map((n) => n.note));
  const fileOne = filing(a, sort);
  /** @param {DatedNote} n */
  const one = (n) => {
    const under = [n.cancelled && w.cancelled, n.place].filter(Boolean).join(' · ');
    return el('li', { class: n.cancelled ? 'cancelled' : '' },
      n.time ? el('span', { class: 'soft time', text: n.time }) : null,
      el('span', { class: 'what' }, el('a', { href: to.note(n.note), text: n.name }), under ? el('span', { class: 'soft small', text: under }) : null),
      waiting.has(n.note) ? fileOne?.(n, true) : null);
  };
  const days = [...Map.groupBy(a.coming, (n) => n.date)].map(([date, list]) => ({ list, draw: () => el('li', {}, leaf(date), el('ul', {}, list.map(one))) }));
  const ahead = el('ul', { class: 'ahead' }, days.slice(0, DAYS_AHEAD).map((d) => d.draw()));
  const rest = days.slice(DAYS_AHEAD);
  const further = rest.length ? el('button', { type: 'button', class: 'plain', text: w.moreComing(rest.flatMap((d) => d.list).length), on: { click: () => {
    ahead.append(...rest.map((d) => d.draw()));
    further?.remove();
    ahead.children[DAYS_AHEAD].querySelector('a')?.focus();
  } } }) : null;

  const toEvents = a.coming.filter((n) => waiting.has(n.note));
  const events = a.places.find((p) => p.folder === a.eventsIn);
  const all = events && toEvents.length > 1 ? w.fileAll(toEvents.length, events.name) : '';
  return el('section', {},
    el('div', { class: 'top' }, el('h2', { text: w.coming }), fileOne && events && all ? el('button', { type: 'button', class: 'button', text: all, on: { click: () => fileDialog(all, toEvents, [events], sort) } }) : null),
    days.length ? [ahead, further] : el('p', { class: 'soft', text: w.noneComing }));
}

/**
 * What waits in the inbox, without what is said among what's coming.
 * @param {Area} a
 * @param {Sort} sort
 */
function inboxPart(a, sort) {
  const fileOne = filing(a, sort);
  const left = a.inbox.filter((n) => !a.coming.some((x) => x.note === n.note));
  return left.length ? el('section', {}, el('h2', {}, w.inbox, el('span', { class: 'soft', text: ` ${left.length}` })), el('ul', { class: 'list' }, left.map((n) =>
    el('li', {}, el('div', { class: 'row' }, el('div', { class: 'name' }, el('a', { href: to.note(n.note), text: n.name }), n.date ? el('span', { class: 'around', text: shortDay(localDay(n.date)) }) : null), fileOne?.(n)))))) : null;
}

/** @param {AreaCard} c */
const titleOf = (c) => (c.note ? el('a', { class: 'title', href: to.note(c.note), text: c.name }) : el('span', { class: 'title', text: c.name }));

/**
 * @param {AreaCard[]} projects
 * @param {HTMLElement | false} asCards the two icons, cards or a list, on the first area with any
 */
const projectsPart = (projects, asCards) => (projects.length ? el('section', {}, el('div', { class: 'top' }, el('h2', { text: w.kinds.projects }), asCards || null), el('ul', { class: 'projects' }, projects.map((c) => el('li', { class: 'project' },
  titleOf(c), c.says ? el('span', { class: 'serif', text: c.says }) : null, named(c.notes),
  el('div', { class: 'foot soft small' }, el('span', { text: c.changed ? w.changed(when(c.changed)) : w.empty })))))) : null);

/**
 * The button of a role and what it opens: a note for its folder, or a task for its own note.
 * @param {string} area
 * @param {AreaCard} role
 * @param {Added} added
 */
function roleAdder(folder, area, role, added) {
  const says = el('p', { class: 'soft', role: 'status' });
  const kind = el('select', { 'aria-label': w.whatKind, hidden: !role.folder, on: { change: () => fits() } }, ['note', 'task'].map((k) => el('option', { value: k, text: w.roleMakes[k] })));
  if (!role.folder) kind.value = 'task';
  const name = el('input', { type: 'text', maxlength: 300, autocomplete: 'off' });
  const fits = () => {
    const asks = kind.value === 'task' ? w.whatToDo : w.noteName;
    says.textContent = '';
    name.placeholder = asks;
    name.setAttribute('aria-label', asks);
  };
  fits();
  const form = creating(says, async () => {
    const { note } = await ask('/api/notebook/add-to-role', { divider: folder, area, role: role.folder ?? role.note, kind: kind.value, title: name.value });
    if (kind.value === 'note') location.hash = to.note(note) ?? '';
    else await added(role.name, note);
  }, kind, name);
  form.setAttribute('aria-label', w.newIn(role.name));
  form.append(says);
  const plus = el('button', { type: 'button', class: 'button plus', text: '+', title: w.newIn(role.name), 'aria-label': w.newIn(role.name), 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    plus.setAttribute('aria-expanded', String(!form.hidden));
    says.textContent = '';
    if (!form.hidden) name.focus();
  } } });
  return [plus, form];
}

/**
 * @param {Area} a
 * @param {Added} added
 */
const rolesPart = (folder, a, added) => (a.roles.length ? el('section', {}, el('h2', { text: w.roles }), el('ul', { class: 'roles' }, a.roles.map((c) => el('li', {},
  el('div', {}, titleOf(c), c.says ? el('span', { class: 'soft small', text: c.says }) : null, c.toDo ? el('span', { class: 'soft small to-do', text: w.toDoCount(c.toDo) }) : null),
  named(c.notes) ?? el('span'), book.readOnly ? null : roleAdder(folder, a.folder, c, added))))) : null);

/**
 * What went by and what was written, together, the last one first; or one kind of them.
 * @param {Area} a
 */
function wentByPart(a) {
  const kinds = /** @type {Kind[]} */ (Object.keys(WENT_BY)).filter((k) => a[k].length);
  /** @type {Record<Kind, string>} */
  const names = { events: w.pastEvents, meetings: w.meetings, writing: w.writing, ideas: w.ideas };
  /** @param {DatedNote} n */
  const at = (n) => n.date ?? dayOf(new Date(n.changed));
  const went = kinds.flatMap((kind) => a[kind].map((n) => ({ ...n, kind }))).sort((x, y) => at(y).localeCompare(at(x)));
  if (!went.length) return null;
  /** @param {DatedNote & { kind: Kind }} n */
  const line = (n) => row(n, { before: el('span', { class: 'kind', role: 'img', 'aria-label': names[n.kind], text: WENT_BY[n.kind] }), when: n.date ? shortDay(localDay(n.date)) : when(n.changed), under: [n.cancelled && w.cancelled, n.says].filter(Boolean).join(' · ') });
  const past = el('div', {});
  /** @param {Kind | ''} only */
  const draw = (only) => past.replaceChildren(...firstOnes(el('ul', { class: 'list went-by' }), went.filter((n) => !only || n.kind === only), line, FEW));
  draw('');
  /** @type {(Kind | '')[]} */
  const choices = ['', ...kinds];
  const buttons = kinds.length < 2 ? [] : choices.map((k) => el('button', { type: 'button', class: 'button', value: k, 'aria-pressed': String(!k), on: { click: () => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.value === k));
    draw(k);
  } } }, el('span', { text: k ? names[k] : w.allOfThem }), el('span', { class: 'soft', text: k ? a[k].length : went.length })));
  return el('section', {}, el('h2', { text: w.wentBy }), buttons.length ? el('div', { class: 'choices of-lists', role: 'group', 'aria-label': w.wentBy }, buttons) : null, past);
}

/**
 * One button to make any of what the area has a folder for, and its form.
 * @param {Area} a
 */
function maker(folder, a) {
  const says = el('p', { class: 'status bad', role: 'status' });
  const kind = el('select', { 'aria-label': w.whatKind, hidden: a.makes.length < 2, on: { change: () => fits() } }, a.makes.map((k) => el('option', { value: k, text: w.makes[k] })));
  const name = el('input', { type: 'text', maxlength: 80, 'aria-label': w.noteName, placeholder: w.noteName, autocomplete: 'off' });
  const day = el('input', { type: 'date', 'aria-label': w.itsDay, title: w.itsDay });
  const fits = () => { day.hidden = kind.value !== 'events' && kind.value !== 'meetings'; };
  fits();
  const form = creating(says, async () => {
    location.hash = to.note((await ask('/api/notebook/add-note', { divider: folder, area: a.folder, kind: kind.value, title: name.value, date: day.value })).note) ?? '';
  }, kind, name, day);
  form.setAttribute('aria-label', w.newOne);
  const button = book.readOnly || !a.makes.length ? null : el('button', { type: 'button', class: 'button', text: `+ ${a.makes.length > 1 ? w.newOne : w.makes[a.makes[0]]}`, 'aria-expanded': 'false', on: { click: () => {
    form.hidden = !form.hidden;
    button?.setAttribute('aria-expanded', String(!form.hidden));
    says.textContent = '';
    if (!form.hidden) name.focus();
  } } });
  return { button, form, says };
}

/**
 * An area, all of it.
 * @param {Area} a
 * @param {HTMLElement[] | null} tasks the lists to say beside its name, when it's the only one of the page
 * @param {HTMLElement | false} asCards
 * @param {Sort} sort
 * @param {Added} added
 */
function areaPart(folder, a, tasks, asCards, sort, added) {
  const make = maker(folder, a);
  const glance = [...(a.coming.length ? [el('span', { text: w.comingCount(a.coming.length) })] : []), ...(tasks ?? [])];
  return el('section', { class: 'area' },
    el('div', { class: 'top' }, el('div', {}, el(tasks ? 'h1' : 'h2', { class: 'its-name', text: a.name || nameOf(divider(folder)) }), glance.length ? el('p', { class: 'at-a-glance soft' }, glance) : null), make.button),
    make.form, make.says, named([...(a.main ? [{ note: a.main, name: w.aboutIt }] : []), ...a.notes]),
    comingPart(a, sort), inboxPart(a, sort), projectsPart(a.projects, asCards), rolesPart(folder, a, added), wentByPart(a));
}

/**
 * The task lists of the page, each a link to the tasks' page with that list alone.
 * @param {AreaPage['tasks']} tasks
 * @param {boolean} alone the page has a single area: a single list needs no name
 */
function taskLinks(tasks, alone) {
  const at = book.dividers.find((d) => d.kind === 'tasks');
  return tasks.map((t) => el('a', { href: at ? to.folder(at.folder) : '#/today', text: `${tasks.length > 1 || !alone ? t.name : w.tasks}: ${w.toDoCount(t.open)}`, on: { click: () => { seeList(t.list); } } }));
}

/**
 * `shell`: what notebook.js does for a page: puts it in place, its top with the new note, and the tabs.
 * @param {{ turnTo: Function, folderTop: Function, tabs: Function }} shell
 */
export async function showArea(folder, mine, shell) {
  const body = el('div', {});
  const filed = el('p', { class: 'soft just-filed', role: 'status', tabindex: -1 });

  /** @param {Area} a @returns {Sort} */
  const sortIn = (a) => async (notes, place) => {
    let last;
    try {
      for (const note of notes) {
        last = await ask('/api/notebook/sort', { divider: folder, area: a.folder, note: note.note, to: place.folder });
        book.waiting--;
      }
    } catch (e) {
      // Those that went are there: the page says what is left.
      if (last) await draw();
      throw e;
    }
    filed.replaceChildren(...(notes.length > 1 ? [w.filedAll(notes.length, place.name)] : [`${w.filed(place.name)} `, el('a', { href: to.note(last.note), text: notes[0].name })]));
    await draw();
    return () => (filed.querySelector('a') ?? filed).focus();
  };
  /** @type {Added} */
  const added = async (role, note) => {
    await draw();
    const link = el('a', { href: to.note(note), text: role });
    filed.replaceChildren(`${w.taskAdded} `, link);
    link.focus();
  };

  /** @returns {Promise<AreaPage | null>} null when another page was opened meanwhile */
  const draw = async () => {
    /** @type {AreaPage} */
    const p = await ask(`/api/notebook/area?folder=${encodeURIComponent(folder)}`);
    if (mine !== turn) return null;
    shell.tabs(`in:${folder}`); // the Inbox says how many wait, and some may have just been filed
    const alone = p.areas.length === 1;
    const tasks = taskLinks(p.tasks, alone);
    const withCards = p.areas.find((a) => a.projects.length);
    body.replaceChildren(...[
      alone ? null : el('div', { class: 'top' }, el('h1', { text: nameOf(divider(folder)) }), tasks.length ? el('p', { class: 'at-a-glance' }, tasks) : null),
      ...p.areas.map((a) => areaPart(folder, a, alone ? tasks : null, a === withCards && cardsOrList(folder, body), sortIn(a), added)),
      p.areas.length && p.others.length ? el('h2', { text: w.otherNotes }) : null, ...p.others.map((ch) => chapter(ch)),
      p.areas.length || p.others.length ? null : el('p', { class: 'soft', text: w.empty }),
    ].filter((x) => x !== null));
    return p;
  };
  const p = await draw();
  if (!p) return;
  shell.turnTo(`in:${folder}`, colour(folder), p.areas.length ? null : shell.folderTop(folder), filed, body);
}
