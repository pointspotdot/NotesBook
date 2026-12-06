// SPDX-License-Identifier: GPL-3.0-or-later
// Feature 2: what goes in a calendar event's note. Pure functions, no Google or file access.

import { TEXTS, type Texts } from './i18n.ts';
import { type EventState, PT_PROPERTIES, type PropertyNames } from './vault/propertyNames.ts';
import { hhmm, localDate } from './dates.ts';
import { readProperty } from './vault/frontmatter.ts';

/** When an event happens: all-day (dates) or timed (instants). */
export interface When {
  allDay: boolean;
  /** All-day: first date. */
  date?: string;
  /** All-day: the day after the last date (exclusive), as in the Calendar API. */
  endDate?: string;
  /** Timed. */
  start?: Date;
  end?: Date;
}

/** A calendar event, as feature 2 needs it. */
export interface EventInfo {
  id: string;
  /** For an occurrence of a recurring event: the series' ID. */
  seriesId?: string;
  cancelled: boolean;
  /** I declined it. */
  declined: boolean;
  title: string;
  /** As written in Google: may be HTML. */
  description: string;
  location: string;
  when: When;
  /** For an occurrence: when it was planned before being moved (Google's originalStartTime). */
  original?: When;
}

export interface SeriesInfo {
  /** Occurrences in the list's range, including cancelled ones. */
  instances: EventInfo[];
  /** The next occurrence that isn't cancelled, even beyond the range; null if there are none left. */
  next: EventInfo | null;
}

// --- Dates and times -----------------------------------------------------------------------

export function whenDate(w: When): string {
  return w.allDay ? w.date! : localDate(w.start!);
}

/** `dia todo` (all day, in the language), `18:00–19:30`, or `18:00` when it ends on another day. */
export function whenTime(w: When, t: Texts = TEXTS.pt): string {
  if (w.allDay) return t.allDay;
  const sameDay = w.end && localDate(w.end) === localDate(w.start!);
  return sameDay ? `${hhmm(w.start!)}–${hhmm(w.end!)}` : hhmm(w.start!);
}

/** A sort key: the instant it starts (all-day events at local midnight). */
export function whenStart(w: When): number {
  if (!w.allDay) return w.start!.getTime();
  const [y, m, d] = w.date!.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

/** Whether it hasn't started yet: timed events from `now`, all-day events from today. */
export function isUpcoming(w: When, now: Date): boolean {
  return w.allDay ? w.date! >= localDate(now) : w.start! >= now;
}

function sameWhen(a: When, b: When): boolean {
  return a.allDay === b.allDay && (a.allDay ? a.date === b.date : a.start!.getTime() === b.start!.getTime());
}

// --- Names ---------------------------------------------------------------------------------

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/**
 * A file name (without .md) safe for Windows and for Obsidian links: no \ / : * ? " < > | # ^ [ ],
 * no control characters, single spaces, no trailing dots, at most 100 characters.
 */
export function safeName(title: string, t: Texts = TEXTS.pt): string {
  let name = title
    .normalize('NFC')
    .replace(/[\u0000-\u001f\\/:*?"<>|#^[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
    .replace(/[. ]+$/, '');
  if (!name) name = t.eventFallbackName;
  if (RESERVED.test(name)) name += t.eventSuffix;
  return name;
}

/** `2026-12-05 Título` for an event or occurrence, `Título` for a series. */
export function noteBaseName(title: string, date: string | null, t: Texts = TEXTS.pt): string {
  return date ? safeName(`${date} ${title}`, t) : safeName(title, t);
}

// --- Description -----------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

/**
 * Google's event description (often HTML) as plain lines. Links keep their address, `%%` can't
 * open an Obsidian comment, and blank lines are kept to one.
 */
export function descriptionLines(description: string): string[] {
  const text = description
    .replace(/\r\n?/g, '\n')
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gis, (_, href: string, label: string) => {
      const l = label.replace(/<[^>]*>/g, '').trim();
      return !l || l === href ? href : `${l} (${href})`;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|ul|ol|h\d)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+\d*);/gi, (m, e: string) => {
      if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/%+/g, '%');
  const lines = text.split('\n').map((l) => l.replace(/\s+$/, ''));
  const out: string[] = [];
  for (const line of lines) {
    if (line === '' && (out.length === 0 || out.at(-1) === '')) continue;
    out.push(line);
  }
  while (out.at(-1) === '') out.pop();
  return out;
}

// --- The owned parts of a note -----------------------------------------------------------------

export type { EventState };

/** The note's owned property values, as written in the frontmatter, under the vault's property names. */
export function ownedProperties(
  ev: EventInfo | null,
  calendar: string,
  eventId: string,
  state: EventState,
  names: PropertyNames = PT_PROPERTIES,
  t: Texts = TEXTS.pt,
): Record<string, string> {
  const values: Record<string, string> = {
    [names.eventCalendar]: yamlValue(calendar),
    [names.eventId]: yamlValue(eventId),
    [names.eventStatus]: names[state],
  };
  if (ev) {
    values[names.eventDate] = whenDate(ev.when);
    values[names.eventTime] = yamlValue(whenTime(ev.when, t));
    values[names.eventPlace] = yamlValue(ev.location.replace(/\s+/g, ' ').trim());
  }
  return values;
}

/** A frontmatter value: plain when YAML reads it back as the same text, otherwise double-quoted. */
export function yamlValue(text: string): string {
  const plain =
    /^[\p{L}\p{N}][\p{L}\p{N} .,_()/'&+–·-]*$/u.test(text) &&
    !/^(true|false|yes|no|on|off|null|~)$/i.test(text) &&
    !/^[\d.+-]+$/.test(text);
  return text === '' || plain ? text : JSON.stringify(text);
}

/** "Próximas datas" (next dates): each occurrence, with moved and cancelled ones marked. */
export function seriesDateLines(instances: EventInfo[], t: Texts = TEXTS.pt): string[] {
  const sorted = [...instances].sort((a, b) => whenStart(a.when) - whenStart(b.when));
  return sorted.map((i) => {
    const label = `${whenDate(i.when)} · ${whenTime(i.when, t)}`;
    if (i.cancelled) return `- ~~${label}~~ · ${t.cancelled}`;
    if (i.original && !sameWhen(i.original, i.when)) {
      const was = i.original.allDay ? i.original.date! : `${localDate(i.original.start!)} ${hhmm(i.original.start!)}`;
      return `- ${label} · ${t.movedFrom(was)}`;
    }
    return `- ${label}`;
  });
}

/** The owned `evento` section: the description, and for a series the "Próximas datas" list. */
export function eventSectionLines(ev: EventInfo | null, series: SeriesInfo | null, t: Texts = TEXTS.pt): string[] {
  const lines = ev ? descriptionLines(ev.description) : [];
  if (series) {
    if (lines.length) lines.push('');
    lines.push(`### ${t.nextDates}`);
    const dates = seriesDateLines(series.instances, t);
    lines.push(...(dates.length ? dates : [`- ${t.noNextDates}`]));
  }
  return lines;
}

/** Only the owned values that differ from the note (compared without quotes), so nothing is rewritten needlessly. */
export function changedProperties(text: string, values: Record<string, string>): Record<string, string> {
  const unquote = (v: string) => (/^".*"$/.test(v) ? JSON.parse(v) : v);
  return Object.fromEntries(Object.entries(values).filter(([k, v]) => readProperty(text, k) !== unquote(v)));
}
