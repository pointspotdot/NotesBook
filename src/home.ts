// SPDX-License-Identifier: GPL-3.0-or-later
// The Home note (a vault role): the vault's start page, opened by "Open Home" in the tray and the phone app.
//
// A Home made by the vault check's Fix has links to today's note, the inbox and the habits note, and the media
// you're on (the media hub's Now list). The link to today's note is in a service-owned section
// (%% vault-sync:start home %%), which each refresh keeps current. A Home without those markers is never written to.
// A Home (made by the Fix or by hand) may also have a media section (%% vault-sync:start media %% … end media %%)
// and a projects section (… projects …): each refresh fills them with what you're reading, watching and playing, and
// the projects in progress, as the agenda shows them; a habits section (… habits …), with each habit's streak now
// and its best (habitRecords.ts); and a calendar section (… calendar …): five weeks around today, the days gone by
// with how much of the habits was done and whether a project moved, the days to come with their events. Plain text
// in a table, so it reads the same on the PC and on the phone, without plugins.

import type { Language } from './config.ts';
import { type Texts, texts } from './i18n.ts';
import path from 'node:path';
import type { Config } from './config.ts';
import { type CalendarEvent, eventsForDay, eventTitle, linkAlias, type MediaNow, mediaLines, projectLines } from './agenda.ts';
import { addDays, hhmm, startOfLocalDay } from './dates.ts';
import { eventNotePath } from './eventNotes.ts';
import { AuthError } from './google/errors.ts';
import { isDone, parseValue, readThresholds } from './habits.ts';
import { dayMaking } from './making.ts';
import type { Project } from './projects.ts';
import { type HabitRecord, recordLines } from './habitRecords.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty } from './vault/frontmatter.ts';
import { dailyNotePath, habitsNotePath } from './vault/layout.ts';
import { dailyNote, noteName, vaultFile } from './vault/roles.ts';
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
  const inbox = r.inboxFolder.split('/').at(-1) || r.inboxFolder;
  const media = Boolean(r.mediaFolder && r.mediaHub);
  return [
    `# ${noteName(r.homeNote)}`,
    '',
    '%% vault-sync:start home %%',
    ...homeTodayLines(config),
    '%% vault-sync:end home %%',
    `- [${linkAlias(inbox)}](${folderSearch(config.vaultPath, r.inboxFolder)})`,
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
 * Keeps the Home's link to today's note current, and its media and projects sections filled, for the sections it has
 * markers for. `media` and `projects` are asked for only when the Home has their section.
 */
export async function updateHome(
  ctx: Pick<RefreshContext, 'config' | 'io' | 'log'>, today: string, media?: () => Promise<MediaNow | undefined>,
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
  if (records && /%% vault-sync:start habits %%/.test(next)) {
    next = replaceSection(next, 'habits', recordLines(await records(), texts(config.language ?? 'en'))) ?? next;
  }
  if (next === text) return;
  if (await io.update(file, text, next, 'home')) log.info(`Updated ${config.vault.homeNote}`);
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
  /** How many events that day (counted for today and after only). */
  events?: number;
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

/** How many days, from today, the list under the calendar names the events of. */
export const UPCOMING_DAYS = 7;

/**
 * The events of the days to come, one line a day with any (days without are left out): the day, then each event, its
 * time (none when all day) and its title, a link to its note when it has one.
 */
export function upcomingLines(upcoming: { date: string; events: CalendarEvent[] }[], t: Texts): string[] {
  return upcoming.filter((d) => d.events.length).map((d) => {
    const [y, m, n] = d.date.split('-').map(Number);
    const day = `**${t.weekdays[new Date(y, m - 1, n).getDay()]} ${t.dayMonth(d.date)}**`;
    const events = [...d.events]
      .sort((x, z) => (x.allDay !== z.allDay ? (x.allDay ? -1 : 1) : x.allDay ? 0 : x.start!.getTime() - z.start!.getTime()))
      .map((e) => (e.allDay ? eventTitle(e, t) : `${hhmm(e.start!)} ${eventTitle(e, t)}`));
    return `- ${day} · ${events.join(' · ')}`;
  });
}

/**
 * The calendar section: a table of the weeks in a callout, the coming days' events, then what the table's marks mean.
 * A day's number links to its note; the 1st of a month (and the first day shown) also says the month; today is in bold.
 */
export function calendarLines(days: CalendarDay[], today: string, t: Texts, upcoming: { date: string; events: CalendarEvent[] }[] = []): string[] {
  const cell = (day: CalendarDay, i: number) => {
    const n = Number(day.date.slice(8, 10));
    const label = n === 1 || i === 0 ? `${n} ${t.months[Number(day.date.slice(5, 7)) - 1]}` : String(n);
    let text = day.note ? `[[${day.note}\\|${label}]]` : label;
    if (day.date === today) text = `**${text}**`;
    const marks = [
      day.habits === undefined ? '' : habitCircle(day.habits),
      day.making ? '🔨' : '',
      day.events ? `📅${day.events > 1 ? day.events : ''}` : '',
    ].join('');
    return marks ? `${text} ${marks}` : text;
  };
  const weekdays = [...t.weekdays.slice(1), t.weekdays[0]];
  const rows: string[] = [];
  for (let w = 0; w < days.length; w += 7) rows.push(`> | ${days.slice(w, w + 7).map((d, i) => cell(d, w + i)).join(' | ')} |`);
  return [
    `> [!calendar] ${t.calendarHeading}`,
    `> | ${weekdays.join(' | ')} |`,
    `> |${':-:|'.repeat(7)}`,
    ...rows,
    '>',
    ...upcomingLines(upcoming, t).flatMap((l, i, all) => [`> ${l}`, ...(i === all.length - 1 ? ['>'] : [])]),
    `> *${t.calendarLegend}*`,
  ];
}

/**
 * Fills the Home's calendar section, when it has one. Events come from the calendars shown in the agenda (accounts that
 * must sign in again are left out); when Google can't be read, the calendar is left as it was.
 */
export async function updateHomeCalendar(
  ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'google' | 'state'>, today: string, authFailed: Set<string>,
): Promise<void> {
  const { config, io, log, google } = ctx;
  const file = vaultFile(config.vaultPath, config.vault.homeNote);
  const text = await io.read(file);
  if (text === null || !/%% vault-sync:start calendar %%/.test(text)) return;

  const dates = calendarDates(today);
  const events: CalendarEvent[] = [];
  const from = startOfLocalDay(today);
  const to = startOfLocalDay(addDays(dates.at(-1)!, 1));
  for (const account of config.accounts) {
    if (authFailed.has(account.key)) continue;
    try {
      for (const cal of account.calendars.filter((c) => c.agenda)) {
        for (const e of await google.events(account.key, cal.id, from, to)) {
          // A note only for the events the list under the calendar names.
          const listed = e.allDay ? e.startDate! < addDays(today, UPCOMING_DAYS) : e.start! < startOfLocalDay(addDays(today, UPCOMING_DAYS));
          events.push({ ...e, calendar: cal.name, note: listed ? await eventNotePath(ctx, account.key, cal.id, e) : undefined });
        }
      }
    } catch (e) {
      if (e instanceof AuthError) continue;
      log.warn(`Could not read the events for the Home's calendar ("${account.key}"); calendar not refreshed: ${(e as Error).message}`);
      return;
    }
  }

  const { values: thresholds } = readThresholds(config.habits, await io.read(habitsNotePath(config)), '');
  const days: CalendarDay[] = [];
  for (const date of dates) {
    if (date > today) {
      days.push({ date, events: eventsForDay(events, date).length });
      continue;
    }
    const note = await io.read(dailyNotePath(config, date));
    if (note === null) {
      days.push({ date, events: date === today ? eventsForDay(events, date).length : 0 });
      continue;
    }
    const done = config.habits.filter((h) => isDone(h, parseValue(h.type, readProperty(note, h.property)), thresholds)).length;
    days.push({
      date,
      note: withoutMd(dailyNote(config.vault, date)),
      habits: config.habits.length ? done / config.habits.length : undefined,
      making: dayMaking(note).length > 0,
      events: date === today ? eventsForDay(events, date).length : 0,
    });
  }

  // An event over several days is listed on its first day in the list.
  const seen = new Set<CalendarEvent>();
  const upcoming = Array.from({ length: UPCOMING_DAYS }, (_, i) => {
    const date = addDays(today, i);
    const day = eventsForDay(events, date).filter((e) => !seen.has(e));
    day.forEach((e) => seen.add(e));
    return { date, events: day };
  });
  const lines = calendarLines(days, today, texts(config.language ?? 'en'), upcoming);
  const next = replaceSection(text, 'calendar', lines) ?? text;
  if (next === text) return;
  if (await io.update(file, text, next, 'home calendar')) log.info(`Updated ${config.vault.homeNote}: the calendar`);
}
