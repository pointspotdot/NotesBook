// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from 'node:crypto';
import type { Language } from './config.ts';
import { TEXTS, type Texts, texts } from './i18n.ts';
import { ddmm, hhmm, localDate, startOfLocalDay, addDays, taskDueDate } from './dates.ts';
import type { Project } from './projects.ts';
import { splitWith, type WhoKeys, type With, withText } from './whoWith.ts';

// ---------------------------------------------------------------------------
// Ticks
//
// Each task line ends with a short ID in an Obsidian comment: `> - [ ] Título · *Lista* %%t7%%` (inside the
// tasks callout; older notes have it without the "> ").
// For every agenda the service writes, it remembers the ticks it wrote (a "render").
// A tick in the note that differs from what the service wrote is the user's: it is sent
// to Google and never overwritten until it has been sent.
//
// The vault's sync can bring back an older copy of the note (e.g. edited on the phone before the
// latest refresh arrived there). Its ticks then match an older render, not the latest one,
// so the baseline is the render that the note's section is closest to.
// ---------------------------------------------------------------------------

/** After the ID there can be someone to give a Linear issue to, just typed: "… %%t7%% @Ana" (linearPeople.ts). */
const TASK_LINE = /^(?:> ?)*- \[([ xX-])\] .*%%(t\d+)%%\s*(?:@[^%]*)?$/;

export interface Render {
  /** Hash of the section with all ticks cleared. */
  key: string;
  /** The ticks as the service wrote them (for ticks not yet sent: the value before the user's change). */
  ticks: Record<string, boolean>;
  /** Who the lines were with, by lineKey, as written; none, left out. */
  who?: Record<string, string>;
}

export interface NoteState {
  renders: Render[]; // oldest first
  /** Which task or event each line is, by lineKey, to remember who it's with. */
  who?: Record<string, WhoKeys>;
}

const EVENT_LINE = /^(?:> ?)*- (?:▶ )?(~~)?(\*\*[^*]+\*\* · .*?)\1\s*$/;
/** What a line of the agenda is known by: a task's short ID, or an event's line without its people and its state. */
export function lineKey(line: string): string | undefined {
  const { text } = splitWith(line);
  return TASK_LINE.exec(text)?.[2] ?? EVENT_LINE.exec(text)?.[2].trim();
}
/** Who each line of the section is with, by lineKey. */
export function readWho(lines: string[]): Map<string, With | undefined> {
  return new Map(lines.flatMap((l) => {
    const key = lineKey(l);
    return key ? [[key, splitWith(l).with] as const] : [];
  }));
}
/** The same, as a render remembers it. */
export const whoWritten = (lines: string[]): Record<string, string> =>
  Object.fromEntries([...readWho(lines)].flatMap(([k, w]) => (withText(w) ? [[k, withText(w)]] : [])));

/** The lines whose people the user changed since they were written, and which task or event each is. */
export function whoChanges(ns: NoteState | undefined, lines: string[]): { key: string; keys: WhoKeys; with?: With }[] {
  const base = baseline(ns, lines);
  if (!base || !ns?.who) return [];
  return [...readWho(lines)].flatMap(([key, w]) => (ns.who![key] && withText(w) !== (base.who?.[key] ?? '') ? [{ key, keys: ns.who![key], ...(w ? { with: w } : {}) }] : []));
}
/** Records that a line's people were taken in. */
export function markWho(ns: NoteState, lines: string[], key: string, w: With | undefined): void {
  const base = baseline(ns, lines);
  if (base) (base.who ??= {})[key] = withText(w);
}

/** Ticks in the section, by short ID. */
export function readTicks(lines: string[]): Map<string, boolean> {
  const ticks = new Map<string, boolean>();
  for (const line of lines) {
    const m = TASK_LINE.exec(line);
    if (m && m[1] !== '-') ticks.set(m[2], m[1] !== ' ');
  }
  return ticks;
}

/** The task lines marked `- [-]`, to be deleted in Google, by short ID. */
export function cancelledLines(lines: string[]): Map<string, string> {
  return new Map([...taskLines(lines)].filter(([, line]) => /^(?:> ?)*- \[-\]/.test(line)));
}

