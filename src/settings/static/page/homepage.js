// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// Home: everything at a glance (notebookHome.ts). It names no event or task: it may be shown to others.

import { el } from './core.js';
import { ask, plans, problem, setBook, turn, w } from './notebookapp.js';
import { dayOf, locale, localDay, longDay, weekDates } from './notebookdates.js';
import { colour, to } from './notebooklinks.js';
import { cardsOrList, folding } from './notebookparts.js';
import { onShelf } from './titleparts.js';

/**
 * @typedef {import('../../../notebookHome.ts').HomePage} HomePage
 * @typedef {import('../../../notebookHome.ts').HomeMonth} HomeMonth
 * @typedef {import('../../../notebookHome.ts').HomeDay} HomeDay
 * @typedef {import('../../../notebookHome.ts').Sign} Sign
 * @typedef {{ events: { start: string, state?: string }[], overdue: { checked?: boolean }[], dueToday: { checked?: boolean }[] }} Plans the events and tasks of today
 */

/** @type {Record<Sign, string>} */
const DAY_SIGNS = { wrote: '✏️', reading: '📖', watching: '🎬', playing: '🎮', listening: '🎵', making: '🧶', with: '👥' };
/** How many covers are shown before it's asked for them all. */
const GOING_SHOWN = 7;
/** The month Home was left on. */
let homeAt = '';

const hidden = (text) => el('span', { 'aria-hidden': 'true', text });

/** What is counted stands out: "2 of 4", "21:00".
 * @param {string} text */
const numbers = (text) => text.split(/(\d[\d:]*(?: (?:of|de) \d+)?)/).map((x, i) => (i % 2 ? el('strong', { text: x }) : x));

/**
 * Today in a line, which opens it: the habits done, the next event and how many tasks are left.
 * @param {HomePage} h
 * @param {Plans | null | undefined} g null where nothing is read from outside
 */
function todayLine(h, g) {
  const own = h.days.find((x) => x.date === h.today);
  /** @type {[string, string][]} */
  const says = [];
  if (!own) says.push(['', w.noDay]);
  else {
    if (own.of) says.push(['✅', w.habitsDone(own.done, own.of)]);
    if (g) {
      const clock = new Date().toTimeString().slice(0, 5);
      const next = g.events.filter((e) => e.state !== 'over' && e.start > clock).map((e) => e.start).sort()[0];
      says.push(['🗓️', next ? w.nextAt(next) : w.noMore], ['📋', w.tasksLeft([...g.overdue, ...g.dueToday].filter((t) => !t.checked).length)]);
    }
  }
  return el('a', { class: 'glance', href: '#/today' }, says.map(([icon, text]) => el('span', {}, icon && hidden(`${icon} `), numbers(text))), el('span', { class: 'glance-go', text: `${w.openToday} →` }));
}

/**
 * The last weekly review: that it's ready and what is left to clear, or only which week it is.
 * @param {NonNullable<HomePage['week']>} week
 */
function weekLine(week) {
  const [title, under] = week.ready ? [w.weekReady, [w.weekNumber(week.n), week.left ? w.weekLeft(week.left) : ''].filter(Boolean).join(' · ')] : [w.weekNumber(week.n), weekDates(week)];
  return el('a', { class: `week-line${week.ready ? ' ready' : ''}`, href: to.note(week.note) }, hidden('🗓️'),
    el('span', { class: 'about' }, el('strong', { text: title }), el('span', { class: 'soft small', text: under })), el('span', { class: 'glance-go', 'aria-hidden': 'true', text: '→' }));
}

/** What is being read, watched, played or made.
 * @param {HomePage['going']} going */
