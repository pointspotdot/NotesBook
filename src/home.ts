// SPDX-License-Identifier: GPL-3.0-or-later
// The Home note (a vault role): the vault's start page, opened by "Open Home" in the tray and the phone app.
//
// A Home made by the vault check's Fix has a today section (%% vault-sync:start today %%): the date and the week,
// links to today's note and the inbox, how many events and tasks today, and each habit done or not with its streak.
// Then links to the habits note and the reviews, and the media you're on (the media hub's Now list). An older Home's
// link to today's note (%% vault-sync:start home %%) is kept current too. A Home without markers is never written to.
// A Home (made by the Fix or by hand) may also have a media section (%% vault-sync:start media %% … end media %%)
// and a projects section (… projects …): each refresh fills them with what you're reading, watching and playing, and
// the projects in progress, as the agenda shows them; a habits section (… habits …), with each habit's streak now
// and its best (habitRecords.ts); and a calendar section (… calendar …): five weeks around today, the days gone by
// with how much of the habits was done and whether a project moved, the days to come with their events. Plain text
// in a table, so it reads the same on the PC and on the phone, without plugins.

import type { HomeLink, Language } from './config.ts';
import { appIcons } from './appIcons.ts';
import { type AppLink, appsLine, type Icons } from './apps.ts';
import { type Texts, texts } from './i18n.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Config } from './config.ts';
import { type CalendarEvent, eventsForDay, eventsOnce, type GoogleTask, inlineText, linkAlias, type MediaNow, mediaLines, noteLink, progressCards, projectLines } from './agenda.ts';
import { addDays, hhmm, localDate, startOfLocalDay, taskDueDate } from './dates.ts';
import { AuthError } from './google/errors.ts';
import { type HabitDef, isDone, parseValue, readThresholds } from './habits.ts';
import { isRestDay } from './habitStats.ts';
import { dayMaking } from './making.ts';
import { monthlyNotes } from './monthlyNotes.ts';
import type { Project } from './projects.ts';
import { reviewNote } from './review.ts';
import { type HabitRecord, recordLines } from './habitRecords.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty } from './vault/frontmatter.ts';
import { dailyNotePath, habitsNotePath } from './vault/layout.ts';
import { dailyNote, forMonth, noteName, vaultFile } from './vault/roles.ts';
import { replaceSection } from './vault/sections.ts';

const withoutMd = (rel: string) => rel.replace(/\\/g, '/').replace(/\.md$/i, '');

// Encoded for a Markdown link's URL: parentheses too, or the link would end at the first ")".
const enc = (s: string) => encodeURIComponent(s).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * The lines of the Home's "home" section: a link to today's note. It's Obsidian's "daily" action, not a link to the
 * note itself: on the phone, before the PC's note has synced over, a link to the note would make an empty note there,
 * while the action makes it from the Daily notes template (which the vault check keeps on the daily template).
 */
export function homeTodayLines(config: Pick<Config, 'vault' | 'vaultPath'> & { language?: Language }): string[] {
  return [`- [${texts(config.language ?? 'en').todayNote}](obsidian://daily?vault=${enc(path.basename(config.vaultPath))})`];
}

/** An Obsidian search for the notes in a folder (Obsidian can't link to a folder itself). */
export function folderSearch(vaultPath: string, folder: string): string {
  return `obsidian://search?vault=${enc(path.basename(vaultPath))}&query=${enc(`path:"${folder}"`)}`;
}

