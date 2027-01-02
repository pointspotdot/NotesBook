// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// Today, and another day's note opened as one: its habits, its text to write in, its agenda and tasks (today.ts), who
// was there (todaypeople.js) and what was watched or made (todaymedia.js). It's read again every minute.

import { el } from './core.js';
import { agendaIn, besides, dayParts } from './dayparts.js';
import { habitField, habitPart, habitsLink } from './habitparts.js';
import { inboxPart } from './inboxparts.js';
import { itsPage } from './linearparts.js';
import { ask, book, plans, problem, setBook, turn, w } from './notebookapp.js';
import { dayOf, localDay, locale, longDay, shortDay } from './notebookdates.js';
import { closed, colour, noteOf, obsidian, to, topOf } from './notebooklinks.js';
import { folding, habit } from './notebookparts.js';
import { bin, dayTag, pencil, taskMark, taskWords, whoNames, whoWith } from './taskparts.js';
import { mediaPart } from './todaymedia.js';
import { peoplePart } from './todaypeople.js';

/**
 * @typedef {import('../../../today.ts').TodayView} TodayView
 * @typedef {NonNullable<TodayView['google']>} Plans
 * @typedef {import('../../../today.ts').TodayTask & { pen?: { repeats?: boolean, [more: string]: any }, said?: string }} Task
 * @typedef {Record<string, import('../../../notebookDay.ts').Choice[]>} Choices
 */

/**
 * What the parts of the page do, and which day it is of.
 * @typedef {object} Page
 * @property {boolean} other a day's note opened as one, and not Today
 * @property {boolean} past that day isn't today
 * @property {(what: string, sent: object, from: HTMLElement) => Promise<void>} change sends a tick or a value to the day's note
 * @property {(from?: HTMLElement | null) => Promise<void>} again reads the day again; `from`: what was just changed here
 */

// --- The habits ----------------------------------------------------------------------------------------------

/** A day off for every habit, an illness or a trip: a streak isn't broken by it. @param {Page} page @param {TodayView} d */
function restDay(page, d) {
  if (d.rest === undefined || (book.readOnly && !d.rest)) return null;
  const inside = [el('span', { 'aria-hidden': 'true', text: d.rest ? '💤' : '○' }), w.rest];
  if (book.readOnly) return el('li', { class: 'rest-day' }, inside);
  const button = el('button', { type: 'button', 'data-key': 'rest', title: w.restSays, 'aria-pressed': String(d.rest), on: { click: () => page.change('rest', { rest: !d.rest }, button) } }, inside);
  return el('li', { class: d.rest ? 'rest-day on' : 'rest-day' }, button);
}

/**
 * The habits as chips; below, the parts their notes have for the day, and those that are a text, each with its field or its card, side by side where there is room.
 * @param {Page} page
 * @param {TodayView} d
 * @param {Choices} choices
 */
function habitsPart(page, d, choices) {
  const fields = d.habits.filter((h) => h.input === 'text' && (h.typed || !book.readOnly));
  const chips = d.habits.filter((h) => !fields.includes(h));
  const rest = restDay(page, d);
  return [
    chips.length || rest ? el('ul', { class: 'chips', 'aria-label': w.habits }, chips.map((h) => habit(h, page.change)), rest, chips.length ? habitsLink('li') : null) : null,
    ...d.habits.flatMap((h) => (h.part ? [habitPart(h.name, h.part)] : [])),
    fields.length ? el('div', { class: 'beside' }, fields.map((h) => habitField(h, page.change, choices))) : null,
  ].filter((x) => x !== null);
}

// --- The agenda and the tasks --------------------------------------------------------------------------------

/** @param {Page} page @param {TodayView} d @param {Plans['events'][number]} e */
function eventLine(page, d, e) {
  const from = e.since ? w.since(shortDay(localDay(e.since))) : e.start;
  const time = e.state === 'allDay' ? w.allDay : e.end ? `${from}–${e.end}` : from;
  const title = e.title.trim() || w.noTitle;
  return el('div', { class: `line event ${e.state}` }, el('span', { class: 'time', text: time }),
    el('span', { class: 'what' }, e.uri ? el('a', { href: to.note(noteOf(e.uri)), text: title }) : el('span', { text: title }), e.with?.who.length ? el('span', { class: 'soft small of-whom' }, whoNames(e.with)) : null),
    e.key && !book.readOnly ? whoWith({ date: d.date, other: page.other, event: e.key }, title, e.with, e.repeats, () => page.again()) : null);
}

