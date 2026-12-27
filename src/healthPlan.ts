// SPDX-License-Identifier: GPL-3.0-or-later
// The training plan: the workouts of a week, each with its days and its exercises. It is kept in the routines' note, under
// "Current", as anyone would write it in Obsidian:
//
//   ### Monday, Thursday · Legs
//   - Squats · 3 × 10 · 20 kg
//
// A workout done from the plan goes in the training log, like any other.

import type { Config } from './config.ts';
import { addDays } from './dates.ts';
import { NoteError } from './noteEditor.ts';
import { eolOf, oneLine, partOf, withoutAsides } from './noteParts.ts';

export const CURRENT = /^(current|now|atual|agora)$/i;
const DAYS = { en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], pt: ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] };
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export interface PlanWorkout {
  /** The days of the week it's for, 0 Sunday to 6 Saturday; none: any day. */
  days: number[];
  name: string;
  exercises: string[];
}

/** "Mon", "segunda-feira", "Terças" → its day of the week. */
function weekday(word: string): number {
  const w = fold(word).replace(/-feiras?$/, '');
  return Object.values(DAYS).map((names) => names.findIndex((n) => w.length >= 3 && (fold(n).startsWith(w) || w === `${fold(n)}s`))).find((n) => n >= 0) ?? -1;
}

const HEADING = /^#{3,6}\s+(.*?)\s*#*\s*$/;

function headed(title: string): Pick<PlanWorkout, 'days' | 'name'> {
  const [first, ...rest] = title.split(/\s+[·-]\s+/);
  const days = first.split(/\s*(?:,|\/|\+|\band\b|\be\b)\s*/i).filter(Boolean).map(weekday);
  if (!days.length || days.includes(-1)) return { days: [], name: title };
  return { days: [...new Set(days)], name: rest.join(' · ') || title };
}

/** The workouts, each with the lines it takes. */
function workoutsAt(text: string): (PlanWorkout & { from: number; to: number })[] {
  const part = partOf(withoutAsides(text), CURRENT);
  if (!part) return [];
  const { lines, from, to } = part;
  const starts = lines.flatMap((l, i) => (i >= from && i < to && HEADING.test(l) ? [i] : []));
  return starts.map((at, n) => {
    const end = starts[n + 1] ?? to;
    const exercises = lines.slice(at + 1, end).flatMap((l) => /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*\S)\s*$/.exec(l)?.[1] ?? []);
    return { ...headed(HEADING.exec(lines[at])![1]), exercises, from: at, to: end };
  });
}
export const readPlan = (text: string): PlanWorkout[] => workoutsAt(text).map(({ from: _, to: _t, ...w }) => w);

/**
 * The note with a workout of the plan added, changed or taken out. `at`: which one, and `was`: its name as the page shows it, so
 * a plan changed in Obsidian meanwhile is never written over; none: a new one.
 */
export function planSet(text: string, body: any, language: Config['language']): string {
  const nl = eolOf(text);
  const all = workoutsAt(text);
  const old = body?.at === undefined ? undefined : all[Number(body.at)];
  if (body?.at !== undefined && (!old || old.name !== body.was)) throw new NoteError('This was changed in the meantime. Open the page again.');
  const lines = text.split(/\r?\n/);
  const swap = (from: number, to: number, put: string[]) => [...lines.slice(0, from), ...put, ...lines.slice(to)].join(nl).replace(/(\r?\n)*$/, nl);
  if (old && body.remove === true) return swap(old.from, old.to, []);
  const name = oneLine(body?.name, 80).replaceAll('%%', '%');
  if (!name) throw new NoteError('Give the workout a name.');
  const days = [...new Set((Array.isArray(body?.days) ? body.days : []).map(Number).filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6))] as number[];
  days.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const exercises = (typeof body?.exercises === 'string' ? body.exercises.split(/\r?\n/) : []).slice(0, 60).map((l: string) => oneLine(l.replace(/^\s*[-*+]\s+/, '')).replaceAll('%%', '%')).filter(Boolean);
  const title = `### ${days.length ? `${days.map((d) => DAYS[language === 'pt' ? 'pt' : 'en'][d]).join(', ')} · ` : ''}${name}`;
  if (old) {
    // What isn't an exercise (a sentence about the workout) stays, before them.
    const kept = lines.slice(old.from + 1, old.to).filter((l) => l.trim() && !/^\s*(?:[-*+]|\d+[.)])\s+/.test(l));
    return swap(old.from, old.to, [title, ...kept, ...exercises.map((e: string) => `- ${e}`), '']);
  }
  const made = [title, ...exercises.map((e: string) => `- ${e}`), ''];
  const part = partOf(text, CURRENT);
  if (!part) return `${text.replace(/\s*$/, '')}${nl}${nl}${[`## ${language === 'pt' ? 'Atual' : 'Current'}`, ...made].join(nl)}`;
  let end = part.to;
  while (end > part.from && !lines[end - 1].trim()) end--;
  return swap(end, part.to, ['', ...made]);
}

/** The week of a day, Monday first. */
export const weekOf = (date: string) => {
  const monday = addDays(date, -((new Date(`${date}T12:00`).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};

export interface PlannedWorkout extends PlanWorkout {
  /** The day of this week it was done, and how it went. */
  done?: { date: string; energy?: number };
}

/** The plan with what of it is in the log this week. */
export function planWeek(plan: PlanWorkout[], entries: { date: string; routine: string; energy?: number }[], today: string): PlannedWorkout[] {
  const week = new Set(weekOf(today));
  return plan.map((w) => {
    const last = entries.filter((e) => week.has(e.date) && e.date <= today && fold(e.routine) === fold(w.name)).sort((a, b) => b.date.localeCompare(a.date))[0];
    return { ...w, ...(last ? { done: { date: last.date, ...(last.energy ? { energy: last.energy } : {}) } } : {}) };
  });
}
