// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// A week's review as a page (notebookWeek.ts): what NotesBook gathered in it, a part at a time, and the person's own
// text below, to write in. What the note says is read by week.js.

import { el } from './core.js';
import { ask, book, live, problem, turn, w } from './notebookapp.js';
import { dayOf, localDay, locale, longDay, weekDates } from './notebookdates.js';
import { colour, divider, obsidian, to, topOf } from './notebooklinks.js';
import { picture } from './notebookparts.js';
import { itsLink, itsPage } from './linearparts.js';
import { bin, dayTag, pencil, taskMark, taskWords } from './taskparts.js';
import { ICONS } from './titleparts.js';
import { aboveWeek, weekParts } from './week.js';

/**
 * @typedef {import('../../../notebookWeek.ts').WeekPage} WeekPage
 * @typedef {NonNullable<WeekPage['now']>} Now
 * @typedef {import('../../../notebookWeek.ts').WeekProject} WeekProject
 */

/**
 * What the parts of the page do.
 * @typedef {object} Page
 * @property {string} note
 * @property {() => Promise<WeekPage | null>} again reads the review again, after a change, and draws it unless an update is being written
 * @property {(e: unknown) => void} wrong says what couldn't be done; null when all is well
 */

const part = (name, ...inside) => el('section', {}, el('h2', {}, name), ...inside);
/** A line of the review: a sign, what it says and what is at its end. */
const line = (sign, what, ...end) => el('div', { class: 'one task' }, el('div', { class: 'line' }, el('span', { 'aria-hidden': 'true', text: sign }), what), ...end);

// --- The days ------------------------------------------------------------------------------------------------

