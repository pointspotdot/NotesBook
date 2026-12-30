// SPDX-License-Identifier: GPL-3.0-or-later
// A habit over a run of days, from the daily notes: each day's value and whether it was done, drawn as a strip of
// characters (▂▅▇▃█▆▁ for numbers, ✓·✓ for the rest), with the average and the current streak. Plain text, so it reads
// the same in Obsidian on the PC and on the phone, without plugins.

import { addDays } from './dates.ts';
import { formatNumber, type HabitDef, type HabitValue, isDone, mayBeUnknown, parseValue } from './habits.ts';
import { readProperty } from './vault/frontmatter.ts';

export interface HabitDay {
  /** The day's value; undefined when the note or the property is missing or empty. */
  value?: HabitValue;
  done: boolean;
  /** A rest day: one of the habit's rest days of the week, or a daily note with `rest` ticked. Not done, it doesn't count. */
  rest?: boolean;
  /** Nothing is known of the day (a night the watch was charging): like a rest day, it doesn't break a streak. */
  unknown?: boolean;
}

/** The daily note's checkbox for a day off: ticked, no habit counts that day unless it's done. */
export const REST_PROPERTY = 'rest';

/** Whether the day's note says it's a rest day, for every habit. */
export const isDayOff = (note: string): boolean => /^(true|yes)$/i.test(readProperty(note, REST_PROPERTY)?.trim() ?? '');

/** Whether a day is a rest day for the habit: its note says so, or it's one of the habit's rest days of the week. */
export function isRestDay(h: Pick<HabitDef, 'restDays'>, note: string | null, date?: string): boolean {
  if (note !== null && isDayOff(note)) return true;
  if (!date || !h.restDays?.length) return false;
  const [y, m, d] = date.split('-').map(Number);
  return h.restDays.includes(new Date(y, m - 1, d).getDay());
}

/**
 * The habit on each day, from the days' notes (null: no note that day, which counts as not done); `dates[i]` is
 * `notes[i]`'s day, for the habit's rest days of the week.
 */
export function habitDays(h: HabitDef, notes: (string | null)[], thresholds: Map<string, number>, dates?: string[]): HabitDay[] {
  return notes.map((n, i) => {
    const value = n === null ? undefined : parseValue(h.type, readProperty(n, h.property));
    // No note that day is never done, a habit to avoid included (nothing says it was avoided).
    const day: HabitDay = { value, done: n !== null && isDone(h, value, thresholds) };
    if (isRestDay(h, n, dates?.[i])) day.rest = true;
    if (n !== null && value === undefined && mayBeUnknown(h)) day.unknown = true;
    return day;
  });
}

/** The days that count: done, or not a rest day. */
export const countedDays = (days: HabitDay[]) => days.filter((d) => d.done || !d.rest).length;

export const BARS = '▁▂▃▄▅▆▇█';
/** A rest day not done, in a strip. */
export const REST_MARK = '-';

/**
 * One character a day. A number habit: a bar as high as the day's value against the highest of the days (· when it
 * has none). Others: ✓ when done, · when not.
 */
export function habitStrip(h: HabitDef, days: HabitDay[]): string {
  if (h.type !== 'number') return days.map((d) => (d.done ? '✓' : d.rest ? REST_MARK : '·')).join('');
  const max = Math.max(0, ...days.map((d) => (typeof d.value === 'number' ? d.value : 0)));
  return days.map((d) => {
    if (d.rest && !d.done) return REST_MARK;
    if (typeof d.value !== 'number') return '·';
    if (max <= 0 || d.value <= 0) return BARS[0];
    return BARS[Math.min(BARS.length - 1, Math.max(0, Math.ceil((d.value / max) * BARS.length) - 1))];
  }).join('');
}

/**
 * A number habit's average over the days with a value other than 0 (templates start number properties at 0, so a 0 is
 * most often a day not filled in yet); undefined for other habits or when no day has one.
 */
export function habitAverage(h: HabitDef, days: HabitDay[]): number | undefined {
  if (h.type !== 'number') return undefined;
  const values = days.map((d) => d.value).filter((v): v is number => typeof v === 'number' && v !== 0);
  return values.length ? values.reduce((a, v) => a + v, 0) / values.length : undefined;
}

/** An average as text: whole from 100 up (7940), one decimal below (6.9). */
export function formatAverage(n: number): string {
  return formatNumber(Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
}

/**
 * The days done in a row up to the last day. The last day may still be under way (today): when it isn't done yet,
 * the streak runs up to the day before. A rest day not done, or a day nothing is known of, is passed over: it neither
 * breaks the streak nor adds to it.
 */
export function habitStreak(days: HabitDay[]): number {
  let i = days.length - 1;
  if (i >= 0 && !days[i].done) i--;
  let n = 0;
  for (; i >= 0 && (days[i].done || days[i].rest || days[i].unknown); i--) if (days[i].done) n++;
  return n;
}

// --- Weekly goals (HabitDef.perWeek) --------------------------------------------------------------------------------

/** The Monday of a day's week (YYYY-MM-DD). */
export function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return addDays(date, -((new Date(y, m - 1, d).getDay() + 6) % 7));
}

export interface HabitWeek {
  /** Its Monday. */
  monday: string;
  /** The days done in it. */
  done: number;
  /** Whether those reach the goal. */
  reached: boolean;
  /** Whether all its 7 days are among the days given. */
  whole: boolean;
}

/** The weeks (Monday to Sunday) the days fall in, oldest first: `dates[i]` is `days[i]`'s day, in order. */
export function habitWeeks(goal: number, dates: string[], days: HabitDay[]): HabitWeek[] {
  const out: HabitWeek[] = [];
  const count = new Map<string, number>();
  dates.forEach((date, i) => {
    const monday = weekStart(date);
    let w = out.at(-1);
    if (!w || w.monday !== monday) {
      w = { monday, done: 0, reached: false, whole: false };
      out.push(w);
    }
    count.set(monday, (count.get(monday) ?? 0) + 1);
    if (days[i].done) w.done++;
  });
  for (const w of out) {
    w.reached = w.done >= goal;
    w.whole = count.get(w.monday) === 7;
  }
  return out;
}

/**
 * The weeks in a row that reached the goal, up to the last one. The last week may still be under way: when it hasn't
 * reached the goal yet, the run is counted up to the week before.
 */
export function weekStreak(weeks: HabitWeek[]): number {
  let i = weeks.length - 1;
  if (i >= 0 && !weeks[i].reached) i--;
  let n = 0;
  for (; i >= 0 && weeks[i].reached; i--) n++;
  return n;
}

/** The longest run of days done; a rest day not done, or a day nothing is known of, is passed over. */
export function bestStreak(days: HabitDay[]): number {
  let best = 0;
  let run = 0;
  for (const d of days) {
    if (!d.done && (d.rest || d.unknown)) continue;
    run = d.done ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** The longest run of weeks that reached the goal. */
export function bestWeekStreak(weeks: HabitWeek[]): number {
  let best = 0;
  let run = 0;
  for (const w of weeks) {
    run = w.reached ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}