function goingPart(going) {
  const covers = el('ul', { class: 'shelf' }, going.slice(0, GOING_SHOWN).map((i) => onShelf(i, 'now')));
  const all = going.length > GOING_SHOWN ? el('button', { type: 'button', class: 'plain', text: w.showAll(going.length), on: { click: () => {
    covers.append(...going.slice(GOING_SHOWN).map((i) => onShelf(i, 'now')));
    all?.remove();
    covers.children[GOING_SHOWN].querySelector('a')?.focus();
  } } }) : null;
  const inside = el('div', {}, going.length ? [covers, all] : el('p', { class: 'soft', text: w.nothingOn }));
  return folding('home-now', w.goingOn, going.length, inside, going.length ? cardsOrList('home-now', inside) : null).box;
}

/** The user's own pages on media apps.
 * @param {HomePage['apps']} apps */
const appsPart = (apps) => (apps.length ? el('div', { class: 'my-apps' }, el('ul', { 'aria-label': w.myApps },
  apps.map((a) => el('li', {}, el('a', { href: a.url, target: '_blank', rel: 'noopener noreferrer', title: a.url },
    a.image ? el('img', { alt: '', src: `/api/notebook/image?image=${encodeURIComponent(a.image)}`, on: { error: (e) => e.target.replaceWith(hidden(a.icon)) } }) : hidden(a.icon), ` ${a.name} ↗`))))) : null);

/** Each habit's days in a row, or weeks, now and at its best.
 * @param {HomePage['records']} records */
function streaksPart(records) {
  if (!records.length) return null;
  /** @param {HomePage['records'][number]} r */
  const run = (r) => el('li', {}, el('span', { text: r.name }), el('span', { class: 'run' }, r.current ? `🔥 ${w.runOf(r.current, r.weeks)}` : el('span', { class: 'soft', text: w.noStreak }),
    r.best > r.current ? el('span', { class: 'soft', text: w.bestRun(w.runOf(r.best, r.weeks)) }) : null));
  return folding('home-streaks', w.streaks, records.filter((r) => r.current).length, el('ul', { class: 'runs' }, records.map(run))).box;
}

/** This day in other years.
 * @param {HomePage['before']} before */
const beforePart = (before) => folding('home-before', w.thisDay, before.length, before.length
  ? el('ul', { class: 'years' }, before.map((b) => el('li', {}, el('a', { href: to.note(b.note) }, el('strong', { text: b.date.slice(0, 4) }), el('span', { text: b.text })))))
  : el('p', { class: 'soft', text: w.noneBefore })).box;

/** A line as long as the share of the day's habits done. */
function bar(share) {
  const done = el('span', {});
  done.style.width = `${Math.round(100 * share)}%`;
  return el('span', { class: 'glance-bar' }, done);
}

/**
 * A day of the month: a sign for each thing it has, and its habits. It opens the note, where there is one.
 * @param {Date} day
 * @param {HomeDay | undefined} it
 * @param {boolean} isToday
 */
function dayCell(day, it, isToday) {
  const inside = [el('span', { class: 'glance-number', text: String(day.getDate()) }), el('span', { class: 'glance-signs' }, (it?.signs ?? []).map((s) => el('span', { text: DAY_SIGNS[s] }))), it?.of ? bar(it.done / it.of) : null];
  const label = [longDay(dayOf(day)), ...(it ? [...it.signs.map((s) => w.signs[s]), it.of ? w.habitsDone(it.done, it.of) : ''] : [w.noNoteYet])].filter(Boolean).join(', ');
  const href = isToday ? '#/today' : it && to.note(it.note);
  return el('td', { 'aria-current': isToday ? 'date' : null }, href ? el('a', { href, 'aria-label': label, title: label }, inside) : el('div', {}, inside));
}

/**
 * @param {HomeMonth} m
 * @param {string} today
 */
