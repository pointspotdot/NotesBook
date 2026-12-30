// SPDX-License-Identifier: GPL-3.0-or-later
// The period and the calendar chosen for it (a calendar's `period`: the title its events have). An event with that title
// makes its days, up to today, days of the period in their notes; a period written in the notes, or that the phone has,
// makes an event, or changes the one there is. What both had when they last agreed is kept, so a day only one of them has
// is known as new there or as taken out of the other. Events that repeat are left alone: they say what is expected, not
// what happened. Nothing but the title and the days goes to Google.

import { randomBytes } from 'node:crypto';
import type { CalendarConfig, Config } from './config.ts';
import { CYCLE_DAYS, cycleOf, cycleOn, daysBetween, isPeriodValue, parsePeriodFile, PERIOD_LABEL, type PeriodSpan } from './cycle.ts';
import { addDays, localDate } from './dates.ts';
import { foldTitle } from './eventNotes.ts';
import { type EventInfo, whenDate, whenStart } from './events.ts';
import { AuthError, GoogleError } from './google/errors.ts';
import { texts } from './i18n.ts';
import { newDayNote } from './notebook.ts';
import { periodSet } from './notebookHealth.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty } from './vault/frontmatter.ts';
import { dailyNotePath, phoneDataPath } from './vault/layout.ts';

/** The events of the last days are read at every refresh; as far as the cycle goes, once an hour or with a day to send. */
const NEAR_DAYS = 40;
const FAR_EVERY = 3_600_000;

/** The calendar the period is in, if one was chosen. */
export function periodCalendar(c: Partial<Pick<Config, 'accounts'>>): { account: string; cal: CalendarConfig & { period: string } } | null {
  for (const a of c.accounts ?? []) for (const cal of a.calendars) if (cal.period) return { account: a.key, cal: cal as CalendarConfig & { period: string } };
  return null;
}

/** Whether an event is one of the period: its title is the one chosen, and nothing more. */
export const isPeriodEvent = (cal: Pick<CalendarConfig, 'period'>, title: string) => Boolean(cal.period) && foldTitle(title) === foldTitle(cal.period!);

const daysOf = ({ start, end }: PeriodSpan) => Array.from({ length: Math.max(0, daysBetween(start, end) + 1) }, (_, i) => addDays(start, i));
const spans = (days: Iterable<string>) => cycleOf(days).periods;
/** With the days missing in the middle of a period: an event has no holes. */
const whole = (days: Iterable<string>) => new Set(spans(days).flatMap(daysOf));

/** An event's first and last day. */
export function spanOf(ev: Pick<EventInfo, 'when'>): PeriodSpan {
  const start = whenDate(ev.when);
  const end = ev.when.allDay ? addDays(ev.when.endDate ?? addDays(start, 1), -1) : localDate(new Date(Math.max(+ev.when.start!, +(ev.when.end ?? ev.when.start!) - 1)));
  return { start, end: end < start ? start : end };
}

/** The days both should have: one that only one of them has is new there, or was taken out of the other since they agreed. */
export function agreed(notes: Set<string>, events: Set<string>, before: Set<string>): Set<string> {
  return whole([...new Set([...notes, ...events])].filter((d) => (notes.has(d) && events.has(d)) || !before.has(d)));
}

export type EventChange = { add: PeriodSpan } | { id: string; to: PeriodSpan } | { id: string; to: null };

/** What makes the events have these days, from `from` to `today`. An event that goes past today keeps its last day while its days stay. */
export function eventChanges(days: Set<string>, events: { id: string; span: PeriodSpan }[], from: string, today: string): EventChange[] {
  const out: EventChange[] = [];
  const now = new Map<string, PeriodSpan>();
  for (const { id, span } of events) {
    const its = daysOf({ start: span.start < from ? from : span.start, end: span.end > today ? today : span.end });
    const kept = its.filter((d) => days.has(d));
    if (kept.length) now.set(id, { start: kept[0] === its[0] ? span.start : kept[0], end: kept.at(-1) === its.at(-1) ? span.end : kept.at(-1)! });
    else out.push({ id, to: null });
  }
  for (const period of spans(days)) {
    const its = [...now].filter(([, s]) => s.start <= period.end && s.end >= period.start).sort(([, a], [, b]) => a.start.localeCompare(b.start));
    // One that began before the days that were read isn't whole.
    if (!its.length && period.start > from) out.push({ add: period });
    if (!its.length) continue;
    const first = its[0][1];
    if (first.start > period.start) first.start = period.start;
    const last = its.reduce((a, b) => (b[1].end > a[1].end ? b : a))[1];
    if (last.end < period.end) last.end = period.end;
  }
  for (const { id, span } of events) {
    const to = now.get(id);
    if (to && (to.start !== span.start || to.end !== span.end)) out.push({ id, to });
  }
  return out;
}

