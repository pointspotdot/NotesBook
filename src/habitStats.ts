// SPDX-License-Identifier: GPL-3.0-or-later
// A habit over a run of days, from the daily notes: each day's value and whether it was done, drawn as a strip of
// characters (▂▅▇▃█▆▁ for numbers, ✓·✓ for the rest), with the average and the current streak. Plain text, so it reads
// the same in Obsidian on the PC and on the phone, without plugins.

import { formatNumber, type HabitDef, type HabitValue, isDone, parseValue } from './habits.ts';
import { readProperty } from './vault/frontmatter.ts';

export interface HabitDay {
  /** The day's value; undefined when the note or the property is missing or empty. */
  value?: HabitValue;
  done: boolean;
}

/** The habit on each day, from the days' notes (null: no note that day, which counts as not done). */
export function habitDays(h: HabitDef, notes: (string | null)[], thresholds: Map<string, number>): HabitDay[] {
  return notes.map((n) => {
    const value = n === null ? undefined : parseValue(h.type, readProperty(n, h.property));
    return { value, done: isDone(h, value, thresholds) };
  });
}

export const BARS = '▁▂▃▄▅▆▇█';

/**
 * One character a day. A number habit: a bar as high as the day's value against the highest of the days (· when it
 * has none). Others: ✓ when done, · when not.
 */
export function habitStrip(h: HabitDef, days: HabitDay[]): string {
  if (h.type !== 'number') return days.map((d) => (d.done ? '✓' : '·')).join('');
  const max = Math.max(0, ...days.map((d) => (typeof d.value === 'number' ? d.value : 0)));
  return days.map((d) => {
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
 * the streak runs up to the day before.
 */
export function habitStreak(days: HabitDay[]): number {
  let i = days.length - 1;
  if (i >= 0 && !days[i].done) i--;
  let n = 0;
  for (; i >= 0 && days[i].done; i--) n++;
  return n;
}
