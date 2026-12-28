// SPDX-License-Identifier: GPL-3.0-or-later
// Appointments and the calendar chosen for them (a calendar's `appointments`: the prefix its events have). A note in the
// health section's appointments, from today on, gets an event; an event with the prefix gets a note there. The note keeps
// the event's ID, so neither is ever made twice. Once both are there, the day, the hour and the place are the calendar's.
// Nothing else of a note goes to Google, and nothing is ever deleted: not the event when the note is, nor the note.

import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { CalendarConfig, Config } from './config.ts';
import { addDays, localDate } from './dates.ts';
import { type EventNoteState, eventKey, foldTitle, freeName } from './eventNotes.ts';
import { changedProperties, type EventInfo, isUpcoming, ownedProperties, safeName, type When, whenDate, whenStart, whenTime } from './events.ts';
import { AuthError, GoogleError } from './google/errors.ts';
import { texts } from './i18n.ts';
import { isDate, dividerPages } from './notebook.ts';
import { appointmentName, appointmentNotes, appointmentsIn, appointmentTemplate } from './notebookHealth.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import type { PropertyNames } from './vault/propertyNames.ts';
import { scanEventNotes } from './vault/scan.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

/** How long a note must be left alone before its event is made: it may still be being written. */
const STILL = 60_000;
/** How long an appointment takes when its note only says when it starts. */
const USUAL_MINUTES = 60;
/** Appointments are made long before: once an hour, the calendar is read this far ahead; the other times, as for any event. */
const FAR_DAYS = 365;
const FAR_EVERY = 3_600_000;

/** The title without the calendar's prefix, or null when it hasn't got it. */
export function withoutPrefix(prefix: string | undefined, title: string): string | null {
  const its = title.trim().replace(/\s+/g, ' ');
  if (!prefix || !foldTitle(its).startsWith(foldTitle(prefix))) return null;
  // As many letters as the prefix has, whatever their accents and capitals.
  let n = 0;
  while (n < its.length && foldTitle(its.slice(0, n)) !== foldTitle(prefix)) n++;
  const rest = its.slice(n).replace(/^\p{M}+/u, '');
  // "Doc" isn't the prefix of "Doctors' strike".
  return /[\p{L}\p{N}]$/u.test(prefix) && /^[\p{L}\p{N}]/u.test(rest) ? null : rest.trim();
}

/** The calendar the appointments go to, if one was chosen. */
export function appointmentCalendar(c: Partial<Pick<Config, 'accounts'>>): { account: string; cal: CalendarConfig & { appointments: string } } | null {
  for (const a of c.accounts ?? []) for (const cal of a.calendars) if (cal.appointments) return { account: a.key, cal: cal as CalendarConfig & { appointments: string } };
  return null;
}

/** A note that says its calendar is "no" stays out of Google. */
export const staysOut = (calendar: string | undefined) => /^(no|não|nao|none|nenhum|false)$/i.test((calendar ?? '').trim());

/** When a note's day and hour ("10:30", "10:30–11:30", or nothing) say it is; null when the hour can't be read. */
export function whenOf(date: string, time: string): When | null {
  const said = time.trim();
  if (!said || /^(all day|(o )?dia todo)$/i.test(said)) return { allDay: true, date, endDate: addDays(date, 1) };
  const m = /^(\d{1,2})[:h.](\d{2})?(?:\s*[-–—]\s*(\d{1,2})[:h.](\d{2})?)?$/i.exec(said);
  if (!m) return null;
  const [h, min, h2, min2] = [m[1], m[2] ?? 0, m[3], m[4] ?? 0].map(Number);
  if (h > 23 || min > 59 || (m[3] && (h2 > 23 || min2 > 59))) return null;
  const [y, mo, d] = date.split('-').map(Number);
  const start = new Date(y, mo - 1, d, h, min);
  let end = m[3] ? new Date(y, mo - 1, d, h2, min2) : new Date(start.getTime() + USUAL_MINUTES * 60_000);
  if (end <= start) end = new Date(y, mo - 1, d + 1, h2, min2);
  return { allDay: false, start, end };
}

/** What the service writes in an appointment's note: an event note's properties, its day in the page's `date`. */
function propertiesOf(ev: EventInfo | null, calendar: string, id: string, names: PropertyNames, t: ReturnType<typeof texts>): Record<string, string> {
  const { [names.eventDate]: _, ...values } = ownedProperties(ev, calendar, id, ev ? 'scheduled' : 'cancelled', names, t);
  return ev ? { date: whenDate(ev.when), ...values } : values;
}
const withValues = (text: string, values: Record<string, string>) => {
  const changed = changedProperties(text, values);
  if (!Object.keys(changed).length) return text;
  return setOrAddProperties(text, changed) ?? `---\n${Object.entries(values).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${text}`;
};

interface Note { path: string; file: string; text: string; date: string; id: string }