/** The Home note the vault check's Fix creates. */
export function homeNoteText(config: Pick<Config, 'vault' | 'vaultPath'> & { language?: Language; habits?: Config['habits'] }): string {
  const r = config.vault;
  const t = texts(config.language ?? 'en');
  const media = Boolean(r.mediaFolder && r.mediaHub);
  return [
    `# ${noteName(r.homeNote)}`,
    '',
    // Today: the date, links to today's note and the inbox, events and tasks, habits; filled by each refresh.
    '%% vault-sync:start today %%',
    '%% vault-sync:end today %%',
    '',
    `- [[${withoutMd(r.habitsNote)}|${linkAlias(noteName(r.habitsNote))}]]`,
    ...(r.reviewsFolder ? [`- [${t.reviewsLink}](${folderSearch(config.vaultPath, r.reviewsFolder)})`] : []),
    ...(media ? [`- [[${withoutMd(r.mediaHub)}|${linkAlias(noteName(r.mediaHub))}]]`] : []),
    // The five weeks around today, filled by each refresh.
    '',
    '%% vault-sync:start calendar %%',
    '%% vault-sync:end calendar %%',
    // The media you're on (the hub's list, with its heading), and your accounts on media apps.
    ...(media
      ? ['', `![[${noteName(r.mediaHub)}#${t.mediaNow.replace(/^#+ /, '')}]]`, '', `## ${t.accountsHeading}`, `![[${noteName(r.mediaHub)}#${t.accountsHeading}]]`]
      : []),
    // Each habit's streak and best.
    ...(config.habits?.length ? ['', '%% vault-sync:start habits %%', '%% vault-sync:end habits %%'] : []),
    '',
    `## ${t.onThisDay}`,
    '```dataview',
    `LIST FROM "${r.dailyFolder.replace(/\\/g, '/')}"`,
    'WHERE file.day AND file.day.month = date(today).month AND file.day.day = date(today).day AND file.day.year < date(today).year',
    'SORT file.day DESC',
    '```',
  ].join('\n') + '\n';
}

/** The Home's media section: the agenda's "Reading, watching, playing" callout; nothing when you're on nothing. */
export function homeMediaLines(media: MediaNow | undefined, today: string, language?: Language): string[] {
  return mediaLines(media, today, texts(language ?? 'en')).slice(1);
}

/** The Home's projects section: the agenda's projects in progress callout; nothing when none is. */
export function homeProjectLines(projects: Project[], language?: Language): string[] {
  return projectLines(projects, texts(language ?? 'en')).slice(1);
}

/**
 * The Home's progress section: what you're reading, watching and playing and the projects in progress, side by side
 * as cards in one callout. A medium's card has its cover, its status and since when; a project's has 🧶, and its last
 * update's day. Under them, your accounts on media apps (the settings' `apps`), on one line. Nothing when there's
 * none of these.
 */
export function homeProgressLines(media: MediaNow | undefined, projects: Project[], today: string, language?: Language, apps: AppLink[] = [], icons?: Icons): string[] {
  const t = texts(language ?? 'en');
  const accounts = apps.length ? ['>', `> ${appsLine(apps, language ?? 'en', icons)}`] : [];
  const cards = progressCards(media, projects, today, t);
  if (!cards.length) return accounts.length ? [`> [!quote|progress] ${t.inProgressTitle}`, ...accounts.slice(1)] : [];
  return [...cards, ...accounts];
}

/**
 * Keeps the Home's link to today's note current, and its media, projects and progress sections filled, for the
 * sections it has markers for. `media` and `projects` are asked for only when the Home has a section that shows them.
 */
export async function updateHome(
  ctx: Pick<RefreshContext, 'config' | 'io' | 'log'> & { now?: Date }, today: string, media?: () => Promise<MediaNow | undefined>,
  projects?: () => Promise<Project[]>, records?: () => Promise<HabitRecord[]>,
): Promise<void> {
  const { config, io, log } = ctx;
  const file = vaultFile(config.vaultPath, config.vault.homeNote);
  const text = await io.read(file);
  if (text === null) return;
  // Also turns an older Home's link to the day's note into the "daily" action.
  let next = replaceSection(text, 'home', homeTodayLines(config)) ?? text;
  if (media && /%% vault-sync:start media %%/.test(next)) {
    next = replaceSection(next, 'media', homeMediaLines(await media(), today, config.language)) ?? next;
  }
  if (projects && /%% vault-sync:start projects %%/.test(next)) {
    next = replaceSection(next, 'projects', homeProjectLines(await projects(), config.language)) ?? next;
  }
  if (media && projects && /%% vault-sync:start progress %%/.test(next)) {
    next = replaceSection(next, 'progress', homeProgressLines(await media(), await projects(), today, config.language, config.apps, await appIcons(config))) ?? next;
  }
  if (/%% vault-sync:start areas %%/.test(next)) {
    next = replaceSection(next, 'areas', areaLines(await areaActivity(config, ctx.now ?? new Date()), texts(config.language ?? 'en'))) ?? next;
  }
  if (records && /%% vault-sync:start habits %%/.test(next)) {
    next = replaceSection(next, 'habits', recordLines(await records(), texts(config.language ?? 'en'))) ?? next;
  }
  if (next === text) return;
  if (await io.update(file, text, next, 'home')) log.info(`Updated ${config.vault.homeNote}`);
}

