// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The pieces of a task's line, the same on every page: its words and list, its day, who it's with, its pencil and its bin.

import { el } from './core.js';
import { ask, book, problem, w } from './notebookapp.js';
import { dayOf, daysTo, localDay, locale, longDay, shortDay } from './notebookdates.js';
import { to } from './notebooklinks.js';
import { page, sayHere, sureTo } from './notebookparts.js';

/** The names of who a line is with, each a link to their note. */
export const whoNames = (its) => (its?.who ?? []).flatMap((x, i) => [i ? ', ' : '', x.note ? el('a', { href: to.note(x.note), text: x.name }) : x.name]).filter(Boolean);

/**
 * Who a task or an event is with, chosen from a small icon at its line's end. `it`: what the service finds it by;
 * `done` when it's closed and something changed.
 */
export const whoWith = (it, title, now, repeats, done) => {
  const button = el('button', { type: 'button', class: 'pencil who', title: w.withWhom, 'aria-label': `${w.withWhom}: ${title}`, 'aria-haspopup': 'dialog', 'data-key': `who ${it.id ?? it.event}`, on: { click: async () => {
    let its = now;
    let changed = false;
    let busy = false;
    const names = el('datalist', { id: 'who-names' });
    const name = el('input', { type: 'text', 'aria-label': w.personName, placeholder: w.personName, list: 'who-names', maxlength: 80, autocomplete: 'off' });
    const here = el('ul', { 'aria-label': w.withWhom });
    const says = el('p', { class: 'soft small', role: 'status' });
    const once = el('input', { type: 'checkbox', on: { change: () => void send({ once: once.checked }) } });
    /** @type {{ known: string[], makes: boolean }} */
    let known = { known: [], makes: false };
    const draw = () => {
      const all = its?.who ?? [];
      here.hidden = !all.length;
      here.replaceChildren(...all.map((x) => el('li', {}, x.name, el('button', { type: 'button', class: 'take-out', 'aria-label': w.takeOutOne(x.name), title: w.takeOutOne(x.name), text: '×', on: { click: () => void send({ remove: x.link }) } }))));
      names.replaceChildren(...known.known.filter((n) => !all.some((x) => x.name.toLowerCase() === n.toLowerCase())).map((n) => el('option', { value: n })));
      once.checked = its?.once === true;
    };
    const send = async (sent) => {
      if (busy) return;
      busy = true;
      try {
        const got = await ask('/api/notebook/who', { ...it, ...sent });
        if (got.unknown) {
          const as = (text, how) => el('button', { type: 'button', class: 'plain', text, on: { click: () => void send({ ...sent, how }) } });
          says.replaceChildren(`${w.noPerson(sent.name.trim())} `, ...[known.makes ? as(w.makePerson, 'make') : null, ' ', as(w.onlyName, 'name')].filter((x) => x !== null));
        } else {
          its = got.with;
          changed = true;
          if (sent.name) name.value = '';
          says.replaceChildren();
          draw();
          name.focus();
        }
      } catch (e) {
        says.textContent = problem(e);
        draw();
      }
      busy = false;
    };
    const box = el('div', { class: 'who-box', popover: 'auto', role: 'dialog', 'aria-label': `${w.withWhom}: ${title}`, on: { toggle: async (e) => {
      if (e.newState !== 'closed') return;
      box.remove();
      if (changed) await done();
      page.querySelector(`[data-key="${CSS.escape(button.dataset.key ?? '')}"]`)?.focus();
    } } }, here, el('form', { on: { submit: (e) => {
      e.preventDefault();
      if (name.value.trim()) void send({ name: name.value });
    } } }, name, names), repeats ? el('label', { class: 'soft small' }, once, w.onlyThisTime) : null, says);
    draw();
    page.append(box);
    box.showPopover();
    const at = button.getBoundingClientRect();
    const high = box.offsetHeight;
    box.style.left = `${Math.max(8, Math.min(at.right - box.offsetWidth, innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${at.bottom + high + 8 > innerHeight && at.top > high ? at.top - high : at.bottom - 6}px`;
    name.focus();
    known = await ask('/api/notebook/with').catch(() => known);
    draw();
  } } });
  return button;
};

/** A task's title. One that is only emojis isn't crossed out when done, which would hide it: it fades. */
export const titled = (title) => el('span', { class: /\p{L}|\p{N}/u.test(title) ? '' : 'signs', text: title });

/** A list's colour is its place among the synced ones: the same on every page, and on the phone. */
export const listDot = (key) => {
  const at = (book.taskLists ?? []).indexOf(key);
  return el('span', { class: `list-dot${at < 0 ? '' : ` l${at % 8}`}`, 'aria-hidden': 'true' });
};