/** The lines with these tasks still marked `- [-]`: their deletion hasn't reached Google yet. */
export const keepCancelled = (lines: string[], ids: { has(id: string): boolean }): string[] =>
  lines.map((l) => (ids.has(TASK_LINE.exec(l)?.[2] ?? '') ? l.replace(/^((?:> ?)*)- \[[ xX]\]/, '$1- [-]') : l));

/** Task lines in the section, by short ID. */
export function taskLines(lines: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of lines) {
    const m = TASK_LINE.exec(line);
    if (m) out.set(m[2], line);
  }
  return out;
}

export function sectionKey(lines: string[]): string {
  const cleared = lines.map((line) => splitWith(line).text).map((l) => (TASK_LINE.test(l) ? l.replace(/^((?:> ?)*)- \[[xX-]\]/, '$1- [ ]').replace(/(%%t\d+%%)\s*@[^%]*$/, '$1') : l)).join('\n');
  return createHash('sha1').update(cleared).digest('hex');
}

/** The render this section was most likely derived from (see above), or undefined if none. */
export function baseline(ns: NoteState | undefined, lines: string[]): Render | undefined {
  if (!ns || ns.renders.length === 0) return undefined;
  const key = sectionKey(lines);
  const ticks = readTicks(lines);
  const who = whoWritten(lines);
  let best: Render | undefined;
  let bestDiff = Infinity;
  for (const r of ns.renders) {
    if (r.key !== key) continue;
    let diff = 0;
    for (const [id, checked] of ticks) if (id in r.ticks && r.ticks[id] !== checked) diff++;
    for (const k of new Set([...Object.keys(who), ...Object.keys(r.who ?? {})])) if ((who[k] ?? '') !== (r.who?.[k] ?? '')) diff++;
    if (diff <= bestDiff) {
      best = r; // ties go to the newest render
      bestDiff = diff;
    }
  }
  return best ?? ns.renders.at(-1);
}

export interface TickChange {
  id: string;
  checked: boolean;
}

/** Ticks the user changed and the service hasn't processed yet. */
export function userChanges(ns: NoteState | undefined, lines: string[]): TickChange[] {
  const base = baseline(ns, lines);
  if (!base) return [];
  const out: TickChange[] = [];
  for (const [id, checked] of readTicks(lines)) {
    if (id in base.ticks && base.ticks[id] !== checked) out.push({ id, checked });
  }
  return out;
}

/** Records that a tick was sent to Google, so it is no longer a pending change. */
export function markProcessed(ns: NoteState, lines: string[], change: TickChange): void {
  const base = baseline(ns, lines);
  if (base) base.ticks[change.id] = change.checked;
}

// ---------------------------------------------------------------------------
// Choosing what goes in today's agenda
// ---------------------------------------------------------------------------

export interface CalendarEvent {
  /** Google's event ID (an occurrence's own ID for a recurring event). */
  id?: string;
  /** For an occurrence of a recurring event: the series' ID. */
  seriesId?: string;
  title: string;
  calendar: string;
  allDay: boolean;
  /** All-day events: first date and the day after the last date (exclusive), as in the Calendar API. */
  startDate?: string;
  endDate?: string;
  /** Timed events. */
  start?: Date;
  end?: Date;
  /** The event's note, if it has one: its path in the vault (forward slashes, with .md). */
  note?: string;
  /** Who it's with, as its line says; Google isn't told. */
  with?: With;
  whoKeys?: WhoKeys;
}

export interface GoogleTask {
  id: string;
  title: string;
  status: 'needsAction' | 'completed';
  /** RFC 3339, always midnight UTC: only its date part means anything. */
  due?: string;
  /** RFC 3339 instant. */
  completed?: string;
  deleted?: boolean;
  /** Google's details field. */
  notes?: string;
  /** Set for a subtask: its parent task's ID. */
  parent?: string;
}

