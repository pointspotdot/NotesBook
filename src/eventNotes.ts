// SPDX-License-Identifier: GPL-3.0-or-later
// Feature 2: calendar events create notes, and the service keeps their owned parts up to date.
//
// Owned by the service: the event properties (data, hora, local, calendario, evento_id, estado_evento, or the names the
// settings give them: vault.propertyNames), only while those lines exist, and the `evento` section. Everything else in
// the note is mine.

import { texts } from './i18n.ts';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { CalendarConfig, TitleRule } from './config.ts';
import { addDays, localDate } from './dates.ts';
import {
  type EventInfo,
  type SeriesInfo,
  changedProperties,
  eventSectionLines,
  isUpcoming,
  noteBaseName,
  ownedProperties,
  whenDate,
  whenStart,
} from './events.ts';
import { withoutPrefix } from './appointments.ts';
import { isPeriodEvent } from './periodCalendar.ts';
import { AuthError } from './google/errors.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty, setProperties } from './vault/frontmatter.ts';
import { type EventNoteScan, scanEventNotes } from './vault/scan.ts';
import { findSection, replaceSection } from './vault/sections.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

const SECTION = 'evento';


/** What the service remembers about each event note. */
export interface EventNoteState {
  /** Where the note was last seen, in the vault (forward slashes). */
  path: string;
  account: string;
  calendarId: string;
  /** The value of the event ID property: the event's ID, or the series' ID for a series note. */
  eventId: string;
  series: boolean;
  /** The event's date (for a series, its next one) when last seen. */
  lastDate: string;
  /** I deleted the note: never create it again. */
  deleted?: boolean;
  /** The series ended or was deleted: the note is no longer updated. */
  ended?: boolean;
  /** An appointment's note (appointments.ts), which keeps it up to date. */
  appointment?: true;
  /** Its event was asked for, and Google hasn't answered yet. */
  pending?: true;
}

export const eventKey = (account: string, calendarId: string, eventId: string) => `${account}/${calendarId}/${eventId}`;

const abs = (vault: string, rel: string) => path.join(vault, ...rel.split('/')).normalize('NFC');

/** A title for matching: lower case, without accents, spaces collapsed. */
export const foldTitle = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Where an event's note goes. `rule`: the index of the title rule that matched, or -1 for the calendar's own. */
export interface NotePlace {
  folder: string;
  /** The template's path in the vault. */
  template: string;
  perSeries: boolean;
  rule: number;
}

/** The first title rule the title matches. */
export function matchRule(rules: TitleRule[], title: string): number {
  const t = foldTitle(title);
  return rules.findIndex((r) => {
    const x = foldTitle(r.text);
    return !!x && (r.match === 'startsWith' ? t.startsWith(x) : t.includes(x));
  });
}

/** Where a calendar's event with this title gets its note: its first matching title rule, or the calendar's rule; null for none. */
export function notePlace(cal: Pick<CalendarConfig, 'notes' | 'titleRules'>, title: string, eventTemplate: string): NotePlace | null {
  const i = matchRule(cal.titleRules ?? [], title);
  if (i >= 0) {
    const r = cal.titleRules![i];
    return { folder: r.folder, template: r.template || eventTemplate, perSeries: r.perSeries, rule: i };
  }
  if (cal.notes.kind !== 'folder') return null;
  return { folder: cal.notes.folder, template: eventTemplate, perSeries: cal.notes.perSeries, rule: -1 };
}

