// SPDX-License-Identifier: GPL-3.0-or-later
// The monthly and yearly reviews (vault roles reviewsFolder, monthReviewTemplate and yearReviewTemplate): in the first
// days of a month the service makes the review of the month that ended, "2026-11 Revisão", and in January also the
// year's, "2026 Revisão", each from its template, and keeps its "review" section current until REVIEW_DAYS have passed
// (a phone sync or a late tick for the last day still gets in).
//
// Create-only, like the weekly review: a review that exists is never made again, and once those days are past a
// period never gets one. A template left empty in the settings: no review of that kind. Only the section between the
// markers is the service's; the rest of the note is the user's.
//
// The section sums up the period from what's already in the vault, and the calendars: each habit's days at a glance
// (habitStats.ts) with its longest streak; the tasks done, by list (from Google: those completed in the period); the
// projects started and finished, how many are in progress, and what moved (their Updates lines in the period); the
// media finished, by type, as their covers (from the card); how many events, and the
// busiest days (months, for the year).

import { type Cycle, daysBetween, type PeriodSpan, periodRanges, periodsIn, readCycle } from './cycle.ts';
import type { Language } from './config.ts';
import { texts } from './i18n.ts';
import { type CalendarEvent, cellCover, eventsOnce, inlineText, noteLink } from './agenda.ts';
import { type CalendarDay, dayCards, habitCircle } from './home.ts';
import { addDays, localDate, startOfLocalDay } from './dates.ts';
import { AuthError } from './google/errors.ts';
import { type HabitDef, readThresholds } from './habits.ts';
import { BARS, bestStreak, bestWeekStreak, countedDays, formatAverage, type HabitDay, habitAverage, habitDays, habitStrip, habitWeeks } from './habitStats.ts';
import { inProgress, type Update, updates, vaultNotes } from './projects.ts';
import { type Made, madeIn } from './making.ts';
import { periodSessions } from './ttrpg.ts';
import { journalWritten, REVIEW } from './review.ts';
import { mediaKeys } from './settings/vaultRequirements.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty } from './vault/frontmatter.ts';
import { dailyNotePath, habitsNotePath } from './vault/layout.ts';
import { join, vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';
import path from 'node:path';

/** The days, from the 1st, in which the review of the month (and in January, the year) that ended is made and kept current. */
export const REVIEW_DAYS = 7;

export type PeriodKind = 'month' | 'year';

export interface Period {
  kind: PeriodKind;
  /** "2026-11", "2026". */
  key: string;
  /** Its days, YYYY-MM-DD, in order. */
  dates: string[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The month `YYYY-MM`. */
export function monthPeriod(month: string): Period {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  return { kind: 'month', key: month, dates: Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`) };
}

/** The year `YYYY`. */
export function yearPeriod(year: string): Period {
  const dates: string[] = [];
  for (let d = `${year}-01-01`; d.startsWith(year); d = addDays(d, 1)) dates.push(d);
  return { kind: 'year', key: year, dates };
}

/** The periods whose review is made and kept current now: in the first REVIEW_DAYS days of a month, the month before (and in January, the year before). */
export function duePeriods(now: Date): Period[] {
  if (now.getDate() > REVIEW_DAYS) return [];
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const out = [monthPeriod(`${prev.getFullYear()}-${pad(prev.getMonth() + 1)}`)];
  if (now.getMonth() === 0) out.push(yearPeriod(String(now.getFullYear() - 1)));
  return out;
}

/** The review's note (path in the vault): "2026-11 Revisão.md", "2026 Review.md". */
export function periodNote(reviewsFolder: string, p: Period, language: Language = 'pt'): string {
  return join(reviewsFolder, `${p.key} ${texts(language).reviewName}.md`);
}

// --- What the section holds --------------------------------------------------------------------------------------

export interface PeriodInput {
  /** Each habit: a character a day (a month) or a month (a year), days done, a number habit's average, the longest streak. */
  habits: { name: string; done: number; days: number; strip: string; average?: number; best: number; weeks?: { goal: number; reached: number; total: number; best: number } }[];
  /** `moved`: each project with updates in the period (its Updates section), newest first, the latest-moved project first. */
  projects: { started: Link[]; finished: Link[]; inProgress: number; moved?: (Link & { updates: Update[] })[] };
  /** The media finished in the period, by type (the language's types first, in their order), each by when it ended. */
  media: { type: string; items: MediaItem[] }[];
  /** The projects worked on in the period (the daily notes' making list), most days first; none, no part. */
  making?: Made[];
  /** TTRPG sessions played in the period, by game (most first); none, no part. */
  sessions?: { note: string; name: string; count: number }[];
  /**
   * Tasks completed in the period, by list (most first); null when no account syncs tasks (no section), undefined when
   * Google couldn't be read.
   */
  tasks?: { lists: { name: string; count: number }[]; busiestMonth?: { month: string; count: number } } | null;
  /** Events in the agenda's calendars; undefined when they couldn't be read. */
  events?: { count: number; busiest: { date: string; count: number }[] };
  /**
   * The period's days as calendar cards (a year shows them by month, each linking to its review in `monthNotes`,
   * paths without .md), and how many of its daily notes have something written; left out, no cards.
   */
  cards?: { days: CalendarDay[]; written: number; monthNotes?: Record<string, string> };
  /** The day the daily notes began, when it was after the period's first: its days count from there. */
  since?: string;
  /** A month's periods, and the cycle each one that started in it closed (cycle.ts): when the vault reads the cycle. */
  cycle?: { periods: PeriodSpan[]; cycles: number[] };
}

export interface Link {
  note: string;
  name: string;
}

/** A title finished in the period: its cover (an https address, from its card) when it has one. */
export interface MediaItem extends Link {
  cover?: string;
}

/** "3 books · 1 film": the language's types by their plural; another type as it's written. */
export function mediaTotals(media: PeriodInput['media'], t: ReturnType<typeof texts>): string {
  return media.map((m) => {
    const i = t.mediaTypes.indexOf(m.type.toLowerCase());
    const n = m.items.length;
    return i < 0 ? `${n} ${inlineText(m.type)}` : `${n} ${n === 1 ? t.mediaTypes[i] : t.mediaTypesPlural[i]}`;
  }).join(' · ');
}

/** The longest run of days done (habitStats.ts). */
export { bestStreak } from './habitStats.ts';

/** A year's strip: a bar a month, as high as its share of days done (· for a month with no daily notes at all). */
export function yearStrip(dates: string[], days: HabitDay[], notes: (string | null)[]): string {
  let out = '';
  for (let m = 1; m <= 12; m++) {
    const idx = dates.map((d, i) => (Number(d.slice(5, 7)) === m ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    if (idx.every((i) => notes[i] === null)) {
      out += '·';
      continue;
    }
    // As in the days counted: one of rest, not done, doesn't lower it.
    const counted = countedDays(idx.map((i) => days[i]));
    const share = counted ? idx.filter((i) => days[i].done).length / counted : 0;
    out += BARS[Math.min(BARS.length - 1, Math.max(0, Math.ceil(share * BARS.length) - 1))];
  }
  return out;
}

/** Each habit over the period, from its daily notes (null: no note that day); the days before `since` don't count. */
export function periodHabits(p: Period, habits: HabitDef[], notes: (string | null)[], thresholds: Map<string, number>, since = p.dates[0]): PeriodInput['habits'] {
  const from = Math.max(0, p.dates.indexOf(since));
  return habits.map((h) => {
    const days = habitDays(h, notes, thresholds, p.dates);
    return {
      name: h.name,
      done: days.filter((d) => d.done).length,
      days: countedDays(days.slice(from)),
      strip: p.kind === 'year' ? yearStrip(p.dates, days, notes) : habitStrip(h, days),
      average: habitAverage(h, days),
      best: bestStreak(days),
      ...(h.perWeek ? { weeks: periodWeeks(h.perWeek, p.dates.slice(from), days.slice(from)) } : {}),
    };
  });
}

/** A weekly goal over a period: the whole weeks in it (Monday to Sunday) that met it, and the longest run of them. */
function periodWeeks(goal: number, dates: string[], days: HabitDay[]) {
  const weeks = habitWeeks(goal, dates, days).filter((w) => w.whole);
  return { goal, reached: weeks.filter((w) => w.reached).length, total: weeks.length, best: bestWeekStreak(weeks) };
}

/** The days (a month) or months (a year) with the most events, at most 3, with at least 2 events each. */
export function busiest(p: Period, starts: string[]): { date: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of starts) {
    if (s < p.dates[0] || s > p.dates.at(-1)!) continue;
    const k = p.kind === 'year' ? s.slice(0, 7) : s;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([date, count]) => ({ date, count }));
}

const q = (line: string) => (line ? `> ${line}` : '>');
/** In a table a "|" ends the cell: escaped. */
const cell = (s: string) => s.replace(/(?<!\\)\|/g, '\\|');

/** A card: its label (linked to its note), then its marks, a line each, as the Home's calendar. */
function cardCell(label: string, note: string | undefined, d: { habits?: number; making?: number; events?: number; tasks?: number }): string {
  const count = (mark: string, n: number | undefined) => (n ? `${mark}${n > 1 ? n : ''}` : '');
  return [
    note ? `[[${note}\\|${label}]]` : label,
    d.habits === undefined ? '' : habitCircle(d.habits),
    d.making ? '🔨' : '',
    count('📅', d.events),
    count('✅', d.tasks),
  ].filter(Boolean).join('<br>');
}

const CARDS_IN_ROW = 6;

/** A month's days as cards, a row a week from Monday (the days before the 1st and after the last, empty). */
function monthCards(days: CalendarDay[], t: ReturnType<typeof texts>): string[] {
  const lead = (new Date(`${days[0].date}T12:00`).getDay() + 6) % 7;
  const cells = [...Array<string>(lead).fill(''), ...days.map((d) => cardCell(t.dayMonth(d.date), d.note, { ...d, making: d.making ? 1 : 0 }))];
  while (cells.length % 7) cells.push('');
  const rows: string[] = [];
  for (let w = 0; w < cells.length; w += 7) rows.push(q(`| ${cells.slice(w, w + 7).join(' | ')} |`));
  return [q(`| ${[...t.weekdays.slice(1), t.weekdays[0]].join(' | ')} |`), q(`|${':-:|'.repeat(7)}`), ...rows];
}

/** A year's months as cards, two rows of six: each links to the month's review, with its habits on average and its counts. */
function yearCards(days: CalendarDay[], monthNotes: Record<string, string>, t: ReturnType<typeof texts>): string[] {
  const cells: string[] = [];
  for (let m = 1; m <= 12; m++) {
    const key = `${days[0].date.slice(0, 4)}-${String(m).padStart(2, '0')}`;
    const these = days.filter((d) => d.date.startsWith(key));
    const shares = these.map((d) => d.habits).filter((h): h is number => h !== undefined);
    cells.push(cardCell(t.months[m - 1], monthNotes[key], {
      habits: shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : undefined,
      making: these.filter((d) => d.making).length,
      events: these.reduce((a, d) => a + (d.events ?? 0), 0),
      tasks: these.reduce((a, d) => a + (d.tasks ?? 0), 0),
    }));
  }
  return [q(`|${'  |'.repeat(6)}`), q(`|${':-:|'.repeat(6)}`), q(`| ${cells.slice(0, 6).join(' | ')} |`), q(`| ${cells.slice(6).join(' | ')} |`)];
}

/**
 * The review section's lines, callouts the notesbook-calendar.css snippet styles as the Home's: the period at a glance
 * (its numbers, its busiest days, and its days, or a year's months, as cards); the habits; the tasks done, by list; the
 * projects; the media finished, as cards; the TTRPG sessions.
 */
export function renderPeriodReview(p: Period, r: PeriodInput, language: Language = 'pt'): string[] {
  const t = texts(language);
  const out: string[] = [];
  const year = p.kind === 'year';

  // At a glance.
  const tasksDone = r.tasks ? r.tasks.lists.reduce((a, l) => a + l.count, 0) : undefined;
  const numbers = [
    ...(tasksDone !== undefined ? [`✅ ${t.tasksDone(tasksDone)}`] : []),
    ...(r.events ? [`📅 ${t.events(r.events.count)}`] : []),
    ...(r.cards ? [`${t.daysWritten(r.cards.written, p.dates.length - (r.since ? p.dates.indexOf(r.since) : 0))}${r.since ? ` ${t.since(t.dayMonth(r.since))}` : ''}`] : []),
  ];
  const title = year ? p.key : `${t.monthsLong[Number(p.key.slice(5, 7)) - 1]} ${p.key.slice(0, 4)}`;
  out.push(`> [!calendar] 📊 ${title}`);
  if (numbers.length) out.push(q(numbers.join(' · ')));
  if (!r.events) out.push(q(`*${t.calendarUnreadable}*`));
  else if (r.events.busiest.length) {
    const label = (d: string) => (year ? t.months[Number(d.slice(5, 7)) - 1] : `${t.weekdays[new Date(`${d}T12:00`).getDay()]} ${t.dayMonth(d)}`);
    out.push(q(`🔥 ${year ? t.busiestMonths : t.busiestDays} · ${r.events.busiest.map((b) => `${label(b.date)} (${b.count})`).join(', ')}`));
  }
  if (r.cycle?.periods.length) {
    out.push(q([t.periodsIn(periodRanges(r.cycle.periods, t)), ...r.cycle.cycles.map((n) => t.cycleLength(n))].join(' · ')));
  }
  if (r.cards?.days.length) {
    out.push('>', ...(year ? yearCards(r.cards.days, r.cards.monthNotes ?? {}, t) : monthCards(r.cards.days, t)), '>', q(`*${t.calendarLegend}*`));
  }

  // A month's strips are long: they may wrap (|strips); a year's, a bar a month, stay on a line (|habits).
  out.push('', `> [!tip|${year ? 'habits' : 'strips'}] ${t.habitsHeading}`);
  if (!r.habits.length) out.push(q(t.noHabits));
  for (const h of r.habits) {
    const parts = [`- ${inlineText(h.name)} \`${h.strip}\` ${h.done}/${h.days}`];
    if (h.average !== undefined) parts.push(t.average(formatAverage(h.average)));
    // A weekly goal: its weeks instead of the days in a row.
    if (h.weeks) {
      parts.push(t.weekGoal(h.weeks.goal, false), t.weeksReached(h.weeks.reached, h.weeks.total));
      if (h.weeks.best >= 2) parts.push(t.bestWeekStreak(h.weeks.best));
    } else if (h.best >= 2) parts.push(t.bestStreak(h.best));
    out.push(q(parts.join(' · ')));
  }

  if (r.tasks === undefined) out.push('', `> [!todo|done] ${t.tasksDoneHeading}`, q(t.tasksUnreadable));
  else if (r.tasks) {
    out.push('', `> [!todo|done] ${t.tasksDoneHeading} · ${tasksDone}`);
    if (!r.tasks.lists.length) out.push(q(t.none));
    for (const l of r.tasks.lists) out.push(q(`- ${inlineText(l.name)} · ${l.count}`));
    const b = r.tasks.busiestMonth;
    if (b) out.push(q(`- ${t.mostTasksMonth} · ${t.months[Number(b.month.slice(5, 7)) - 1]} (${b.count})`));
  }

  const links = (l: Link[]) => l.map((x) => noteLink(x.note, x.name)).join(', ');
  out.push('', `> [!example|projects] ${t.projectsHeading}`);
  out.push(q(`- ▶️ ${t.projectsStarted} · ${r.projects.started.length ? links(r.projects.started) : '—'}`));
  out.push(q(`- 🏁 ${t.projectsFinished} · ${r.projects.finished.length ? links(r.projects.finished) : '—'}`));
  out.push(q(`- ⏳ ${t.projectsInProgress} · ${r.projects.inProgress}`));
  // What moved: a month's lines, by project; a year's count by project. Only when there are some.
  const moved = r.projects.moved ?? [];
  if (moved.length) {
    out.push('>', q(`**${t.movedHeading} · ${t.projectsCount(moved.length)}**`));
    const list = year ? [...moved].sort((a, b) => b.updates.length - a.updates.length || a.name.localeCompare(b.name)) : moved;
    for (const m of list) {
      if (year) out.push(q(`- ${noteLink(m.note, m.name)} · ${t.updatesCount(m.updates.length)}`));
      else out.push(q(`- ${noteLink(m.note, m.name)}`), ...m.updates.map((u) => q(`  - ${t.dayMonth(u.date)} · ${inlineText(u.text)}`)));
    }
  }
  if (r.making?.length) {
    out.push('>', q(`**${t.makingPeriodHeading} · ${t.projectsCount(r.making.length)}**`));
    const list = [...r.making].sort((a, b) => b.days - a.days || a.item.localeCompare(b.item));
    for (const m of list) out.push(q(`- ${/^\[\[[^\]]+\]\]$/.test(m.item) ? m.item : inlineText(m.item)} · ${t.daysCount(m.days)}`));
  }

  // The media finished, as cards: the cover, the title, the type.
  const items = r.media.flatMap((m) => m.items.map((x) => ({ ...x, type: m.type })));
  out.push('', `> [!quote|progress] ${t.mediaFinishedHeading}${items.length ? ` · ${mediaTotals(r.media, t)}` : ''}`);
  if (!items.length) out.push(q(t.nothingRecorded));
  else {
    const cards = items.map((x) => {
      const cover = cellCover(x.cover);
      return `${cover ? `${cover}<br>` : ''}**${cell(noteLink(x.note, x.name))}**<br>*${inlineText(x.type)}*`;
    });
    // A year has many: rows of them, that can be read without the snippet too (it leaves the empty cells out).
    const wide = Math.min(CARDS_IN_ROW, cards.length);
    while (cards.length % wide) cards.push('');
    out.push(q(`|${'  |'.repeat(wide)}`), q(`|${':-:|'.repeat(wide)}`));
    for (let i = 0; i < cards.length; i += wide) out.push(q(`| ${cards.slice(i, i + wide).join(' | ')} |`));
  }

  if (r.sessions?.length) {
    out.push('', `> [!example|sessions] ${t.sessionsHeading} · ${t.sessionsCount(r.sessions.reduce((a, s) => a + s.count, 0))}`);
    for (const s of r.sessions) out.push(q(`- ${noteLink(s.note, s.name)} · ${t.sessionsCount(s.count)}`));
  }
  return out;
}

// --- Reading the vault ---------------------------------------------------------------------------------------------

const inPeriod = (p: Pick<Period, 'dates'>, v: string | undefined) => {
  const d = v?.trim().slice(0, 10);
  return !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= p.dates[0] && d <= p.dates.at(-1)!;
};
const linkOf = (note: string): Link => ({ note, name: note.split('/').at(-1)! });

/**
 * The projects (notes with a `started` or `finished` date, as the Project template has) started and finished in the
 * period, and how many are in progress now. The templates folder is skipped.
 */
export async function periodProjects(p: Period, config: Pick<RefreshContext['config'], 'vaultPath' | 'vault'>, io: Pick<RefreshContext['io'], 'read'>): Promise<PeriodInput['projects']> {
  const out: PeriodInput['projects'] = { started: [], finished: [], inProgress: 0, moved: [] };
  for (const note of await vaultNotes(config)) {
    const text = await io.read(path.join(config.vaultPath, ...note.split('/')) + '.md');
    if (text === null) continue;
    if (inProgress(text)) out.inProgress++;
    if (inPeriod(p, readProperty(text, 'started'))) out.started.push(linkOf(note));
    if (inPeriod(p, readProperty(text, 'finished'))) out.finished.push(linkOf(note));
    // Any note with updates in the period, whatever its status: a project finished in it shows its last steps too.
    const these = updates(text).filter((u) => inPeriod(p, u.date)).sort((a, b) => b.date.localeCompare(a.date));
    if (these.length) out.moved!.push({ ...linkOf(note), updates: these });
  }
  const byName = (a: Link, b: Link) => a.name.localeCompare(b.name);
  out.started.sort(byName);
  out.finished.sort(byName);
  out.moved!.sort((a, b) => b.updates[0].date.localeCompare(a.updates[0].date) || byName(a, b));
  return out;
}

/**
 * The media notes whose status says finished and whose end date is in the period, by type; or, `started`, those whose
 * start date is (whatever their status now).
 */
export async function periodMedia(
  p: Pick<Period, 'dates'>, config: Pick<RefreshContext['config'], 'vaultPath' | 'vault' | 'language'>, io: Pick<RefreshContext['io'], 'read'>, which: 'finished' | 'started' = 'finished',
): Promise<PeriodInput['media']> {
  const folder = config.vault.mediaFolder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!folder) return [];
  const t = texts(config.language);
  const k = mediaKeys(t);
  const done = new Set(t.mediaStatus.done.map((s) => s.toLowerCase()));
  const cover = t.mediaDetailKeys.cover;
  const byType = new Map<string, (MediaItem & { end: string })[]>();
  for (const note of await vaultNotes(config, folder)) {
    const text = await io.read(path.join(config.vaultPath, ...note.split('/')) + '.md');
    if (text === null) continue;
    const status = readProperty(text, k.status)?.trim().toLowerCase();
    const end = readProperty(text, which === 'started' ? k.start : k.end)?.trim().slice(0, 10) ?? '';
    if (which === 'finished' && (!status || !done.has(status))) continue;
    if (!inPeriod(p, end)) continue;
    const type = readProperty(text, k.type)?.trim() || t.mediaTypes.at(-1)!;
    const image = readProperty(text, cover)?.trim();
    byType.set(type, [...(byType.get(type) ?? []), { ...linkOf(note), ...(image ? { cover: image } : {}), end }]);
  }
  const order = (x: string) => {
    const i = t.mediaTypes.indexOf(x.toLowerCase());
    return i < 0 ? t.mediaTypes.length : i;
  };
  return [...byType]
    .sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0]))
    .map(([type, items]) => ({
      type,
      items: items.sort((a, b) => a.end.localeCompare(b.end) || a.name.localeCompare(b.name)).map(({ end: _, ...m }) => m),
    }));
}

