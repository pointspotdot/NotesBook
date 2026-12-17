// SPDX-License-Identifier: GPL-3.0-or-later
// Filling a template's placeholders as Obsidian's core Templates plugin does: {{title}}, {{date}}, {{time}},
// {{date:FORMAT}} and {{time:FORMAT}}, with moment.js format tokens. Used for every note the service creates
// from a template (daily, event and monthly notes).

import path from 'node:path';

export interface TemplateValues {
  /** The new note's name (its file name without .md). */
  title: string;
  /** The note's day, YYYY-MM-DD: {{date}} is this day (at the current time of day). */
  date: string;
  /** Now: the time of day for {{date}}, and {{time}}. */
  now: Date;
  /** The Templates plugin's "Date format" and "Time format" (templates.json); Obsidian's defaults otherwise. */
  dateFormat?: string;
  timeFormat?: string;
}

export const DEFAULT_DATE_FORMAT = 'YYYY-MM-DD';
export const DEFAULT_TIME_FORMAT = 'HH:mm';

/** The Templates plugin's formats from .obsidian/templates.json (its text, or null if there's none). */
export function templateFormats(templatesJson: string | null): { dateFormat?: string; timeFormat?: string } {
  try {
    const t = JSON.parse(templatesJson ?? '{}');
    return {
      dateFormat: typeof t.dateFormat === 'string' && t.dateFormat.trim() ? t.dateFormat : undefined,
      timeFormat: typeof t.timeFormat === 'string' && t.timeFormat.trim() ? t.timeFormat : undefined,
    };
  } catch {
    return {};
  }
}

export const templatesJsonPath = (vault: string) => path.join(vault, '.obsidian', 'templates.json');

export function fillTemplate(text: string, v: TemplateValues): string {
  const [y, m, d] = v.date.split('-').map(Number);
  const day = new Date(y, m - 1, d, v.now.getHours(), v.now.getMinutes(), v.now.getSeconds());
  return text
    // A function, not a string: in a replacement string "$$", "$&" and "$`" are patterns (a title like "Pay $$5").
    .replace(/{{title}}/gi, () => v.title)
    .replace(/{{(date|time)(?::(.*?))?}}/gi, (_, kind: string, format?: string) => {
      const isDate = kind.toLowerCase() === 'date';
      const fmt = format || (isDate ? v.dateFormat || DEFAULT_DATE_FORMAT : v.timeFormat || DEFAULT_TIME_FORMAT);
      return formatMoment(isDate ? day : v.now, fmt);
    });
}

// --- moment.js formatting (English names, as moment's default locale) ---------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
};
const DAY_MS = 86_400_000;
const utcDay = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
const dayOfYear = (d: Date) => (utcDay(d) - Date.UTC(d.getFullYear(), 0, 1)) / DAY_MS + 1;

/** ISO week and its year (weeks start on Monday; week 1 has the year's first Thursday). */
function isoWeek(d: Date): { week: number; year: number } {
  const t = new Date(utcDay(d));
  t.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7)); // that week's Thursday
  const year = t.getUTCFullYear();
  return { week: Math.floor((t.getTime() - Date.UTC(year, 0, 1)) / DAY_MS / 7) + 1, year };
}
/** The English locale's week: weeks start on Sunday, week 1 has 1 January. */
function localeWeek(d: Date): { week: number; year: number } {
  const sunday = utcDay(d) - d.getDay() * DAY_MS;
  const year = new Date(sunday + 6 * DAY_MS).getUTCFullYear(); // the week's Saturday
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const firstSunday = jan1.getTime() - jan1.getUTCDay() * DAY_MS;
  return { week: Math.round((sunday - firstSunday) / DAY_MS / 7) + 1, year };
}

const TOKENS: [string, (d: Date) => string][] = [
  ['YYYY', (d) => pad(d.getFullYear(), 4)],
  ['GGGG', (d) => pad(isoWeek(d).year, 4)],
  ['gggg', (d) => pad(localeWeek(d).year, 4)],
  ['MMMM', (d) => MONTHS[d.getMonth()]],
  ['dddd', (d) => DAYS[d.getDay()]],
  ['DDDD', (d) => pad(dayOfYear(d), 3)],
  ['MMM', (d) => MONTHS[d.getMonth()].slice(0, 3)],
  ['ddd', (d) => DAYS[d.getDay()].slice(0, 3)],
  ['DDD', (d) => String(dayOfYear(d))],
  ['YY', (d) => pad(d.getFullYear() % 100)],
  ['MM', (d) => pad(d.getMonth() + 1)],
  ['DD', (d) => pad(d.getDate())],
  ['Do', (d) => ordinal(d.getDate())],
  ['dd', (d) => DAYS[d.getDay()].slice(0, 2)],
  ['WW', (d) => pad(isoWeek(d).week)],
  ['ww', (d) => pad(localeWeek(d).week)],
  ['HH', (d) => pad(d.getHours())],
  ['hh', (d) => pad(d.getHours() % 12 || 12)],
  ['mm', (d) => pad(d.getMinutes())],
  ['ss', (d) => pad(d.getSeconds())],
  ['M', (d) => String(d.getMonth() + 1)],
  ['D', (d) => String(d.getDate())],
  ['d', (d) => String(d.getDay())],
  ['E', (d) => String(d.getDay() || 7)],
  ['W', (d) => String(isoWeek(d).week)],
  ['w', (d) => String(localeWeek(d).week)],
  ['Q', (d) => String(Math.floor(d.getMonth() / 3) + 1)],
  ['H', (d) => String(d.getHours())],
  ['h', (d) => String(d.getHours() % 12 || 12)],
  ['m', (d) => String(d.getMinutes())],
  ['s', (d) => String(d.getSeconds())],
  ['A', (d) => (d.getHours() < 12 ? 'AM' : 'PM')],
  ['a', (d) => (d.getHours() < 12 ? 'am' : 'pm')],
];

/** A moment.js format, e.g. "YYYY-MM-DD", "dddd, D MMMM", "[Semana] WW". Text in [brackets] is kept as is. */
export function formatMoment(d: Date, format: string): string {
  let out = '';
  let i = 0;
  outer: while (i < format.length) {
    if (format[i] === '[') {
      const end = format.indexOf(']', i);
      if (end > i) {
        out += format.slice(i + 1, end);
        i = end + 1;
        continue;
      }
    }
    for (const [token, fn] of TOKENS) {
      if (format.startsWith(token, i)) {
        out += fn(d);
        i += token.length;
        continue outer;
      }
    }
    out += format[i++];
  }
  return out;
}