const soft = (text) => el('p', { class: 'soft', text });
/** For a day that no refresh has read. */
const notRead = () => soft(book.apart ? w.notWrittenYet : w.notRead);

/** @param {Page} page @param {TodayView} d */
function agenda(page, d) {
  if (!book.google) return el('p', { class: 'soft' }, w.noGoogle, ' ', el('a', { href: '#/accounts', text: w.connectGoogle }));
  if (!d.google) return notRead();
  return d.google.events.length ? d.google.events.map((e) => eventLine(page, d, e)) : soft(page.past ? w.noEventsThen : w.noEvents);
}

/**
 * A task: ticked, given to someone, changed or deleted here. On a day that is over it can only be ticked, or changed.
 * @param {Page} page
 * @param {TodayView} d
 * @param {Task} t
 * @param {boolean} late
 */
function taskLine(page, d, t, late) {
  const about = taskWords(t, t.list, t.key, t.recurring);
  const day = !late || !t.due ? null : page.past ? el('span', { class: 'day-tag', text: shortDay(localDay(t.due)) }) : dayTag(t.due, true);
  const row = (...inside) => el('div', { class: 'one task' }, inside, day);
  if (!t.id || book.readOnly) return row(el('div', { class: `line${t.checked ? ' ticked' : ''}` }, taskMark(t), about), itsPage(t));
  const box = el('input', { type: 'checkbox', 'data-key': `task ${t.id}`, on: { change: () => page.change('task', { id: t.id, title: t.said ?? t.title, checked: box.checked }, box) } });
  box.checked = t.checked;
  const repeats = t.recurring || t.pen?.repeats;
  return row(el('label', { class: `line can${t.checked ? ' ticked' : ''}` }, box, about), itsPage(t),
    page.past || t.url || t.checked ? null : whoWith({ date: d.date, id: t.id, title: t.said ?? t.title }, t.title, t.with, repeats, () => page.again()),
    t.pen ? pencil({ ...t.pen, id: t.id }, t.title, (_, from) => page.again(from)) : null,
    page.past || repeats || t.url ? null : bin({ id: t.id, title: t.title, said: t.said }, () => page.again()));
}

/** What is late, and what is for the day, with how many of these are done. @param {Page} page @param {TodayView} d */
function tasks(page, d) {
  if (!plans()) return soft(w.noGoogleTasks);
  if (!d.google) return notRead();
  const { overdue, dueToday } = d.google;
  if (!overdue.length && !dueToday.length) return soft(page.past ? w.noTasksThen : w.noTasks);
  const head = (text, more = '') => el('p', { class: 'small task-head' }, el('strong', { text }), more && el('span', { class: 'soft', text: ` ${more}` }));
  const done = dueToday.filter((t) => t.checked).length;
  return [
    ...(overdue.length ? [head(w.overdue), ...overdue.map((t) => taskLine(page, d, t, true))] : []),
    dueToday.length && (overdue.length || done) ? head(page.past ? w.dueThen : w.dueToday, done ? w.doneOf(done, dueToday.length) : '') : null,
    ...dueToday.map((t) => taskLine(page, d, t, false)),
  ];
}

/** The day's events and tasks, side by side. @param {Page} page @param {TodayView} d */
function plansPart(page, d) {
  // Only today's agenda is written: another day without one has none coming.
  if (page.past && !(plans() && d.google)) return [];
  const g = plans() ? d.google : null;
  const open = g ? [...g.overdue, ...g.dueToday].filter((t) => !t.checked).length : 0;
  const coming = g && !page.past ? g.events.filter((e) => e.state !== 'over').length : 0;
  return [
    d.google?.says ? soft(d.google.says) : null,
    d.google?.missing.length ? el('p', { class: 'soft' }, `${w.missing(d.google.missing.join(', '))} `, el('a', { href: '#/accounts', text: w.accounts })) : null,
    el('div', { class: 'two' }, folding('agenda', w.agenda, coming, agenda(page, d)).box, folding('tasks', w.tasks, open, tasks(page, d)).box),
  ].filter((x) => x !== null);
}

