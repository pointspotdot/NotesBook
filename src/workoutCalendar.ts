// SPDX-License-Identifier: GPL-3.0-or-later
// The workouts in the calendar chosen for them (a calendar's `workouts`: what their events' titles start with), only from
// NotesBook to the calendar:
//
// - the plan's workouts that have days, for the next two weeks, at their hour or for the whole day;
// - the workouts done in the last days: what the phone recorded, with its hours, and what was written in the training log.
//
// A workout of the plan that was done has one event, not two: the planned one says so, on the day and at the hour it was
// done. An event is only sent again when what NotesBook has to say changes, so one moved or renamed in the calendar stays
// as it was left, and one deleted there isn't made again. Only events NotesBook made are ever changed or deleted.

import { randomBytes } from 'node:crypto';
import type { CalendarConfig, Config } from './config.ts';
import { addDays, localDate } from './dates.ts';
import { whenOf } from './appointments.ts';
import { foldTitle } from './eventNotes.ts';
import { type When, whenDate } from './events.ts';
import { AuthError, GoogleError } from './google/errors.ts';
import { type PlanWorkout, readPlan, weekOf, workoutOf } from './healthPlan.ts';
import { trainingEntries } from './healthMonth.ts';
import { texts } from './i18n.ts';
import { dividerPages } from './notebook.ts';
import { routinesNote } from './notebookHealth.ts';
import type { RefreshContext } from './sync.ts';
import { phoneLogPath, trainingLogPath } from './vault/layout.ts';
import { parseTimedWorkouts, type TimedWorkout } from './vault/phoneLog.ts';
import { vaultFile } from './vault/roles.ts';

const BACK_DAYS = 7;
const AHEAD_DAYS = 14;
/** What the phone records is sent from these minutes on, unless the settings say another number. */
export const WORKOUTS_FROM = 30;

/** The calendar the workouts go to, if one was chosen. */
export function workoutCalendar(c: Partial<Pick<Config, 'accounts'>>): { account: string; cal: CalendarConfig & { workouts: string } } | null {
  for (const a of c.accounts ?? []) for (const cal of a.calendars) if (cal.workouts) return { account: a.key, cal: cal as CalendarConfig & { workouts: string } };
  return null;
}

/** What an event should say. */
export interface WorkoutEvent {
  name: string;
  when: When;
  done: boolean;
}

/** An event made, by what it is of: what was last sent. `gone`: it was deleted in the calendar. */
export interface SentWorkout {
  id: string;
  date: string;
  title: string;
  when: string;
  done?: true;
  gone?: true;
}

/** One workout recorded by two apps at once is one: the longer of those that overlap. */
function apart(sessions: TimedWorkout[]): TimedWorkout[] {
  const out: TimedWorkout[] = [];
  for (const s of [...sessions].sort((a, b) => b.minutes - a.minutes)) if (!out.some((x) => s.from < x.to && x.from < s.to)) out.push(s);
  return out.sort((a, b) => a.from - b.from);
}

/**
 * The events the workouts should have, by what each is of: "plan" and its day in the plan, "phone" and when it began, "log"
 * and its title. Those of the plan whose day went by without them are there too, not done: one already sent stays.
 */
