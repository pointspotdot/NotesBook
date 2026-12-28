// SPDX-License-Identifier: GPL-3.0-or-later
// The morning summary: at a time of the user's choice (Notifications screen; off by default), the tray icon shows one
// balloon with the day: whose birthday it is, today's events, the tasks due today and overdue, and how many things
// need attention. Clicking it opens today's note.
//
// It's built from what the day's refresh read (the agenda's events and tasks), so it waits for a refresh on that day
// after the time. Shown once a day (the tray keeps the ids it showed), and only in the morning: from the time until
// noon, or for an hour when the time is 11:00 or later. A PC that's off all morning gets none that day.

import type { WindowLanguage } from './notebook.ts';
import { type CalendarEvent, eventsForDay } from './agenda.ts';
import { hhmm, localDate, taskDueDate } from './dates.ts';

/** What the day's refresh read for today, for the morning summary. */
export interface DaySummary {
  /** YYYY-MM-DD. */
  date: string;
  events: number;
  /** The first timed event (or the first all-day one, when there's no other): its time, if any, and title. */
  first?: { time?: string; title: string };
  /** Open tasks due today, and before today. */
  due: number;
  overdue: number;
  /** Whose birthday it is, from the people's notes: "🎂 Ana turns 34". Left out when there's none. */
  birthdays?: string[];
}

/** The day's events and open tasks, as the agenda read them. */
export function daySummary(today: string, events: CalendarEvent[], tasks: { status: string; due?: string }[], birthdays: string[] = []): DaySummary {
  const day = eventsForDay(events, today);
  const timed = day.filter((e) => !e.allDay && e.start).sort((a, b) => a.start!.getTime() - b.start!.getTime());
  const first = timed[0] ? { time: hhmm(timed[0].start!), title: timed[0].title } : day[0] ? { title: day[0].title } : undefined;
  const open = tasks.filter((t) => t.status !== 'completed' && t.due).map((t) => taskDueDate(t.due!));
  return { date: today, events: day.length, ...(first ? { first } : {}), due: open.filter((d) => d === today).length, overdue: open.filter((d) => d < today).length, ...(birthdays.length ? { birthdays } : {}) };
}

/** "HH:MM" as minutes since midnight; undefined when it isn't a time. */
export function minutesOf(time: string): number | undefined {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

/** Whether `now` is in the summary's window: from `time` until noon, or for an hour when `time` is 11:00 or later. */
export function morningWindow(now: Date, time: string): boolean {
  const from = minutesOf(time);
  if (from === undefined) return false;
  const to = Math.max(12 * 60, from + 60);
  const m = now.getHours() * 60 + now.getMinutes();
  return m >= from && m < to;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** A title, kept short for a balloon (Windows cuts its text at about 255 characters). */
const shortTitle = (s: string) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > 40 ? `${t.slice(0, 39).trimEnd()}…` : t;
};

/** The birthdays, first: they are what the day has that can't be done late. Two at most, for the balloon's room. */
const birthdayText = (d: DaySummary): string[] => {
  const all = d.birthdays ?? [];
  return all.length ? [`${all.slice(0, 2).map(shortTitle).join(', ')}${all.length > 2 ? ` +${all.length - 2}` : ''}.`] : [];
};

/** The same in Portuguese, for a notebook shown in it. */
function morningTextPt(d: DaySummary, attention: number): string {
  const f = d.first;
  const tail = !f ? '' : f.time ? `, o primeiro às ${f.time}: ${shortTitle(f.title)}` : `: ${shortTitle(f.title)}`;
  return [
    ...birthdayText(d),
    d.events ? `${plural(d.events, 'evento', 'eventos')} hoje${tail}.` : 'Nada no calendário hoje.',
    d.due || d.overdue ? `${plural(d.due, 'tarefa', 'tarefas')} para hoje${d.overdue ? `, ${plural(d.overdue, 'atrasada', 'atrasadas')}` : ''}.` : 'Nenhuma tarefa por fazer.',
    ...(attention ? [`${plural(attention, 'coisa precisa', 'coisas precisam')} de atenção.`] : []),
  ].join(' ');
}

/** The balloon's text. */
export function morningText(d: DaySummary, attention: number, language: WindowLanguage = 'en'): string {
  if (language === 'pt') return morningTextPt(d, attention);
  const parts: string[] = birthdayText(d);
  if (!d.events) parts.push('Nothing on the calendar today.');
  else {
    const f = d.first;
    const tail = !f ? '' : f.time ? `, the first at ${f.time}: ${shortTitle(f.title)}` : `: ${shortTitle(f.title)}`;
    parts.push(`${plural(d.events, 'event', 'events')} today${tail}.`);
  }
  if (!d.due && !d.overdue) parts.push('No tasks due.');
  else parts.push(`${plural(d.due, 'task', 'tasks')} due today${d.overdue ? `, ${d.overdue} overdue` : ''}.`);
  if (attention) parts.push(`${plural(attention, 'thing needs', 'things need')} attention.`);
  return parts.join(' ');
}

/**
 * The summary to show now, if any: the time set, `now` in its window, and the day's refresh done (`today` is from a
 * refresh on today's date). Its id is the day's: the tray shows it once.
 */
export function morningSummary(time: string | undefined, now: Date, today: DaySummary | undefined, attention: number, language: WindowLanguage = 'en'): { id: string; text: string } | undefined {
  if (!time || !today || today.date !== localDate(now) || !morningWindow(now, time)) return undefined;
  return { id: `morning:${today.date}`, text: morningText(today, attention, language) };
}
