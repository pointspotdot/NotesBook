// SPDX-License-Identifier: GPL-3.0-or-later
// Dates are handled as 'YYYY-MM-DD' strings (calendar dates) wherever possible.
// Only calendar event times are real instants; everything else is a calendar date.

const pad = (n: number) => String(n).padStart(2, '0');

/** The local calendar date of an instant, as YYYY-MM-DD. */
export function localDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Calendar arithmetic on YYYY-MM-DD strings (no time zones involved). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** All dates from `days` days before `date` up to `date`, oldest first. */
export function daysBack(date: string, days: number): string[] {
  const out: string[] = [];
  for (let i = days; i >= 0; i--) out.push(addDays(date, -i));
  return out;
}

/** Local midnight at the start of a calendar date. */
export function startOfLocalDay(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * The due date of a Google Task as a calendar date.
 * The Tasks API stores due dates as midnight UTC ("2026-11-30T00:00:00.000Z"):
 * the date part is the date, and it must never be converted to a local instant.
 */
export function taskDueDate(due: string): string {
  return due.slice(0, 10);
}

export function hhmm(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 'YYYY-MM-DD' -> 'DD/MM' */
export function ddmm(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}
