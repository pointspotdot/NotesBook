// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from 'node:crypto';
import type { Language } from './config.ts';
import { TEXTS, type Texts, texts } from './i18n.ts';
import { ddmm, hhmm, localDate, startOfLocalDay, addDays, taskDueDate } from './dates.ts';
import type { Project } from './projects.ts';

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

const TASK_LINE = /^(?:> ?)*- \[([ xX])\] .*%%(t\d+)%%\s*$/;

export interface Render {
  /** Hash of the section with all ticks cleared. */
  key: string;
  /** The ticks as the service wrote them (for ticks not yet sent: the value before the user's change). */
  ticks: Record<string, boolean>;
}

export interface NoteState {
  renders: Render[]; // oldest first
}

/** Ticks in the section, by short ID. */
export function readTicks(lines: string[]): Map<string, boolean> {
  const ticks = new Map<string, boolean>();
  for (const line of lines) {
    const m = TASK_LINE.exec(line);
    if (m) ticks.set(m[2], m[1] !== ' ');
  }
  return ticks;
}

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
  const cleared = lines.map((l) => (TASK_LINE.test(l) ? l.replace(/^((?:> ?)*)- \[[xX]\]/, '$1- [ ]') : l)).join('\n');
  return createHash('sha1').update(cleared).digest('hex');
}