/** Where each of the period's events starts (YYYY-MM-DD), from the agenda's calendars; undefined if one couldn't be read. */
async function periodEventStarts(ctx: RefreshContext, p: Period, authFailed: Set<string>): Promise<string[] | undefined> {
  const { config, google, log } = ctx;
  const from = startOfLocalDay(p.dates[0]);
  const to = startOfLocalDay(addDays(p.dates.at(-1)!, 1));
  const events: CalendarEvent[] = [];
  for (const account of config.accounts) {
    if (authFailed.has(account.key)) return undefined;
    try {
      for (const cal of account.calendars.filter((c) => c.agenda)) {
        for (const e of await google.events(account.key, cal.id, from, to)) events.push({ ...e, calendar: cal.name });
      }
    } catch (e) {
      if (!(e instanceof AuthError)) log.warn(`Could not read the events of ${p.key} for "${account.key}": ${(e as Error).message}`);
      return undefined;
    }
  }
  return eventsOnce(events).map((e) => (e.allDay ? e.startDate! : localDate(e.start!)));
}

/** A task Google says was completed: its list, and the day (YYYY-MM-DD, local) it was completed. */
export interface DoneTask {
  list: string;
  date: string;
}

/**
 * The tasks completed since `from` (YYYY-MM-DD), in every list of the accounts that sync tasks; null when none does,
 * undefined when one couldn't be read. Read once per refresh, for all the reviews due.
 */