// --- The areas -----------------------------------------------------------------------------------------------------

/** An area in the Home's areas section, with how much moved in its folder. */
export interface AreaActivity {
  /** The area's note, as a path in the vault without .md. */
  note: string;
  label: string;
  /** Its folder's notes changed in the last 7 days. */
  changed: number;
  /** The day its folder's last note changed; undefined for none (or an area at the vault's top). */
  last?: string;
}

const AREA_COLUMNS = 4;

/** How much moved in each area of the homeAreas setting: the notes in the folder of its note, subfolders included. */
export async function areaActivity(config: Pick<Config, 'vaultPath'> & { homeAreas?: HomeLink[] }, now: Date): Promise<AreaActivity[]> {
  const weekAgo = now.getTime() - 7 * 86_400_000;
  const out: AreaActivity[] = [];
  for (const a of config.homeAreas ?? []) {
    const folder = a.note.split('/').slice(0, -1).join('/');
    let changed = 0;
    let last = 0;
    if (folder) {
      const entries = await fs.readdir(vaultFile(config.vaultPath, folder), { recursive: true, withFileTypes: true }).catch(() => []);
      for (const e of entries) {
        const full = path.join(e.parentPath, e.name);
        // Hidden folders (.obsidian, .trash) aren't the area's notes.
        if (!e.isFile() || !e.name.toLowerCase().endsWith('.md') || /[\\/]\./.test(path.relative(config.vaultPath, full))) continue;
        const mtime = await fs.stat(full).then((s) => s.mtimeMs, () => 0);
        if (mtime > weekAgo) changed++;
        last = Math.max(last, mtime);
      }
    }
    out.push({ note: withoutMd(a.note), label: a.label ?? noteName(a.note), changed, last: last ? localDate(new Date(last)) : undefined });
  }
  return out;
}

/**
 * The areas section: a card each, four in a row, with the area's note and the notes changed in its folder this week
 * (or, with none, 💤 and the day of its last change).
 */
export function areaLines(areas: AreaActivity[], t: Texts): string[] {
  if (!areas.length) return [];
  const cols = Math.min(AREA_COLUMNS, areas.length);
  const cell = (a: AreaActivity) => {
    const more = a.changed ? t.changedThisWeek(a.changed) : a.last ? `💤 ${t.dayMonth(a.last)}` : '—';
    return `**${noteLink(a.note, a.label)}**<br>${more}`.replace(/(?<!\\)\|/g, '\\|');
  };
  const rows: string[] = [];
  for (let i = 0; i < areas.length; i += cols) {
    const row = areas.slice(i, i + cols).map(cell);
    while (row.length < cols) row.push('');
    rows.push(`> | ${row.join(' | ')} |`);
  }
  return [`> [!abstract|areas] ${t.areasTitle}`, `> |${'  |'.repeat(cols)}`, `> |${':-:|'.repeat(cols)}`, ...rows];
}

// --- The calendar --------------------------------------------------------------------------------------------------

/** One day of the Home's calendar. */
export interface CalendarDay {
  date: string;
  /** The day's note, as a path in the vault without .md: only for today and before, when it exists. */
  note?: string;
  /** The share of the habits done that day (0 to 1); undefined without a note or habits. */
  habits?: number;
  /** A project moved that day (the note's `making` list). */
  making?: boolean;
  /** How many events that day. */
  events?: number;
  /** Days gone by: how many tasks were done that day. Today and after: how many open tasks are due that day. */
  tasks?: number;
}