/** The render this section was most likely derived from (see above), or undefined if none. */
export function baseline(ns: NoteState | undefined, lines: string[]): Render | undefined {
  if (!ns || ns.renders.length === 0) return undefined;
  const key = sectionKey(lines);
  const ticks = readTicks(lines);
  let best: Render | undefined;
  let bestDiff = Infinity;
  for (const r of ns.renders) {
    if (r.key !== key) continue;
    let diff = 0;
    for (const [id, checked] of ticks) if (id in r.ticks && r.ticks[id] !== checked) diff++;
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
  shown: { note: string; name: string; status: string; cover?: string; start?: string }[];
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

/** The headings of the layout before the callouts (still read in older notes: ticks are found by their task lines). */
export const EVENTS_HEADING = '## 📅 Agenda';
export const TASKS_HEADING = '## ✅ Tarefas';
/** One line inside a callout. */
const q = (line: string) => (line ? `> ${line}` : '>');

/**
 * The agenda section: the status line (if any), then two callouts, separated by a blank line:
 *
 *   > [!calendar] 📅 Agenda · 3 eventos
 *   > - **dia todo** · Feriado · *Personal*
 *   > - ~~**09:00–10:00** · [[Reunião]] · *Trabalho*~~
 *   > ── agora 10:00 ──
 *   > - ▶ **18:00–19:00** · [[Assembleia]] · *Book Club*
 *
 *   > [!todo] ✅ Tarefas · 1 atrasada · 2 hoje
 *   > **Atrasadas**
 *   > - [ ] Renovar domínio · *Casa* · 27/11 %%t2%%
 *   >
 *   > **Hoje**
 *   > - [ ] Regar · *Casa* 🔁 %%t3%%
 *
 *   > [!quote|progress] ⏳ Em curso · 2
 *   > | ![\|80](https://…/cover.jpg) | 🧶 |
 *   > |:-:|:-:|
 *   > | **[[Books/Dune\|Dune]]**<br>*reading* · 4 dias | **[[Projects/Cachecol\|Cachecol]]**<br>*a fazer* |
 *   >
 *   > 🧶 **[[Projects/Cachecol|Cachecol]]**
 *   > - Step: 12
 *
 * Events that are over are struck through; the first not over is marked ▶. The "agora" line shows the time of the
 * last start or end of an event that has passed, not the clock, so the section only changes at those moments.
 */
export function renderAgenda(a: AgendaInput): string[] {
  const t = texts(a.language ?? 'en');
  const lines: string[] = [...statusLine(a.warnings)];

  const dayStart = startOfLocalDay(a.today);
  const dayEnd = startOfLocalDay(addDays(a.today, 1));
  const now = a.now.getTime();
  const events = [...a.events].sort((x, y) => {
    if (x.allDay !== y.allDay) return x.allDay ? -1 : 1;
    if (!x.allDay) return x.start!.getTime() - y.start!.getTime() || x.title.localeCompare(y.title);
    return x.title.localeCompare(y.title);
  });
  // The last moment an event started or ended, up to now: where the "agora" line is drawn.
  let lastMark: number | undefined;
  for (const e of events) {
    if (e.allDay) continue;
    for (const t of [e.start!.getTime(), e.end!.getTime()]) if (t <= now && t >= dayStart.getTime() && (lastMark === undefined || t > lastMark)) lastMark = t;
  }
  lines.push(`> [!calendar] 📅 ${t.agendaTitle}${events.length ? ` · ${t.events(events.length)}` : ''}`);
  let nextMarked = false;
  let nowDrawn = false;
  for (const e of events) {
    let when = t.allDay;
    if (!e.allDay) {
      const from = e.start! < dayStart ? t.since(t.dayMonth(localDate(e.start!))) : hhmm(e.start!);
      when = e.end! <= dayEnd ? `${from}–${hhmm(e.end!)}` : from;
    }
    const text = `**${when}** · ${eventTitle(e, t)} · *${inlineText(e.calendar)}*`;
    if (e.allDay) {
      lines.push(q(`- ${text}`));
      continue;
    }
    const over = e.end!.getTime() <= now;
    if (!over && !nowDrawn && lastMark !== undefined) {
      lines.push(q(`── ${t.now} ${hhmm(new Date(lastMark))} ──`));
      nowDrawn = true;
    }
    if (over) lines.push(q(`- ~~${text}~~`));
    else if (!nextMarked) {
      lines.push(q(`- ▶ ${text}`));
      nextMarked = true;
    } else lines.push(q(`- ${text}`));
  }
  if (lastMark !== undefined && !nowDrawn) lines.push(q(`── ${t.now} ${hhmm(new Date(lastMark))} ──`));
  if (!events.length) lines.push(q(t.nothingToday));

  const tasks = [...a.tasks].sort((x, y) => x.due.localeCompare(y.due) || x.list.localeCompare(y.list) || x.title.localeCompare(y.title));
  const overdue = tasks.filter((t) => t.due < a.today);
  const dueToday = tasks.filter((t) => t.due >= a.today);
  const open = (ts: AgendaTask[]) => ts.filter((t) => !t.checked).length;
  const counts = [
    open(overdue) ? t.overdueCount(open(overdue)) : '',
    open(dueToday) ? t.todayCount(open(dueToday)) : '',
  ].filter(Boolean);
  lines.push('', `> [!todo] ✅ ${t.tasksTitle}${counts.length ? ` · ${counts.join(' · ')}` : ''}`);
  const taskLine = (k: AgendaTask) =>
    q(`- [${k.checked ? 'x' : ' '}] ${inlineText(k.title)} · *${inlineText(k.list)}*${k.due < a.today ? ` · ${t.dayMonth(k.due)}` : ''}${k.recurring ? ' 🔁' : ''} %%${k.id}%%`);
  const groups: [string, string[]][] = [
    [t.overdueGroup, overdue.map(taskLine)],
    // Lines kept as they were (ticks not sent yet), in the callout whatever layout they came from.
    [t.todayGroup, [...dueToday.map(taskLine), ...a.kept.map((l) => q(l.replace(/^(?:> ?)*/, '')))]],
  ];
  const shown = groups.filter(([, ls]) => ls.length);
  shown.forEach(([title, ls], i) => {
    if (i > 0) lines.push('>');
    // With only today's tasks, no group heading is needed.
    if (shown.length > 1 || title !== t.todayGroup) lines.push(q(`**${title}**`));
    lines.push(...ls);
  });
  if (!shown.length) lines.push(q(t.nothingToday));

  lines.push(...agendaProgressLines(a.media, a.projects ?? [], a.today, t));
  return lines;
}

const STATUS_PREFIX = '⚠️ NotesBook: ';
const PROJECTS_CALLOUT = '> [!example] 🧶 ';
const MEDIA_CALLOUT = '> [!quote] 🎬 ';
const PROGRESS_CALLOUT = '> [!quote|progress] ';

/**
 * What you're on, side by side as cards in one callout (as the Home shows it): a medium's card has its cover, its
 * status and since when; a project's has 🧶, and its last update's day. Nothing when you're on nothing.
 */
export function progressCards(media: MediaNow | undefined, projects: Project[], today: string, t: Texts): string[] {
  const shown = media?.shown ?? [];
  if (!shown.length && !projects.length) return [];
  // In a table a "|" ends the cell: the links' and the statuses' are escaped.
  const cell = (s: string) => s.replace(/(?<!\\)\|/g, '\\|');
  const top = (cover: string) => (cover ? `${cover}<br>` : '');
  const cards = [
    ...shown.map((m) => {
      const days = m.start ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${m.start}T12:00:00Z`)) / 86_400_000) : null;
      return `${top(cellCover(m.cover))}**${cell(noteLink(m.note, m.name))}**<br>*${cell(inlineText(m.status))}*${days === null ? '' : ` · ${t.mediaSince(days)}`}`;
    }),
    ...projects.map((p) => `🧶<br>**${cell(noteLink(p.note, p.name))}**<br>*${t.makingStatus}*${p.lastUpdate ? ` · ${t.dayMonth(p.lastUpdate.date)}` : ''}`),
  ];
  // One row of cards, each with its cover on top, under an empty header: the snippet lays them out as a grid that
  // wraps, as many in a row as fit.
  return [
    `${PROGRESS_CALLOUT}${t.inProgressTitle} · ${(media?.total ?? 0) + projects.length}`,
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
  const cards = progressCards(media, projects, today, t);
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
    return { name: `**${noteLink(m.note, m.name)}**`, more: `*${inlineText(m.status)}*${days === null ? '' : ` · ${t.mediaSince(days)}`}` };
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
  const tail = body.findIndex((l) => l.startsWith(PROJECTS_CALLOUT) || l.startsWith(MEDIA_CALLOUT) || l.startsWith(PROGRESS_CALLOUT));
  if (tail >= 0) body = body.slice(0, tail > 0 && body[tail - 1] === '' ? tail - 1 : tail);
  const t = texts(a.language ?? 'en');
  return [...statusLine(a.warnings), ...body, ...agendaProgressLines(a.media, a.projects ?? [], a.today, t)];
}

/** A link to a note, [[path|name]], or its name as text when the path can't go in a wikilink. */
export function noteLink(note: string, name: string): string {
  return UNLINKABLE.test(note) ? inlineText(name) : `[[${note}|${linkAlias(name)}]]`;
}