/**
 * The events with each one once: the same title, start and end is one event, whether it is in two calendars or twice in
 * one (a series made again over the old one). The one kept is the first that `first` says yes to (the one whose people are
 * known), or the first; it has the note of any of them, and the names of all their calendars. Events without a title stay
 * apart: nothing says they are the same.
 */
export function eventsOnce(events: CalendarEvent[], first: (e: CalendarEvent) => boolean = () => false): CalendarEvent[] {
  const same = new Map<string, CalendarEvent[]>();
  events.forEach((e, i) => {
    const title = e.title.replace(/\s+/g, ' ').trim().toLowerCase();
    const when = e.allDay ? [e.startDate, e.endDate] : [e.start!.getTime(), e.end!.getTime()];
    const key = JSON.stringify(title ? [title, ...when] : i);
    same.set(key, [...(same.get(key) ?? []), e]);
  });
  return [...same.values()].map((all) => {
    if (all.length === 1) return all[0];
    const note = all.find((e) => e.note)?.note;
    return { ...(all.find(first) ?? all[0]), calendar: [...new Set(all.map((e) => e.calendar))].join(', '), ...(note ? { note } : {}) };
  });
}

export function eventsForDay(events: CalendarEvent[], today: string): CalendarEvent[] {
  const dayStart = startOfLocalDay(today);
  const dayEnd = startOfLocalDay(addDays(today, 1));
  return events.filter((e) =>
    e.allDay
      ? e.startDate! <= today && today < e.endDate!
      : e.start! < dayEnd && e.end! > dayStart,
  );
}

/**
 * Whether a task belongs in today's agenda: open and due today or earlier; or completed,
 * due today or earlier, and either completed today or already listed in today's note
 * (so a task ticked in Google shows as ticked rather than disappearing).
 */