export async function syncAppointments(ctx: RefreshContext, warnings: string[]): Promise<void> {
  const { config, state, io, log, google, now } = ctx;
  const chosen = appointmentCalendar(config);
  if (!chosen) return;
  const { account, cal } = chosen;
  const t = texts(config.language);
  const names = config.vault.propertyNames;
  const today = localDate(now);
  const divider = (await dividerPages(config)).find((d) => d.kind === 'health' && d.folder && !d.archive)?.folder;
  if (!divider) {
    warnings.push(t.appointmentsNoSection);
    return;
  }

  let events: EventInfo[];
  const near = now.getTime() + config.eventWindowDays * 86_400_000;
  const key = `${account}/${cal.id}/${cal.appointments}`;
  const read = state.appointmentsRead;
  const far = read?.of !== key || !(now.getTime() - Date.parse(read.at) < FAR_EVERY);
  try {
    events = await google.upcomingEvents(account, cal.id, now, new Date(far ? Math.max(near, now.getTime() + FAR_DAYS * 86_400_000) : near));
  } catch (e) {
    if (!(e instanceof AuthError)) log.warn(`Could not read events of "${cal.name}": ${(e as Error).message}`);
    return; // sign-in problems are already reported by the agenda
  }

  const abs = (rel: string) => path.join(config.vaultPath, ...rel.split('/')).normalize('NFC');
  const notes: Note[] = [];
  for (const rel of await appointmentNotes(config, divider)) {
    const file = abs(rel);
    const text = await io.read(file);
    if (text === null) continue;
    const { name, date } = appointmentName(rel, text);
    if (name) notes.push({ path: rel, file, text, date, id: readProperty(text, names.eventId)?.trim() ?? '' });
  }
  const byId = new Map(notes.filter((n) => n.id).map((n) => [n.id, n]));
  const known = () => Object.values(state.eventNotes).filter((e) => e.appointment && e.account === account && e.calendarId === cal.id && !e.deleted);
  const remember = (id: string, note: string, date: string, more: Partial<EventNoteState> = {}) => {
    state.eventNotes[eventKey(account, cal.id, id)] = { path: note, account, calendarId: cal.id, eventId: id, series: false, lastDate: date, appointment: true, ...more };
  };
  const has = (ev: EventInfo) => eventKey(account, cal.id, ev.id) in state.eventNotes || Boolean(ev.seriesId && eventKey(account, cal.id, ev.seriesId) in state.eventNotes);
  const write = async (n: Note, ev: EventInfo) => {
    const next = withValues(n.text, propertiesOf(ev, cal.name, ev.id, names, t));
    if (next !== n.text && !(await io.update(n.file, n.text, next, 'the appointment’s event'))) return false;
    Object.assign(n, { text: next, id: ev.id, date: whenDate(ev.when) });
    byId.set(ev.id, n);
    return true;
  };

  // 1. The notes without an event yet, from today on.
  for (const n of notes) {
    if (n.id || !isDate(n.date) || n.date < today || staysOut(readProperty(n.text, names.eventCalendar))) continue;
    const { name } = appointmentName(n.path, n.text);
    const when = whenOf(n.date, readProperty(n.text, names.eventTime) ?? '');
    if (!when) {
      warnings.push(t.appointmentHour(n.path));
      continue;
    }
    // One whose event was asked for, or is there: the note was written over (on the phone, say) and gets its ID back.
    let entry = known().find((e) => e.path === n.path);
    if (!entry && !io.dryRun && now.getTime() - ((await fs.stat(n.file).catch(() => null))?.mtimeMs ?? 0) < STILL) continue;
    try {
      let ev: EventInfo | null = null;
      if (entry && !entry.pending) {
        ev = await google.getEvent(account, cal.id, entry.eventId);
        if (!ev || ev.cancelled) continue;
      } else if (!entry) {
        // The same appointment, already in the calendar by hand.
        const start = new Date(whenStart({ allDay: true, date: n.date }));
        const same = await google.upcomingEvents(account, cal.id, start, new Date(whenStart({ allDay: true, date: addDays(n.date, 1) })));
        ev = same.find((e) => !e.cancelled && !e.declined && !has(e) && !byId.has(e.id) && whenDate(e.when) === n.date && foldTitle(withoutPrefix(cal.appointments, e.title) ?? e.title) === foldTitle(name)) ?? null;
      }
      if (!ev) {
        if (io.dryRun) {
          io.print(`[dry-run] would add to the calendar "${cal.name}": ${name}`);
          continue;
        }
        if (!entry) {
          // Kept before Google is asked: if its answer is lost, the same event is asked for again, never a second one.
          remember(randomBytes(16).toString('hex'), n.path, n.date, { pending: true });
          await ctx.saveState?.();
          entry = known().find((e) => e.path === n.path)!;
        }
        ev = await google.insertEvent(account, cal.id, {
          id: entry.eventId, title: `${cal.appointments} ${name}`, when, location: readProperty(n.text, names.eventPlace) ?? '',
        });
        log.info(`Added an appointment to the calendar "${cal.name}", from ${n.path}`);
      }
      remember(ev.id, n.path, whenDate(ev.when));
      await write(n, ev);
    } catch (e) {
      if (e instanceof AuthError) return;
      log.warn(`Could not add ${n.path} to the calendar: ${(e as Error).message}`);
      if (e instanceof GoogleError && e.status === 403) {
        warnings.push(t.appointmentsPermission(account, cal.name));
        break; // Google would refuse the others too
      }
    }
  }

  // 2. The events with the prefix that have no note yet.
  let everywhere: Map<string, string> | null | undefined;
  let unread = false;
  const elsewhere = async () => {
    if (everywhere === undefined) everywhere = await scanEventNotes(config.vaultPath, names.eventId).then((s) => (s.notes ? s.byEventId : null), () => null);
    return everywhere;
  };
  const asked = new Set(known().filter((e) => e.pending).map((e) => e.eventId));
  for (const ev of [...events].sort((a, b) => whenStart(a.when) - whenStart(b.when))) {
    const its = withoutPrefix(cal.appointments, ev.title);
    // One that repeats gets its notes as its days come, not a year of them.
    if (ev.seriesId && whenStart(ev.when) > near) continue;
    if (its === null || ev.cancelled || ev.declined || !isUpcoming(ev.when, now) || has(ev) || asked.has(ev.id)) continue;
    const day = whenDate(ev.when);
    if (byId.has(ev.id)) {
      remember(ev.id, byId.get(ev.id)!.path, day);
      continue;
    }
    // Its note may have been moved out of the section: never a second one.
    const all = await elsewhere();
    if (!all) {
      unread = true;
      continue;
    }
    if (all.has(ev.id)) {
      remember(ev.id, all.get(ev.id)!, day);
      continue;
    }
    const base = `${day} ${safeName(its || t.appointmentName, t)}`;
    const rel = await freeName(io.read.bind(io), config.vaultPath, await appointmentsIn(config, divider), base);
    const formats = templateFormats(await io.read(templatesJsonPath(config.vaultPath)));
    const text = fillTemplate(await appointmentTemplate(config), { title: path.posix.basename(rel, '.md'), date: day, now, ...formats });
    if (await io.create(abs(rel), withValues(text, propertiesOf(ev, cal.name, ev.id, names, t)))) {
      log.info(`Created appointment note ${rel}`);
      remember(ev.id, rel, day);
    }
  }

  if (far && !unread) state.appointmentsRead = { of: key, at: now.toISOString() };

  // 3. The day, the hour and the place, as the calendar has them now.
  const soon = new Map(events.map((e) => [e.id, e]));
  for (const entry of known()) {
    if (entry.pending) {
      // Its note is gone, or its day passed, before the event could be made.
      if (!notes.some((n) => n.path === entry.path && n.date >= today)) delete state.eventNotes[eventKey(account, cal.id, entry.eventId)];
      continue;
    }
    if (entry.lastDate < today) continue;
    let rel = byId.get(entry.eventId)?.path ?? null;
    let text = rel === null ? null : await io.read(abs(rel));
    if (rel === null) {
      text = await io.read(abs(entry.path));
      if (text !== null && readProperty(text, names.eventId) === entry.eventId) rel = entry.path;
      // Written over since: it gets its ID back in step 1.
      else if (text !== null) continue;
      else {
        const all = await elsewhere();
        if (!all) continue;
        rel = all.get(entry.eventId) ?? null;
        text = rel === null ? null : await io.read(abs(rel));
      }
    }
    if (rel === null || text === null) {
      entry.deleted = true;
      log.info(`Appointment note ${entry.path} was deleted; its event stays, and the note won't be made again`);
      continue;
    }
    entry.path = rel;
    try {
      const ev = soon.get(entry.eventId) ?? (await google.getEvent(account, cal.id, entry.eventId));
      const gone = !ev || ev.cancelled;
      if (!gone) entry.lastDate = whenDate(ev.when);
      const next = withValues(text, propertiesOf(gone ? null : ev, cal.name, entry.eventId, names, t));
      if (next !== text && (await io.update(abs(rel), text, next, 'the appointment’s event'))) log.info(`Updated appointment note ${rel}`);
    } catch (e) {
      if (e instanceof AuthError) return;
      log.warn(`Appointment ${rel} not updated: ${(e as Error).message}`);
    }
  }
}

/** The note's hour, from the form's: "10:30–11:30", or nothing for the whole day. */
export function hoursSaid(time: unknown, minutes: unknown): string {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return '';
  const long = Number.isInteger(minutes) && (minutes as number) > 0 && (minutes as number) < 1440 ? (minutes as number) : USUAL_MINUTES;
  const [h, m] = time.split(':').map(Number);
  return whenTime({ allDay: false, start: new Date(2027, 0, 4, h, m), end: new Date(2027, 0, 4, h, m + long) });
}
