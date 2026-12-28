// SPDX-License-Identifier: GPL-3.0-or-later
// The month's health, in the monthly notes that ask for it: a note made each month (the vault's monthNotes, like
// "2026-12 Health") with the "health" markers gets, between them, the month at a glance, kept current through the
// month and the first days of the next (so the last day's phone sync still gets in):
//
// - the month as calendar cards: each day's workout (the training log or the phone's), steps and hours of sleep (the
//   phone app's files), with the month's days with a workout, steps a day and sleep a night above them;
// - the workouts, a line a day with one, the newest first;
// - the health habits' month (those the phone or the training log fill in, and the number habits), as in the reviews;
// - the medication changes dated in the month, from the medication note's "### YYYY-MM-DD · …" lines (vault role
//   medicationNote; empty: no part).
//
// And a note next to the monthly notes (in their folder or the one above it, like a health hub) gets, between its
// "health-now" markers, the last 7 days as cards and the health habits as chips with their streaks; between its
// "month-links" markers, this month's monthly notes, training log and phone files that exist, as cards with the month's
// number on each.
//
// Only the section between the markers is NotesBook's; the rest of the note is the user's.

import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { taskTickedIn } from './habitTasks.ts';
import { type HabitDef, isDone, parseValue, PHONE_TYPES, readThresholds } from './habits.ts';
import { readHabitRecords } from './habitRecords.ts';
import { habitChips, type TodayHabit } from './home.ts';
import { duration, monthSessions, recordIn } from './trainingMonth.ts';
import { addDays } from './dates.ts';
import { type Cycle, cycleDay, cycleLine, type PeriodSpan, periodRanges, periodsIn, readCycle } from './cycle.ts';
import { readProperty } from './vault/frontmatter.ts';
import { formatAverage, isRestDay } from './habitStats.ts';
import { monthlyNotes } from './monthlyNotes.ts';
import { monthPeriod, periodHabits, type PeriodInput, REVIEW_DAYS } from './periodReview.ts';
import type { RefreshContext } from './sync.ts';
import { type DataDay, parseDataFile, parsePhoneLog, type PhoneDay } from './vault/phoneLog.ts';
import { dailyNotePath, habitsNotePath, phoneDataPath, phoneLogPath, trainingLogPath } from './vault/layout.ts';
import { dailyNote, join, noteName, phoneDataNote, phoneLogNote, trainingLogNote, vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';
import { inlineText } from './agenda.ts';
import { promises as fs } from 'node:fs';

export const HEALTH = 'health';
export const MONTH_LINKS = 'month-links';
export const HEALTH_NOW = 'health-now';

type Texts = ReturnType<typeof texts>;

/** A day of the month, as the health cards show it. */
export interface HealthDay {
  date: string;
  /** The daily note, a path in the vault without .md, when it exists. */
  note?: string;
  /** The day's workouts: the training log's routine, or the phone's "Walking 17 min". */
  workouts: string[];
  steps?: number;
  /** Hours of sleep. */
  sleep?: number;
  /** A day of the period (cycle.ts). */
  period?: boolean;
}

export interface HealthInput {
  /** The month's days, up to today for the current month. */
  days: HealthDay[];
  habits: PeriodInput['habits'];
  /** The medication changes in the month, in the note's order; undefined: no medication note set. */
  medication?: { date: string; text: string }[];
  /** The month's periods and the average cycle, when the vault reads the cycle. */
  cycle?: { periods: PeriodSpan[]; length?: number };
}

/** The training log's entries: `### 2026-12-02 · Routine A` gives the date and the routine (or "" without one). */
export function trainingEntries(text: string): { date: string; routine: string }[] {
  const out: { date: string; routine: string }[] = [];
  for (const m of text.replace(/%%[\s\S]*?%%/g, '').matchAll(/^###[ \t]+(\d{4}-\d{2}-\d{2})(?:[ \t]*[·-][ \t]*(.*?))?[ \t]*$/gm)) {
    out.push({ date: m[1], routine: (m[2] ?? '').trim() });
  }
  return out;
}

/** The medication note's changes dated in the month: lines `### 2026-12-03 · Started …` (comments left out). */
export function medicationChanges(text: string, month: string): { date: string; text: string }[] {
  return trainingEntries(text).filter((e) => e.date.startsWith(month) && e.routine).map((e) => ({ date: e.date, text: e.routine }));
}

/** The habits the health note shows: as each one says, or those the phone or the training log fill in and the number habits. */
export const healthHabits = (habits: HabitDef[]) => habits.filter((h) => h.health ?? (h.type === 'number' || h.sources.some((s) => s.kind === 'phone' || s.kind === 'vault')));

const q = (line: string) => (line ? `> ${line}` : '>');
const decimal = (n: number) => String(Math.round(n * 10) / 10);
const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** A day's card: its day (linked to its note), then 🏃, 👣 thousands of steps and 😴 hours, a line each. */
function healthCell(d: HealthDay, t: Texts): string {
  const label = t.dayMonth(d.date);
  return [
    d.note ? `[[${d.note}\\|${label}]]` : label,
    d.workouts.length ? `🏃${d.workouts.length > 1 ? d.workouts.length : ''}` : '',
    d.steps !== undefined ? `👣${decimal(d.steps / 1000)}k` : '',
    d.sleep !== undefined ? `😴${decimal(d.sleep)}` : '',
    d.period ? '🩸' : '',
  ].filter(Boolean).join('<br>');
}

/** The health section's lines for `month` (YYYY-MM). */
export function renderHealth(month: string, r: HealthInput, language: Config['language'] = 'pt'): string[] {
  const t = texts(language ?? 'en');
  const out: string[] = [];
  const workoutDays = r.days.filter((d) => d.workouts.length);
  out.push(`> [!calendar] 💪 ${t.monthsLong[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`, q(healthNumbers(r.days, t)));
  if (r.cycle) {
    const parts = [...(r.cycle.periods.length ? [t.periodsIn(periodRanges(r.cycle.periods, t))] : []), ...(r.cycle.length ? [t.cyclesAverage(Math.round(r.cycle.length))] : [])];
    if (parts.length) out.push(q(r.cycle.periods.length ? parts.join(' · ') : `🌙 ${parts[0]}`));
  }
  if (r.days.length) {
    // Every day of the month has a cell, those still to come empty, a row a week from Monday.
    const all = monthPeriod(month).dates;
    const lead = (new Date(`${all[0]}T12:00`).getDay() + 6) % 7;
    const byDate = new Map(r.days.map((d) => [d.date, d]));
    const cells = [...Array<string>(lead).fill(''), ...all.map((date) => (byDate.has(date) ? healthCell(byDate.get(date)!, t) : t.dayMonth(date)))];
    while (cells.length % 7) cells.push('');
    out.push('>', q(`| ${[...t.weekdays.slice(1), t.weekdays[0]].join(' | ')} |`), q(`|${':-:|'.repeat(7)}`));
    for (let w = 0; w < cells.length; w += 7) out.push(q(`| ${cells.slice(w, w + 7).join(' | ')} |`));
    out.push('>', q(`*${t.healthLegend}${r.cycle ? ` · ${t.periodLegend}` : ''}*`));
  }

  out.push('', `> [!example|workouts] ${t.workoutsHeading} · ${workoutDays.length}`);
  if (!workoutDays.length) out.push(q(t.noWorkouts));
  for (const d of [...workoutDays].reverse()) {
    out.push(q(`- **${t.weekdays[new Date(`${d.date}T12:00`).getDay()]} ${t.dayMonth(d.date)}** · ${d.workouts.map(inlineText).join(' · ')}`));
  }

  if (r.habits.length) {
    out.push('', `> [!tip|strips] ${t.habitsHeading}`);
    for (const h of r.habits) {
      const parts = [`- ${inlineText(h.name)} ${h.strip ? `\`${h.strip}\` ` : ''}${h.done}/${h.days}`];
      if (h.average !== undefined) parts.push(t.average(formatAverage(h.average)));
      if (h.best >= 2) parts.push(t.bestStreak(h.best));
      out.push(q(parts.join(' · ')));
    }
  }

  if (r.medication) {
    out.push('', `> [!note|medication] ${t.medicationHeading}${r.medication.length ? ` · ${r.medication.length}` : ''}`);
    if (!r.medication.length) out.push(q(t.noMedicationChanges));
    for (const m of r.medication) out.push(q(`- ${t.dayMonth(m.date)} · ${inlineText(m.text)}`));
  }
  return out;
}

/**
 * Each of `dates` as the health cards show it: its daily note, its workouts (the training log's and the phone's), its
 * steps and sleep (the phone app's files). The files are read once a month.
 */
export async function healthDays(config: Config, io: Pick<RefreshContext['io'], 'read'>, dates: string[], notes?: (string | null)[], cycle?: Cycle): Promise<HealthDay[]> {
  const months = new Map<string, { phone: Map<string, PhoneDay>; sleep: Map<string, DataDay>; training: { date: string; routine: string }[] }>();
  const files = async (month: string) => {
    let m = months.get(month);
    if (!m) {
      m = {
        phone: parsePhoneLog((await io.read(phoneLogPath(config, month))) ?? ''),
        sleep: parseDataFile((await io.read(phoneDataPath(config, PHONE_TYPES.sleep.label, month))) ?? ''),
        training: trainingEntries((await io.read(trainingLogPath(config, month))) ?? ''),
      };
      months.set(month, m);
    }
    return m;
  };
  const days: HealthDay[] = [];
  for (const [i, date] of dates.entries()) {
    const { phone, sleep, training } = await files(date.slice(0, 7));
    const p = phone.get(date);
    const s = sleep.get(date);
    const sessions = p?.sessions?.map((w) => `${w.name} ${w.minutes} min`) ?? [];
    const own = training.filter((e) => e.date === date).map((e) => ({ routine: e.routine, record: recordIn(e.routine, sessions) }));
    // A workout of the plan joined to the sessions is said with them.
    const joined = own.find((e) => e.record?.plan)?.record?.plan;
    const note = notes ? notes[i] : await io.read(dailyNotePath(config, date));
    days.push({
      date,
      ...(note !== null ? { note: dailyNote(config.vault, date).replace(/\.md$/i, '') } : {}),
      // An entry made in the log for the phone's sessions (trainingMonth.ts) is those sessions, not one more; the phone
      // may have recorded others after it was made.
      workouts: [...own.filter((e) => !e.record).map((e) => e.routine || '🏋️'), ...sessions.map((s, n) => (joined && n === 0 ? `${joined} · ${s}` : s))],
      ...(p?.steps !== undefined ? { steps: p.steps } : {}),
      ...(s?.duration !== undefined ? { sleep: s.duration } : {}),
      ...(cycle?.days.has(date) ? { period: true } : {}),
    });
  }
  return days;
}

/** What the section needs for `month`, from the vault: the phone's files, the training log, the daily notes. */
export async function healthInput(config: Config, io: Pick<RefreshContext['io'], 'read'>, month: string, today: string, cycle?: Cycle): Promise<HealthInput> {
  const dates = monthPeriod(month).dates.filter((d) => d <= today);
  const notes = await Promise.all(dates.map((d) => io.read(dailyNotePath(config, d))));
  const days = await healthDays(config, io, dates, notes, cycle);
  const { values: thresholds } = readThresholds(config.habits, await io.read(habitsNotePath(config)), '');
  const habits = dates.length ? periodHabits({ kind: 'month', key: month, dates }, healthHabits(config.habits), notes, thresholds) : [];
  const medNote = config.vault.medicationNote;
  const medication = medNote ? medicationChanges((await io.read(vaultFile(config.vaultPath, medNote))) ?? '', month) : undefined;
  for (const title of config.healthTasks ?? []) {
    const there = notes.filter((n) => n !== null);
    // Only its count: a task that is followed has no strip and no streak.
    habits.push({ name: title, done: there.filter((n) => taskTickedIn(n, title)).length, days: there.length, strip: '', best: 0 });
  }
  return { days, habits, medication, ...(cycle && dates.length ? { cycle: { periods: periodsIn(cycle, dates[0], dates.at(-1)!), length: cycle.length } } : {}) };
}

/** The numbers over some days: those with a workout, the steps a day and the sleep a night on average. */
function healthNumbers(days: HealthDay[], t: Texts): string {
  const steps = days.flatMap((d) => (d.steps === undefined ? [] : [d.steps]));
  const sleep = days.flatMap((d) => (d.sleep === undefined ? [] : [d.sleep]));
  return [
    t.workoutDays(days.filter((d) => d.workouts.length).length),
    ...(steps.length ? [t.stepsPerDay(Math.round(average(steps)))] : []),
    ...(sleep.length ? [t.sleepPerNight(decimal(average(sleep)))] : []),
  ].join(' · ');
}

/**
 * The health-now section (a hub): the last 7 days as cards (today in bold) with their numbers, and the health habits
 * as chips, done today or not, with their streaks.
 */
export function renderHealthNow(days: HealthDay[], habits: TodayHabit[], today: string, language: Config['language'] = 'pt', cycle?: string): string[] {
  const t = texts(language ?? 'en');
  const out = [`> [!calendar] ${t.lastDays(t.dayMonth(days[0].date), t.dayMonth(days.at(-1)!.date))}`, q(healthNumbers(days, t)), '>'];
  out.push(q(`| ${days.map((d) => t.weekdays[new Date(`${d.date}T12:00`).getDay()]).join(' | ')} |`), q(`|${':-:|'.repeat(days.length)}`));
  out.push(q(`| ${days.map((d) => (d.date === today ? healthCell(d, t).replace(/^([^<]+)/, '**$1**') : healthCell(d, t))).join(' | ')} |`));
  out.push('>', q(`*${t.healthLegend}${days.some((d) => d.period) ? ` · ${t.periodLegend}` : ''}*`));
  if (cycle) out.splice(2, 0, q(cycle));
  if (habits.length) out.push('', `> [!tip|today] ${t.habitsHeading}`, q(`- ${habitChips(habits, t)}`));
  return out;
}

/** A card of the month's notes: its icon, its name (without the month) linking to it, and its month's number. */
interface MonthCard {
  rel: string;
  icon: string;
  number?: string;
}

/** The month-links section: this month's monthly notes, training log and phone files that exist, as cards. */
export async function monthLinkLines(config: Config, io: Pick<RefreshContext['io'], 'read'>, month: string, today: string): Promise<string[]> {
  const t = texts(config.language ?? 'en');
  const read = (rel: string) => io.read(vaultFile(config.vaultPath, rel));
  const days = await healthDays(config, io, monthPeriod(month).dates.filter((d) => d <= today));
  const training = trainingLogNote(config.vault, month);
  const cards: MonthCard[] = [];
  for (const rel of new Set(monthlyNotes(config, month).map((m) => m.note).filter((n) => n !== training))) {
    const text = await read(rel);
    if (text !== null) cards.push({ rel, icon: '📓', number: text.includes(`%% vault-sync:start ${HEALTH} %%`) ? t.workoutDays(days.filter((d) => d.workouts.length).length) : undefined });
  }
  const logText = await read(training);
  if (logText !== null) {
    const sessions = monthSessions(month, today, parsePhoneLog((await read(phoneLogNote(config.vault, month))) ?? ''), trainingEntries(logText));
    cards.push({ rel: training, icon: '🏋️', number: [t.sessionsCount(sessions.length), ...(sessions.some((s) => s.minutes) ? [duration(sessions.reduce((a, s) => a + (s.minutes ?? 0), 0))] : [])].join(' · ') });
  }
  if ((await read(phoneLogNote(config.vault, month))) !== null) {
    const steps = days.flatMap((d) => (d.steps === undefined ? [] : [d.steps]));
    cards.push({ rel: phoneLogNote(config.vault, month), icon: '👣', number: steps.length ? t.stepsPerDay(Math.round(average(steps))) : undefined });
  }
  for (const [key, type] of Object.entries(PHONE_TYPES)) {
    const rel = phoneDataNote(config.vault, type.label, month);
    if (cards.some((c) => c.rel === rel) || (await read(rel)) === null) continue;
    const sleep = days.flatMap((d) => (d.sleep === undefined ? [] : [d.sleep]));
    cards.push({ rel, icon: key === 'sleep' ? '😴' : '📄', number: key === 'sleep' && sleep.length ? t.sleepPerNight(decimal(average(sleep))) : undefined });
  }
  if (!cards.length) return [t.none];
  const cell = (c: MonthCard) => {
    const name = noteName(c.rel).replace(month, '').trim() || noteName(c.rel);
    // The icon is on top: a number that starts with it ("👣 9000 steps a day") goes without.
    const number = c.number?.startsWith(c.icon) ? c.number.slice(c.icon.length).trim() : c.number;
    return [c.icon, `**[[${c.rel.replace(/\\/g, '/').replace(/\.md$/i, '')}\\|${inlineText(name)}]]**`, ...(number ? [number] : [])].join('<br>');
  };
  return [`> [!abstract|areas] 📅 ${t.monthsLong[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`, q(`|${'  |'.repeat(cards.length)}`), q(`|${':-:|'.repeat(cards.length)}`), q(`| ${cards.map(cell).join(' | ')} |`)];
}

/** The health habits as today's chips: done today (by today's note), a rest day, and their streak now. */
async function todayHabits(config: Config, io: Pick<RefreshContext['io'], 'read'>, today: string): Promise<TodayHabit[]> {
  const habits = healthHabits(config.habits);
  const followed = config.healthTasks ?? [];
  if (!habits.length && !followed.length) return [];
  const note = (await io.read(dailyNotePath(config, today))) ?? '';
  const { values: thresholds } = readThresholds(config.habits, await io.read(habitsNotePath(config)), '');
  const records = new Map((await readHabitRecords(config, io, today)).map((r) => [r.name, r]));
  return [...habits.map((h) => ({
    name: h.name,
    done: isDone(h, parseValue(h.type, readProperty(note, h.property)), thresholds),
    rest: isRestDay(h, note, today),
    streak: records.get(h.name)?.current ?? 0,
    weeks: records.get(h.name)?.weeks ?? false,
  })), ...followed.map((title) => ({ name: title, done: taskTickedIn(note, title) === true, rest: false, streak: 0, weeks: false }))];
}
/** The notes next to the monthly notes (in their folder or the one above it) that could hold the month-links markers. */
async function hubCandidates(config: Config, month: string): Promise<string[]> {
  const folders = new Set<string>();
  for (const m of monthlyNotes(config, month)) {
    const parts = m.note.split('/').slice(0, -1);
    folders.add(parts.join('/'));
    if (parts.length) folders.add(parts.slice(0, -1).join('/'));
  }
  const out: string[] = [];
  for (const folder of folders) {
    const names = await fs.readdir(vaultFile(config.vaultPath, folder || '.')).catch(() => [] as string[]);
    for (const n of names) if (n.toLowerCase().endsWith('.md')) out.push(join(folder, n));
  }
  return out;
}

/**
 * Fills the health section of this month's monthly notes (and, in the first days of a month, last month's), and the
 * month-links section next to them.
 */
export async function updateHealthNotes(ctx: Pick<RefreshContext, 'config' | 'io' | 'log'>, today: string): Promise<void> {
  const { config, io, log } = ctx;
  const month = today.slice(0, 7);
  const months = [month];
  if (Number(today.slice(8, 10)) <= REVIEW_DAYS) {
    const [y, m] = month.split('-').map(Number);
    months.push(m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`);
  }
  const cycle = await readCycle(config, io, today);
  const t = texts(config.language ?? 'en');
  const write = async (rel: string, section: string, lines: () => Promise<string[]>, what: string) => {
    const file = vaultFile(config.vaultPath, rel);
    const text = await io.read(file);
    if (text === null || !text.includes(`%% vault-sync:start ${section} %%`)) return;
    const sec = findSection(text, section);
    if (!sec) return;
    const next = await lines();
    if (next.length === sec.lines.length && next.every((l, i) => l === sec.lines[i])) return;
    if (await io.update(file, text, replaceSection(text, section, next)!, what)) log.info(`Updated ${rel}: ${what}`);
  };
  for (const m of months) {
    for (const note of new Set(monthlyNotes(config, m).map((x) => x.note))) {
      await write(note, HEALTH, async () => renderHealth(m, await healthInput(config, io, m, today, cycle), config.language), "the month's health");
    }
  }
  for (const rel of await hubCandidates(config, month)) {
    await write(rel, MONTH_LINKS, () => monthLinkLines(config, io, month, today), "this month's links");
    await write(rel, HEALTH_NOW, async () => renderHealthNow(await healthDays(config, io, Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)), undefined, cycle), await todayHabits(config, io, today), today, config.language, cycle && cycleLine(cycleDay(cycle, today), today, t)), 'the last 7 days');
  }
}
