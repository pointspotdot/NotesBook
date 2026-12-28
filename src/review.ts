// SPDX-License-Identifier: GPL-3.0-or-later
// The weekly review (vault roles reviewsFolder, reviewTemplate and review): on Sunday from 06:00, or the day and hour
// chosen, the service makes the week's review note, "2026-W49 Revisão", from the template, and keeps its "review" section
// current until the week ends (chosen for Monday, until that day ends).
//
// Create-only: a review that exists is never made again, and past weeks never get one (with the PC off all
// that time, no review is made). Only the section between the markers is the service's; the rest of the note is the user's.
//
// The section sums up the week: the Linear issues finished in it; the inboxes (the inbox folder and each calendar's notes folder) and how many notes
// wait in each; overdue tasks; next week's events; the projects in progress that haven't moved for a while (where they
// left off and their last update, a field to add one, and boxes to pause or finish them: applyReviewActions); each
// habit's week at a glance (habitStats.ts: a strip of the 7 days, days done, average, streak); the media of the week's
// daily notes.

import type { Language } from './config.ts';
import { type Texts, texts } from './i18n.ts';
import { birthdayEvents } from './birthdays.ts';
import { type CalendarEvent, cellCover, eventTitle, eventsForDay, eventsOnce, inlineText, noteLink } from './agenda.ts';
import { addUpdate, projectActions, projectAfter, projectsInProgress, staleProjects, type Update } from './projects.ts';
import { promises as fs } from 'node:fs';
import { addDays, ddmm, hhmm, localDate, startOfLocalDay, taskDueDate } from './dates.ts';
import { eventNotePath } from './eventNotes.ts';
import { AuthError } from './google/errors.ts';
import { type HabitDef, readThresholds } from './habits.ts';
import { countedDays, formatAverage, habitAverage, type HabitDay, habitDays, habitStreak, habitStrip, habitWeeks, weekStreak } from './habitStats.ts';
import { type CalendarDay, calendarLines, dayCards, folderSearch, readGoogleDays } from './home.ts';
import { type PeriodInput, periodMedia } from './periodReview.ts';
import { safeLinearUrl } from './linear.ts';
import type { LinearRun, RefreshContext } from './sync.ts';
import { dayMediaItems } from './dailyMedia.ts';
import { lastMade, type Made, madeIn } from './making.ts';
import { dailyNotePath, habitsNotePath } from './vault/layout.ts';
import { DEFAULT_ROLES, join, REVIEW_PARTS, type ReviewChoices, vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';
import { fillTemplate, formatMoment, templateFormats, templatesJsonPath } from './vault/templates.ts';

export const REVIEW = 'review';
/** How many weeks back a weekly goal's weeks in a row are counted. */
const GOAL_WEEKS = 52;
/** How far back the daily notes' making lists are read for the stalled projects. */
const MADE_LOOKBACK = 366;
/** The daily notes' older property with the media of the day (dailyMedia.ts has the lists that replace it). */
export { MEDIA_PROPERTY } from './dailyMedia.ts';

const dateOf = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** The review's note (path in the vault) for the week of `sunday` (YYYY-MM-DD): "2026-W49 Revisão.md", "2026-W49 Review.md". */
export function reviewNote(reviewsFolder: string, sunday: string, language: Language = 'pt'): string {
  return join(reviewsFolder, `${formatMoment(dateOf(sunday), 'GGGG-[W]WW')} ${texts(language).reviewName}.md`);
}

/**
 * The Sunday that ends the week whose review is made and refreshed now, if there is one: from the hour of the day chosen
 * to the end of that Sunday; chosen for Monday, that day, for the week that just ended.
 */
export function reviewSunday(now: Date, at: ReviewChoices = DEFAULT_ROLES.review): string | undefined {
  if (at.day === 'never') return undefined;
  const today = localDate(now);
  const day = (now.getDay() + 6) % 7; // Monday is 0
  const from = { friday: 4, saturday: 5, sunday: 6, monday: 0 }[at.day];
  if (day === from ? now.getHours() < at.hour : day < from || from === 0) return undefined;
  return from === 0 ? addDays(today, -1) : addDays(today, 6 - day);
}

export interface ReviewInput {
  /** The week gone by (Monday to Sunday) as calendar cards, with its numbers; left out, no part. */
  week?: {
    days: CalendarDay[];
    /** The review's day, in bold. */
    today: string;
    /** Tasks done and events in the week; undefined when Google couldn't be read. */
    tasksDone?: number;
    events?: number;
    /** The days whose daily note has something written outside NotesBook's sections. */
    written: number;
  };
  /** Your Linear issues finished in the week, in order; without Linear or any, no part. */
  issues?: { issue: string; title: string; url: string; date: string }[];
  /** That part as the note has it, for when Linear can't be read. */
  issuesBefore?: string[];
  inboxes: { label: string; search: string; count: number }[];
  /** Open tasks due before today; undefined when Google couldn't be read. */
  overdue?: { title: string; list: string; due: string }[];
  /** Next week's days (Monday first), with the events of each. */
  nextWeek: { date: string; events: CalendarEvent[] }[];
  /** Projects in progress whose note hasn't changed for a while (the setting's days), with where they left off. */
  stalled?: { note: string; name: string; days: number; leftOff?: string[]; lastUpdate?: Update }[];
  /** Each habit's week: one character a day (habitStrip), days done, a number habit's average, the current streak. */
  habits: { name: string; done: number; days: number; strip?: string; average?: number; streak?: number; goal?: number; reached?: boolean; weeks?: number }[];
  /** The day's media lists' items in the week's daily notes (dailyMedia.ts), in order, without repeats. */
  media: string[];
  /** On how many of the week's days each of `media` was listed. */
  mediaDays?: number[];
  /** The projects worked on in the week (the daily notes' making list), in order, with their days. */
  making?: Made[];
  /** The media notes finished (by their end) and started (by their start) in the week, by type; none, no part. */
  finished?: PeriodInput['media'];
  started?: PeriodInput['media'];
}

/** An event on this many of next week's days or more is listed once, after the days. */
const REPEATED_DAYS = 4;
const q = (line: string) => (line ? `> ${line}` : '>');
/** In a table a "|" ends the cell: escaped. */
const cell = (s: string) => s.replace(/(?<!\\)\|/g, '\\|');

/**
 * The review section's lines, callouts the notesbook-calendar.css snippet styles as the Home's: the week gone by as
 * day cards with its numbers; what's to clear (the inboxes and the overdue tasks); next week, a line a day (an event on
 * most days listed once, after them); the stalled projects (plain lines: their boxes and fields are read back); the
 * habits; and the week's media and projects as cards.
 */
export function renderReview(r: ReviewInput, language: Language = 'pt', leaveOut: ReviewChoices['leaveOut'] = []): string[] {
  const its = { week: weekPart, issues: issuesPart, clear: clearPart, next: nextPart, projects: projectsPart, habits: habitsPart, media: mediaPart };
  return REVIEW_PARTS.filter((p) => !leaveOut.includes(p)).map((p) => its[p](r, texts(language))).filter((lines) => lines.length)
    .flatMap((lines, i) => (i ? ['', ...lines] : lines));
}

function weekPart(r: ReviewInput, t: Texts): string[] {

  const w = r.week;
  if (!w?.days.length) return [];
  const numbers = [
    ...(w.tasksDone !== undefined ? [`✅ ${t.tasksDone(w.tasksDone)}`] : []),
    ...(w.events !== undefined ? [`📅 ${t.events(w.events)}`] : []),
    t.daysWritten(w.written, w.days.length),
  ];
  const cards = calendarLines(w.days, w.today, t).slice(1);
  return [`> [!calendar] ${t.weekTitle(t.dayMonth(w.days[0].date), t.dayMonth(w.days.at(-1)!.date))}`, q(numbers.join(' · ')), '>', ...cards];
}

const ISSUES = '> [!success|issues] ';
function issuesPart(r: ReviewInput, t: Texts): string[] {
  if (!r.issues) return r.issuesBefore ?? [];
  if (!r.issues.length) return [];
  return [`${ISSUES}${t.issuesFinished(r.issues.length)}`, ...r.issues.map((i) => q(`- [${inlineText(i.issue)}](${i.url}) ${inlineText(i.title)} · ${t.dayMonth(i.date)}`))];
}
/** The part as it is in the review's lines. */
export function issuesIn(lines: string[]): string[] {
  const from = lines.findIndex((l) => l.startsWith(ISSUES));
  if (from < 0) return [];
  const to = lines.findIndex((l, i) => i > from && !l.startsWith('>'));
  return lines.slice(from, to < 0 ? undefined : to);
}

/** Your issues completed on these days; undefined when Linear can't be read, or isn't connected. */
async function issuesFinished(ctx: RefreshContext, dates: string[], run: LinearRun): Promise<ReviewInput['issues']> {
  if (!ctx.linear || run.refused || run.unreadable) return undefined;
  try {
    return (await ctx.linear.issues(startOfLocalDay(dates[0])))
      .filter((i) => i.stateType === 'completed' && i.completedAt && safeLinearUrl(i.url))
      .map((i) => ({ issue: i.identifier, title: i.title, url: safeLinearUrl(i.url)!, date: localDate(new Date(i.completedAt!)), at: i.completedAt! }))
      .filter((i) => dates.includes(i.date)).sort((a, b) => a.at.localeCompare(b.at)).map(({ at, ...i }) => i);
  } catch (e) {
    ctx.log.warn(`Could not read the week's Linear issues for the review: ${(e as Error).message}`);
    return undefined;
  }
}

function clearPart(r: ReviewInput, t: Texts): string[] {
  const inboxNotes = r.inboxes.reduce((a, i) => a + i.count, 0);
  const out = [`> [!todo|clear] ${t.toClear(inboxNotes + (r.overdue?.length ?? 0))}`];
  for (const i of r.inboxes) out.push(q(`- [${inlineText(i.label)}](${i.search}) · ${t.notes(i.count)}`));
  if (!r.overdue) out.push(q(`- ⏰ ${t.tasksUnreadable}`));
  else for (const k of r.overdue) out.push(q(`- ⏰ ${inlineText(k.title)} · *${inlineText(k.list)}* · ${t.dayMonth(k.due)}`));
  return out;
}

function nextPart(r: ReviewInput, t: Texts): string[] {
  const count = r.nextWeek.reduce((a, d) => a + d.events.length, 0);
  const heading = r.nextWeek.length ? t.nextWeek(t.dayMonth(r.nextWeek[0].date), t.dayMonth(r.nextWeek.at(-1)!.date)) : t.nextWeek('', '').replace(/ \(.*\)$/, '');
  const out = [`> [!calendar|next] ${heading} · ${t.events(count)}`];
  // The same event (title and times) on most days: once, after the days.
  const when = (e: CalendarEvent) => (e.allDay ? '' : `${hhmm(e.start!)}–${hhmm(e.end!)}`);
  const key = (e: CalendarEvent) => `${when(e)}|${e.title}`;
  const onDays = new Map<string, { event: CalendarEvent; days: number }>();
  for (const d of r.nextWeek) {
    for (const k of new Set(d.events.map(key))) {
      const first = d.events.find((e) => key(e) === k)!;
      onDays.set(k, { event: onDays.get(k)?.event ?? first, days: (onDays.get(k)?.days ?? 0) + 1 });
    }
  }
  const repeated = [...onDays].filter(([, v]) => v.days >= REPEATED_DAYS);
  const isRepeated = (e: CalendarEvent) => repeated.some(([k]) => k === key(e));
  const item = (e: CalendarEvent) => [when(e), eventTitle(e, t)].filter(Boolean).join(' ');
  for (const d of r.nextWeek) {
    const shown = d.events.filter((e) => !isRepeated(e));
    if (shown.length) out.push(q(`- **${t.weekdays[dateOf(d.date).getDay()]} ${t.dayMonth(d.date)}** · ${shown.map(item).join(' · ')}`));
  }
  for (const [, v] of repeated) out.push(q(`- 🔁 ${item(v.event)} · ${t.repeatsOn(v.days)}`));
  if (!count) out.push(q(t.nothingPlanned));
  return out;
}

function projectsPart(r: ReviewInput, t: Texts): string[] {
  if (!r.stalled?.length) return [];
  const out = [`### ${t.staleProjects(r.stalled.length)}`, `*${t.staleProjectsHint}*`];
  for (const p of r.stalled) {
    out.push(`- ${noteLink(p.note, p.name)} · ${t.daysUntouched(p.days)}`);
    if (p.lastUpdate) out.push(`  - *${t.lastUpdate}:* ${t.dayMonth(p.lastUpdate.date)} · ${inlineText(p.lastUpdate.text)}`);
    if (p.leftOff?.length) out.push(`  - *${t.leftOff}:* ${p.leftOff.map(inlineText).join(' · ')}`);
    out.push(`  - ${t.updateField}: `, `  - [ ] ${t.pauseProject}`, `  - [ ] ${t.finishProject}`);
  }
  return out;
}

function habitsPart(r: ReviewInput, t: Texts): string[] {
  const out = [`> [!tip|habits] ${t.habitsHeading}`];
  if (!r.habits.length) out.push(q(t.noHabits));
  for (const h of r.habits) {
    const parts = [`- ${inlineText(h.name)}${h.strip ? ` \`${h.strip}\`` : ''} ${h.done}/${h.days}`];
    if (h.average !== undefined) parts.push(t.average(formatAverage(h.average)));
    // A weekly goal: reached or not, and its weeks in a row instead of days.
    if (h.goal !== undefined) {
      parts.push(t.weekGoal(h.goal, !!h.reached));
      if (h.weeks !== undefined && h.weeks >= 2) parts.push(t.weeksInARow(h.weeks));
    } else if (h.streak !== undefined && h.streak >= 2) parts.push(t.inARow(h.streak)); // one day says nothing the strip doesn't
    out.push(q(parts.join(' · ')));
  }
  return out;
}

function mediaPart(r: ReviewInput, t: Texts): string[] {
  const cards = weekCards(r, t);
  const out = [`> [!quote|progress] ${t.weekMediaTitle}${cards.length ? ` · ${cards.length}` : ''}`];
  if (!cards.length) out.push(q(t.nothingRecorded));
  else out.push(q(`|${'  |'.repeat(cards.length)}`), q(`|${':-:|'.repeat(cards.length)}`), q(`| ${cards.join(' | ')} |`));
  return out;
}

/**
 * The week's media and projects as cards: each title listed in the daily notes (with on how many days), or started or
 * finished in the week (by its note: its cover and 🏁 or ▶️), once; then each project worked on, with 🧶.
 */
function weekCards(r: ReviewInput, t: Texts): string[] {
  const nameOf = (m: string) => (/^\[\[([^\]|#]+)/.exec(m)?.[1] ?? m).split('/').at(-1)!.trim().toLowerCase();
  const media: { name: string; link: string; cover?: string; badges: string[]; days?: number }[] = [];
  r.media.forEach((m, i) => media.push({ name: nameOf(m), link: itemText(m), badges: [], days: r.mediaDays?.[i] }));
  for (const [badge, groups] of [[t.finishedBadge, r.finished], [t.startedBadge, r.started]] as const) {
    for (const g of groups ?? []) {
      for (const x of g.items) {
        let card = media.find((c) => c.name === x.name.toLowerCase());
        if (!card) media.push((card = { name: x.name.toLowerCase(), link: noteLink(x.note, x.name), badges: [] }));
        card.cover ??= x.cover;
        if (!card.badges.includes(badge)) card.badges.push(badge);
      }
    }
  }
  const text = (top: string, link: string, more: string[]) => `${top ? `${top}<br>` : ''}**${cell(link)}**${more.length ? `<br>${more.join(' · ')}` : ''}`;
  return [
    ...media.map((c) => text(cellCover(c.cover), c.link, [...c.badges, ...(c.days ? [t.daysCount(c.days)] : [])])),
    ...(r.making ?? []).map((m) => text('🧶', itemText(m.item), [t.daysCount(m.days)])),
  ];
}

/** A list item from a daily note: a link stays a link; anything else is text. */
const itemText = (m: string) => (/^\[\[[^\]]+\]\]$/.test(m) ? m : inlineText(m));

/**
 * Whether a daily note has something written by hand: anything outside its frontmatter, NotesBook's sections,
 * comments and headings.
 */
export function journalWritten(note: string | null): boolean {
  if (note === null) return false;
  const body = note
    .replace(/^---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/, '')
    .replace(/%% vault-sync:start (\S+) %%[\s\S]*?%% vault-sync:end \1 %%/g, '')
    .replace(/%%[\s\S]*?%%/g, '');
  return body.split(/\r?\n/).some((l) => l.trim() && !/^\s*#{1,6}\s/.test(l) && !/^\s*[-*]\s*$/.test(l));
}

/** The inbox folder, then each calendar's notes folder (once each), with a label for each. */
export function inboxFolders(config: RefreshContext['config']): { label: string; folder: string }[] {
  const out: { label: string; folder: string }[] = [];
  const last = (f: string) => f.split('/').at(-1) || f;
  const add = (folder: string, label: string) => {
    const f = folder.replace(/\\/g, '/').replace(/\/+$/, '');
    if (f && !out.some((o) => o.folder === f)) out.push({ folder: f, label });
  };
  add(config.vault.inboxFolder, last(config.vault.inboxFolder.replace(/\\/g, '/')));
  for (const a of config.accounts) {
    for (const c of a.calendars) {
      if (c.notes.kind === 'folder' && !c.notes.inbox) add(c.notes.folder, `${last(c.notes.folder.replace(/\\/g, '/'))} · ${c.name}`);
    }
  }
  return out;
}

/** The notes directly in a folder (not in its subfolders). */
async function countNotes(vaultPath: string, folder: string): Promise<number> {
  try {
    const entries = await fs.readdir(vaultFile(vaultPath, folder), { withFileTypes: true });
    return entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.md')).length;
  } catch {
    return 0;
  }
}

/**
 * Each habit's week, the media and the projects worked on, from the daily notes of the week Monday..Sunday (null: no
 * note that day; `dates`, their days).
 */
export function weekFromNotes(
  habits: HabitDef[],
  notes: (string | null)[],
  thresholds: Map<string, number>,
  dates: string[] = [],
  history?: { dates: string[]; notes: (string | null)[] },
): Pick<ReviewInput, 'habits' | 'media' | 'mediaDays' | 'making'> {
  const media: string[] = [];
  const mediaDays: number[] = [];
  for (const n of notes) {
    for (const m of new Set(n ? dayMediaItems(n) : [])) {
      const i = media.indexOf(m);
      if (i < 0) {
        media.push(m);
        mediaDays.push(1);
      } else mediaDays[i]++;
    }
  }
  return {
    habits: habits.map((h) => {
      const days = habitDays(h, notes, thresholds, dates.length ? dates : undefined);
      return {
        name: h.name,
        done: days.filter((d) => d.done).length,
        days: countedDays(days),
        strip: habitStrip(h, days),
        average: habitAverage(h, days),
        streak: habitStreak(days),
        ...(h.perWeek ? weekGoal(h, h.perWeek, days, thresholds, history) : {}),
      };
    }),
    media,
    mediaDays,
    making: madeIn(dates, notes),
  };
}

/**
 * A weekly goal in the review: whether the week reached it, and the weeks in a row that did, from `history` (the notes
 * of the weeks before and this one, oldest first) when given.
 */
function weekGoal(h: HabitDef, goal: number, days: HabitDay[], thresholds: Map<string, number>, history?: { dates: string[]; notes: (string | null)[] }) {
  const reached = days.filter((d) => d.done).length >= goal;
  if (!history) return { goal, reached };
  return { goal, reached, weeks: weekStreak(habitWeeks(goal, history.dates, habitDays(h, history.notes, thresholds))) };
}

/** A task as the refresh read it from Google. */
export interface ReviewTask {
  title: string;
  status: string;
  due?: string;
  listTitle: string;
}

/**
 * On Sunday from 06:00, or when chosen: makes the week's review if it doesn't exist. Returns its path in the vault when its section
 * is to be filled (after the agenda, with the tasks it read: see fillReview); its problems go to `warnings` now, so
 * the agenda's status line shows them.
 */
export async function makeReview(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'now'>, warnings: string[]): Promise<string | undefined> {
  const { config, io, log } = ctx;
  const { reviewsFolder, reviewTemplate } = config.vault;
  const sunday = reviewSunday(ctx.now, config.vault.review);
  if (!reviewsFolder || !sunday) return undefined;
  const t = texts(config.language);
  const rel = reviewNote(reviewsFolder, sunday, config.language);
  const file = vaultFile(config.vaultPath, rel);

  let text = await io.read(file);
  if (text === null) {
    const template = await io.read(vaultFile(config.vaultPath, reviewTemplate));
    if (template === null) {
      warnings.push(t.reviewTemplateMissing(reviewTemplate));
      return undefined;
    }
    const formats = templateFormats(await io.read(templatesJsonPath(config.vaultPath)));
    const title = rel.split('/').at(-1)!.replace(/\.md$/, '');
    text = fillTemplate(template, { title, date: sunday, now: ctx.now, ...formats });
    if (await io.create(file, text)) log.info(`Created ${rel}`);
  }
  if (!findSection(text, REVIEW)) {
    warnings.push(t.reviewNoMarkers(rel, REVIEW));
    return undefined;
  }
  return rel;
}

/**
 * Under the stalled projects of this week's and last week's reviews: a filled-in Update field goes to the project's
 * updates log; a ticked Pause or Finish box sets its status. Then the line says what was done ("Paused · 19/12"), so
 * it's done once. Runs before the review's section is refreshed, which would otherwise drop the ticks.
 */
export async function applyReviewActions(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'now'>): Promise<void> {
  const { config, io, log } = ctx;
  if (!config.vault.reviewsFolder) return;
  const today = localDate(ctx.now);
  const t = texts(config.language);
  // The last two Sundays (today, if it's one), and the one to come: its review may be there from Friday.
  const sunday = addDays(today, -ctx.now.getDay());
  for (const week of [addDays(sunday, 7), sunday, addDays(sunday, -7)]) {
    const rel = reviewNote(config.vault.reviewsFolder, week, config.language);
    const file = vaultFile(config.vaultPath, rel);
    const text = await io.read(file);
    if (text === null) continue;
    const actions = projectActions(text);
    if (!actions.length) continue;
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    for (const a of actions) {
      const projectFile = vaultFile(config.vaultPath, `${a.note}.md`);
      const before = await io.read(projectFile);
      const indent = /^\s*/.exec(lines[a.line])![0];
      if (a.action === 'update') {
        // The update goes to the project's log; the field says it's there, and no longer reads as one to add.
        if (before === null) continue;
        const after = addUpdate(before, { date: today, text: a.text! }, t.updatesHeading);
        if (await io.update(projectFile, before, after, 'update')) log.info(`Added an update to ${a.note}, from ${rel}`);
        lines[a.line] = `${indent}- *${t.updated(t.dayMonth(today))}:* ${a.text}`;
        continue;
      }
      const after = before === null ? null : projectAfter(before, a.action, today, { paused: t.statusPaused, finished: t.statusFinished });
      if (before !== null && after !== null && (await io.update(projectFile, before, after, `status (${a.action})`))) {
        log.info(`${a.action === 'pause' ? 'Paused' : 'Finished'} ${a.note}, from ${rel}`);
      }
      const done = a.action === 'pause' ? t.projectPaused(t.dayMonth(today)) : t.projectFinished(t.dayMonth(today));
      lines[a.line] = `${indent}- [x] ${done}`;
    }
    const next = lines.join(eol);
    if (next !== text && (await io.update(file, text, next, 'project actions'))) log.info(`Updated ${rel}: the stalled projects' boxes`);
  }
}

/** Fills the review's section (`rel`, from makeReview). `tasks`: those the agenda read (undefined: Google couldn't be read). */
export async function fillReview(ctx: RefreshContext, rel: string, tasks: ReviewTask[] | undefined, authFailed: Set<string>, linear: LinearRun): Promise<void> {
  const { config, io, log, google } = ctx;
  const today = localDate(ctx.now);
  const file = vaultFile(config.vaultPath, rel);
  const sunday = reviewSunday(ctx.now, config.vault.review) ?? today;
  const { leaveOut } = config.vault.review;

  // Next week's events, from the calendars shown in the agenda.
  const monday = addDays(sunday, 1);
  const read: CalendarEvent[] = [];
  for (const account of leaveOut.includes('next') ? [] : config.accounts) {
    if (authFailed.has(account.key)) continue;
    try {
      for (const cal of account.calendars.filter((c) => c.agenda)) {
        for (const e of await google.events(account.key, cal.id, startOfLocalDay(monday), startOfLocalDay(addDays(monday, 7)))) {
          read.push({ ...e, calendar: cal.name, note: await eventNotePath(ctx, account.key, cal.id, e) });
        }
      }
    } catch (e) {
      if (e instanceof AuthError) continue;
      log.warn(`Could not read next week's events for "${account.key}"; review not refreshed: ${(e as Error).message}`);
      return;
    }
  }
  const events = eventsOnce(read);
  if (!leaveOut.includes('next')) events.push(...(await birthdayEvents(ctx, Array.from({ length: 7 }, (_, i) => addDays(monday, i)), events)));
  const seen = new Set<CalendarEvent>();
  const nextWeek = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    // An event over several days is listed on its first day in the week.
    const day = eventsForDay(events, date).filter((e) => !seen.has(e));
    day.forEach((e) => seen.add(e));
    day.sort((x, y) => (x.allDay !== y.allDay ? (x.allDay ? -1 : 1) : x.allDay ? x.title.localeCompare(y.title) : x.start!.getTime() - y.start!.getTime()));
    return { date, events: day };
  });

  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(sunday, i - 6));
  const notes = await Promise.all(weekDates.map((d) => io.read(dailyNotePath(config, d))));
  const { values: thresholds } = readThresholds(config.habits, await io.read(habitsNotePath(config)), '');
  // A day that links a project moves it: the year's daily notes, read only when there are projects.
  const made = async () => {
    const dates = Array.from({ length: MADE_LOOKBACK }, (_, i) => addDays(today, -i));
    return madeIn(dates, await Promise.all(dates.map((d) => io.read(dailyNotePath(config, d)))));
  };
  const stalled = await projectsInProgress(config, io)
    .then(async (all) => {
      const days = all.length ? await made() : [];
      return all.map((p) => ({ ...p, lastMade: lastMade(p, days) }));
    })
    .then((all) => staleProjects(all, ctx.now, config.vault.staleProjectDays).map(({ note, name, days, leftOff, lastUpdate }) => ({ note, name, days, leftOff, lastUpdate })))
    .catch((e) => (log.warn(`Could not list the projects for the review: ${(e as Error).message}`), []));

  const week = { dates: weekDates };
  // The weeks before, for a weekly goal's weeks in a row: a year's notes, read only when a habit has one.
  const goalHistory = async () => {
    if (!config.habits.some((h) => h.perWeek)) return undefined;
    const dates = Array.from({ length: GOAL_WEEKS * 7 }, (_, i) => addDays(sunday, i - GOAL_WEEKS * 7 + 1));
    return { dates, notes: await Promise.all(dates.map((d) => io.read(dailyNotePath(config, d)))) };
  };
  const [finished, started] = await Promise.all((['finished', 'started'] as const).map((w) => periodMedia(week, config, io, w)
    .catch((e) => (log.warn(`Could not list the week's media for the review: ${(e as Error).message}`), []))));
  // The week gone by as cards: its events and tasks, read for it.
  const past = await readGoogleDays(ctx, weekDates, authFailed, 'the review');
  const inWeek = new Set(weekDates);
  const weekCardsDays = await dayCards(config, io, weekDates, today, past.events, past.tasks, thresholds);
  const text = await io.read(file);
  const sec = text === null ? null : findSection(text, REVIEW);
  if (text === null || !sec) return;
  const lines = renderReview({
    issues: leaveOut.includes('issues') ? undefined : await issuesFinished(ctx, weekDates, linear),
    issuesBefore: ctx.linear ? issuesIn(sec.lines) : [],
    week: {
      days: weekCardsDays,
      today,
      tasksDone: past.read ? past.tasks.filter((k) => !k.deleted && k.status === 'completed' && k.completed && inWeek.has(localDate(new Date(k.completed)))).length : undefined,
      events: past.read ? weekCardsDays.reduce((a, d) => a + (d.events ?? 0), 0) : undefined,
      written: notes.filter(journalWritten).length,
    },
    inboxes: await Promise.all(inboxFolders(config).map(async (i) => ({ label: i.label, search: folderSearch(config.vaultPath, i.folder), count: await countNotes(config.vaultPath, i.folder) }))),
    overdue: tasks
      ?.filter((t) => t.status !== 'completed' && t.due && taskDueDate(t.due) < today)
      .map((t) => ({ title: t.title, list: t.listTitle, due: taskDueDate(t.due!) }))
      .sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title)),
    nextWeek,
    stalled,
    ...weekFromNotes(config.habits, notes, thresholds, weekDates, await goalHistory()),
    finished,
    started,
  }, config.language, leaveOut);

  if (lines.length === sec.lines.length && lines.every((l, i) => l === sec.lines[i])) return;
  const next = replaceSection(text, REVIEW, lines)!;
  if (await io.update(file, text, next, `review (${lines.length} lines)`)) log.info(`Updated ${rel}: the week's summary`);
}