/** A day as a card, which opens its note. @param {WeekPage['days'][number]} d */
function dayCard(d) {
  const isToday = d.date === dayOf(new Date());
  const marks = [d.events && `📅 ${d.events}`, d.tasks && `✅ ${d.tasks}`, d.making && '🧶'].filter(Boolean);
  const inside = [el('strong', { text: localDay(d.date).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric' }) }), el('span', { class: 'says', text: d.words ?? '' }), el('span', { class: 'soft small', text: marks.join('  ') })];
  const href = isToday ? '#/today' : d.note && to.note(`${d.note}.md`);
  return el('li', { 'aria-current': isToday ? 'date' : null }, href ? el('a', { href, 'aria-label': [longDay(d.date), d.words].filter(Boolean).join(': ') }, inside) : el('div', { class: 'soft' }, inside));
}

/** @param {WeekPage} p */
const daysPart = (p) => (p.days.length ? part(w.weekDays, p.numbers.length ? el('p', { class: 'soft', text: p.numbers.join('  ·  ') }) : null, el('ul', { class: 'week-days' }, p.days.map(dayCard))) : null);

/** The Linear issues finished in it. @param {WeekPage['issues']} issues */
const issuesPart = (issues) => (issues.length ? part(`${w.weekIssues} · ${issues.length}`, issues.map((i) =>
  line('☑️', el('span', { class: 'what' }, i.title, el('span', { class: 'soft small', text: ` ${i.issue}` })), el('span', { class: 'day-tag', text: i.day }), itsLink({ url: i.url, title: `${i.issue} ${i.title}` })))) : null);

// --- What is to clear ----------------------------------------------------------------------------------------

/**
 * A task that is late, to tick, change or delete here.
 * @param {Page} page
 * @param {Now} now
 * @param {Now['overdue'][number]} t
 */
function lateTask(page, now, t) {
  const about = taskWords(t, t.listName, t.list, t.repeats);
  const row = (...inside) => el('div', { class: 'one task' }, inside, dayTag(t.due, true));
  if (!t.id || book.readOnly) return row(el('div', { class: 'line' }, taskMark(t), about), itsPage(t));
  const box = el('input', { type: 'checkbox', on: { change: async () => {
    box.disabled = true;
    try {
      await ask(`/api/notebook/${t.list ? 'tick' : 'task'}`, { date: now.date, list: t.list, id: t.id, title: t.title, checked: box.checked });
      label.classList.toggle('ticked', box.checked);
      page.wrong(null);
    } catch (e) {
      box.checked = !box.checked;
      page.wrong(e);
    }
    box.disabled = false;
  } } });
  const label = el('label', { class: 'line can' }, box, about);
  return row(label, itsPage(t), t.list && !t.from ? pencil({ ...t, title: t.raw ?? t.title }, t.title, page.again) : null, t.repeats || t.url ? null : bin(t, () => page.again()));
}

/**
 * What is to clear: for the last review as it is now, to do here; for another, as it was when the note was written.
 * @param {Page} page
 * @param {WeekPage} p
 */
function clearPart(page, p) {
  const { now } = p;
  const notes = now ? now.notes : p.inboxes.reduce((n, i) => n + i.count, 0);
  const tasks = now ? now.overdue.map((t) => lateTask(page, now, t)) : p.overdue.map((t) => line('⏰', taskWords(t, t.list), el('span', { class: 'day-tag', text: t.due })));
  const all = notes + tasks.length;
  return part(`${w.weekToClear}${all ? ` · ${all}` : ''}`,
    notes ? line('📥', el('span', { class: 'what', text: w.inboxWaits(notes) }), now ? el('a', { class: 'button', href: '#/inbox', text: w.inboxFile }) : null) : null,
    ...tasks, p.unread && !now ? el('p', { class: 'soft', text: p.unread }) : null, all || p.unread ? null : el('p', { class: 'soft', text: w.weekAllClear }));
}

// --- The projects --------------------------------------------------------------------------------------------

/**
 * A stalled project: what is known of it, and an update to write, or a button to pause or finish it. Once one is done,
 * it says so.
 * @param {Page} page
 * @param {WeekProject} x
 */
function stalledProject(page, x) {
  const text = el('input', { type: 'text', maxlength: 500, 'aria-label': `${w.weekUpdate}: ${x.name}`, placeholder: w.weekUpdate, autocomplete: 'off' });
  /** @param {'update' | 'pause' | 'finish'} action @param {HTMLButtonElement} from */
  const act = async (action, from) => {
    if (from.disabled) return;
    from.disabled = true;
    try {
      await ask('/api/notebook/week-project', { note: page.note, project: x.note, action, ...(action === 'update' ? { text: text.value } : {}) });
      page.wrong(null);
      const now = (await page.again())?.stalled.find((s) => s.note === x.note);
      // Another project's update is being written, so only this one is drawn again.
      if (now && its.isConnected) its.replaceWith(stalledProject(page, now));
    } catch (e) {
      page.wrong(e);
      from.disabled = false;
    }
  };
  /** @param {'pause' | 'finish'} action */
  const button = (name, action) => el('button', { type: 'button', class: 'button', text: name, 'aria-label': `${name}: ${x.name}`, on: { click: (e) => void act(action, e.currentTarget) } });
  const save = el('button', { class: 'button', text: w.save, 'aria-label': `${w.save}: ${x.name}` });
  const does = x.did ? el('p', { class: 'soft did', text: `✓ ${x.did}` }) : x.asked ? el('p', { class: 'soft did', text: w.weekAsked }) : book.readOnly ? null
    : [el('form', { class: 'inline', on: { submit: (e) => { e.preventDefault(); void act('update', save); } } }, text, save), el('div', { class: 'inline' }, button(w.weekPause, 'pause'), button(w.weekFinish, 'finish'))];
  const its = el('li', {}, el('div', { class: 'named-project' }, el('a', { class: 'title', href: to.note(`${x.note}.md`), text: x.name }), el('span', { class: 'soft small', text: x.says })),
    x.about.map((a) => el('p', { class: 'small' }, el('span', { class: 'soft', text: `${a.name}: ` }), a.text)), does);
  return its;
}

/** @param {Page} page @param {WeekProject[]} stalled */
const projectsPart = (page, stalled) => (stalled.length ? part(`${w.weekStalled} · ${stalled.length}`, el('ul', { class: 'week-projects' }, stalled.map((x) => stalledProject(page, x)))) : null);

// --- The habits, the titles and the next week ----------------------------------------------------------------

/** A habit's week: a mark for each day, as high as its number when it has one. @param {string} strip */
const weekMarks = (strip) => el('span', { class: 'week-marks', 'aria-hidden': 'true' }, [...strip].map((s) => {
  const high = '▁▂▃▄▅▆▇█'.indexOf(s);
  const mark = el('span', { class: high >= 0 ? 'bar' : s === '✓' ? 'yes' : s === '-' ? 'rest' : '' });
  if (high >= 0) mark.style.height = `${Math.round(((high + 1) / 8) * 16)}px`;
  return mark;
}));

/** @param {WeekPage['habits']} habits */
const habitsPart = (habits) => (habits.length ? part(w.habits, el('ul', { class: 'week-habits' }, habits.map((h) => el('li', {}, el('span', { class: 'name', text: h.name }), weekMarks(h.strip),
  el('strong', { text: w.weekOf(h.done, h.of) }), h.more ? el('span', { class: 'soft small', text: h.more }) : null)))) : null);

/** What was read, watched or made in it. @param {WeekPage['cards']} cards */
const cardsPart = (cards) => (cards.length ? part(w.weekCards, el('ul', { class: 'week-cards' }, cards.map((x) => {
  const sign = () => el('span', { 'aria-hidden': 'true', text: ICONS[x.made ? 'project' : x.kind ?? ''] ?? '🎬' });
  const inside = [el('span', { class: 'photo' }, x.picture ? picture(x.picture, '', sign) : sign()), el('span', { class: 'about' }, el('strong', { text: x.name }), el('span', { class: 'soft small', text: x.says }))];
  return el('li', {}, x.note && to.note(x.note) ? el('a', { href: to.note(x.note) }, inside) : el('div', {}, inside));
}))) : null);

/** A line's words, with its links. @param {{ text: string, note?: string }[]} says */
const linkedWords = (says) => says.map((p) => (p.note && to.note(`${p.note}.md`) ? el('a', { href: to.note(`${p.note}.md`), text: p.text }) : p.text));

/** @param {WeekPage['next']} next */
const nextPart = (next) => (next ? part(w.weekNext, next.length ? el('ul', { class: 'week-next' }, next.map((x) => el('li', {}, el('strong', { text: x.day ?? '' }), el('span', {}, linkedWords(x.says)))))
  : el('p', { class: 'soft', text: w.weekNoneNext })) : null);

// --- The page ------------------------------------------------------------------------------------------------

/** What the review says, by parts. @param {Page} page @param {WeekPage} p */
function reviewParts(page, p) {
  const [habits, cards] = [habitsPart(p.habits), cardsPart(p.cards)];
  return [daysPart(p), issuesPart(p.issues), p.clears ? clearPart(page, p) : null, projectsPart(page, p.stalled),
    habits || cards ? el('div', { class: habits && cards ? 'two' : '' }, habits, cards) : null, nextPart(p.next)].filter((x) => x !== null);
}

/**
 * What notebook.js does for the page of a note.
 * @typedef {object} Shell
 * @property {Function} turnTo puts the page in place
 * @property {(note: string) => HTMLAnchorElement} wayBack
 * @property {(name: string, note: string, says: HTMLElement, mine: number) => EventTarget & { dom: HTMLElement }} writing the box to write a note's text in
 * @property {(body: { dom: HTMLElement }) => void} askImages asks for images to put in that text
 * @property {(body: { dom: HTMLElement }) => void} askFiles the same, for any file
 * @property {(note: string, back: HTMLAnchorElement) => object[]} places the ways to rename, move or delete the note
 * @property {(items: () => object[]) => HTMLElement} more the menu of the page
 * @property {(note: string) => void} whole shows the note as any other, with everything in it
 * @property {(its: object) => void} keep keeps the text as it's written
 */

/**
 * @param {string} note
 * @param {string} text
 * @param {Shell} shell
 */
export async function showWeek(note, mine, text, shell) {
  /** @returns {Promise<WeekPage>} */
  const read = () => ask(`/api/notebook/week?note=${encodeURIComponent(note)}`);
  const p = await read();
  if (mine !== turn) return;
  const folder = topOf(note);
  const back = shell.wayBack(note);
  const says = el('p', { class: 'status bad', role: 'status' });
  const status = el('span', { class: 'status', role: 'status' });
  const question = el('section', { class: 'ask', hidden: true });
  const body = shell.writing(w.weekOwn, note, says, mine);
  const top = el('div', { class: 'week' });

  /** An update being written, in a project other than the one just changed. */
  const writing = () => [...top.querySelectorAll('form')].some((f) => f.querySelector('input')?.value && ![...(f.closest('li')?.querySelectorAll('button') ?? [])].some((b) => b.disabled));
  /** @type {Page} */
  const page = {
    note,
    again: async () => {
      await live?.sync();
      const next = await read().catch(() => null);
      if (next && mine === turn && !writing()) top.replaceChildren(...reviewParts(page, next));
      return mine === turn ? next : null;
    },
    wrong: (e) => { says.textContent = e ? problem(e) : ''; },
  };
  top.replaceChildren(...reviewParts(page, p));

  const more = shell.more(() => [...(book.readOnly ? [] : [{ text: w.addImage, run: () => shell.askImages(body) }, { text: w.addFile, run: () => shell.askFiles(body) }]), { text: w.showEverything, run: () => shell.whole(note) }, { text: w.openObsidian, href: obsidian(note) }, { text: w.weekSettings, href: '#/structure/review' },
    ...(book.readOnly ? [] : shell.places(note, back))]);
  /** @param {string | undefined} its */
  const arrow = (its, sign, name) => (its ? el('a', { class: 'plain heat-arrow', href: to.note(its), 'aria-label': name, title: name, text: sign }) : el('span', { class: 'heat-arrow' }));
  const above = el('p', { class: 'soft', hidden: true }, `${w.weekAbove} `, el('button', { type: 'button', class: 'plain', text: w.showEverything, on: { click: () => shell.whole(note) } }));
  shell.turnTo(divider(folder) ? `in:${folder}` : 'today', `note ${divider(folder) ? colour(folder) : colour('/today')}`,
    el('div', { class: 'head' }, el('div', { class: 'top' }, back, el('div', { class: 'tools' }, more)),
      el('div', { class: 'named week-named' }, arrow(p.before, '‹', w.weekBefore), el('div', {}, el('h1', { text: w.weekNumber(p.n) }), el('span', { class: 'soft', text: weekDates(p) })), arrow(p.after, '›', w.weekAfter))), question, above, says, top,
    el('div', { class: 'top day-top' }, el('h2', { text: w.weekOwn }), status), el('div', { class: 'day-text' }, body.dom));

  let kept = '';
  shell.keep({ note, text, split: weekParts, body, status, ask: question, gone: () => { location.hash = back.hash; },
    changed: (/** @type {string} */ whole, /** @type {{ before: string }} */ parts) => {
      above.hidden = !aboveWeek(whole);
      // The review itself changed, in Obsidian or by the service.
      if (kept && kept !== parts.before) void page.again();
      kept = parts.before;
    } });
}