export function showTask(t: GoogleTask, today: string, alreadyListed: boolean): boolean {
  if (t.deleted || !t.due || !t.title.trim()) return false;
  if (taskDueDate(t.due) > today) return false;
  if (t.status !== 'completed') return true;
  return alreadyListed || (t.completed !== undefined && localDate(new Date(t.completed)) === today);
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export interface AgendaTask {
  id: string;
  title: string;
  list: string;
  /** YYYY-MM-DD */
  due: string;
  checked: boolean;
  /** From a task list synced as recurring (feature 3): shown with 🔁. */
  recurring?: boolean;
  /** The task's own page (a Linear issue): the title's first word links to it. Only a checked link (safeLinearUrl). */
  url?: string;
  /** Who it's with, as its line says; Google isn't told. */
  with?: With;
  whoKeys?: WhoKeys;
}

export interface AgendaInput {
  today: string;
  /** The time of the refresh: which of today's events are over, and which is next. */
  now: Date;
  events: CalendarEvent[];
  tasks: AgendaTask[];
  /** Lines kept as they are (e.g. tasks with ticks not yet sent). */
  kept: string[];
  /** Things that need attention; empty when there is nothing to report. */
  warnings: string[];
  /** The language it's written in (left out: Portuguese). */
  language?: Language;
  /** Projects in progress (status: in progress), listed after the tasks; none, no callout. */
  projects?: Project[];
  /** The media in progress (reading, watching…), after the projects; none, no callout. */
  media?: MediaNow;
}

/** The media in progress: how many, and the most recently started few. */
export interface MediaNow {
  total: number;
  /** `by`: an album's artist. */
  shown: { note: string; name: string; by?: string; status: string; cover?: string; start?: string }[];
}

// Characters that Obsidian would read as formatting, links, tags, math or HTML.
const MARKDOWN_SPECIAL = /[\\`*_[\]<>#~=^$|]/g;

/**
 * Makes text from Google safe to put in one agenda line: a single line, no `%%`
 * (which would open an Obsidian comment and swallow the short task ID), and every
 * Markdown special character escaped with a backslash, so it shows exactly as typed.
 */
export function inlineText(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/%+/g, '%')
    .replace(MARKDOWN_SPECIAL, '\\$&');
}

/** A task's title in its line: "[ENG-12](https://linear.app/…) Fix the page" when it has a page of its own. */
function taskTitle(t: Pick<AgendaTask, 'title' | 'url'>): string {
  const [, id, rest] = (t.url && /^(\S+) (.+)$/s.exec(t.title)) || [];
  return id ? `[${inlineText(id)}](${t.url}) ${inlineText(rest)}` : inlineText(t.title);
}
/** A title written like that. The phone app reads it the same way (DayNote.kt). */
export const LINKED = /^\[((?:\\.|[^\]\\])+)\]\((https:\/\/linear\.app\/[A-Za-z0-9\-._~/]+)\) /;

/** A note path that can't go in a wikilink as it is (Obsidian doesn't allow these in file names either). */
const UNLINKABLE = /[[\]|#^]/;
// In a wikilink's alias these would end the link or split it (Obsidian takes "\|" as the divider too),
// and Obsidian shows an alias as plain text, so a backslash would stay visible: they become their
// full-width look-alikes instead.
const ALIAS_SPECIAL: Record<string, string> = { '|': '｜', '[': '［', ']': '］', '#': '＃' };

/** Text for a wikilink's alias: one line, no %% (an Obsidian comment), nothing that breaks the link. */
export function linkAlias(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/%+/g, '%')
    .replace(/[|[\]#]/g, (c) => ALIAS_SPECIAL[c]);
}

/**
 * The event's title in the agenda: a link to its note, [[path|title]], when it has one; otherwise the
 * title as text, Markdown-escaped.
 */
export function eventTitle(e: Pick<CalendarEvent, 'title' | 'note'>, t: Texts = TEXTS.pt): string {
  const title = e.title.trim() ? e.title : t.noTitle;
  const target = e.note?.replace(/\.md$/i, '');
  if (!target || UNLINKABLE.test(target)) return inlineText(title);
  return `[[${target}|${linkAlias(title)}]]`;
}

// --- The day, apart from how it's written: the agenda's callout and the Today screen (today.ts) both show this ---

/** An event as the day shows it. */
export interface DayEvent {
  event: CalendarEvent;
  /** `next`: the first timed event that isn't over (it may be under way). */
  state: 'allDay' | 'over' | 'next' | 'later';
  /** Timed events: when it starts (HH:MM), or the day it started, when that was before today. */
  start?: string;
  since?: string;
  /** When it ends (HH:MM); left out when it goes on after today. */
  end?: string;
}

/** The day's events in order (all-day ones first), each over, next or later as of `now`. */
export function dayEvents(events: CalendarEvent[], today: string, now: Date): DayEvent[] {
  const dayStart = startOfLocalDay(today);
  const dayEnd = startOfLocalDay(addDays(today, 1));
  const sorted = [...events].sort((x, y) => {
    if (x.allDay !== y.allDay) return x.allDay ? -1 : 1;
    if (!x.allDay) return x.start!.getTime() - y.start!.getTime() || x.title.localeCompare(y.title);
    return x.title.localeCompare(y.title);
  });
  let nextMarked = false;
  return sorted.map((event): DayEvent => {
    if (event.allDay) return { event, state: 'allDay' };
    const over = event.end!.getTime() <= now.getTime();
    const state = over ? 'over' : nextMarked ? 'later' : 'next';
    if (!over) nextMarked = true;
    return {
      event,
      state,
      ...(event.start! < dayStart ? { since: localDate(event.start!) } : { start: hhmm(event.start!) }),
      ...(event.end! <= dayEnd ? { end: hhmm(event.end!) } : {}),
    };
  });
}

/** An event's line in the agenda. */
export function eventLine({ event: e, state, start, since, end }: DayEvent, t: Texts): string {
  const from = since ? t.since(t.dayMonth(since)) : start;
  const when = state === 'allDay' ? t.allDay : end ? `${from}–${end}` : from;
  const text = `**${when}** · ${eventTitle(e, t)}${withText(e.with)} · *${inlineText(e.calendar)}*`;
  return state === 'over' ? `- ~~${text}~~` : state === 'next' ? `- ▶ ${text}` : `- ${text}`;
}

/** The day's tasks in order, those from before today apart; in each, the ones done come last. */
export function dayTasks<T extends AgendaTask>(tasks: T[], today: string): { overdue: T[]; dueToday: T[] } {
  const sorted = [...tasks].sort((x, y) => Number(x.checked) - Number(y.checked) || x.due.localeCompare(y.due) || x.list.localeCompare(y.list) || x.title.localeCompare(y.title));
  return { overdue: sorted.filter((t) => t.due < today), dueToday: sorted.filter((t) => t.due >= today) };
}

/** What a refresh read from Google for the day's agenda (kept by the service, for the Today screen). */
export interface AgendaDay {
  /** YYYY-MM-DD */
  date: string;
  readAt: Date;
  events: CalendarEvent[];
  tasks: AgendaTask[];
  /** Accounts that must sign in again: their events and tasks aren't here. */
  missing: string[];
}

/** The headings of the layout before the callouts (still read in older notes: ticks are found by their task lines). */
export const EVENTS_HEADING = '## 📅 Agenda';
export const TASKS_HEADING = '## ✅ Tarefas';
/** One line inside a callout. */
const q = (line: string) => (line ? `> ${line}` : '>');

/**
 * The agenda section: the status line (if any), then the day in one callout, its events and then its tasks:
 *
 *   > [!calendar] 📅 Agenda · 3 eventos · 1 atrasada · 2 tarefas
 *   > - **dia todo** · Feriado · *Personal*
 *   > - ~~**09:00–10:00** · [[Reunião]] · *Trabalho*~~
 *   > - ▶ **18:00–19:00** · [[Assembleia]] · *Book Club*
 *   >
 *   > **Atrasadas**
 *   > - [ ] Renovar domínio · *Casa* · 27/11 %%t2%%
 *   >
 *   > **✅ Tarefas**
 *   > - [ ] Regar · *Casa* 🔁 %%t3%%
 *   > - [ ] [ENG-12](https://linear.app/…) Corrigir a página · *Linear ENG* %%t4%%
 *
 *   and after a blank line what you're on, as small cards:
 *
 *   > [!quote|progress small] ⏳ Em curso · 2
 *   > | ![\|80](https://…/cover.jpg) | 🧶 |
 *   > |:-:|:-:|
 *   > | **[[Books/Dune\|Dune]]**<br>*reading* · 4 dias | **[[Projects/Cachecol\|Cachecol]]**<br>*a fazer* |
 *   >
 *   > 🧶 **[[Projects/Cachecol|Cachecol]]**
 *   > - Step: 12
 *
 * Events that are over are struck through; the first not over is marked ▶. (No line for the time now: the note only
 * changes at a refresh, so it would always be out of date.)
 */
export function renderAgenda(a: AgendaInput): string[] {
  const t = texts(a.language ?? 'en');
  const lines: string[] = [...statusLine(a.warnings)];

  const events = dayEvents(a.events, a.today, a.now);
  const { overdue, dueToday } = dayTasks(a.tasks, a.today);
  const open = (ts: AgendaTask[]) => ts.filter((t) => !t.checked).length;
  const counts = [
    events.length ? t.events(events.length) : '',
    open(overdue) ? t.overdueCount(open(overdue)) : '',
    open(dueToday) ? t.tasksCount(open(dueToday)) : '',
  ].filter(Boolean);
  // One callout for the day, in two columns (the snippet's `day`): its events, then its tasks.
  lines.push(`> [!calendar|day] 📅 ${t.agendaTitle}${counts.length ? ` · ${counts.join(' · ')}` : ''}`);
  lines.push(q(`**📅 ${t.eventsHeading}**`));
  for (const e of events) lines.push(q(eventLine(e, t)));

  const taskLine = (k: AgendaTask) =>
    q(`- [${k.checked ? 'x' : ' '}] ${taskTitle(k)}${withText(k.with)} · *${inlineText(k.list)}*${k.due < a.today ? ` · ${t.dayMonth(k.due)}` : ''}${k.recurring ? ' 🔁' : ''} %%${k.id}%%`);
  const groups: [string, string[]][] = [
    [t.overdueGroup, overdue.map(taskLine)],
    // Lines kept as they were (ticks not sent yet), in the callout whatever layout they came from.
    [`✅ ${t.tasksTitle}`, [...dueToday.map(taskLine), ...a.kept.map((l) => q(l.replace(/^(?:> ?)*/, '')))]],
  ];
  if (!events.length) lines.push(q(`- *${t.nothingToday}*`));
  const shown = groups.filter(([, ls]) => ls.length);
  if (!shown.length) shown.push(groups[1].slice(0, 1).concat([[q(`- *${t.nothingToday}*`)]]) as [string, string[]]);
  // The tasks' first heading starts the second column (`nb-col`).
  shown.forEach(([title, ls], i) => lines.push('>', q(i === 0 ? `<b class="nb-col">${title}</b>` : `**${title}**`), ...ls));
  lines.push(...agendaProgressLines(a.media, a.projects ?? [], a.today, t));
  return lines;
}

const STATUS_PREFIX = '⚠️ NotesBook: ';
const PROJECTS_CALLOUT = '> [!example] 🧶 ';
const MEDIA_CALLOUT = '> [!quote] 🎬 ';
const PROGRESS_CALLOUT = '> [!quote|progress] ';
/** In the daily note: smaller cards (the snippet's `small`). */
const SMALL_PROGRESS_CALLOUT = '> [!quote|progress small] ';

/**
 * What you're on, side by side as cards in one callout (as the Home shows it): a medium's card has its cover, its
 * status and since when; a project's has 🧶, and its last update's day. Nothing when you're on nothing.
 */
export function progressCards(media: MediaNow | undefined, projects: Project[], today: string, t: Texts, small = false): string[] {
  const shown = media?.shown ?? [];
  if (!shown.length && !projects.length) return [];
  // In a table a "|" ends the cell: the links' and the statuses' are escaped.
  const cell = (s: string) => s.replace(/(?<!\\)\|/g, '\\|');
  const top = (cover: string) => (cover ? `${cover}<br>` : '');
  const cards = [
    ...shown.map((m) => {
      const days = m.start ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${m.start}T12:00:00Z`)) / 86_400_000) : null;
      return `${top(cellCover(m.cover))}**${cell(noteLink(m.note, m.name))}**<br>${m.by ? `${cell(inlineText(m.by))} · ` : ''}*${cell(inlineText(m.status))}*${days === null ? '' : ` · ${t.mediaSince(days)}`}`;
    }),
    ...projects.map((p) => `🧶<br>**${cell(noteLink(p.note, p.name))}**<br>*${t.makingStatus}*${p.lastUpdate ? ` · ${t.dayMonth(p.lastUpdate.date)}` : ''}`),
  ];
  // One row of cards, each with its cover on top, under an empty header: the snippet lays them out as a grid that
  // wraps, as many in a row as fit.
  return [
    `${small ? SMALL_PROGRESS_CALLOUT : PROGRESS_CALLOUT}${t.inProgressTitle} · ${(media?.total ?? 0) + projects.length}`,
    q(`|${'  |'.repeat(cards.length)}`),
    q(`|${':-:|'.repeat(cards.length)}`),
    q(`| ${cards.join(' | ')} |`),
  ];
}