const WEEKS_BEFORE = 2;
const WEEKS_AFTER = 2;

/** The calendar's days: whole weeks, Monday first, from two weeks before this week to two weeks after. */
export function calendarDates(today: string): string[] {
  const [y, m, d] = today.split('-').map(Number);
  const sinceMonday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  const first = addDays(today, -sinceMonday - 7 * WEEKS_BEFORE);
  return Array.from({ length: 7 * (WEEKS_BEFORE + 1 + WEEKS_AFTER) }, (_, i) => addDays(first, i));
}

const CIRCLES = '○◔◑◕●';

/** A share of the habits done as a circle that fills up: ○ none, ● all. */
export function habitCircle(share: number): string {
  return [...CIRCLES][Math.round(Math.min(1, Math.max(0, share)) * (CIRCLES.length - 1))];
}

/**
 * The calendar section: a table of the weeks in a callout, then what its marks mean. Each day says its day and month,
 * linked to its note; today is in bold. Events and tasks are only counted, never named: the Home may be shown to others.
 */
export function calendarLines(days: CalendarDay[], today: string, t: Texts): string[] {
  const cell = (day: CalendarDay) => {
    const label = `${Number(day.date.slice(8, 10))} ${t.months[Number(day.date.slice(5, 7)) - 1]}`;
    let text = day.note ? `[[${day.note}\\|${label}]]` : label;
    if (day.date === today) text = `**${text}**`;
    const marks = [
      day.habits === undefined ? '' : habitCircle(day.habits),
      day.making ? '🔨' : '',
      day.events ? `📅${day.events > 1 ? day.events : ''}` : '',
      day.tasks ? `✅${day.tasks > 1 ? day.tasks : ''}` : '',
    ].filter(Boolean);
    // Each mark on a line of its own under the day, so each day reads as a card.
    return [text, ...marks].join('<br>');
  };
  const weekdays = [...t.weekdays.slice(1), t.weekdays[0]];
  const rows: string[] = [];
  for (let w = 0; w < days.length; w += 7) rows.push(`> | ${days.slice(w, w + 7).map(cell).join(' | ')} |`);
  return [
    `> [!calendar] ${t.calendarHeading}`,
    `> | ${weekdays.join(' | ')} |`,
    `> |${':-:|'.repeat(7)}`,
    ...rows,
    '>',
    `> *${t.calendarLegend}*`,
  ];
}

/**
 * How many tasks each day: done that day, for today and before; open and due that day, for today and after (today
 * counts both). Tasks without a due date count only when done.
 */
export function tasksByDay(tasks: GoogleTask[], dates: string[], today: string): Map<string, number> {
  const shown = new Set(dates);
  const count = new Map<string, number>();
  const add = (date: string) => shown.has(date) && count.set(date, (count.get(date) ?? 0) + 1);
  for (const t of tasks) {
    if (t.deleted || !t.title.trim()) continue;
    if (t.status === 'completed') {
      if (t.completed) {
        const date = localDate(new Date(t.completed));
        if (date <= today) add(date);
      }
    } else if (t.due) {
      const date = taskDueDate(t.due);
      if (date >= today) add(date);
    }
  }
  return count;
}

// --- Today ---------------------------------------------------------------------------------------------------------

/** One habit in the Home's today section. */
export interface TodayHabit {
  name: string;
  /** Done today, by the habit's own "done when" rule. */
  done: boolean;
  /** Today is one of its rest days, or the day's note says it's one for all. */
  rest: boolean;
  /** Its streak now (days, or weeks with a weekly goal); 0 for none. */
  streak: number;
  weeks: boolean;
}

/** Each habit on a day, from its note (null: there's none) and the habits' records (habitRecords.ts), for the streaks. */
export function todayHabits(habits: HabitDef[], note: string | null, date: string, thresholds: Map<string, number>, records: HabitRecord[]): TodayHabit[] {
  const byName = new Map(records.map((r) => [r.name, r]));
  return habits.map((h) => ({
    name: h.name,
    done: note !== null && isDone(h, parseValue(h.type, readProperty(note, h.property)), thresholds),
    rest: isRestDay(h, note, date),
    streak: byName.get(h.name)?.current ?? 0,
    weeks: byName.get(h.name)?.weeks ?? false,
  }));
}

