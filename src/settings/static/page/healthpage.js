// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The health page (notebookHealth.ts): the last seven days, the habits, the cycle, the month with its workouts, the plan,
// the medication and the appointments. Each part is a function that makes its piece of the page; showHealth, at the end,
// reads the page and puts them together.

import { el } from './core.js';
import { ask, book, problem, setLive, turn, w } from './notebookapp.js';
import { dayOf, localDay, locale, longDay, monthName, shortDay } from './notebookdates.js';
import { colour, to } from './notebooklinks.js';
import { forWriting } from './notewriting.js';
import { saidWords } from './saidwords.js';
import { asking, emptyDay, failed, folded, habit, keepsTyped, monthGrid, months, monthSteps, row } from './notebookparts.js';

/**
 * @typedef {Awaited<ReturnType<typeof import('../../../notebookHealth.ts').readHealth>>} Health
 * @typedef {Awaited<ReturnType<typeof import('../../../notebookHealth.ts').readHealthMonth>>} Month
 * @typedef {ReturnType<typeof keepsTyped>} Typed
 */
/**
 * What every part is given: the page as it was read, its section, its turn, what is typed straight into the notes, the
 * line that says how that went, and `again`, which shows the page anew with what is being typed on it kept.
 * @typedef {{ p: Health, folder: string, mine: number, typed: Typed, says: HTMLElement, again: () => Promise<void>, openBook: (book: string, page: string | undefined, folder: string) => void }} Page
 */

// --- Numbers and small pieces --------------------------------------------------------------------------------

