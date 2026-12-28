// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// The notebook's days: from and to YYYY-MM-DD, and as they are said in its language.

import { book } from './notebookapp.js';

export const locale = () => (book?.language === 'pt' ? 'pt-PT' : 'en-GB');

/** YYYY-MM-DD as a local date: a plain date would be read as UTC. */
export const localDay = (date) => new Date(`${date}T12:00:00`);

/** The year only when it's another one and not near: in December, "5 Jan" is the one coming. */
export const shortDay = (d) => d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() || Math.abs(d - Date.now()) < 183 * 86_400_000 ? {} : { year: 'numeric' }) });

export function when(iso) {
  const d = new Date(iso);
  const days = Math.round((new Date().setHours(12, 0, 0, 0) - new Date(iso).setHours(12, 0, 0, 0)) / 86_400_000);
  return days === 0 || days === 1 ? new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(-days, 'day') : shortDay(d);
}

export const two = (n) => String(n).padStart(2, '0');
export const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const longDay = (date) => localDay(date).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', ...(date.startsWith(dayOf(new Date()).slice(0, 4)) ? {} : { year: 'numeric' }) }).replace(/^./, (c) => c.toUpperCase());
/** How many days from today: less than 0 when it's past. */
export const daysTo = (date) => Math.round((localDay(date).getTime() - localDay(dayOf(new Date())).getTime()) / 86_400_000);

/** The first and the last day of a week, together.
 * @param {{ from: string, to: string }} p */
export const weekDates = (p) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).formatRange(localDay(p.from), localDay(p.to));

/** "December 2026", of a YYYY-MM. */
export const monthName = (month) => localDay(`${month}-01`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());