/** What the Home's today section shows. */
export interface TodaySummary {
  /** Today's events and tasks; left out when Google couldn't be read. */
  google?: {
    events: number;
    /** The next timed event's start, when one is still to come today. */
    next?: Date;
    /** Tasks done today, and open tasks due today or before. */
    done: number;
    toDo: number;
  };
  /** The notes in the inbox folder. */
  inbox: number;
  /** Notes of the month and the week to link (monthLinks). */
  links?: { note: string; label: string }[];
  habits: TodayHabit[];
}

/** The notes directly in a vault folder (not in its subfolders); 0 when it can't be read. */
export async function countNotes(vaultPath: string, folder: string): Promise<number> {
  const entries = await fs.readdir(vaultFile(vaultPath, folder), { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.md')).length;
}

/** A note in the vault for a pattern whose name may have a * (any text): the first, by name; null for none. */
async function findNote(vaultPath: string, pattern: string): Promise<string | null> {
  const dir = pattern.split('/').slice(0, -1).join('/');
  const name = pattern.split('/').at(-1)!;
  if (!name.includes('*')) return (await fs.stat(vaultFile(vaultPath, pattern)).then((s) => s.isFile(), () => false)) ? pattern : null;
  const re = new RegExp(`^${name.split('*').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'iu');
  const entries = await fs.readdir(vaultFile(vaultPath, dir), { withFileTypes: true }).catch(() => []);
  const found = entries.filter((e) => e.isFile() && re.test(e.name)).map((e) => e.name).sort()[0];
  return found ? (dir ? `${dir}/${found}` : found) : null;
}

/**
 * The notes of the month and the week linked in the today section, those that exist: the vault's monthly notes (the
 * training log and the others, named without the month), the notes in the homeLinks setting, and the latest weekly
 * review (this week's, once made on Sunday, or last week's).
 */
export async function monthLinks(
  config: Pick<Config, 'vault' | 'vaultPath' | 'homeLinks'> & { language?: Language }, today: string,
): Promise<{ note: string; label: string }[]> {
  const month = today.slice(0, 7);
  const out: { note: string; label: string }[] = [];
  const add = (rel: string, label: string) => out.push({ note: withoutMd(rel), label });
  for (const m of monthlyNotes(config, month)) {
    if (await findNote(config.vaultPath, m.note)) add(m.note, noteName(m.note).replace(month, '').trim() || noteName(m.note));
  }
  for (const l of config.homeLinks ?? []) {
    const found = await findNote(config.vaultPath, forMonth(l.note, month));
    if (found) add(found, l.label ?? noteName(found));
  }
  if (config.vault.reviewsFolder) {
    const sinceMonday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
    for (const sunday of [addDays(today, 6 - sinceMonday), addDays(today, -1 - sinceMonday)]) {
      const rel = reviewNote(config.vault.reviewsFolder, sunday, config.language).replace(/\\/g, '/');
      if (await findNote(config.vaultPath, rel)) {
        add(rel, `📝 ${noteName(rel)}`);
        break;
      }
    }
  }
  return out;
}

/** A date's ISO week number (weeks start on Monday; week 1 has the year's first Thursday). */
export function isoWeek(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  day.setUTCDate(d + 3 - ((day.getUTCDay() + 6) % 7)); // That week's Thursday, whose year the week belongs to.
  const jan1 = Date.UTC(day.getUTCFullYear(), 0, 1);
  return Math.floor((day.getTime() - jan1) / 86_400_000 / 7) + 1;
}

/**
 * The today section: a callout with the date and the week, links to today's note and the inbox (with its notes), how
 * many events and tasks today and when the next event starts, and each habit done or not with its streak. Events and
 * tasks are only counted, never named: the Home may be shown to others.
 */
export function todayLines(s: TodaySummary, today: string, config: Pick<Config, 'vault' | 'vaultPath'>, t: Texts): string[] {
  const weekday = t.weekdays[new Date(`${today}T12:00:00Z`).getUTCDay()];
  // The folder's name without the number that sorts it ("00 📥 Inbox" is "📥 Inbox").
  const folder = config.vault.inboxFolder.replace(/\\/g, '/').split('/').at(-1) || config.vault.inboxFolder;
  const inbox = folder.replace(/^\d+[\s.\-_)]*(?=\S)/u, '') || folder;
  // Each part of text in a span, so the snippet (notesbook-calendar.css) can keep it on one line, as it does links;
  // a habit's span is a chip. Without the snippet, spans look like the text around them.
  const item = (text: string) => `<span class="nb-item">${text}</span>`;
  const lines = [
    `> [!tip|today] ${t.todayTitle} · ${weekday}, ${t.dayMonth(today)} · ${t.weekNumber(isoWeek(today))}`,
    `> - [📔 ${t.todayNote}](obsidian://daily?vault=${enc(path.basename(config.vaultPath))})` +
      ` · [${linkAlias(inbox)}${s.inbox ? ` · ${s.inbox}` : ''}](${folderSearch(config.vaultPath, config.vault.inboxFolder)})`,
  ];
  if (s.links?.length) lines.push(`> - 🗓️ ${s.links.map((l) => noteLink(l.note, l.label)).join(' · ')}`);
  const g = s.google;
  if (g) {
    const parts: string[] = [];
    if (g.events) parts.push(item(`📅 ${t.events(g.events)}`), ...(g.next ? [item(t.nextAt(hhmm(g.next)))] : []));
    if (g.done) parts.push(item(`✅ ${t.tasksDone(g.done)}`));
    if (g.toDo) parts.push(item(`${g.done ? '' : '✅ '}${t.tasksToDo(g.toDo)}`));
    lines.push(`> - ${parts.length ? parts.join(' · ') : t.nothingToday}`);
  }
  if (s.habits.length) lines.push(`> - ${habitChips(s.habits, t)}`);
  return lines;
}

/** Each habit as a chip: ✓ done, 💤 a rest day, ○ not yet, with its streak when it has one. */
export function habitChips(habits: TodayHabit[], t: Texts): string {
  return habits.map((h) => {
    const mark = h.done ? '✓' : h.rest ? '💤' : '○';
    const streak = h.streak > 0 ? ` 🔥${h.weeks ? t.weeksShort(h.streak) : h.streak}` : '';
    return `<span class="nb-habit${h.done ? ' nb-done' : ''}">${mark} ${inlineText(h.name)}${streak}</span>`;
  }).join(' ');
}

/** Today's part of the events and tasks read: how many events, the next one to start after `now`, tasks done and to do. */
export function todayCounts(events: CalendarEvent[], tasks: GoogleTask[], today: string, now: Date): NonNullable<TodaySummary['google']> {
  const todays = eventsForDay(events, today);
  const next = todays.filter((e) => !e.allDay && e.start! > now).map((e) => e.start!).sort((a, b) => a.getTime() - b.getTime())[0];
  let done = 0;
  let toDo = 0;
  for (const task of tasks) {
    if (task.deleted || !task.title.trim()) continue;
    if (task.status === 'completed') {
      if (task.completed && localDate(new Date(task.completed)) === today) done++;
    } else if (task.due && taskDueDate(task.due) <= today) {
      toDo++;
    }
  }
  return { events: todays.length, next, done, toDo };
}

/**
 * The events (from the calendars shown in the agenda) and the tasks (of the accounts whose tasks are synced, done since
 * the first date) of a run of dates; accounts that must sign in again are left out. `read` is false when Google
 * couldn't be read (logged, for `what`).
 */
export async function readGoogleDays(
  ctx: Pick<RefreshContext, 'config' | 'log' | 'google'>, dates: string[], authFailed: Set<string>, what: string,
): Promise<{ events: CalendarEvent[]; tasks: GoogleTask[]; read: boolean }> {
  const { config, log, google } = ctx;
  const events: CalendarEvent[] = [];
  const tasks: GoogleTask[] = [];
  const from = startOfLocalDay(dates[0]);
  const to = startOfLocalDay(addDays(dates.at(-1)!, 1));
  for (const account of config.accounts) {
    if (authFailed.has(account.key)) continue;
    try {
      for (const cal of account.calendars.filter((c) => c.agenda)) {
        for (const e of await google.events(account.key, cal.id, from, to)) events.push({ ...e, calendar: cal.name });
      }
      for (const list of account.taskSync ? await google.taskLists(account.key) : []) {
        tasks.push(...(await google.tasks(account.key, list.id, from)));
      }
    } catch (e) {
      if (e instanceof AuthError) continue;
      log.warn(`Could not read Google for ${what} ("${account.key}"); ${what === 'the Home' ? 'calendar' : 'its days'} not refreshed: ${(e as Error).message}`);
      return { events, tasks, read: false };
    }
  }
  return { events: eventsOnce(events), tasks, read: true };
}

/**
 * Each date as a calendar card: its events and tasks counted; for today and before, its note, how much of the habits
 * it has done and whether a project moved.
 */
export async function dayCards(
  config: Pick<Config, 'vault' | 'vaultPath' | 'habits'>, io: Pick<RefreshContext['io'], 'read'>, dates: string[], today: string,
  events: CalendarEvent[], tasks: GoogleTask[], thresholds: Map<string, number>,
): Promise<CalendarDay[]> {
  const taskCount = tasksByDay(tasks, dates, today);
  const days: CalendarDay[] = [];
  for (const date of dates) {
    const day: CalendarDay = { date, events: eventsForDay(events, date).length, tasks: taskCount.get(date) ?? 0 };
    const note = date > today ? null : await io.read(dailyNotePath(config, date));
    if (note !== null) {
      const done = config.habits.filter((h) => isDone(h, parseValue(h.type, readProperty(note, h.property)), thresholds)).length;
      day.note = withoutMd(dailyNote(config.vault, date));
      day.habits = config.habits.length ? done / config.habits.length : undefined;
      day.making = dayMaking(note).length > 0;
    }
    days.push(day);
  }
  return days;
}

/**
 * Fills the Home's calendar and today sections, for those it has markers for. Events come from the calendars shown in
 * the agenda, tasks from the accounts whose tasks are synced (accounts that must sign in again are left out). When
 * Google can't be read, the calendar is left as it was, and the today section is written without its events and tasks.
 * `records` gives each habit's streak (habitRecords.ts).
 */
export async function updateHomeDays(
  ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'google' | 'now'>, today: string, authFailed: Set<string>,
  records: () => Promise<HabitRecord[]>,
): Promise<void> {
  const { config, io, log, google } = ctx;
  const file = vaultFile(config.vaultPath, config.vault.homeNote);
  const text = await io.read(file);
  if (text === null) return;
  const hasCalendar = /%% vault-sync:start calendar %%/.test(text);
  const hasToday = /%% vault-sync:start today %%/.test(text);
  if (!hasCalendar && !hasToday) return;
  const t = texts(config.language ?? 'en');

  const dates = calendarDates(today);
  const { events, tasks, read } = await readGoogleDays({ config, log, google }, dates, authFailed, 'the Home');

  const { values: thresholds } = readThresholds(config.habits, await io.read(habitsNotePath(config)), '');
  let next = text;
  if (hasCalendar && read) {
    const days = await dayCards(config, io, dates, today, events, tasks, thresholds);
    next = replaceSection(next, 'calendar', calendarLines(days, today, t)) ?? next;
  }
  if (hasToday) {
    const note = await io.read(dailyNotePath(config, today));
    const summary: TodaySummary = {
      google: read ? todayCounts(events, tasks, today, ctx.now) : undefined,
      inbox: await countNotes(config.vaultPath, config.vault.inboxFolder),
      links: await monthLinks(config, today),
      habits: todayHabits(config.habits, note, today, thresholds, config.habits.length ? await records() : []),
    };
    next = replaceSection(next, 'today', todayLines(summary, today, config, t)) ?? next;
  }
  if (next === text) return;
  if (await io.update(file, text, next, 'home days')) log.info(`Updated ${config.vault.homeNote}: today and the calendar`);
}