// --- What is linked ------------------------------------------------------------------------------------------

/** The days beside another day, its week and its month: the card at the top of its note links them. @param {string} text */
function nearLinks(note, text) {
  const links = el('div', {});
  const near = /^%% vault-sync:start day %%[^]*?^(.*\[\[.*)$[^]*?^%% vault-sync:end day %%/m.exec(text)?.[1];
  if (near) void ask('/api/notebook/links', { note, text: near }).then((found) => {
    const open = found.filter((l) => !l.locked && !closed(l.note));
    if (open.length) links.replaceChildren(el('h2', { text: w.linked }), el('div', { class: 'links' }, open.map((l) => el('a', { class: colour(topOf(l.note)), href: to.note(l.note), text: l.name }))));
  }, () => {});
  return links;
}

// --- The page ------------------------------------------------------------------------------------------------

/**
 * What notebook.js does for the page of a day, besides what it does for any note opened as a page of its own.
 * @typedef {import('./weekpage.js').Shell & {
 *   tabs: (on: string) => void,
 *   reload: () => void,
 *   everyMinute: (run: () => void) => void,
 * }} Shell
 */

/** Whether something is pressed in these parts: they aren't drawn again under a click that is still being made. @param {HTMLElement[]} parts */
function pressedIn(parts) {
  let held = false;
  for (const part of parts) {
    part.addEventListener('pointerdown', () => {
      held = true;
      addEventListener('pointerup', () => setTimeout(() => { held = false; }, 50), { once: true });
    });
  }
  return async () => { for (let i = 0; held && i < 40; i++) await new Promise((done) => setTimeout(done, 50)); };
}

/**
 * Today; or `other`, a day's note opened as one.
 * @param {number} mine
 * @param {Shell} shell
 * @param {{ note: string, date: string } | null} other
 */
export async function showToday(mine, shell, other = null) {
  const address = `/api/today${other ? `?date=${other.date}` : ''}`;
  // The notebook's own answer has the day's note: after midnight it is another one.
  /** @type {[TodayView, any, Choices]} */
  const [d, now, choices] = await Promise.all([ask(address), ask('/api/notebook'), ask('/api/notebook/choices')]);
  setBook(now);
  /** @type {string} */
  const note = other?.note ?? book.today;
  const past = other !== null && other.date !== dayOf(new Date());
  /** @type {{ text: string | null }} */
  const { text } = await ask(`/api/notebook/note?note=${encodeURIComponent(note)}`);
  if (other && text === null) throw new Error(w.notThere);
  if (mine !== turn) return;

  const topSays = el('p', { class: 'status bad', role: 'status' });
  const top = el('div', {});
  const planned = el('div', {});
  const letGo = pressedIn([top, planned]);
  let changing = 0;
  /** @type {Promise<void>} */
  let before = Promise.resolve();
  /** @type {Page} */
  const page = {
    other: other !== null,
    past,
    // One change after the other, and the day is read again from its note.
    change: (what, sent, from) => {
      changing++;
      before = before.then(async () => {
        try {
          await ask(`/api/notebook/${what}`, { date: d.date, other: other !== null, ...sent });
          topSays.textContent = '';
          await page.again(from);
        } catch (e) {
          const box = /** @type {HTMLInputElement} */ (from);
          if (box.type === 'checkbox') box.checked = !box.checked;
          topSays.textContent = problem(e);
        }
        changing--;
      });
      return before;
    },
    again: async (from = null) => {
      /** @type {TodayView | null} */
      const next = await ask(address).catch(() => null);
      if (!next || mine !== turn) return;
      if (next.date !== d.date || (text === null && next.note)) return shell.reload();
      await letGo();
      // Not while a value is being saved, unless it's what was saved.
      if (from || !changing) draw(next, typing(from));
      void media?.show();
      void people?.show();
    },
  };

  /** Whether a value is being typed, other than `from`. */
  const typing = (from) => {
    const on = /** @type {(HTMLInputElement & { defaultSaid?: string }) | null} */ (document.activeElement);
    return [...top.querySelectorAll('.chips form, form.open')].some((f) => !f.contains(from)) || (on !== null && on !== from && top.contains(on) && on.matches('.said input') && on.value !== on.defaultSaid);
  };
  /** Draws the day as it is now, but the habits when a value is being typed in them; the keyboard stays where it was. @param {TodayView} next */
  const draw = (next, typed = false) => {
    const on = /** @type {HTMLElement | null} */ (document.activeElement);
    const key = on && (top.contains(on) || planned.contains(on)) && (on.dataset.key ?? `habit ${next.habits.find((h) => h.name === on.getAttribute('aria-label'))?.property}`);
    if (!typed) top.replaceChildren(...habitsPart(page, next, choices));
    planned.replaceChildren(...plansPart(page, next));
    if (key) /** @type {HTMLElement[]} */ ([top, planned].flatMap((part) => [...part.querySelectorAll('[data-key]')])).find((x) => x.dataset.key === key)?.focus();
  };
  draw(d);

  const says = el('p', { class: 'status bad', role: 'status' });
  const body = shell.writing(w.dayText, note, says, mine);
  const status = el('span', { class: 'status', role: 'status' });
  const question = el('section', { class: 'ask', hidden: true });
  const media = text === null ? null : mediaPart(mine, other?.date);
  const people = text === null ? null : peoplePart(d.date, mine, other !== null);
  const folder = topOf(note);
  const back = other && shell.wayBack(note);
  const more = back && shell.more(() => [
    ...(book.readOnly ? [] : [{ text: w.addFile, run: () => shell.askFiles(body) }]), { text: w.showEverything, run: () => shell.whole(note) }, { text: w.openObsidian, href: obsidian(note) },
    ...(book.readOnly ? [] : shell.places(note, back))]);
  const rest = el('p', { class: 'soft', hidden: true }, `${w.moreInDay} `, el('button', { type: 'button', class: 'plain', text: w.showEverything, on: { click: () => shell.whole(note) } }));
  const adds = book.readOnly ? [] : [el('button', { type: 'button', class: 'plain small', text: w.addTime, title: 'Ctrl+;', on: { click: () => body.dispatchEvent(new Event('stamp', { cancelable: true })) } }),
    el('button', { type: 'button', class: 'plain small', text: w.addImage, on: { click: () => shell.askImages(body) } })];
  const name = el('h1', { text: other ? longDay(d.date) : localDay(d.date).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase()) });
  shell.turnTo(other ? `in:${folder}` : 'today', other ? `note ${colour(folder)}` : colour('/today'),
    other ? el('div', { class: 'head' }, el('div', { class: 'top' }, back, el('div', { class: 'tools' }, more)), el('div', { class: 'named' }, name)) : name, top, topSays,
    el('div', { class: 'top day-top' }, el('h2', { text: w.theDay }), text === null ? null : el('span', { class: 'inline' }, adds, status)), question,
    text === null ? soft(w.noDay) : el('div', { class: 'day-text' }, body.dom), says, rest, planned, people?.box, media?.box,
    other || !(book.inbox || book.waiting) ? null : inboxPart(mine, () => shell.tabs('today')), other && text !== null ? nearLinks(note, text) : el('div', {}));
  shell.everyMinute(() => document.hidden || void page.again());
  if (text === null) return;

  let kept = '';
  shell.keep({ note, text, split: dayParts, body, status, ask: question, gone: () => (back ? (location.hash = back.hash) : shell.reload()),
    changed: (/** @type {string} */ whole, /** @type {{ before: string, after?: string }} */ parts) => {
      rest.hidden = !other || !(besides(whole) || (past && !(plans() && d.google) && agendaIn(whole)));
      // A habit or a task changed in the note: shown without waiting for the minute.
      const now = parts.before + (parts.after ?? '');
      if (kept && kept !== now) void page.again();
      kept = now;
    } });
}