export function workoutEvents(plan: PlanWorkout[], log: { date: string; routine: string }[], phone: Map<string, TimedWorkout[]>, today: string, least = WORKOUTS_FROM): Map<string, WorkoutEvent> {
  const from = addDays(today, -BACK_DAYS);
  const start = weekOf(from)[0];
  const allDay = (date: string): When => ({ allDay: true, date, endDate: addDays(date, 1) });
  const slots: { date: string; workout: PlanWorkout; key: string; did?: WorkoutEvent }[] = [];
  for (let date = start; date <= addDays(today, AHEAD_DAYS); date = addDays(date, 1)) {
    const day = new Date(`${date}T12:00`).getDay();
    for (const workout of plan) {
      const key = `plan ${date} ${foldTitle(workout.name)}`;
      if (workout.days.includes(day) && !slots.some((s) => s.key === key)) slots.push({ date, workout, key });
    }
  }
  const planned = (s: (typeof slots)[number]) => whenOf(s.date, s.workout.time ?? '') ?? allDay(s.date);

  const out = new Map<string, WorkoutEvent>();
  const add = (key: string, e: WorkoutEvent) => { if (whenDate(e.when) >= from) out.set(key, e); };
  const used = new Set<TimedWorkout>();
  const did = log.filter((e) => e.date >= start && e.date <= today).flatMap((e) => {
    const workout = workoutOf(plan, e.routine);
    if (!workout) return [];
    // Joined to what the phone recorded, it has its hours.
    const record = foldTitle(e.routine.slice(workout.name.length));
    const session = apart(phone.get(e.date) ?? []).filter((s) => record.includes(foldTitle(s.name))).sort((a, b) => b.minutes - a.minutes)[0];
    if (session) used.add(session);
    return [{ date: e.date, workout, session }];
  });
  const fill = (d: (typeof did)[number], slot?: (typeof slots)[number]) => {
    const when: When = d.session ? { allDay: false, start: new Date(d.session.from), end: new Date(d.session.to) } : slot?.date === d.date ? planned(slot) : allDay(d.date);
    const e = { name: d.workout.name, when, done: true };
    if (slot) slot.did = e;
    else add(`did ${d.date} ${foldTitle(d.workout.name)}`, e);
  };
  // Those done on their day first: another day's takes the nearest of the week that is left.
  const its = (d: (typeof did)[number]) => slots.filter((s) => !s.did && s.workout === d.workout);
  const later = did.filter((d) => {
    const slot = its(d).find((s) => s.date === d.date);
    if (slot) fill(d, slot);
    return !slot;
  });
  const far = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b));
  for (const d of later) {
    const week = weekOf(d.date);
    fill(d, its(d).filter((s) => week.includes(s.date)).sort((a, b) => far(a.date, d.date) - far(b.date, d.date))[0]);
  }
  for (const s of slots) add(s.key, s.did ?? { name: s.workout.name, when: planned(s), done: false });

  for (const [date, sessions] of phone) {
    if (date > today) continue;
    for (const s of apart(sessions)) {
      if (s.minutes >= least && ![...used].some((u) => u.from === s.from && u.name === s.name)) add(`phone ${date} ${new Date(s.from).toTimeString().slice(0, 5)}`, { name: s.name, when: { allDay: false, start: new Date(s.from), end: new Date(s.to) }, done: true });
    }
  }
  // The log's own, on the days the phone recorded nothing: on the others it is the same workout.
  for (const e of log) if (e.routine && e.date <= today && !phone.get(e.date)?.length && !workoutOf(plan, e.routine)) add(`log ${e.date} ${foldTitle(e.routine)}`, { name: e.routine, when: allDay(e.date), done: true });
  return out;
}

const said = (w: When) => (w.allDay ? `${w.date}/${w.endDate}` : `${w.start!.toISOString()}/${w.end!.toISOString()}`);