/**
 * The agenda's in-progress callout, after a blank line: the cards, then under them where you left off each project
 * (its last update and its "Where I left off" lines), to pick it up from the daily note.
 */
export function agendaProgressLines(media: MediaNow | undefined, projects: Project[], today: string, t: Texts): string[] {
  const cards = progressCards(media, projects, today, t, true);
  if (!cards.length) return [];
  const lines = ['', ...cards];
  for (const p of projects.filter((p) => p.lastUpdate || p.leftOff.length)) {
    lines.push('>', q(`🧶 **${noteLink(p.note, p.name)}**`));
    if (p.lastUpdate) lines.push(q(`- *${t.lastUpdate}:* ${t.dayMonth(p.lastUpdate.date)} · ${inlineText(p.lastUpdate.text)}`));
    for (const l of p.leftOff) lines.push(q(`- ${inlineText(l)}`));
  }
  return lines;
}

/** The status line, when something needs attention. */
function statusLine(warnings: string[]): string[] {
  return warnings.length ? [`${STATUS_PREFIX}${warnings.join(' · ')}`] : [];
}

/** The projects callout, after a blank line; nothing without projects. */
export function projectLines(projects: Project[], t: Texts): string[] {
  if (!projects.length) return [];
  const lines = ['', `${PROJECTS_CALLOUT}${t.projectsTitle} · ${projects.length}`];
  for (const p of projects) {
    lines.push(q(`- ${noteLink(p.note, p.name)}`));
    if (p.lastUpdate) lines.push(q(`  - *${t.lastUpdate}:* ${t.dayMonth(p.lastUpdate.date)} · ${inlineText(p.lastUpdate.text)}`));
    for (const l of p.leftOff) lines.push(q(`  - ${inlineText(l)}`));
  }
  return lines;
}