/** Creates notes for upcoming events and updates the notes it created. Never throws for one bad calendar. */
export async function updateEventNotes(ctx: RefreshContext, warnings: string[]): Promise<void> {
  const { config, state, io, log, google, now } = ctx;
  const vault = config.vaultPath;
  const today = localDate(now);
  const windowEnd = new Date(now.getTime() + config.eventWindowDays * 86_400_000);
  const listEnd = new Date(now.getTime() + config.seriesListDays * 86_400_000);

  const calendars = config.accounts.flatMap((a) =>
    a.calendars.filter((c) => c.notes.kind === 'folder' || c.titleRules?.length).map((cal) => ({ account: a.key, cal })),
  );
  if (calendars.length === 0) return;
  const t = texts(ctx.config.language);
  const names = ctx.config.vault.propertyNames;

  // Templates are only read when a note is to be created from them, once per refresh.
  const templates = new Map<string, { text: string | null; problem: string | null }>();
  const templateOf = async (rel: string) => {
    let cached = templates.get(rel);
    if (!cached) {
      const text = await io.read(abs(vault, rel));
      const problem =
        text === null
          ? t.eventTemplateMissing(rel)
          : !findSection(text, SECTION)
            ? t.eventTemplateNoMarkers(rel, SECTION)
            : readProperty(text, names.eventId) === undefined
              ? t.eventTemplateNoId(rel, names.eventId)
              : null;
      templates.set(rel, (cached = { text, problem }));
    }
    return cached;
  };
  // Folders are checked once per refresh too.
  const folders = new Map<string, boolean>();

  let formats: ReturnType<typeof templateFormats> | undefined;

  // The vault is scanned at most once per refresh, and only when needed.
  let scan: EventNoteScan | null | undefined;
  const getScan = async (): Promise<EventNoteScan | null> => {
    if (scan === undefined) {
      scan = await scanEventNotes(vault, names.eventId).catch(() => null);
      // A vault that reads as empty is not a vault where I deleted everything: don't conclude anything.
      if (scan && scan.notes === 0) scan = null;
      if (!scan) log.warn('Could not read the vault to look for event notes; trying again next refresh');
    }
    return scan;
  };

  /** The note's file and text, null if I deleted it, or 'unknown' if that can't be told now. */
  const locate = async (entry: EventNoteState): Promise<{ file: string; text: string } | null | 'unknown'> => {
    const known = await io.read(abs(vault, entry.path));
    if (known !== null && readProperty(known, names.eventId) === entry.eventId) return { file: abs(vault, entry.path), text: known };
    const s = await getScan();
    if (!s) return 'unknown';
    const moved = s.byEventId.get(entry.eventId);
    if (!moved) return null;
    entry.path = moved;
    const text = await io.read(abs(vault, moved));
    return text === null ? 'unknown' : { file: abs(vault, moved), text };
  };

  for (const { account, cal } of calendars) {
    try {
      let upcoming: EventInfo[];
      try {
        upcoming = await google.upcomingEvents(account, cal.id, now, windowEnd);
      } catch (e) {
        if (!(e instanceof AuthError)) log.warn(`Could not read events of "${cal.name}": ${(e as Error).message}`);
        continue; // sign-in problems are already reported by the agenda
      }

      // The notes these events call for: one per event or occurrence, or one per series.
      // Each event's place comes from its title (the calendar's title rules), or the calendar's own rule.
      const workouts = new Set(Object.values(state.workoutEvents?.sent ?? {}).map((e) => e.id));
      const wanted = new Map<string, { eventId: string; series: boolean; place: NotePlace; instances: EventInfo[] }>();
      for (const ev of upcoming) {
        // The period's days go in their own notes (periodCalendar.ts), and the workouts came from theirs (workoutCalendar.ts).
        if (ev.declined || isPeriodEvent(cal, ev.title ?? '') || workouts.has(ev.id)) continue;
        // An appointment's note is made in the health section (appointments.ts).
        if (withoutPrefix(cal.appointments, ev.title ?? '') !== null && ![ev.id, ev.seriesId].some((id) => id && state.eventNotes[eventKey(account, cal.id, id)])) continue;
        const place = notePlace(cal, ev.title ?? '', config.vault.eventTemplate);
        if (!place) continue;
        const series = !!ev.seriesId && place.perSeries;
        const eventId = series ? ev.seriesId! : ev.id;
        const k = eventKey(account, cal.id, eventId);
        if (!wanted.has(k)) wanted.set(k, { eventId, series, place, instances: [] });
        wanted.get(k)!.instances.push(ev);
      }
      const upcomingById = new Map(upcoming.map((e) => [e.id, e]));

      // 1. Create notes for new upcoming events.
      for (const [k, w] of wanted) {
        const first = w.instances
          .filter((i) => !i.cancelled && isUpcoming(i.when, now))
          .sort((a, b) => whenStart(a.when) - whenStart(b.when))[0];
        const known = state.eventNotes[k];
        if (known) {
          // Already has (or had) a note. Keep a deleted note's memory alive while its event keeps coming.
          if (known.deleted && first && whenDate(first.when) > known.lastDate) known.lastDate = whenDate(first.when);
          continue;
        }
        if (!first) continue; // nothing upcoming: no note for past or cancelled events

        // A note for it may already exist (e.g. the state was lost): never make a second one.
        const s = await getScan();
        if (!s) continue;
        const existing = s.byEventId.get(w.eventId);
        if (existing) {
          state.eventNotes[k] = { path: existing, account, calendarId: cal.id, eventId: w.eventId, series: w.series, lastDate: whenDate(first.when) };
          continue;
        }

        const { folder, template: templatePath } = w.place;
        const template = await templateOf(templatePath);
        if (template.problem) {
          if (!warnings.includes(template.problem)) warnings.push(template.problem);
          continue;
        }
        if (!folders.has(folder)) folders.set(folder, await fs.stat(abs(vault, folder)).then((st) => st.isDirectory()).catch(() => false));
        if (!folders.get(folder)) {
          const problem = t.folderMissingEvents(folder, cal.name);
          if (!warnings.includes(problem)) warnings.push(problem);
          continue;
        }

        let series: SeriesInfo | null = null;
        let ev: EventInfo = first;
        if (w.series) {
          series = await google.series(account, cal.id, w.eventId, now, listEnd);
          if (!series?.next) continue;
          ev = series.next;
        }
        const base = noteBaseName(ev.title || t.eventFallbackName, w.series ? null : whenDate(ev.when), t);
        const rel = await freeName(io.read.bind(io), vault, folder, base);
        formats ??= templateFormats(await io.read(templatesJsonPath(vault)));
        let text = fillTemplate(template.text!, { title: base, date: whenDate(ev.when), now, ...formats });
        text = setProperties(text, ownedProperties(ev, cal.name, w.eventId, 'scheduled', names, t)) ?? text;
        text = replaceSection(text, SECTION, eventSectionLines(ev, series, t)) ?? text;
        if (await io.create(abs(vault, rel), text)) {
          log.info(`Created event note ${rel}`);
          state.eventNotes[k] = { path: rel, account, calendarId: cal.id, eventId: w.eventId, series: w.series, lastDate: whenDate(ev.when) };
          scan?.byEventId.set(w.eventId, rel);
        }
      }

      // 2. Keep the owned parts of existing notes up to date (not after the event has passed).
      for (const entry of Object.values(state.eventNotes)) {
        if (entry.account !== account || entry.calendarId !== cal.id || entry.deleted || entry.ended || entry.appointment) continue;
        if (!entry.series && entry.lastDate < today) continue;

        const found = await locate(entry);
        if (found === 'unknown') continue;
        if (found === null) {
          entry.deleted = true;
          log.info(`Event note ${entry.path} was deleted; it won't be created again`);
          continue;
        }

        let values: Record<string, string>;
        let section: string[] | null = null;
        if (entry.series) {
          const series = await google.series(account, cal.id, entry.eventId, now, listEnd);
          if (!series?.next) {
            values = ownedProperties(null, cal.name, entry.eventId, 'ended', names, t);
            entry.ended = true;
          } else {
            values = ownedProperties(series.next, cal.name, entry.eventId, 'scheduled', names, t);
            section = eventSectionLines(series.next, series, t);
            entry.lastDate = whenDate(series.next.when);
          }
        } else {
          const ev = upcomingById.get(entry.eventId) ?? (await google.getEvent(account, cal.id, entry.eventId));
          if (!ev || ev.cancelled) {
            values = ownedProperties(null, cal.name, entry.eventId, 'cancelled', names, t);
          } else {
            values = ownedProperties(ev, cal.name, entry.eventId, 'scheduled', names, t);
            section = eventSectionLines(ev, null, t);
            entry.lastDate = whenDate(ev.when);
          }
        }

        let next = setProperties(found.text, changedProperties(found.text, values)) ?? found.text;
        if (section) next = replaceSection(next, SECTION, section) ?? next;
        if (next === found.text) continue;
        if (await io.update(found.file, found.text, next, `event note (${Object.keys(changedProperties(found.text, values)).join(', ') || SECTION})`)) {
          log.info(`Updated event note ${entry.path}`);
        }
      }
    } catch (e) {
      log.warn(`Event notes of "${cal.name}" not updated: ${(e as Error).message}`);
    }
  }
}