export async function syncWorkouts(ctx: RefreshContext, warnings: string[]): Promise<void> {
  const { config, state, io, log, google, now } = ctx;
  const chosen = workoutCalendar(config);
  if (!chosen) return;
  const { account, cal } = chosen;
  const today = localDate(now);
  const from = addDays(today, -BACK_DAYS);

  // 1. What there is to say. A file that isn't there (not synced yet, moved) says nothing: what came from it stays.
  const divider = (await dividerPages(config)).find((d) => d.kind === 'health' && d.folder && !d.archive)?.folder;
  const routines = divider ? await routinesNote(config, divider) : undefined;
  const planText = routines ? await io.read(vaultFile(config.vaultPath, routines)) : null;
  const plan = readPlan(planText ?? '');
  const entries: { date: string; routine: string }[] = [];
  const phone = new Map<string, TimedWorkout[]>();
  const there = { log: new Set<string>(), phone: new Set<string>() };
  for (const month of new Set([weekOf(from)[0], from, today].map((d) => d.slice(0, 7)))) {
    const written = config.vault.trainingLog.note ? await io.read(trainingLogPath(config, month)) : null;
    const recorded = await io.read(phoneLogPath(config, month));
    if (written !== null) {
      there.log.add(month);
      entries.push(...trainingEntries(written));
    }
    if (recorded !== null) {
      there.phone.add(month);
      for (const [date, sessions] of parseTimedWorkouts(recorded)) phone.set(date, sessions);
    }
  }
  const wanted = workoutEvents(plan, entries, phone, today, cal.workoutsFrom);

  // 2. What was sent before.
  const of = `${account}/${cal.id}`;
  const kept = state.workoutEvents?.of === of ? state.workoutEvents.sent : {};
  const sent: Record<string, SentWorkout> = Object.fromEntries(Object.entries(kept).filter(([, e]) => e.date >= from));
  const keep = () => { state.workoutEvents = { of, sent }; };
  const cannotTell = (key: string, e: SentWorkout) => {
    const month = e.date.slice(0, 7);
    const kind = key.split(' ')[0];
    return kind === 'phone' ? !there.phone.has(month) : kind === 'plan' ? planText === null || Boolean(e.done && !there.log.has(month)) : !there.log.has(month) || (kind === 'did' && planText === null);
  };

  // Without the plan or the log, one of the plan's that was done would look like another workout of that day.
  for (const [key, e] of wanted) {
    const date = whenDate(e.when);
    if (!/^(log|phone) /.test(key) || sent[key] || (planText !== null && there.log.has(date.slice(0, 7)))) continue;
    if (Object.entries(sent).some(([k, s]) => /^(plan|did) /.test(k) && s.done && s.date === date)) wanted.delete(key);
  }

  // 3. What is new or changed, and what is no longer so.
  let count = 0;
  const insert = async (key: string, e: WorkoutEvent, title: string) => {
    const date = whenDate(e.when);
    const done = e.done ? { done: true as const } : {};
    if (!sent[key] || sent[key].gone || sent[key].title) {
      // Kept before Google is asked: if its answer is lost, the same event is asked for again, never a second one.
      sent[key] = { id: randomBytes(16).toString('hex'), date, title: '', when: '', ...done };
      keep();
      await ctx.saveState?.();
    }
    await google.insertEvent(account, cal.id, { id: sent[key].id, title, when: e.when, location: '' });
    sent[key] = { id: sent[key].id, date, title, when: said(e.when), ...done };
  };
  const send = async (key: string, e: WorkoutEvent) => {
    const old = sent[key];
    const title = `${cal.workouts} ${e.name}${e.done ? ' ✓' : ''}`;
    const [date, when] = [whenDate(e.when), said(e.when)];
    if (old?.title && old.title === title && old.when === when) return;
    // Its day went by without it: only one already there stays.
    if (!old?.title && !e.done && date < today) return;
    if (old?.done && !e.done && cannotTell(key, old)) return;
    // Deleted in the calendar: made again only when it was a plan, and it was done after all.
    if (old?.gone && (old.done || !e.done)) return;
    if (io.dryRun) {
      io.print(`[dry-run] would ${old?.title ? 'change' : 'add'} in the calendar "${cal.name}": ${title}`);
      return;
    }
    count++;
    if (!old?.title || old.gone) return insert(key, e, title);
    const now = await google.getEvent(account, cal.id, old.id);
    if (!now || now.cancelled) {
      if (e.done && !old.done) return insert(key, e, title);
      sent[key] = { ...old, gone: true };
      return;
    }
    await google.changeEvent(account, cal.id, old.id, { ...(old.title === title ? {} : { title }), ...(old.when === when ? {} : { when: e.when }) });
    sent[key] = { id: old.id, date, title, when, ...(e.done ? { done: true as const } : {}) };
  };
  try {
    // First what is no longer so: a recording joined to a workout of the plan is that one's event from then on.
    for (const [key, e] of Object.entries(sent)) {
      if (wanted.has(key) || cannotTell(key, e) || (!e.done && e.date < today)) continue;
      if (io.dryRun) {
        io.print(`[dry-run] would delete from the calendar "${cal.name}": ${e.title}`);
        continue;
      }
      if (!e.gone) await google.deleteEvent(account, cal.id, e.id);
      delete sent[key];
      count++;
    }
    for (const [key, e] of wanted) await send(key, e);
    if (count) log.info(`Updated ${count} workout(s) in the calendar "${cal.name}"`);
  } catch (e) {
    if (!(e instanceof AuthError)) log.warn(`The workouts were not sent to the calendar: ${(e as Error).message}`);
    if (e instanceof GoogleError && e.status === 403) warnings.push(texts(config.language).appointmentsPermission(account, cal.name));
  }
  if (!io.dryRun) keep();
}