export async function syncPeriod(ctx: RefreshContext, warnings: string[]): Promise<void> {
  const { config, state, io, log, google, now } = ctx;
  const chosen = periodCalendar(config);
  if (!chosen || config.vault.cycle.hidden) return;
  const { account, cal } = chosen;
  const t = texts(config.language);
  const property = cycleOn(config) && config.vault.cycle.property?.trim();
  if (!property) {
    warnings.push(t.periodNoProperty);
    return;
  }
  const today = localDate(now);
  const first = addDays(today, 1 - CYCLE_DAYS);

  // 1. What the notes and the phone say.
  const phone = new Set<string>();
  if (config.vault.cycle.phone) {
    const months = new Set(Array.from({ length: CYCLE_DAYS }, (_, i) => addDays(first, i).slice(0, 7)));
    for (const m of months) for (const d of parsePeriodFile((await io.read(phoneDataPath(config, PERIOD_LABEL, m))) ?? '')) if (d >= first && d <= today) phone.add(d);
  }
  const of = `${account}/${cal.id}/${foldTitle(cal.period)}`;
  const kept = state.periodEvents?.of === of ? state.periodEvents : { of, days: [], made: {} };
  const before = new Set(kept.days.filter((d) => d >= first));
  const said = new Set(phone);
  await Promise.all(Array.from({ length: CYCLE_DAYS }, (_, i) => addDays(first, i)).map(async (d) => {
    const note = await io.read(dailyNotePath(config, d));
    // A day without its note (deleted, moved, not here yet) says nothing: it is as it was.
    if (note === null ? before.has(d) : isPeriodValue(readProperty(note, property))) said.add(d);
  }));
  const mine = whole(said);

  // 2. What the calendar says.
  const far = !kept.at || !(now.getTime() - Date.parse(kept.at) < FAR_EVERY) || mine.size !== before.size || [...mine].some((d) => !before.has(d));
  const from = far ? first : addDays(today, 1 - NEAR_DAYS);
  const inside = (days: Iterable<string>) => new Set([...days].filter((d) => d >= from));
  const made = { ...kept.made };
  let events: EventInfo[];
  try {
    const all = await google.upcomingEvents(account, cal.id, new Date(whenStart({ allDay: true, date: from })), new Date(whenStart({ allDay: true, date: addDays(today, 1) })));
    // One just made may not be in the list yet: without this it would look deleted.
    for (const [start, id] of Object.entries(made)) {
      if (!all.some((e) => e.id === id)) {
        const it = await google.getEvent(account, cal.id, id);
        if (it) all.push(it);
        // Asked for, and never made: the same ID is asked for again.
        else continue;
      }
      delete made[start];
    }
    events = all.filter((e) => !e.cancelled && !e.declined && !e.seriesId && isPeriodEvent(cal, e.title) && spanOf(e).end >= from && spanOf(e).start <= today);
  } catch (e) {
    if (!(e instanceof AuthError)) log.warn(`Could not read events of "${cal.name}": ${(e as Error).message}`);
    return; // sign-in problems are already reported by the agenda
  }
  const theirs = whole(inside(events.map(spanOf).flatMap(daysOf).filter((d) => d <= today)));

  // 3. The days both should have. The phone's stay: its app is where they are changed.
  const days = whole([...agreed(inside(mine), theirs, inside(before)), ...inside(phone)]);
  let done = true;

  // 4. The notes.
  for (const d of [...new Set([...days, ...inside(mine)])].sort()) {
    const on = days.has(d);
    // A day missing in the middle of a period, here, stays so.
    if (on ? mine.has(d) : !said.has(d)) continue;
    try {
      if ((await io.read(dailyNotePath(config, d))) === null) {
        if (!on) continue;
        if (io.dryRun) {
          io.print(`[dry-run] would make the note of ${d}, a day of the period`);
          continue;
        }
        await newDayNote(config, d, now);
      }
      const file = dailyNotePath(config, d);
      const text = (await io.read(file))!;
      const next = periodSet(text, property, on);
      if (next !== text && !(await io.update(file, text, next, `the period, from the calendar (${d})`))) done = false;
    } catch (e) {
      log.warn(`The period was not written in the note of ${d}: ${(e as Error).message}`);
      done = false;
    }
  }

  // 5. The events.
  const changes = eventChanges(days, events.map((e) => ({ id: e.id, span: spanOf(e) })), from, today);
  if (io.dryRun) {
    if (changes.length) io.print(`[dry-run] would change ${changes.length} event(s) of the period in the calendar "${cal.name}"`);
    return;
  }
  try {
    for (const change of changes) {
      if ('add' in change) {
        const { start, end } = change.add;
        if (!made[start]) {
          // Kept before Google is asked: if its answer is lost, the same event is asked for again, never a second one.
          made[start] = randomBytes(16).toString('hex');
          state.periodEvents = { ...kept, made: { ...made } };
          await ctx.saveState?.();
        }
        await google.insertEvent(account, cal.id, { id: made[start], title: cal.period, when: { allDay: true, date: start, endDate: addDays(end, 1) }, location: '' });
      } else if (change.to) await google.changeEvent(account, cal.id, change.id, { when: { allDay: true, date: change.to.start, endDate: addDays(change.to.end, 1) } });
      else await google.deleteEvent(account, cal.id, change.id);
    }
    if (changes.length) log.info(`Updated the period in the calendar "${cal.name}"`);
  } catch (e) {
    done = false;
    if (!(e instanceof AuthError)) log.warn(`The period was not sent to the calendar: ${(e as Error).message}`);
    if (e instanceof GoogleError && e.status === 403) warnings.push(t.appointmentsPermission(account, cal.name));
  }

  // Only once both have them: until then, what each has is still told apart from what it had.
  if (done) state.periodEvents = { of, days: [...[...before].filter((d) => d < from), ...[...days].sort()], made, at: far ? now.toISOString() : kept.at };
  else state.periodEvents = { ...kept, made };
}
