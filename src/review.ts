// SPDX-License-Identifier: GPL-3.0-or-later
// The weekly review (vault roles reviewsFolder and reviewTemplate): on Sunday from 06:00 the service makes the week's
// review note, "2026-W49 Revisão", from the template, and keeps its "review" section current until the day ends.
//
// Create-only: a review that exists is never made again, and past weeks never get one (on a Sunday the PC is off,
// no review is made). Only the section between the markers is the service's; the rest of the note is the user's.
//
// The section sums up the week: the inboxes (the inbox folder and each calendar's notes folder) and how many notes
// wait in each; overdue tasks; next week's events; the projects in progress that haven't moved for a while (where they
// left off and their last update, a field to add one, and boxes to pause or finish them: applyReviewActions); each
// habit's week at a glance (habitStats.ts: a strip of the 7 days, days done, average, streak); the media of the week's
// daily notes.

import type { Language } from './config.ts';
import { texts } from './i18n.ts';
import { type CalendarEvent, eventTitle, eventsForDay, inlineText, noteLink } from './agenda.ts';
import { addUpdate, projectActions, projectAfter, projectsInProgress, staleProjects, type Update } from './projects.ts';
import { promises as fs } from 'node:fs';
import { addDays, ddmm, hhmm, localDate, startOfLocalDay, taskDueDate } from './dates.ts';
import { eventNotePath } from './eventNotes.ts';
import { AuthError } from './google/errors.ts';
import { type HabitDef, readThresholds } from './habits.ts';
import { countedDays, formatAverage, habitAverage, type HabitDay, habitDays, habitStreak, habitStrip, habitWeeks, weekStreak } from './habitStats.ts';
import { folderSearch } from './home.ts';
import { COVER_WIDTH, type PeriodInput, mediaTotals, mediaTypeLines, periodMedia } from './periodReview.ts';
import type { RefreshContext } from './sync.ts';
import { dayMediaItems } from './dailyMedia.ts';
import { lastMade, type Made, madeIn } from './making.ts';
import { dailyNotePath, habitsNotePath } from './vault/layout.ts';
import { join, vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';
import { fillTemplate, formatMoment, templateFormats, templatesJsonPath } from './vault/templates.ts';

export const REVIEW = 'review';
/** How many weeks back a weekly goal's weeks in a row are counted. */
const GOAL_WEEKS = 52;
/** How far back the daily notes' making lists are read for the stalled projects. */
const MADE_LOOKBACK = 366;
/** The hour on Sunday from which the review is made. */
export const REVIEW_HOUR = 6;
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

/** Whether the review is made and refreshed now: on Sunday, from 06:00. */
export function isReviewTime(now: Date): boolean {
  return now.getDay() === 0 && now.getHours() >= REVIEW_HOUR;
}

export interface ReviewInput {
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
  /** The projects worked on in the week (the daily notes' making list), in order, with their days. */
  making?: Made[];
  /** The media notes finished (by their end) and started (by their start) in the week, by type; none, no part. */
  finished?: PeriodInput['media'];
  started?: PeriodInput['media'];
}

/** The review section's lines. */
export function renderReview(r: ReviewInput, language: Language = 'pt'): string[] {
  const t = texts(language);
  const out: string[] = [];
  const total = r.inboxes.reduce((a, i) => a + i.count, 0);
  out.push(`### ${t.inboxes(total)}`);
  for (const i of r.inboxes) out.push(`- [${inlineText(i.label)}](${i.search}) · ${t.notes(i.count)}`);

  out.push('', `### ${t.overdueTasks}${r.overdue ? ` · ${r.overdue.length}` : ''}`);
  if (!r.overdue) out.push(t.tasksUnreadable);
  else if (!r.overdue.length) out.push(t.none);
  else for (const k of r.overdue) out.push(`- ${inlineText(k.title)} · *${inlineText(k.list)}* · ${t.dayMonth(k.due)}`);

  const count = r.nextWeek.reduce((a, d) => a + d.events.length, 0);
  const heading = r.nextWeek.length ? t.nextWeek(t.dayMonth(r.nextWeek[0].date), t.dayMonth(r.nextWeek.at(-1)!.date)) : t.nextWeek('', '').replace(/ \(.*\)$/, '');
  out.push('', `### ${heading} · ${t.events(count)}`);
  for (const d of r.nextWeek) {
    const day = `**${t.weekdays[dateOf(d.date).getDay()]} ${t.dayMonth(d.date)}**`;
    for (const e of d.events) {
      const when = e.allDay ? t.allDay : `${hhmm(e.start!)}–${hhmm(e.end!)}`;
      out.push(`- ${day} · ${when} · ${eventTitle(e, t)} · *${inlineText(e.calendar)}*`);
    }
  }
  if (!count) out.push(t.nothingPlanned);

  if (r.stalled?.length) {
    out.push('', `### ${t.staleProjects(r.stalled.length)}`);
    out.push(`*${t.staleProjectsHint}*`);
    for (const p of r.stalled) {
      out.push(`- ${noteLink(p.note, p.name)} · ${t.daysUntouched(p.days)}`);
      if (p.lastUpdate) out.push(`  - *${t.lastUpdate}:* ${t.dayMonth(p.lastUpdate.date)} · ${inlineText(p.lastUpdate.text)}`);
      if (p.leftOff?.length) out.push(`  - *${t.leftOff}:* ${p.leftOff.map(inlineText).join(' · ')}`);
      out.push(`  - ${t.updateField}: `, `  - [ ] ${t.pauseProject}`, `  - [ ] ${t.finishProject}`);
    }
  }

  out.push('', `### ${t.habitsHeading}`);
  if (!r.habits.length) out.push(t.noHabits);
  for (const h of r.habits) {
    const parts = [`- ${inlineText(h.name)}${h.strip ? ` \`${h.strip}\`` : ''} ${h.done}/${h.days}`];
    if (h.average !== undefined) parts.push(t.average(formatAverage(h.average)));
    // A weekly goal: reached or not, and its weeks in a row instead of days.
    if (h.goal !== undefined) {
      parts.push(t.weekGoal(h.goal, !!h.reached));
      if (h.weeks !== undefined && h.weeks >= 2) parts.push(t.weeksInARow(h.weeks));
    } else if (h.streak !== undefined && h.streak >= 2) parts.push(t.inARow(h.streak)); // one day says nothing the strip doesn't
    out.push(parts.join(' · '));
  }

  if (r.making?.length) {
    out.push('', `### ${t.makingWeekHeading}`);
    for (const m of r.making) out.push(`- ${itemText(m.item)} · ${t.daysCount(m.days)}`);
  }

  out.push('', `### ${t.mediaHeading}`);
  if (!r.media.length) out.push(t.nothingRecorded);
  for (const m of r.media) out.push(`- ${itemText(m)}`);
  for (const [heading, media] of [[t.mediaFinishedWeek, r.finished], [t.mediaStartedWeek, r.started]] as const) {
    if (!media?.length) continue;
    out.push('', `### ${heading} · ${mediaTotals(media, t)}`, ...mediaTypeLines(media, COVER_WIDTH.month));
  }
  return out;
}

/** A list item from a daily note: a link stays a link; anything else is text. */
const itemText = (m: string) => (/^\[\[[^\]]+\]\]$/.test(m) ? m : inlineText(m));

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
): Pick<ReviewInput, 'habits' | 'media' | 'making'> {
  const media: string[] = [];
  for (const n of notes) for (const m of n ? dayMediaItems(n) : []) if (!media.includes(m)) media.push(m);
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
 * On Sunday from 06:00: makes the week's review if it doesn't exist. Returns its path in the vault when its section
 * is to be filled (after the agenda, with the tasks it read: see fillReview); its problems go to `warnings` now, so
 * the agenda's status line shows them.
 */
export async function makeReview(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'now'>, warnings: string[]): Promise<string | undefined> {
  const { config, io, log } = ctx;
  const { reviewsFolder, reviewTemplate } = config.vault;
  if (!reviewsFolder || !isReviewTime(ctx.now)) return undefined;
  const today = localDate(ctx.now);
  const t = texts(config.language);
  const rel = reviewNote(reviewsFolder, today, config.language);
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
    text = fillTemplate(template, { title, date: today, now: ctx.now, ...formats });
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
 * it's done once. Runs before the
 * review's section is refreshed on Sunday, which would otherwise drop the ticks.
 */
export async function applyReviewActions(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'now'>): Promise<void> {
  const { config, io, log } = ctx;
  if (!config.vault.reviewsFolder) return;
  const today = localDate(ctx.now);
  const t = texts(config.language);
  // The last two Sundays (today, if it's one).
  const sunday = addDays(today, -ctx.now.getDay());
  for (const week of [sunday, addDays(sunday, -7)]) {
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
export async function fillReview(ctx: RefreshContext, rel: string, tasks: ReviewTask[] | undefined, authFailed: Set<string>): Promise<void> {
  const { config, io, log, google } = ctx;
  const today = localDate(ctx.now);
  const file = vaultFile(config.vaultPath, rel);

  // Next week's events, from the calendars shown in the agenda.
  const monday = addDays(today, 1);
  const events: CalendarEvent[] = [];
  for (const account of config.accounts) {
    if (authFailed.has(account.key)) continue;
    try {
      for (const cal of account.calendars.filter((c) => c.agenda)) {
        for (const e of await google.events(account.key, cal.id, startOfLocalDay(monday), startOfLocalDay(addDays(monday, 7)))) {
          events.push({ ...e, calendar: cal.name, note: await eventNotePath(ctx, account.key, cal.id, e) });
        }
      }
    } catch (e) {
      if (e instanceof AuthError) continue;
      log.warn(`Could not read next week's events for "${account.key}"; review not refreshed: ${(e as Error).message}`);
      return;
    }
  }
  const seen = new Set<CalendarEvent>();
  const nextWeek = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    // An event over several days is listed on its first day in the week.
    const day = eventsForDay(events, date).filter((e) => !seen.has(e));
    day.forEach((e) => seen.add(e));
    day.sort((x, y) => (x.allDay !== y.allDay ? (x.allDay ? -1 : 1) : x.allDay ? x.title.localeCompare(y.title) : x.start!.getTime() - y.start!.getTime()));
    return { date, events: day };
  });

  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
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
    const dates = Array.from({ length: GOAL_WEEKS * 7 }, (_, i) => addDays(today, i - GOAL_WEEKS * 7 + 1));
    return { dates, notes: await Promise.all(dates.map((d) => io.read(dailyNotePath(config, d)))) };
  };
  const [finished, started] = await Promise.all((['finished', 'started'] as const).map((w) => periodMedia(week, config, io, w)
    .catch((e) => (log.warn(`Could not list the week's media for the review: ${(e as Error).message}`), []))));
  const lines = renderReview({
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
  }, config.language);

  const text = await io.read(file);
  const sec = text === null ? null : findSection(text, REVIEW);
  if (text === null || !sec) return;
  if (lines.length === sec.lines.length && lines.every((l, i) => l === sec.lines[i])) return;
  const next = replaceSection(text, REVIEW, lines)!;
  if (await io.update(file, text, next, `review (${lines.length} lines)`)) log.info(`Updated ${rel}: the week's summary`);
}
