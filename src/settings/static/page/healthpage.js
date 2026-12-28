// SPDX-License-Identifier: GPL-3.0-or-later
// The health page (notebookHealth.ts): the last seven days, the habits, the cycle, the month with its workouts, the plan,
// the medication and the appointments.

import { el } from './core.js';
import { ask, book, setLive, turn, w } from './notebookapp.js';
import { dayOf, localDay, locale, longDay, shortDay } from './notebookdates.js';
import { colour, to } from './notebooklinks.js';
import { asking, emptyDay, failed, folded, habit, keepsTyped, monthGrid, months, row } from './notebookparts.js';

const hours = (n) => `${n.toLocaleString(locale(), { maximumFractionDigits: 1 })} h`;
const lasting = (minutes) => [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ');

/** Seven days as bars, with the habit's own marks as lines. A day with nothing recorded is empty, not zero. */
function weekBars(name, week, valueOf, says, marks, extra = () => []) {
  const values = week.map(valueOf);
  const known = values.filter((v) => v !== undefined);
  const most = Math.max(1, ...known, ...marks.map((m) => m.at)) * 1.08;
  const lines = marks.map((m) => {
    const line = el('span', { class: 'bar-mark' }, el('span', { text: `${m.name} ${says(m.at)}` }));
    line.style.setProperty('--at', m.at / most);
    return line;
  });
  const today = dayOf(new Date());
  const bars = week.map((d, i) => {
    const date = localDay(d.date);
    const more = extra(d);
    const said = [longDay(d.date), values[i] === undefined ? w.notRecorded : says(values[i]), ...more].join(' · ');
    const bar = el('span', { class: 'bar-fill' });
    if (values[i] !== undefined) bar.style.setProperty('--at', values[i] / most);
    return el('li', { class: d.date === today ? 'bar-now' : '' }, el(d.note ? 'a' : 'span', { ...(d.note ? { href: to.note(d.note) } : { tabindex: 0, role: 'img' }), class: 'bar-day', 'aria-label': said, title: said },
      el('span', { class: 'bar-room' }, values[i] === undefined ? null : bar, el('span', { class: 'bar-value', text: values[i] === undefined ? '–' : says(values[i]).replace(/ h$/, '') })),
      el('span', { text: date.toLocaleDateString(locale(), { weekday: 'short' }).slice(0, 3) }), el('span', { class: 'bar-did', 'aria-hidden': 'true', text: '●'.repeat(Math.min(more.length, 4)) })));
  });
  const mean = known.reduce((a, b) => a + b, 0) / known.length;
  return el('section', { class: 'bar-chart' }, el('h3', { text: name }),
    el('p', { class: 'soft small', text: known.length ? w.meanOf(says(mean), known.length, week.length) : w.noneRecorded }),
    el('div', { class: 'bar-plot' }, ...lines, el('ul', {}, bars)));
}

/** `shell`: what notebook.js does for a page: puts it in place, gives it its top, and shows it again. */
export async function showHealth(folder, mine, { turnTo, folderTop, again: showAgain }) {
  const thisMonth = dayOf(new Date()).slice(0, 7);
  const [p, today] = await Promise.all([ask(`/api/notebook/health?folder=${encodeURIComponent(folder)}&month=${months.get(folder) ?? thisMonth}`), ask('/api/today').catch(() => null)]);
  if (mine !== turn) return;
  const says = el('p', { class: 'status', role: 'status' });
  const typed = keepsTyped(says);
  const steps = (n) => Math.round(n).toLocaleString(locale(), { useGrouping: true });

  // The habits about health, as on Today.
  const chips = el('ul', { class: 'chips', 'aria-label': w.habits });
  const chipsSay = el('p', { class: 'status bad', role: 'status' });
  const fillChips = (d) => chips.replaceChildren(...d.habits.filter((h) => p.habits.includes(h.property) && h.input !== 'text').map((h) => habit(h, async (_, sent) => {
    try {
      await ask('/api/notebook/habit', { date: d.date, ...sent });
      const next = await ask('/api/today');
      if (mine !== turn) return;
      chipsSay.textContent = '';
      fillChips(next);
      chips.querySelector(`[data-key="habit ${sent.property}"]`)?.focus();
    } catch (e) {
      chipsSay.textContent = e instanceof TypeError ? w.failed : e.message;
    }
  })));
  if (today) fillChips(today);

  const week = el('section', {}, el('h2', { text: w.lastWeek }), chips.children.length ? chips : null, chipsSay,
    el('div', { class: 'pair' }, weekBars(w.stepsName, p.week, (d) => d.steps, steps, p.marks.steps, (d) => d.workouts), weekBars(w.sleepName, p.week, (d) => d.sleep, hours, p.marks.sleep)),
    p.week.some((d) => d.workouts.length) ? el('p', { class: 'soft small', text: `● ${w.aWorkout}` }) : null);

  const energy = (x) => {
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
        says.textContent = e instanceof TypeError ? w.failed : e.message;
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
  };
  // What the phone recorded and a workout of the plan, as one entry of the log.
  const joins = (x) => {
    const names = (p.routine?.plan ?? []).map((y) => y.name);
    // A workout of the plan written by itself, on a day the phone recorded too.
    const own = x.beside && names.find((y) => y.toLowerCase() === x.title.toLowerCase());
    if (book.readOnly || !(own || (x.record && (names.length || x.plan)))) return null;
    const says = el('span', { class: 'status bad', role: 'alert' });
    const join = async (name, on) => {
      on.disabled = true;
      says.textContent = '';
      try {
        await ask('/api/notebook/plan-join', { divider: folder, date: x.date, n: x.n ?? 0, name, was: x.words });
        await again();
      } catch (e) {
        on.disabled = false;
        if (!own) on.value = x.plan ?? '';
        says.textContent = e instanceof TypeError ? w.failed : e.message;
      }
    };
    if (own) return el('div', { class: 'plan-join' }, el('button', { type: 'button', class: 'button small', text: w.joinRecord(x.beside), on: { click: (e) => void join(own, e.target) } }), says);
    const pick = el('select', { 'aria-label': w.joinedTo, on: { change: () => void join(pick.value, pick) } },
      el('option', { value: '', text: x.plan ? w.notJoined : w.joinPlan }), [...new Set([...(x.plan ? [x.plan] : []), ...names])].map((y) => el('option', { value: y, text: y })));
    pick.value = x.plan ?? '';
    return el('div', { class: 'plan-join' }, pick, says);
  };
  const workout = (m) => (x) => el('li', { class: 'workout' },
    el('div', { class: 'workout-top' }, el('span', { class: 'soft', text: localDay(x.date).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }) }), el('strong', { text: x.title || w.aWorkout }),
      !m.log ? null : book.readOnly ? (x.energy ? el('span', { class: 'soft', text: `${w.energy} ${x.energy}/5` }) : null) : energy(x)),
    m.log ? joins(x) : null,
    m.log ? typed.field(w.howItWent, x.words, async (words, was) => {
      await ask('/api/notebook/training', { date: x.date, n: x.n ?? 0, words, was });
      x.n ??= 0;
      x.words = words;
    }, true) : null);

  // The month, with its workouts and what its own note asks for.
  const title = el('h2', { 'aria-live': 'polite' });
  const grid = el('div', {});
  const under = el('div', {});
  const did = el('div', {});
  const written = el('div', {});
  const monthName = (m) => localDay(`${m}-01`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());
  const drawMonth = (m) => {
    months.set(folder, m.month);
    title.textContent = monthName(m.month);
    back.disabled = after.disabled = m.month === thisMonth;
    under.replaceChildren();
    const sum = (x) => [w.workoutsCount(x.sessions), x.minutes && lasting(x.minutes)].filter(Boolean).join(' · ');
    grid.replaceChildren(el('p', {}, el('strong', { text: sum(m) }), el('span', { class: 'soft', text: ` — ${monthName(m.before.month)}: ${sum(m.before)}` })),
      monthGrid(m.month, m.days.map((d) => ({ date: d.date, note: d.note, text: [d.period && '🩸', d.workouts.length && `🏋️ ${d.workouts.length}`, d.steps !== undefined && `👣 ${steps(d.steps)}`, d.sleep !== undefined && `😴 ${hours(d.sleep)}`].filter(Boolean).join('\n'),
        said: [d.period && w.period, ...d.workouts, d.steps !== undefined && `${w.stepsName} ${steps(d.steps)}`, d.sleep !== undefined && `${w.sleepName} ${hours(d.sleep)}`].filter(Boolean).join(', ') })), (date) => under.replaceChildren(emptyDay(date))),
      el('p', { class: 'soft small', text: [`🏋️ ${w.workouts}`, `👣 ${w.stepsName}`, `😴 ${w.sleepName}`, m.days.some((d) => d.period) && `🩸 ${w.period}`].filter(Boolean).join(' · ') }));
    const list = el('ul', { class: 'workouts' }, m.workouts.slice(0, 5).map(workout(m)));
    const all = m.workouts.length > 5 ? el('button', { type: 'button', class: 'plain', text: w.wholeMonth, on: { click: () => {
      list.append(...m.workouts.slice(5).map(workout(m)));
      all.remove();
    } } }) : null;
    did.replaceChildren(...[el('h2', {}, w.workouts, m.log ? el('a', { class: 'small open-note', href: to.note(m.log), text: w.openNote }) : null), m.workouts.length ? list : el('p', { class: 'soft', text: w.noWorkouts }), all].filter(Boolean));
    const own = m.own;
    const fill = (sent) => (value, was) => ask('/api/notebook/month-note', { note: own.note, ...sent, value, was });
    written.replaceChildren(...(own ? [el('h2', {}, w.monthNotes(monthName(m.month)), el('a', { class: 'small open-note', href: to.note(own.note), text: w.openNote })),
      el('div', { class: 'measures' }, own.fields.map((f) => el('label', {}, el('span', { text: f.name }), typed.field(f.name, f.value, fill({ field: f.name }))))),
      own.felt === null ? null : el('label', { class: 'felt' }, el('span', { text: w.howFelt }), typed.field(w.howFelt, own.felt, fill({}), true))].filter(Boolean) : []));
  };
  let asked = 0;
  const go = async (month) => {
    const now = ++asked;
    try {
      if (!(await typed.settle())) return;
      const m = await ask(`/api/notebook/health-month?month=${month}`);
      if (mine === turn && now === asked) drawMonth(m);
    } catch (e) {
      under.replaceChildren(failed(e));
    }
  };
  const by = (n) => () => {
    const [y, mo] = months.get(folder).split('-').map(Number);
    void go(dayOf(new Date(y, mo - 1 + n, 1)).slice(0, 7));
  };
  const arrow = (text, label, n) => el('button', { type: 'button', class: 'button arrow', 'aria-label': label, title: label, text, on: { click: by(n) } });
  const after = arrow('›', w.monthAfter, 1);
  const back = el('button', { type: 'button', class: 'button', text: w.thisMonth, on: { click: () => void go(thisMonth) } });
  drawMonth(p.month);

  const input = (name, attrs = {}) => el('input', { type: 'text', maxlength: 100, 'aria-label': name, placeholder: name, autocomplete: 'off', ...attrs });
  const day = (value) => el('input', { type: 'date', 'aria-label': w.itsDay, title: w.itsDay, value });

  const med = p.medication;
  const what = el('select', { 'aria-label': w.whatChanged }, Object.entries(w.medChanges).map(([value, text]) => el('option', { value, text })));
  const [medName, medMore, medDay] = [input(w.medication), input(w.medMore, { maxlength: 200 }), day(dayOf(new Date()))];
  const changed = asking(w.addChange, async () => {
    await ask('/api/notebook/medication', { note: med.note, what: what.value, name: medName.value, more: medMore.value, date: medDay.value });
    // What is being written elsewhere on the page is kept before it's drawn again.
    if (await typed.settle()) await showAgain();
  }, what, medName, medMore, medDay);
  const table = (t) => el('div', { class: 'wide-table' }, el('table', { class: 'plain-table' }, el('thead', {}, el('tr', {}, t.head.map((h) => el('th', { scope: 'col', text: h })))), el('tbody', {}, t.rows.map((r) => el('tr', {}, t.head.map((_, i) => el('td', { text: r[i] ?? '' })))))));
  const part = (name, note, ...inside) => el('section', {}, el('h2', {}, name, note ? el('a', { class: 'small open-note', href: to.note(note), text: w.openNote }) : null), ...inside);
  const nothing = () => el('p', { class: 'soft', text: w.emptySheet });

  const [visit, visitDay, specialty] = [input(w.whoWith, { maxlength: 80 }), day(''), input(w.specialty)];
  const { coming, past, calendar } = p.appointments;
  const hour = el('input', { type: 'time', 'aria-label': w.atHour, title: w.atHour, on: { input: () => { long.hidden = !hour.value; } } });
  const long = el('select', { 'aria-label': w.howLong, title: w.howLong, hidden: true }, [15, 30, 45, 60, 90, 120, 180].map((n) => el('option', { value: n, text: w.minutesLong(n) })));
  long.value = 60;
  const place = input(w.atPlace, { maxlength: 200 });
  const goes = calendar ? el('input', { type: 'checkbox', checked: true }) : null;
  const visiting = asking(w.addAppointment, async () => {
    location.hash = to.note((await ask('/api/notebook/add-appointment', { divider: folder, title: visit.value, date: visitDay.value, time: hour.value, minutes: Number(long.value), place: place.value, specialty: specialty.value, ...(goes ? { calendar: goes.checked } : {}) })).note);
  }, visit, visitDay, hour, long, place, specialty, goes ? el('label', { class: 'goes' }, goes, w.inCalendar(calendar)) : null);
  const appointment = (says2, key) => (a) => el('li', {}, el('a', { class: 'row', href: to.note(a.note) }, el('span', { class: 'name' }, a.name, a.specialty || a.time || a.place || a.cancelled ? el('span', { class: 'around', text: [a.cancelled ? w.wasCancelled : '', a.time, a.place, a.specialty].filter(Boolean).join(' · ') }) : null), el('span', { class: 'when', text: a.date ? shortDay(localDay(a.date)) : '' })),
    a[key].length ? el('div', { class: 'asks' }, el('span', { class: 'soft small', text: says2 }), el('ul', {}, a[key].map((x) => el('li', { text: x })))) : null);

  // What the page changes is read again, with what is being typed elsewhere on it kept.
  const again = async () => { if (await typed.settle()) await showAgain(); };
  const shortWeekday = (d) => localDay(d).toLocaleDateString(locale(), { weekday: 'short' }).slice(0, 3);
  const lastDays = p.week.map((d) => d.date);
  const task = el('select', { 'aria-label': w.whichTask });
  const following = asking(w.followTask, async () => {
    await ask('/api/notebook/follow', { title: task.value });
    await again();
  }, task);
  following.button?.addEventListener('click', async () => {
    if (following.form.hidden || task.options.length) return;
    try {
      const all = await ask('/api/notebook/follow');
      const group = (label, repeats) => { const its = all.filter((t) => t.repeats === repeats); return its.length ? el('optgroup', { label }, its.map((t) => el('option', { value: t.title, text: t.title }))) : null; };
      task.append(...[el('option', { value: '', text: all.length ? w.whichTask : w.noTaskToFollow }), group(w.repeating, true), group(w.onlyOnce, false)].filter(Boolean));
      task.focus();
    } catch (err) {
      following.wrong.textContent = err instanceof TypeError ? w.failed : err.message;
    }
  });
  const unfollow = (t) => el('button', { type: 'button', class: 'take-out', 'aria-label': w.unfollow(t.name), title: w.unfollow(t.name), text: '×', on: { click: async (e) => {
    e.currentTarget.disabled = true;
    try { await ask('/api/notebook/follow', { title: t.name, off: true }); await again(); } catch (err) { following.wrong.textContent = err instanceof TypeError ? w.failed : err.message; }
  } } });
  const ticked = !p.ticks.length && book.readOnly ? null : el('section', {}, el('h2', { text: w.theHabits }),
    p.ticks.length ? el('ul', { class: 'seven-days' }, p.ticks.map((t) => el('li', {},
      el('span', { class: 'seven-name' }, el('strong', { text: t.name }), el('span', { class: 'soft small', text: `${w.ofSeven(t.days.filter(Boolean).length)} · ${w.thisMonthToo(t.month)}` })),
      el('span', { class: 'seven', role: 'img', 'aria-label': lastDays.map((d, i) => `${longDay(d)}: ${t.days[i] === null ? w.notRecorded : t.days[i] ? w.done : w.notYet}`).join(', ') },
        t.days.map((x, i) => el('span', { class: x ? 'yes' : x === null ? 'none' : '', title: longDay(lastDays[i]), text: shortWeekday(lastDays[i]).slice(0, 1).toUpperCase() }))),
      t.task && !book.readOnly ? unfollow(t) : null))) : null,
    following.button, following.form, following.wrong,
    book.readOnly ? null : el('p', { class: 'small' }, el('a', { href: '#/habits', text: w.linkHabit })));

  const c = p.course;
  const [first, last] = [day(dayOf(new Date())), day(dayOf(new Date()))];
  for (const [input_, name] of [[first, w.firstDay], [last, w.lastDay]]) { input_.max = dayOf(new Date()); input_.title = name; input_.setAttribute('aria-label', name); }
  first.addEventListener('change', () => { if (last.value < first.value) last.value = first.value; });
  const had = el('select', { 'aria-label': w.period }, el('option', { value: '', text: w.hadIt }), el('option', { value: 'off', text: w.notIt }));
  const period = asking(w.addPeriod, async () => {
    await ask('/api/notebook/period', { from: first.value, to: last.value, ...(had.value ? { off: true } : {}) });
    await again();
  }, had, el('label', { class: 'dated' }, el('span', { text: w.firstDay }), first), el('label', { class: 'dated' }, el('span', { text: w.lastDay }), last));
  period.form.classList.add('period-form');
  const span = (x) => (x.start === x.end ? shortDay(localDay(x.start)) : `${shortDay(localDay(x.start))} – ${shortDay(localDay(x.end))}`);
  const lateDays = c?.next && c.next < dayOf(new Date()) ? Math.round((localDay(dayOf(new Date())) - localDay(c.next)) / 86_400_000) : 0;
  const bar = () => {
    const of = Math.max(c.length, c.day);
    return el('div', { class: 'cycle-bar', role: 'img', 'aria-label': w.cycleBar(c.day, c.length, c.bleeding) }, Array.from({ length: of }, (_, i) => el('span', { class: [i < c.bleeding ? 'on' : '', i + 1 === c.day ? 'now' : ''].join(' ').trim() })));
  };
  const went = (name, x) => {
    const said = [x?.sleep !== undefined && w.sleepIs(hours(x.sleep)), x?.energy !== undefined && w.energyIs(x.energy.toLocaleString(locale()))].filter(Boolean).join(' · ');
    return said ? el('li', {}, el('span', { text: name }), el('span', { class: 'soft', text: said })) : null;
  };
  const both = c ? [went(w.duringIt, c.during), went(w.otherDays, c.others)] : [];
  // Not everyone has one: it goes from everywhere, and nothing written is lost.
  const hiding = (hidden, label, name) => el('button', { type: 'button', class: `plain small${hidden ? ' open-note' : ''}`, 'aria-label': name, text: label, on: { click: async (e) => {
    e.target.disabled = true;
    try {
      await ask('/api/notebook/cycle', { hidden });
      if (!hidden) return void await again();
      const back = hiding(false, w.showAgain, w.showAgain);
      cycle.replaceChildren(el('h2', { text: w.cycle }), el('p', { class: 'soft', role: 'status', text: w.cycleHidden }), back);
      back.focus();
    } catch (err) {
      e.target.disabled = false;
      period.wrong.textContent = err instanceof TypeError ? w.failed : err.message;
      if (!period.wrong.isConnected) cycle.append(period.wrong);
    }
  } } });
  const cycle = c ? el('section', {}, el('h2', {}, w.cycle, book.readOnly ? null : hiding(true, w.hideIt, w.hideCycle)),
    c.day ? el('p', { class: 'cycle-now' }, el('strong', { text: c.periodDay ? w.periodDay(c.periodDay) : w.cycleDay(c.day) }), c.next ? el('span', { class: 'soft', text: ` · ${w.nextOne(shortDay(localDay(c.next)))}${lateDays ? ` (${w.lateBy(lateDays)})` : ''}` }) : null) : null,
    c.day && c.length ? bar() : null,
    c.periods.length ? el('p', { class: 'soft small', text: `${w.lastOnes}: ${[...c.periods.map(span), ...(c.length ? [w.cyclesOf(c.length)] : [])].join(' · ')}` }) : el('p', { class: 'soft', text: w.noPeriods }),
    c.phoneHasNone ? el('p', { class: 'soft small', text: w.phoneHasNone }) : null,
    c.length ? null : el('p', { class: 'soft small', text: w.needTwo }),
    // Only with both to look at: one alone says nothing.
    both.every(Boolean) ? el('ul', { class: 'went' }, both) : null,
    c.property ? [period.button, period.form, period.wrong] : book.readOnly ? null : el('p', { class: 'small' }, `${w.chooseProperty} `, el('a', { href: '#/structure', text: w.toCycle }))) : null;

  // The plan: a workout a line, today's open.
  const plan = p.routine?.plan ?? [];
  const weekdays = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ d, long: new Date(2024, 0, d || 7).toLocaleDateString(locale(), { weekday: 'long' }) }));
  const workoutForm = (label, x, at) => {
    const name = input(w.workoutName, { maxlength: 80, value: x?.name ?? '' });
    const boxes = weekdays.map(({ d, long }) => el('label', { class: 'day-box' }, el('input', { type: 'checkbox', value: String(d), checked: Boolean(x?.days.includes(d)) }), el('span', { text: long.slice(0, 3), title: long })));
    const exercises = el('textarea', { rows: 5, maxlength: 5000, 'aria-label': w.exercisesHint, placeholder: w.exercisesHint, value: x?.exercises.join('\n') ?? '' });
    const made = asking(label, async () => {
      await ask('/api/notebook/plan', { divider: folder, ...(x ? { at, was: x.name } : {}), name: name.value, days: boxes.map((b) => b.querySelector('input')).filter((b) => b.checked).map((b) => Number(b.value)), exercises: exercises.value });
      await again();
    }, name, el('fieldset', { class: 'day-boxes' }, el('legend', { class: 'soft small', text: w.planDays }), boxes), exercises,
    x ? el('button', { type: 'button', class: 'button', text: w.takeOut, on: { click: async () => {
      try {
        await ask('/api/notebook/plan', { divider: folder, at, was: x.name, remove: true });
        await again();
      } catch (e) { made.wrong.textContent = e instanceof TypeError ? w.failed : e.message; }
    } } }) : '');
    made.form.classList.add('workout-form');
    return made;
  };
  const planned = (x, at) => {
    const now = x.days.includes(new Date().getDay()) && !x.done;
    const change = workoutForm(w.changeWorkout, x, at);
    change.button?.classList.remove('adds');
    const did = book.readOnly || x.done?.date === dayOf(new Date()) ? null : el('button', { type: 'button', class: `button small${now ? ' main' : ''}`, text: w.didIt, on: { click: async (e) => {
      e.target.disabled = true;
      try {
        await ask('/api/notebook/plan-done', { divider: folder, name: x.name, date: dayOf(new Date()) });
        await again();
      } catch (err) {
        e.target.disabled = false;
        change.wrong.textContent = err instanceof TypeError ? w.failed : err.message;
      }
    } } });
    const names = x.days.map((d) => weekdays.find((y) => y.d === d).long).map((l) => l.replace(/-feira$/, '')).join(', ');
    return el('li', { class: x.done ? 'done' : '' }, el('details', { open: now },
      el('summary', {}, el('span', { class: 'plan-sign', 'aria-hidden': 'true', text: x.done ? '✓' : '○' }), el('span', { class: 'plan-name' }, el('strong', { text: x.name }), el('span', { class: 'soft small', text: (names || w.anyDay).replace(/^./, (l) => l.toUpperCase()) })),
        x.done ? el('span', { class: 'soft small', text: [w.doneOn(localDay(x.done.date).toLocaleDateString(locale(), { weekday: 'long' }).replace(/-feira$/, '')), x.done.energy && `${w.energy.toLowerCase()} ${x.done.energy}/5`].filter(Boolean).join(' · ') }) : null),
      x.exercises.length ? el('ul', { class: 'said-lines' }, x.exercises.map((e) => el('li', { text: e }))) : el('p', { class: 'soft', text: w.noExercises }),
      el('div', { class: 'plan-does' }, did, change.button), change.form, change.wrong));
  };
  const adding = workoutForm(w.addWorkout);
  // A plan in blocks: the next one starts after saying what happens to this one.
  const starting = () => {
    const next = p.routine?.next;
    if (!next || book.readOnly) return null;
    const wrong = el('p', { class: 'status bad', role: 'status' });
    const show = (on) => { sure.hidden = !on; button.setAttribute('aria-expanded', String(on)); };
    const button = el('button', { type: 'button', class: 'button small', text: w.nextBlock, 'aria-expanded': 'false', on: { click: () => show(sure.hidden) } });
    const sure = el('div', { class: 'next-block', hidden: true }, el('p', { text: w.nextBlockSays(next) }), el('div', { class: 'plan-does' },
      el('button', { type: 'button', class: 'button small main', text: w.startBlock, on: { click: async (e) => {
        e.target.disabled = true;
        try {
          await ask('/api/notebook/plan-next', { divider: folder, next });
          await again();
        } catch (err) {
          e.target.disabled = false;
          wrong.textContent = err instanceof TypeError ? w.failed : err.message;
        }
      } } }), el('button', { type: 'button', class: 'button small', text: w.notNowBlock, on: { click: () => { show(false); button.focus(); } } })));
    return el('div', { class: 'starts-block' }, button, sure, wrong);
  };
  const routine = plan.length ? el('section', {}, el('h2', {}, w.plan, el('a', { class: 'small open-note', href: to.note(p.routine.note), text: w.openNote })),
    el('p', { class: 'soft small', text: [p.routine.block, w.planDone(plan.filter((x) => x.done).length, plan.length)].filter(Boolean).join(' · ') }), el('ul', { class: 'plan' }, plan.map(planned)), adding.button, adding.form, adding.wrong, starting())
    : p.routine || !book.readOnly ? part(w.plan, p.routine?.note, p.routine?.words.length ? el('ul', { class: 'said-lines' }, p.routine.words.map((x) => el('li', { text: x }))) : null, adding.button, adding.form, adding.wrong, starting()) : null;

  const phone = folded(w.phoneFiles, p.phone);
  phone?.querySelector('summary').after(el('p', { class: 'soft small', text: w.phoneOnly }));
  turnTo(`in:${folder}`, colour(folder), folderTop(folder),
    p.notes.length ? el('p', { class: 'about' }, p.notes.map((n) => el('a', { href: to.note(n.note), text: n.name }))) : null,
    week,
    el('div', { class: 'pair' }, ticked, cycle),
    el('div', { class: 'month' }, arrow('‹', w.monthBefore, -1), title, after, back), el('div', { class: 'health-month' }, grid), under,
    el('div', { class: 'pair beside-workouts' }, did, el('div', {},
      routine,
      p.goals ? part(w.goals, p.goals.note, p.goals.table ? table(p.goals.table) : nothing()) : null)),
    written,
    el('div', { class: 'pair' },
      med ? el('section', {}, el('h2', {}, w.medication, el('a', { class: 'small open-note', href: to.note(med.note), text: w.openNote })), med.now ? table(med.now) : nothing(),
        med.changes.length ? el('ul', { class: 'said-lines' }, med.changes.map((x) => el('li', {}, el('span', { class: 'soft', text: `${shortDay(localDay(x.date))} · ` }), x.text))) : null, changed.button, changed.form, changed.wrong) : null,
      el('section', {}, el('h2', { text: w.appointments }), coming.length ? el('ul', { class: 'list' }, coming.map(appointment(w.toAsk, 'questions'))) : el('p', { class: 'soft', text: w.noAppointments }),
        visiting.button, visiting.form, visiting.wrong, folded(w.pastOnes, past, appointment(w.nextSteps, 'next')))),
    p.others.length ? [el('h2', { text: w.otherNotes }), el('ul', { class: 'list' }, p.others.map((n) => row(n)))] : null,
    folded(w.monthFiles, p.months), phone);
  setLive(typed.live);
}