/**
 * The note the service keeps for an event: with one note per series, the series' note (for every
 * occurrence); with one per occurrence, the occurrence's own. Undefined if it has none or I deleted it.
 */
export function noteFor(
  notes: Record<string, EventNoteState>,
  account: string,
  calendarId: string,
  e: { id?: string; seriesId?: string },
): EventNoteState | undefined {
  const own = e.id ? notes[eventKey(account, calendarId, e.id)] : undefined;
  if (own && !own.series) return own.deleted || own.pending ? undefined : own;
  const series = e.seriesId ? notes[eventKey(account, calendarId, e.seriesId)] : undefined;
  return series?.series && !series.deleted ? series : undefined;
}

/**
 * The path of an event's note for the agenda's link: where it is now (updateEventNotes, earlier in the same
 * refresh, follows a moved note), and only if it's really there, so a link never points at nothing.
 */
export async function eventNotePath(
  ctx: Pick<RefreshContext, 'config' | 'state' | 'io'>,
  account: string,
  calendarId: string,
  e: { id?: string; seriesId?: string },
): Promise<string | undefined> {
  const entry = noteFor(ctx.state.eventNotes, account, calendarId, e);
  if (!entry) return undefined;
  const text = await ctx.io.read(abs(ctx.config.vaultPath, entry.path));
  return text !== null && readProperty(text, ctx.config.vault.propertyNames.eventId) === entry.eventId ? entry.path : undefined;
}

/** `folder/base.md`, or `folder/base (2).md`, … if that name is taken. */
export async function freeName(read: (f: string) => Promise<string | null>, vault: string, folder: string, base: string): Promise<string> {
  const dir = folder.replace(/\\/g, '/');
  for (let n = 1; ; n++) {
    const rel = `${dir}/${n === 1 ? base : `${base} (${n})`}.md`;
    if ((await read(abs(vault, rel))) === null) return rel;
  }
}

/** Forgets event notes whose event is long past (they can't be created again anyway). */
export function pruneEventNotes(notes: Record<string, EventNoteState>, today: string): void {
  const oldest = addDays(today, -60);
  for (const [k, e] of Object.entries(notes)) if (e.lastDate < oldest) delete notes[k];
}