/** A cover for a table cell: a web address as an image, a vault image as an embed (80 wide); nothing for anything else. */
export function cellCover(cover: string | undefined): string {
  const c = (cover ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');
  if (/^https:\/\/[^\s()<>|]+$/.test(c)) return `![\\|80](${c})`;
  const embed = /^!?\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(c);
  return embed ? `![[${embed[1]}\\|80]]` : '';
}

/**
 * The media callout, after a blank line: the titles side by side, like small cards, a table whose header row is their
 * covers and whose row under it is each name over its status and how long since it started. With no cover at all, a
 * line each.
 */
export function mediaLines(media: MediaNow | undefined, today: string, t: Texts): string[] {
  if (!media?.shown.length) return [];
  const lines = ['', `${MEDIA_CALLOUT}${t.mediaNowTitle} · ${media.total}`];
  const about = media.shown.map((m) => {
    const days = m.start ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${m.start}T12:00:00Z`)) / 86_400_000) : null;
    return { name: `**${noteLink(m.note, m.name)}**`, more: `${m.by ? `${inlineText(m.by)} · ` : ''}*${inlineText(m.status)}*${days === null ? '' : ` · ${t.mediaSince(days)}`}` };
  });
  const covers = media.shown.map((m) => cellCover(m.cover));
  if (!covers.some(Boolean)) return [...lines, ...about.map((a) => q(`- ${a.name} · ${a.more}`))];
  // In a table a "|" ends the cell: the links' and the statuses' are escaped.
  const cell = (s: string) => s.replace(/(?<!\\)\|/g, '\\|');
  lines.push(q(`| ${covers.join(' | ')} |`), q(`|${':-:|'.repeat(covers.length)}`));
  lines.push(q(`| ${about.map((a) => cell(`${a.name}<br>${a.more}`)).join(' | ')} |`));
  return lines;
}

/**
 * The agenda when Google can't be read (no internet, for example): its events and tasks stay as they were, with their
 * ticks, and only what doesn't come from Google is redone: the status line, the projects and the media.
 */
export function patchAgenda(lines: string[], a: Pick<AgendaInput, 'warnings' | 'projects' | 'media' | 'language' | 'today'>): string[] {
  let body = lines[0]?.startsWith(STATUS_PREFIX) ? lines.slice(1) : [...lines];
  // Older notes have the projects and the media in callouts of their own: those are redone as one too.
  const tail = body.findIndex((l) => l.startsWith(PROJECTS_CALLOUT) || l.startsWith(MEDIA_CALLOUT) || l.startsWith(PROGRESS_CALLOUT) || l.startsWith(SMALL_PROGRESS_CALLOUT));
  if (tail >= 0) body = body.slice(0, tail > 0 && body[tail - 1] === '' ? tail - 1 : tail);
  const t = texts(a.language ?? 'en');
  return [...statusLine(a.warnings), ...body, ...agendaProgressLines(a.media, a.projects ?? [], a.today, t)];
}

/** A link to a note, [[path|name]], or its name as text when the path can't go in a wikilink. */
export function noteLink(note: string, name: string): string {
  return UNLINKABLE.test(note) ? inlineText(name) : `[[${note}|${linkAlias(name)}]]`;
}