const today = () => dayOf(new Date());
const hours = (n) => `${n.toLocaleString(locale(), { maximumFractionDigits: 1 })} h`;
const steps = (n) => Math.round(n).toLocaleString(locale(), { useGrouping: true });
const lasting = (minutes) => [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');
const capital = (text) => text.replace(/^./, (c) => c.toUpperCase());

const input = (name, attrs = {}) => el('input', { type: 'text', maxlength: 100, 'aria-label': name, placeholder: name, autocomplete: 'off', ...attrs });
const dayInput = (value) => el('input', { type: 'date', 'aria-label': w.itsDay, title: w.itsDay, value });
const openNote = (note) => el('a', { class: 'small open-note', href: to.note(note), text: w.openNote });
const nothing = () => el('p', { class: 'soft', text: w.emptySheet });
const saidLines = (lines) => el('ul', { class: 'said-lines' }, lines);
/** A part of the page, with the way to its note. */
const part = (name, note, ...inside) => el('section', {}, el('h2', {}, name, note ? openNote(note) : null), ...inside);
const table = (t) => el('div', { class: 'wide-table' }, el('table', { class: 'plain-table' },
  el('thead', {}, el('tr', {}, t.head.map((h) => el('th', { scope: 'col', text: h })))),
  el('tbody', {}, t.rows.map((r) => el('tr', {}, t.head.map((_, i) => el('td', { text: r[i] ?? '' })))))));

/** A button that does its thing once: off meanwhile, and on again with the reason in `wrong` when it fails. */
const does = (attrs, wrong, act) => el('button', { type: 'button', ...attrs, on: { click: async (e) => {
  const button = e.currentTarget;
  button.disabled = true;
  try {
    await act();
  } catch (err) {
    button.disabled = false;
    wrong.textContent = problem(err);
  }
} } });

// --- The last seven days -------------------------------------------------------------------------------------

/** Seven days as bars, with the habit's own marks as lines. A day with nothing recorded is empty, not zero. */
function weekBars(name, week, valueOf, says, marks, extra = (_) => []) {
  const values = week.map(valueOf);
  const known = values.filter((v) => v !== undefined);
  const most = Math.max(1, ...known, ...marks.map((m) => m.at)) * 1.08;
  const lines = marks.map((m) => {
    const line = el('span', { class: 'bar-mark' }, el('span', { text: `${m.name} ${says(m.at)}` }));
    line.style.setProperty('--at', String(m.at / most));
    return line;
  });
  const bars = week.map((d, i) => {
    const more = extra(d);
    const said = [longDay(d.date), values[i] === undefined ? w.notRecorded : says(values[i]), ...more].join(' · ');
    const bar = el('span', { class: 'bar-fill' });
    if (values[i] !== undefined) bar.style.setProperty('--at', String(values[i] / most));
    return el('li', { class: d.date === today() ? 'bar-now' : '' }, el(d.note ? 'a' : 'span', { ...(d.note ? { href: to.note(d.note) } : { tabindex: 0, role: 'img' }), class: 'bar-day', 'aria-label': said, title: said },
      el('span', { class: 'bar-room' }, values[i] === undefined ? null : bar, el('span', { class: 'bar-value', text: values[i] === undefined ? '–' : says(values[i]).replace(/ h$/, '') })),
      el('span', { text: localDay(d.date).toLocaleDateString(locale(), { weekday: 'short' }).slice(0, 3) }), el('span', { class: 'bar-did', 'aria-hidden': 'true', text: '●'.repeat(Math.min(more.length, 4)) })));
  });
  const mean = known.reduce((a, b) => a + b, 0) / known.length;
  return el('section', { class: 'bar-chart' }, el('h3', { text: name }),
    el('p', { class: 'soft small', text: known.length ? w.meanOf(says(mean), known.length, week.length) : w.noneRecorded }),
    el('div', { class: 'bar-plot' }, ...lines, el('ul', {}, bars)));
}

/** The habits about health, as on Today. `day`: today as Today reads it, or null. */
function habitChips({ p, mine }, day) {
  const chips = el('ul', { class: 'chips', 'aria-label': w.habits });
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const fill = (d) => chips.replaceChildren(...d.habits.filter((h) => p.habits.includes(h.property) && h.input !== 'text').map((h) => habit(h, async (_, sent) => {
    try {
      await ask('/api/notebook/habit', { date: d.date, ...sent });
      const next = await ask('/api/today');
      if (mine !== turn) return;
      wrong.textContent = '';
      fill(next);
      /** @type {HTMLElement | null} */ (chips.querySelector(`[data-key="habit ${sent.property}"]`))?.focus();
    } catch (e) {
      wrong.textContent = problem(e);
    }
  })));
  if (day) fill(day);
  return [chips.children.length ? chips : null, wrong];
}

/** @param {Page} page */
function weekPart(page, day) {
  const { week, marks } = page.p;
  return el('section', {}, el('h2', { text: w.lastWeek }), ...habitChips(page, day),
    el('div', { class: 'pair' }, weekBars(w.stepsName, week, (d) => d.steps, steps, marks.steps, (d) => d.workouts), weekBars(w.sleepName, week, (d) => d.sleep, hours, marks.sleep)),
    week.some((d) => d.workouts.length) ? el('p', { class: 'soft small', text: `● ${w.aWorkout}` }) : null);
}

// --- The month, its workouts and its note --------------------------------------------------------------------

/** How much energy a workout had, 1 to 5; the same number again takes it away. */
function energyPick(x, says) {
  const buttons = [1, 2, 3, 4, 5].map((n) => el('button', { type: 'button', 'aria-label': `${w.energy} ${n}/5`, text: String(n), on: { click: async () => {
    const next = x.energy === n ? 0 : n;
    try {
      await ask('/api/notebook/training', { date: x.date, n: x.n ?? 0, energy: next });
      x.energy = next;
      x.n ??= 0;
      press();
      if (says.previousElementSibling === group) says.textContent = '';
    } catch (e) {
      says.className = 'status bad';
      says.textContent = problem(e);
      group.after(says);
    }
  } } }));
  const press = () => buttons.forEach((b, i) => {
    b.setAttribute('aria-pressed', String(x.energy === i + 1));
    b.classList.toggle('up-to', i < (x.energy ?? 0));
  });
  press();
  const group = el('div', { class: 'energy', role: 'group', 'aria-label': w.energy }, el('span', { class: 'soft small', text: w.energy }), buttons);
  return group;
}

/**
 * What the phone recorded and a workout of the plan, as one entry of the log.
 * @param {Page} page
 */
function planJoin({ p, folder, again }, x) {
  const names = (p.routine?.plan ?? []).map((y) => y.name);
  // A workout of the plan written by itself, on a day the phone recorded too.
  const own = x.beside && names.find((y) => y.toLowerCase() === x.title.toLowerCase());
  if (book.readOnly || !(own || (x.record && (names.length || x.plan)))) return null;
  const wrong = el('span', { class: 'status bad', role: 'alert' });
  const join = async (name, on) => {
    on.disabled = true;
    wrong.textContent = '';
    try {
      await ask('/api/notebook/plan-join', { divider: folder, date: x.date, n: x.n ?? 0, name, was: x.words });
      await again();
    } catch (e) {
      on.disabled = false;
      if (!own) on.value = x.plan ?? '';
      wrong.textContent = problem(e);
    }
  };
  if (own) return el('div', { class: 'plan-join' }, el('button', { type: 'button', class: 'button small', text: w.joinRecord(x.beside), on: { click: (e) => void join(own, e.target) } }), wrong);
  const pick = el('select', { 'aria-label': w.joinedTo, on: { change: () => void join(pick.value, pick) } },
    el('option', { value: '', text: x.plan ? w.notJoined : w.joinPlan }), [...new Set([...(x.plan ? [x.plan] : []), ...names])].map((y) => el('option', { value: y, text: y })));
  pick.value = x.plan ?? '';
  return el('div', { class: 'plan-join' }, pick, wrong);
}

/** A workout of the month. Without a training log there is nothing to write in. */
function workoutRow(page, log, x) {
  const day = localDay(x.date).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' });
  const energy = !log ? null : book.readOnly ? (x.energy ? el('span', { class: 'soft', text: `${w.energy} ${x.energy}/5` }) : null) : energyPick(x, page.says);
  return el('li', { class: 'workout' },
    el('div', { class: 'workout-top' }, el('span', { class: 'soft', text: day }), el('strong', { text: x.title || w.aWorkout }), energy),
    log ? planJoin(page, x) : null,
    log ? page.typed.field(w.howItWent, x.words, async (words, was) => {
      await ask('/api/notebook/training', { date: x.date, n: x.n ?? 0, words, was });
      x.n ??= 0;
      x.words = words;
    }, true) : null);
}

/** The month's days on a calendar, with what each one had. */
function monthDays(m, pickEmpty) {
  const sum = (x) => [w.workoutsCount(x.sessions), x.minutes && lasting(x.minutes)].filter(Boolean).join(' · ');
  const days = m.days.map((d) => ({
    date: d.date, note: d.note,
    text: [d.period && '🩸', d.workouts.length && `🏋️ ${d.workouts.length}`, d.steps !== undefined && `👣 ${steps(d.steps)}`, d.sleep !== undefined && `😴 ${hours(d.sleep)}`].filter(Boolean).join('\n'),
    said: [d.period && w.period, ...d.workouts, d.steps !== undefined && `${w.stepsName} ${steps(d.steps)}`, d.sleep !== undefined && `${w.sleepName} ${hours(d.sleep)}`].filter(Boolean).join(', '),
  }));
  return [
    el('p', {}, el('strong', { text: sum(m) }), el('span', { class: 'soft', text: ` — ${monthName(m.before.month)}: ${sum(m.before)}` })),
    monthGrid(m.month, days, pickEmpty),
    el('p', { class: 'soft small', text: [`🏋️ ${w.workouts}`, `👣 ${w.stepsName}`, `😴 ${w.sleepName}`, m.days.some((d) => d.period) && `🩸 ${w.period}`].filter(Boolean).join(' · ') }),
  ];
}

function monthWorkouts(page, m) {
  const rows = (these) => these.map((x) => workoutRow(page, m.log, x));
  const list = el('ul', { class: 'workouts' }, rows(m.workouts.slice(0, 5)));
  const all = m.workouts.length > 5 ? el('button', { type: 'button', class: 'plain', text: w.wholeMonth, on: { click: () => {
    list.append(...rows(m.workouts.slice(5)));
    all?.remove();
  } } }) : null;
  return [el('h2', {}, w.workouts, m.log ? openNote(m.log) : null), m.workouts.length ? list : el('p', { class: 'soft', text: w.noWorkouts }), all].filter((x) => x !== null);
}

/** What the month's own note asks for: its measures, and how it felt. */
function monthNote({ typed }, m) {
  const own = m.own;
  if (!own) return [];
  const fill = (sent) => (value, was) => ask('/api/notebook/month-note', { note: own.note, ...sent, value, was });
  return [el('h2', {}, w.monthNotes(monthName(m.month)), openNote(own.note)),
    el('div', { class: 'measures' }, own.fields.map((f) => el('label', {}, el('span', { text: f.name }), typed.field(f.name, f.value, fill({ field: f.name }))))),
    own.felt === null ? null : el('label', { class: 'felt' }, el('span', { text: w.howFelt }), typed.field(w.howFelt, own.felt, fill({}), true))].filter((x) => x !== null);
}

/**
 * The month, and the ways to another one. Its pieces go in three places of the page.
 * @param {Page} page
 */
function monthPart(page) {
  const { folder, mine, typed } = page;
  const thisMonth = today().slice(0, 7);
  const title = el('h2', { 'aria-live': 'polite' });
  const [grid, under, workouts, note] = [el('div', {}), el('div', {}), el('div', {}), el('div', {})];
  /** @param {Month} m */
  const draw = (m) => {
    months.set(folder, m.month);
    title.textContent = monthName(m.month);
    back.disabled = after.disabled = m.month === thisMonth;
    under.replaceChildren();
    grid.replaceChildren(...monthDays(m, (date) => under.replaceChildren(emptyDay(date))));
    workouts.replaceChildren(...monthWorkouts(page, m));
    note.replaceChildren(...monthNote(page, m));
  };
  const steps = monthSteps(page.p.month.month, mine, {
    /** @returns {Promise<Month | null>} null when what was typed couldn't be kept */
    read: async (month) => ((await typed.settle()) ? ask(`/api/notebook/health-month?month=${month}`) : null),
    draw,
    wrong: (e) => under.replaceChildren(failed(e)),
    last: thisMonth,
  });
  const arrow = (text, label, n) => el('button', { type: 'button', class: 'button arrow', 'aria-label': label, title: label, text, on: { click: () => void steps.by(n) } });
  const after = arrow('›', w.monthAfter, 1);
  const back = el('button', { type: 'button', class: 'button', text: w.thisMonth, on: { click: () => void steps.go(thisMonth) } });
  draw(page.p.month);
  return { calendar: [el('div', { class: 'month' }, arrow('‹', w.monthBefore, -1), title, after, back), el('div', { class: 'health-month' }, grid), under], workouts, note };
}

// --- The habits and the cycle --------------------------------------------------------------------------------

/**
 * The habits' last seven days, and the tasks followed as one.
 * @param {Page} page
 */
function habitsPart({ p, again }) {
  if (!p.ticks.length && book.readOnly) return null;
  const days = p.week.map((d) => d.date);
  const letter = (d) => localDay(d).toLocaleDateString(locale(), { weekday: 'short' }).slice(0, 1).toUpperCase();
  const task = el('select', { 'aria-label': w.whichTask });
  const following = asking(w.followTask, async () => {
    await ask('/api/notebook/follow', { title: task.value });
    await again();
  }, task);
  // The tasks are read when they are asked for the first time.
  following.button?.addEventListener('click', async () => {
    if (following.form.hidden || task.options.length) return;
    try {
      const all = await ask('/api/notebook/follow');
      const group = (label, repeats) => {
        const its = all.filter((t) => t.repeats === repeats);
        return its.length ? el('optgroup', { label }, its.map((t) => el('option', { value: t.title, text: t.title }))) : null;
      };
      task.append(...[el('option', { value: '', text: all.length ? w.whichTask : w.noTaskToFollow }), group(w.repeating, true), group(w.onlyOnce, false)].filter((x) => x !== null));
      task.focus();
    } catch (e) {
      following.wrong.textContent = problem(e);
    }
  });
  const unfollow = (t) => does({ class: 'take-out', 'aria-label': w.unfollow(t.name), title: w.unfollow(t.name), text: '×' }, following.wrong, async () => {
    await ask('/api/notebook/follow', { title: t.name, off: true });
    await again();
  });
  const ticks = (t) => el('li', {},
    el('span', { class: 'seven-name' }, el('strong', { text: t.name }), el('span', { class: 'soft small', text: `${w.ofSeven(t.days.filter(Boolean).length)} · ${w.thisMonthToo(t.month)}` })),
    el('span', { class: 'seven', role: 'img', 'aria-label': days.map((d, i) => `${longDay(d)}: ${t.days[i] === null ? w.notRecorded : t.days[i] ? w.done : w.notYet}`).join(', ') },
      t.days.map((x, i) => el('span', { class: x ? 'yes' : x === null ? 'none' : '', title: longDay(days[i]), text: letter(days[i]) }))),
    t.task && !book.readOnly ? unfollow(t) : null);
  return el('section', {}, el('h2', { text: w.theHabits }),
    p.ticks.length ? el('ul', { class: 'seven-days' }, p.ticks.map(ticks)) : null,
    following.button, following.form, following.wrong,
    book.readOnly ? null : el('p', { class: 'small' }, el('a', { href: '#/habits', text: w.linkHabit })));
}

const addDays = (day, n) => {
  const d = localDay(day);
  d.setDate(d.getDate() + n);
  return dayOf(d);
};

/** The first and the last day of a period, up to today; the last never before the first. */
function periodEnds(from, to) {
  const now = today();
  const [first, last] = [dayInput(from), dayInput(to)];
  for (const [box, name] of /** @type {const} */ ([[first, w.firstDay], [last, w.lastDay]])) {
    box.max = now;
    box.title = name;
    box.setAttribute('aria-label', name);
  }
  first.addEventListener('change', () => { if (last.value < first.value) last.value = first.value; });
  const boxes = [[w.firstDay, first], [w.lastDay, last]].map(([name, box]) => el('label', { class: 'dated' }, el('span', { text: name }), box));
  return { first, last, boxes };
}

/**
 * The form that writes the days of a period, or takes them away. Its last day is suggested from how many days one usually
 * lasts, until one is chosen.
 */
function periodForm(again, lasts) {
  const now = today();
  const { first, last, boxes } = periodEnds(now, now);
  const usual = el('p', { class: 'soft small period-usual', role: 'status' });
  let chosen = false;
  last.addEventListener('change', () => { chosen = true; });
  const suggest = () => {
    const adding = !had.value && Boolean(lasts && first.value);
    const end = adding ? addDays(first.value, lasts - 1) : '';
    if (adding && !chosen) last.value = end < now ? end : now;
    usual.hidden = !adding;
    usual.textContent = adding ? w.usualDays(lasts, shortDay(localDay(end))) : '';
  };
  const had = el('select', { 'aria-label': w.period }, el('option', { value: '', text: w.hadIt }), el('option', { value: 'off', text: w.notIt }));
  first.addEventListener('change', suggest);
  had.addEventListener('change', suggest);
  suggest();
  const period = asking(w.addPeriod, async () => {
    await ask('/api/notebook/period', { from: first.value, to: last.value, ...(had.value ? { off: true } : {}) });
    await again();
  }, had, ...boxes, usual);
  period.form.classList.add('period-form');
  return period;
}

/** One of the last periods; with `change`, its first and last days can be others. */
function periodRow(x, change, again) {
  const says = x.start === x.end ? shortDay(localDay(x.start)) : `${shortDay(localDay(x.start))} – ${shortDay(localDay(x.end))}`;
  const days = Math.round((localDay(x.end).getTime() - localDay(x.start).getTime()) / 86_400_000) + 1;
  const said = el('span', {}, says, el('span', { class: 'soft', text: ` · ${w.daysLong(days)}` }));
  if (!change || book.readOnly) return el('li', {}, said);
  const { first, last, boxes } = periodEnds(x.start, x.end);
  const { button, form, wrong } = asking(w.changeIt, async () => {
    await ask('/api/notebook/period', { from: first.value, to: last.value, was: { from: x.start, to: x.end } });
    await again();
  }, ...boxes);
  form.classList.add('period-form');
  button?.setAttribute('aria-label', w.changePeriod(says));
  return el('li', {}, said, button, form, wrong);
}

/** Where the cycle is: its day, when the next one should come, and by how much it is late. */
function cycleNow(c) {
  if (!c.day) return null;
  const now = today();
  const late = c.next && c.next < now ? Math.round((localDay(now).getTime() - localDay(c.next).getTime()) / 86_400_000) : 0;
  return el('p', { class: 'cycle-now' }, el('strong', { text: c.periodDay ? w.periodDay(c.periodDay, c.periodDay <= c.lasts ? c.lasts : 0) : w.cycleDay(c.day) }),
    c.next ? el('span', { class: 'soft', text: ` · ${w.nextOne(shortDay(localDay(c.next)))}${late ? ` (${w.lateBy(late)})` : c.lasts ? `, ${w.forAbout(c.lasts)}` : ''}` }) : null);
}
const cycleBar = (c) => el('div', { class: 'cycle-bar', role: 'img', 'aria-label': w.cycleBar(c.day, c.length, c.bleeding) },
  Array.from({ length: Math.max(c.length, c.day) }, (_, i) => el('span', { class: [i < c.bleeding ? 'on' : '', i + 1 === c.day ? 'now' : ''].join(' ').trim() })));

/**
 * Not everyone has one: it can be hidden, from everywhere, and nothing written is lost.
 * @param {Page} page
 */
function cyclePart({ p, again }) {
  const c = p.course;
  if (!c) return null;
  const period = periodForm(again, c.lasts);
  const went = (name, x) => {
    const said = [x?.sleep !== undefined && w.sleepIs(hours(x.sleep)), x?.energy !== undefined && w.energyIs(x.energy.toLocaleString(locale()))].filter(Boolean).join(' · ');
    return said ? el('li', {}, el('span', { text: name }), el('span', { class: 'soft', text: said })) : null;
  };
  const both = [went(w.duringIt, c.during), went(w.otherDays, c.others)];
  const hiding = (hidden, label, name) => el('button', { type: 'button', class: `plain small${hidden ? ' open-note' : ''}`, 'aria-label': name, text: label, on: { click: async (e) => {
    e.target.disabled = true;
    try {
      await ask('/api/notebook/cycle', { hidden });
      if (!hidden) return void await again();
      const back = hiding(false, w.showAgain, w.showAgain);
      section.replaceChildren(el('h2', { text: w.cycle }), el('p', { class: 'soft', role: 'status', text: w.cycleHidden }), back);
      back.focus();
    } catch (err) {
      e.target.disabled = false;
      period.wrong.textContent = problem(err);
      if (!period.wrong.isConnected) section.append(period.wrong);
    }
  } } });
  const section = el('section', {}, el('h2', {}, w.cycle, book.readOnly ? null : hiding(true, w.hideIt, w.hideCycle)),
    cycleNow(c),
    c.day && c.length ? cycleBar(c) : null,
    c.periods.length ? [el('p', { class: 'soft small', text: `${w.lastOnes}${c.length ? ` · ${w.cyclesOf(c.length)}` : ''}` }), el('ul', { class: 'periods' }, c.periods.map((x) => periodRow(x, c.property, again)))] : el('p', { class: 'soft', text: w.noPeriods }),
    c.phoneHasNone ? el('p', { class: 'soft small', text: w.phoneHasNone }) : null,
    c.length ? null : el('p', { class: 'soft small', text: w.needTwo }),
    // Only with both to look at: one alone says nothing.
    both.every(Boolean) ? el('ul', { class: 'went' }, both) : null,
    c.property ? [period.button, period.form, period.wrong] : book.readOnly ? null : el('p', { class: 'small' }, `${w.chooseProperty} `, el('a', { href: '#/structure', text: w.toCycle })));
  return section;
}

// --- The plan ------------------------------------------------------------------------------------------------

/** Monday first, each with its number as in Date. */
const weekdays = () => [1, 2, 3, 4, 5, 6, 0].map((d) => ({ d, long: new Date(2024, 0, d || 7).toLocaleDateString(locale(), { weekday: 'long' }) }));

/**
 * A form for a new workout of the plan, or for the one at `at`.
 * @param {Page} page
 * @param {NonNullable<Health['routine']>['plan'][number]} [x]
 * @param {number} [at]
 */
function workoutForm({ folder, again }, label, x, at) {
  const name = input(w.workoutName, { maxlength: 80, value: x?.name ?? '' });
  const boxes = weekdays().map(({ d, long }) => ({ d, box: el('input', { type: 'checkbox', value: String(d), checked: Boolean(x?.days.includes(d)) }), long }));
  const time = input(w.planHour, { maxlength: 13, value: x?.time ?? '' });
  const exercises = el('textarea', { rows: 5, maxlength: 5000, 'aria-label': w.exercisesHint, placeholder: w.exercisesHint, value: x?.exercises.join('\n') ?? '' });
  const made = asking(label, async () => {
    await ask('/api/notebook/plan', { divider: folder, ...(x ? { at, was: x.name } : {}), name: name.value, days: boxes.filter(({ box }) => box.checked).map(({ d }) => d), time: time.value.trim(), exercises: exercises.value });
    await again();
  }, name, el('fieldset', { class: 'day-boxes' }, el('legend', { class: 'soft small', text: w.planDays }), boxes.map(({ box, long }) => el('label', { class: 'day-box' }, box, el('span', { text: long.slice(0, 3), title: long })))), time, exercises,
  x ? el('button', { type: 'button', class: 'button', text: w.takeOut, on: { click: async () => {
    try {
      await ask('/api/notebook/plan', { divider: folder, at, was: x.name, remove: true });
      await again();
    } catch (e) { made.wrong.textContent = problem(e); }
  } } }) : '');
  made.form.classList.add('workout-form');
  return made;
}

/** A workout of the plan: a line, open on its day. */
function plannedRow(page, x, at) {
  const { folder, again } = page;
  const now = x.days.includes(new Date().getDay()) && !x.done;
  const change = workoutForm(page, w.changeWorkout, x, at);
  change.button?.classList.remove('adds');
  const did = book.readOnly || x.done?.date === today() ? null : does({ class: `button small${now ? ' main' : ''}`, text: w.didIt }, change.wrong, async () => {
    await ask('/api/notebook/plan-done', { divider: folder, name: x.name, date: today() });
    await again();
  });
  const { open } = forWriting(page.p.routine?.note ?? '', change.wrong, page.mine, page.openBook);
  const short = (day) => day.replace(/-feira$/, '');
  const names = x.days.map((d) => short(weekdays().find((y) => y.d === d)?.long ?? '')).join(', ');
  return el('li', { class: x.done ? 'done' : '' }, el('details', { open: now },
    el('summary', {}, el('span', { class: 'plan-sign', 'aria-hidden': 'true', text: x.done ? '✓' : '○' }), el('span', { class: 'plan-name' }, el('strong', { text: x.name }), el('span', { class: 'soft small', text: [capital(names || w.anyDay), x.time].filter(Boolean).join(' · ') })),
      x.done ? el('span', { class: 'soft small', text: [w.doneOn(short(localDay(x.done.date).toLocaleDateString(locale(), { weekday: 'long' }))), x.done.energy && `${w.energy.toLowerCase()} ${x.done.energy}/5`].filter(Boolean).join(' · ') }) : null),
    x.links?.length ? el('div', { class: 'plan-links' }, x.links.map((l) => el('p', {}, saidWords(l, open)))) : null,
    x.exercises.length ? saidLines(x.exercises.map((e) => el('li', {}, saidWords(e, open)))) : el('p', { class: 'soft', text: w.noExercises }),
    el('div', { class: 'plan-does' }, did, change.button), change.form, change.wrong));
}

/** A plan in blocks: the next one starts after saying what happens to this one. */
function nextBlock({ folder, again }, next) {
  if (!next || book.readOnly) return null;
  const wrong = el('p', { class: 'status bad', role: 'status' });
  const show = (on) => { sure.hidden = !on; button.setAttribute('aria-expanded', String(on)); };
  const button = el('button', { type: 'button', class: 'button small', text: w.nextBlock, 'aria-expanded': 'false', on: { click: () => show(sure.hidden) } });
  const sure = el('div', { class: 'next-block', hidden: true }, el('p', { text: w.nextBlockSays(next) }), el('div', { class: 'plan-does' },
    does({ class: 'button small main', text: w.startBlock }, wrong, async () => {
      await ask('/api/notebook/plan-next', { divider: folder, next });
      await again();
    }),
    el('button', { type: 'button', class: 'button small', text: w.notNowBlock, on: { click: () => { show(false); button.focus(); } } })));
  return el('div', { class: 'starts-block' }, button, sure, wrong);
}

/** @param {Page} page */
function planPart(page) {
  const { routine } = page.p;
  const plan = routine?.plan ?? [];
  if (!routine && book.readOnly) return null;
  const adding = workoutForm(page, w.addWorkout);
  const adds = [adding.button, adding.form, adding.wrong, nextBlock(page, routine?.next)];
  // A note that isn't written as a plan still says what it says.
  if (!routine || !plan.length) return part(w.plan, routine?.note, routine?.words.length ? saidLines(routine.words.map((x) => el('li', { text: x }))) : null, ...adds);
  return part(w.plan, routine.note,
    el('p', { class: 'soft small', text: [routine.block, w.planDone(plan.filter((x) => x.done).length, plan.length)].filter(Boolean).join(' · ') }),
    el('ul', { class: 'plan' }, plan.map((x, at) => plannedRow(page, x, at))), ...adds);
}

// --- The medication and the appointments ---------------------------------------------------------------------

/** @param {Page} page */
function medicationPart({ p, again }) {
  const med = p.medication;
  if (!med) return null;
  const what = el('select', { 'aria-label': w.whatChanged }, Object.entries(w.medChanges).map(([value, text]) => el('option', { value, text })));
  const [name, more, day] = [input(w.medication), input(w.medMore, { maxlength: 200 }), dayInput(today())];
  const changed = asking(w.addChange, async () => {
    await ask('/api/notebook/medication', { note: med.note, what: what.value, name: name.value, more: more.value, date: day.value });
    await again();
  }, what, name, more, day);
  return part(w.medication, med.note, med.now ? table(med.now) : nothing(),
    med.changes.length ? saidLines(med.changes.map((x) => el('li', {}, el('span', { class: 'soft', text: `${shortDay(localDay(x.date))} · ` }), x.text))) : null,
    changed.button, changed.form, changed.wrong);
}

/** The form for a new appointment, which opens its note after. `calendar`: the calendar it can go to, if any. */
function appointmentForm(folder, calendar) {
  const [who, day, specialty, place] = [input(w.whoWith, { maxlength: 80 }), dayInput(''), input(w.specialty), input(w.atPlace, { maxlength: 200 })];
  // How long it takes only matters with an hour.
  const hour = el('input', { type: 'time', 'aria-label': w.atHour, title: w.atHour, on: { input: () => { long.hidden = !hour.value; } } });
  const long = el('select', { 'aria-label': w.howLong, title: w.howLong, hidden: true }, [15, 30, 45, 60, 90, 120, 180].map((n) => el('option', { value: n, text: w.minutesLong(n) })));
  long.value = '60';
  const goes = calendar ? el('input', { type: 'checkbox', checked: true }) : null;
  return asking(w.addAppointment, async () => {
    location.hash = to.note((await ask('/api/notebook/add-appointment', { divider: folder, title: who.value, date: day.value, time: hour.value, minutes: Number(long.value), place: place.value, specialty: specialty.value, ...(goes ? { calendar: goes.checked } : {}) })).note) ?? '';
  }, who, day, hour, long, place, specialty, goes ? el('label', { class: 'goes' }, goes, w.inCalendar(calendar)) : null);
}

/** @param {Page} page */
function appointmentsPart({ p, folder }) {
  const { coming, past, calendar } = p.appointments;
  const adding = appointmentForm(folder, calendar);
  /** With the questions to ask, or the next steps: `key`, under the words in `label`. */
  const appointment = (label, key) => (a) => el('li', {}, el('a', { class: 'row', href: to.note(a.note) }, el('span', { class: 'name' }, a.name, a.specialty || a.time || a.place || a.cancelled ? el('span', { class: 'around', text: [a.cancelled ? w.wasCancelled : '', a.time, a.place, a.specialty].filter(Boolean).join(' · ') }) : null), el('span', { class: 'when', text: a.date ? shortDay(localDay(a.date)) : '' })),
    a[key].length ? el('div', { class: 'asks' }, el('span', { class: 'soft small', text: label }), el('ul', {}, a[key].map((x) => el('li', { text: x })))) : null);
  return el('section', {}, el('h2', { text: w.appointments }), coming.length ? el('ul', { class: 'list' }, coming.map(appointment(w.toAsk, 'questions'))) : el('p', { class: 'soft', text: w.noAppointments }),
    adding.button, adding.form, adding.wrong, folded(w.pastOnes, past, appointment(w.nextSteps, 'next')));
}

// --- The page ------------------------------------------------------------------------------------------------

/** The files the phone writes, which only show here. */
function phoneFiles(p) {
  const files = folded(w.phoneFiles, p.phone);
  files?.querySelector('summary')?.after(el('p', { class: 'soft small', text: w.phoneOnly }));
  return files;
}

/**
 * `shell`: what notebook.js does for a page: puts it in place, gives it its top, shows it again, and opens a PDF.
 * @param {{ turnTo: Function, folderTop: Function, again: () => Promise<void>, openBook: Page['openBook'] }} shell
 */
export async function showHealth(folder, mine, shell) {
  const [p, day] = await Promise.all([ask(`/api/notebook/health?folder=${encodeURIComponent(folder)}&month=${months.get(folder) ?? today().slice(0, 7)}`), ask('/api/today').catch(() => null)]);
  if (mine !== turn) return;
  const says = el('p', { class: 'status', role: 'status' });
  const typed = keepsTyped(says);
  const again = async () => { if (await typed.settle()) await shell.again(); };
  /** @type {Page} */
  const page = { p, folder, mine, typed, says, again, openBook: shell.openBook };
  const month = monthPart(page);
  shell.turnTo(`in:${folder}`, colour(folder), shell.folderTop(folder),
    p.notes.length ? el('p', { class: 'about' }, p.notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
    weekPart(page, day),
    el('div', { class: 'pair' }, habitsPart(page), cyclePart(page)),
    month.calendar,
    el('div', { class: 'pair beside-workouts' }, month.workouts, el('div', {},
      planPart(page),
      p.goals ? part(w.goals, p.goals.note, p.goals.table ? table(p.goals.table) : nothing()) : null)),
    month.note,
    el('div', { class: 'pair' }, medicationPart(page), appointmentsPart(page)),
    p.others.length ? [el('h2', { text: w.otherNotes }), el('ul', { class: 'list' }, p.others.map((n) => row(n)))] : null,
    folded(w.monthFiles, p.months), phoneFiles(p));
  setLive(typed.live);
}