async function tasksDoneSince(ctx: RefreshContext, from: string, authFailed: Set<string>): Promise<DoneTask[] | null | undefined> {
  const { config, google, log } = ctx;
  const accounts = config.accounts.filter((a) => a.taskSync);
  if (!accounts.length) return null;
  const out: DoneTask[] = [];
  for (const account of accounts) {
    if (authFailed.has(account.key)) return undefined;
    try {
      for (const list of await google.taskLists(account.key)) {
        for (const t of await google.tasks(account.key, list.id, startOfLocalDay(from))) {
          if (t.status === 'completed' && t.completed && !t.deleted) out.push({ list: list.title, date: localDate(new Date(t.completed)) });
        }
      }
    } catch (e) {
      if (!(e instanceof AuthError)) log.warn(`Could not read the tasks done for "${account.key}": ${(e as Error).message}`);
      return undefined;
    }
  }
  return out;
}

/** The tasks done in the period, by list (most first, then by name); for a year, also the month with the most. */
export function periodTasks(p: Period, done: DoneTask[]): NonNullable<PeriodInput['tasks']> {
  const inside = done.filter((t) => t.date >= p.dates[0] && t.date <= p.dates.at(-1)!);
  const count = (key: (t: DoneTask) => string) => {
    const m = new Map<string, number>();
    for (const t of inside) m.set(key(t), (m.get(key(t)) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const lists = count((t) => t.list).map(([name, n]) => ({ name, count: n }));
  const month = p.kind === 'year' ? count((t) => t.date.slice(0, 7))[0] : undefined;
  return { lists, busiestMonth: month && { month: month[0], count: month[1] } };
}

// --- Making and filling --------------------------------------------------------------------------------------------

/** The template of a kind of review, from the settings; empty: that kind is off. */
const templateOf = (config: RefreshContext['config'], kind: PeriodKind) => (kind === 'month' ? config.vault.monthReviewTemplate : config.vault.yearReviewTemplate);

/**
 * In the first days of a month: makes the reviews due that don't exist yet. Returns those whose section is to be
 * filled (after the agenda: see fillPeriodReviews); problems go to `warnings`, for the agenda's status line.
 */
export async function makePeriodReviews(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'now'>, warnings: string[]): Promise<{ period: Period; rel: string }[]> {
  const { config, io, log } = ctx;
  const { reviewsFolder } = config.vault;
  if (!reviewsFolder) return [];
  const t = texts(config.language);
  const out: { period: Period; rel: string }[] = [];
  for (const period of duePeriods(ctx.now)) {
    const template = templateOf(config, period.kind);
    if (!template) continue;
    const rel = periodNote(reviewsFolder, period, config.language);
    const file = vaultFile(config.vaultPath, rel);
    let text = await io.read(file);
    if (text === null) {
      const body = await io.read(vaultFile(config.vaultPath, template));
      if (body === null) {
        warnings.push(t.periodTemplateMissing(period.kind, template));
        continue;
      }
      const formats = templateFormats(await io.read(templatesJsonPath(config.vaultPath)));
      const title = rel.split('/').at(-1)!.replace(/\.md$/, '');
      text = fillTemplate(body, { title, date: localDate(ctx.now), now: ctx.now, ...formats });
      if (await io.create(file, text)) log.info(`Created ${rel}`);
    }
    if (!findSection(text, REVIEW)) {
      warnings.push(t.reviewNoMarkers(rel, REVIEW));
      continue;
    }
    out.push({ period, rel });
  }
  return out;
}

/** A month's periods, and the cycle that ended with each one that started in it (from the one before). */
export function monthCycle(c: Cycle, from: string, to: string): NonNullable<PeriodInput['cycle']> {
  const periods = periodsIn(c, from, to);
  const cycles = periods.flatMap((p) => {
    const i = c.periods.indexOf(p);
    const n = i > 0 && p.start >= from ? daysBetween(c.periods[i - 1].start, p.start) : 0;
    return n >= 15 && n <= 60 ? [n] : [];
  });
  return { periods, cycles };
}

/** How long without a daily note before a period says that they began in it, and not that some days had none. */
const BEFORE = 90;

/** The day the daily notes began, when that was inside the period, after its first day. */
export async function notesBegan(p: Period, notes: (string | null)[], noteOn: (date: string) => Promise<string | null>): Promise<string | undefined> {
  const first = notes.findIndex((n) => n !== null);
  if (first <= 0) return undefined;
  const before = await Promise.all(Array.from({ length: BEFORE }, (_, i) => noteOn(addDays(p.dates[0], -1 - i))));
  return before.some((n) => n !== null) ? undefined : p.dates[first];
}

/** Fills each review's section (from makePeriodReviews). */
export async function fillPeriodReviews(ctx: RefreshContext, due: { period: Period; rel: string }[], authFailed: Set<string>): Promise<void> {
  const { config, io, log } = ctx;
  const done = due.length ? await tasksDoneSince(ctx, due.map((d) => d.period.dates[0]).sort()[0], authFailed) : null;
  for (const { period, rel } of due) {
    const notes = await Promise.all(period.dates.map((d) => io.read(dailyNotePath(config, d))));
    const since = await notesBegan(period, notes, (d) => io.read(dailyNotePath(config, d)));
    const { values: thresholds } = readThresholds(config.habits, await io.read(habitsNotePath(config)), '');
    const starts = await periodEventStarts(ctx, period, authFailed);
    // The cards: each day's note, habits and project from the vault; its events and tasks done from what's read above.
    const days = await dayCards(config, io, period.dates, period.dates.at(-1)!, [], [], thresholds);
    const countBy = (dates: string[]) => dates.reduce((m, d) => m.set(d, (m.get(d) ?? 0) + 1), new Map<string, number>());
    const eventsOn = starts && countBy(starts);
    const tasksOn = done && countBy(done.map((d) => d.date));
    for (const d of days) {
      d.events = eventsOn?.get(d.date) ?? (eventsOn ? 0 : undefined);
      d.tasks = tasksOn?.get(d.date) ?? (tasksOn ? 0 : undefined);
    }
    const monthNotes: Record<string, string> = {};
    if (period.kind === 'year') {
      for (const d of period.dates.filter((x) => x.endsWith('-01'))) {
        const rel = periodNote(config.vault.reviewsFolder, monthPeriod(d.slice(0, 7)), config.language);
        if ((await io.read(vaultFile(config.vaultPath, rel))) !== null) monthNotes[d.slice(0, 7)] = rel.replace(/\.md$/, '');
      }
    }
    const cycle = period.kind === 'month' ? await readCycle(config, io, period.dates.at(-1)!) : undefined;
    const lines = renderPeriodReview(period, {
      ...(cycle ? { cycle: monthCycle(cycle, period.dates[0], period.dates.at(-1)!) } : {}),
      cards: { days, written: notes.filter(journalWritten).length, monthNotes },
      habits: periodHabits(period, config.habits, notes, thresholds, since),
      ...(since ? { since } : {}),
      tasks: done && periodTasks(period, done),
      projects: await periodProjects(period, config, io),
      making: madeIn(period.dates, notes),
      media: await periodMedia(period, config, io),
      sessions: await periodSessions(period.dates, config, io).catch((e) => (log.warn(`Could not count the TTRPG sessions: ${(e as Error).message}`), [])),
      events: starts && { count: starts.filter((s) => s >= period.dates[0] && s <= period.dates.at(-1)!).length, busiest: busiest(period, starts) },
    }, config.language);

    const file = vaultFile(config.vaultPath, rel);
    const text = await io.read(file);
    const sec = text === null ? null : findSection(text, REVIEW);
    if (text === null || !sec) continue;
    if (lines.length === sec.lines.length && lines.every((l, i) => l === sec.lines[i])) continue;
    const next = replaceSection(text, REVIEW, lines)!;
    if (await io.update(file, text, next, `review (${lines.length} lines)`)) log.info(`Updated ${rel}: the ${period.kind}'s summary`);
  }
}