function monthTable(m, today) {
  const known = new Map(m.days.map((x) => [x.date, x]));
  const [y, mo] = m.month.split('-').map(Number);
  const lead = (new Date(y, mo - 1, 1).getDay() + 6) % 7; // the days of its first week, from Monday, that are another month's
  const weeks = Math.ceil((lead + new Date(y, mo, 0).getDate()) / 7);
  const days = (week) => [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(y, mo - 1, 1 - lead + week * 7 + i, 12));
  /** @param {Date} x */
  const named = (x) => x.toLocaleDateString(locale(), { weekday: 'long' });
  /** @param {Date} x */
  const cell = (x) => (x.getMonth() === mo - 1 ? dayCell(x, known.get(dayOf(x)), dayOf(x) === today) : el('td', {}));
  return el('table', { class: 'glance-month' },
    el('thead', {}, el('tr', {}, days(0).map((x) => el('th', { scope: 'col', abbr: named(x), text: named(x).slice(0, 3) })))),
    el('tbody', {}, Array.from({ length: weeks }, (_, i) => el('tr', {}, days(i).map(cell)))));
}

/**
 * The month, the ones before it, and what its signs mean.
 * @param {HomePage} h
 */
function monthPart(h, mine) {
  const title = el('strong', { 'aria-live': 'polite' });
  const room = el('div', {});
  const says = el('p', { class: 'status bad', role: 'status' });
  let asked = 0;
  /** The month shown, and the one asked for: quick clicks count from it. */
  let month = '';
  let goal = '';
  /** @param {HomeMonth} m */
  const draw = (m) => {
    month = goal = m.month;
    title.textContent = localDay(`${month}-01`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());
    after.disabled = month >= h.today.slice(0, 7);
    room.replaceChildren(monthTable(m, h.today));
  };
  /** @param {string} to */
  const go = async (to) => {
    if (to > h.today.slice(0, 7)) return;
    const now = ++asked;
    goal = to;
    try {
      /** @type {HomeMonth} */
      const m = await ask(`/api/notebook/home-month?month=${to}`);
      if (mine !== turn || now !== asked) return;
      says.textContent = '';
      homeAt = m.month;
      draw(m);
    } catch (e) {
      if (now !== asked) return;
      goal = month;
      says.textContent = problem(e);
    }
  };
  /** @param {number} n */
  const by = (n) => {
    const [y, mo] = goal.split('-').map(Number);
    return dayOf(new Date(y, mo - 1 + n, 1)).slice(0, 7);
  };
  const arrow = (text, label, n) => el('button', { type: 'button', class: 'plain heat-arrow', 'aria-label': label, title: label, text, on: { click: () => void go(by(n)) } });
  const after = arrow('›', w.monthAfter, 1);
  draw(h);
  // Back from a note of another month: that month again.
  if (homeAt && homeAt < month) void go(homeAt);
  const key = el('p', { class: 'glance-key soft' }, Object.entries(DAY_SIGNS).map(([s, sign]) => el('span', { text: `${sign} ${w.signs[s]}` })), h.records.length ? el('span', {}, bar(0.6), w.barMeans) : null);
  return folding('home-month', w.theMonth, 0, [el('div', { class: 'heat-top' }, arrow('‹', w.monthBefore, -1), title, after), room, says, key]).box;
}

/**
 * `shell`: what notebook.js does for a page: puts it in place.
 * @param {{ turnTo: Function }} shell
 */
export async function showGlance(mine, shell) {
  /** @type {[HomePage, { google: Plans | null } | null, any]} */
  const [h, d, now] = await Promise.all([ask('/api/notebook/home'), ask('/api/today').catch(() => null), ask('/api/notebook')]);
  if (mine !== turn) return;
  setBook(now);
  shell.turnTo('home', colour('/home'), el('h1', { text: longDay(h.today) }),
    todayLine(h, plans() ? d?.google : null),
    h.week ? weekLine(h.week) : null,
    goingPart(h.going),
    // Outside the part above, so that it stays when that is folded.
    appsPart(h.apps),
    el('div', { class: 'two glances' }, monthPart(h, mine), el('div', {}, streaksPart(h.records), beforePart(h.before))));
}