/** What a task says, and its list below. `more`: said after the list. */
export const taskWords = (t, list, key, repeats, more = []) => el('span', { class: 'what' }, titled(t.title),
  el('span', { class: 'soft small of-list' }, listDot(key), list, repeats && el('span', { class: 'repeats', role: 'img', 'aria-label': w.repeats, title: w.taskRepeats, text: '↻' }), t.with?.who.length ? el('span', { class: 'of-whom' }, '· ', whoNames(t.with)) : null, ...more));

export const taskMark = (t) => el('span', { class: 'mark', role: 'img', 'aria-label': t.checked ? w.done : w.toDo, text: t.checked ? '✓' : '○' });

/** A task's day, said as near as it is. */
export const dayTag = (date, late) => {
  const n = daysTo(date);
  const said = late && n > -31 || n === 1 ? new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(n, 'day')
    : n > 1 && n < 14 ? localDay(date).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }) : shortDay(localDay(date));
  return el('span', { class: `day-tag${late ? ' late' : ''}`, title: longDay(date), text: said });
};

/** The days a task is most often given: [name, YYYY-MM-DD]. Next week is its Monday. */
export const nearDays = () => {
  const on = (n) => dayOf(new Date(new Date().setHours(12, 0, 0, 0) + n * 86_400_000));
  return [[w.today, on(0)], [w.tomorrow, on(1)], [w.nextWeek, on((8 - new Date().getDay()) % 7 || 7)], [w.noDate, '']];
};

/** The pencil of a task still to do, in its list's note. `was`: { id, list, title, due, repeats } there; `done` gets the lists' page as it is then. */
export const pencil = (was, name, done) => {
  const button = el('button', { type: 'button', class: 'pencil', title: w.changeIt, 'aria-label': `${w.changeIt}: ${name}`, 'data-key': `pencil ${was.id}`, on: { click: () => {
    if (was.repeats) return sayHere(w.taskRepeats);
    const title = el('input', { type: 'text', maxlength: 500, value: was.title, autocomplete: 'off' });
    const due = el('input', { type: 'date', value: was.due ?? '', on: { input: () => near() } });
    const quick = el('div', { class: 'choices near-days', role: 'group', 'aria-label': w.dueOn }, nearDays().map(([text, date]) => el('button', { type: 'button', class: 'button small', value: date, text, title: date ? longDay(date) : null, on: { click: () => {
      due.value = date;
      near();
    } } })));
    const near = () => {
      for (const b of quick.querySelectorAll('button')) b.setAttribute('aria-pressed', String(!due.validity.badInput && b.value === due.value));
    };
    near();
    const says = el('p', { class: 'status bad', role: 'status' });
    const save = el('button', { class: 'button main', text: w.save });
    const cancel = el('button', { type: 'button', class: 'button', text: w.cancel, on: { click: () => box.close() } });
    const submit = async (e) => {
      e.preventDefault();
      if (save.disabled) return;
      // A day half written isn't one taken out.
      if (due.validity.badInput) return void due.reportValidity();
      save.disabled = cancel.disabled = true;
      try {
        const now = await ask('/api/notebook/change-task', { list: was.list, id: was.id, was: { title: was.title, due: was.due ?? '' }, title: title.value, due: due.value });
        box.close();
        await done(now, button);
      } catch (err) {
        says.textContent = problem(err);
      }
      save.disabled = cancel.disabled = false;
    };
    const box = el('dialog', { class: 'sure place-note', 'aria-label': w.changeTask, on: { cancel: (e) => save.disabled && e.preventDefault(), close: () => box.remove() } },
      el('h2', { text: w.changeTask }), el('form', { on: { submit } }, el('label', {}, w.taskWords, title), quick, el('label', {}, w.otherDay, due), says, el('div', { class: 'choices' }, save, cancel)));
    page.append(box); // where the notebook's own look is
    box.showModal();
    title.focus();
  } } });
  return button;
};

/** The bin of a Google task: asks first, then the refresh deletes it there. Not for one that repeats, nor for Linear's. `t`: { id, list, title }, without a list as the day has it. */
export const bin = (t, done) => {
  const button = el('button', { type: 'button', class: 'pencil bin', title: w.inboxDelete, 'aria-label': `${w.inboxDelete}: ${t.title}`, on: { click: async () => {
    if (!(await sureTo(w.deleteTask, [t.title, w.deleteTaskText], w.inboxDelete))) return button.focus();
    button.disabled = true;
    try {
      const now = await ask('/api/notebook/delete-task', { list: t.list, id: t.id, title: t.said ?? t.title });
      await done(now);
      sayHere(w.taskDeleted(t.title));
    } catch (e) {
      sayHere(problem(e));
      button.disabled = false;
    }
  } } });
  return button;
};
