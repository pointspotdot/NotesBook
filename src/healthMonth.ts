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
// And a note with the "month-links" markers next to the monthly notes (in their folder or the one above it, like the
// health hub) gets the links to this month's monthly notes, training log and phone files that exist.
//
// Only the section between the markers is NotesBook's; the rest of the note is the user's.

import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { type HabitDef, PHONE_TYPES, readThresholds } from './habits.ts';
import { formatAverage } from './habitStats.ts';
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
}

export interface HealthInput {
  /** The month's days, up to today for the current month. */
  days: HealthDay[];
  habits: PeriodInput['habits'];
  /** The medication changes in the month, in the note's order; undefined: no medication note set. */
  medication?: { date: string; text: string }[];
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

/** The habits the health note shows: those the phone or the training log fill in, and the number habits. */
export const healthHabits = (habits: HabitDef[]) => habits.filter((h) => h.type === 'number' || h.sources.some((s) => s.kind === 'phone' || s.kind === 'vault'));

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
  ].filter(Boolean).join('<br>');
}

/** The health section's lines for `month` (YYYY-MM). */
export function renderHealth(month: string, r: HealthInput, language: Config['language'] = 'pt'): string[] {
  const t = texts(language ?? 'en');
  const out: string[] = [];
  const workoutDays = r.days.filter((d) => d.workouts.length);
  const steps = r.days.flatMap((d) => (d.steps === undefined ? [] : [d.steps]));
  const sleep = r.days.flatMap((d) => (d.sleep === undefined ? [] : [d.sleep]));
  const numbers = [
    t.workoutDays(workoutDays.length),
    ...(steps.length ? [t.stepsPerDay(Math.round(average(steps)))] : []),
    ...(sleep.length ? [t.sleepPerNight(decimal(average(sleep)))] : []),
  ];
  out.push(`> [!calendar] 💪 ${t.monthsLong[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`, q(numbers.join(' · ')));
  if (r.days.length) {
    // Every day of the month has a cell, those still to come empty, a row a week from Monday.
    const all = monthPeriod(month).dates;
    const lead = (new Date(`${all[0]}T12:00`).getDay() + 6) % 7;
    const byDate = new Map(r.days.map((d) => [d.date, d]));
    const cells = [...Array<string>(lead).fill(''), ...all.map((date) => (byDate.has(date) ? healthCell(byDate.get(date)!, t) : t.dayMonth(date)))];
    while (cells.length % 7) cells.push('');
    out.push('>', q(`| ${[...t.weekdays.slice(1), t.weekdays[0]].join(' | ')} |`), q(`|${':-:|'.repeat(7)}`));
    for (let w = 0; w < cells.length; w += 7) out.push(q(`| ${cells.slice(w, w + 7).join(' | ')} |`));
    out.push('>', q(`*${t.healthLegend}*`));
  }

  out.push('', `> [!example|workouts] ${t.workoutsHeading} · ${workoutDays.length}`);
  if (!workoutDays.length) out.push(q(t.noWorkouts));
  for (const d of [...workoutDays].reverse()) {
    out.push(q(`- **${t.weekdays[new Date(`${d.date}T12:00`).getDay()]} ${t.dayMonth(d.date)}** · ${d.workouts.map(inlineText).join(' · ')}`));
  }

  if (r.habits.length) {
    out.push('', `> [!tip|strips] ${t.habitsHeading}`);
    for (const h of r.habits) {
      const parts = [`- ${inlineText(h.name)} \`${h.strip}\` ${h.done}/${h.days}`];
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

/** What the section needs for `month`, from the vault: the phone's files, the training log, the daily notes. */
export async function healthInput(config: Config, io: Pick<RefreshContext['io'], 'read'>, month: string, today: string): Promise<HealthInput> {
  const dates = monthPeriod(month).dates.filter((d) => d <= today);
  const phone = parsePhoneLog((await io.read(phoneLogPath(config, month))) ?? '');
  const sleep = parseDataFile((await io.read(phoneDataPath(config, PHONE_TYPES.sleep.label, month))) ?? '');
  const training = trainingEntries((await io.read(trainingLogPath(config, month))) ?? '');
  const notes = await Promise.all(dates.map((d) => io.read(dailyNotePath(config, d))));
  const days = dates.map((date, i): HealthDay => {
    const p: PhoneDay | undefined = phone.get(date);
    const s: DataDay | undefined = sleep.get(date);
    const sessions = p?.sessions?.map((w) => `${w.name} ${w.minutes} min`) ?? [];
    return {
      date,
      ...(notes[i] !== null ? { note: dailyNote(config.vault, date).replace(/\.md$/i, '') } : {}),
      // An entry made in the log for the phone's sessions (trainingMonth.ts) is those sessions, not one more.
      workouts: [...training.filter((e) => e.date === date && e.routine !== sessions.join(' · ')).map((e) => e.routine || '🏋️'), ...sessions],
      ...(p?.steps !== undefined ? { steps: p.steps } : {}),
      ...(s?.duration !== undefined ? { sleep: s.duration } : {}),
    };
  });
  const { values: thresholds } = readThresholds(config.habits, await io.read(habitsNotePath(config)), '');
  const habits = dates.length ? periodHabits({ kind: 'month', key: month, dates }, healthHabits(config.habits), notes, thresholds) : [];
  const medNote = config.vault.medicationNote;
  const medication = medNote ? medicationChanges((await io.read(vaultFile(config.vaultPath, medNote))) ?? '', month) : undefined;
  return { days, habits, medication };
}

/** The month-links section: this month's monthly notes, training log and phone files, those that exist. */
export async function monthLinkLines(config: Config, io: Pick<RefreshContext['io'], 'read'>, month: string): Promise<string[]> {
  const link = (rel: string) => `[[${rel.replace(/\\/g, '/').replace(/\.md$/i, '')}|${noteName(rel)}]]`;
  const existing = async (rels: string[]) => {
    const out: string[] = [];
    for (const rel of rels) if ((await io.read(vaultFile(config.vaultPath, rel))) !== null) out.push(link(rel));
    return out;
  };
  const training = trainingLogNote(config.vault, month);
  const notes = await existing(monthlyNotes(config, month).map((m) => m.note).filter((n) => n !== training));
  const phoneTypes = Object.values(PHONE_TYPES).map((x) => x.label);
  const logs = await existing([training, phoneLogNote(config.vault, month), ...phoneTypes.map((l) => phoneDataNote(config.vault, l, month))]);
  const t = texts(config.language ?? 'en');
  const out: string[] = [];
  if (notes.length) out.push(`- 📓 ${notes.join(' · ')}`);
  if (logs.length) out.push(`- 🏃 ${[...new Set(logs)].join(' · ')}`);
  return out.length ? out : [t.none];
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
      await write(note, HEALTH, async () => renderHealth(m, await healthInput(config, io, m, today), config.language), "the month's health");
    }
  }
  for (const rel of await hubCandidates(config, month)) await write(rel, MONTH_LINKS, () => monthLinkLines(config, io, month), "this month's links");
}
