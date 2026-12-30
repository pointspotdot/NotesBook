// SPDX-License-Identifier: GPL-3.0-or-later
// The phone app's files. The app owns them; the service only reads them.
//
// The monthly log (`phone.logFile`): steps and workouts, one section per day:
//
//   ### 2026-12-02
//   - Steps: 7421                 (- Passos: 7421, from an app writing in Portuguese)
//   - 18:05–19:10 · Treino de força · Hevy · 65 min
//
// One monthly file per other data type (`phone.dataFile`), one line per day, newest first:
//
//   - 2026-12-05 · duration 7.42 h
//   - 2026-12-04 · no data
//
// A line holds the day's summaries the app computed for that type (e.g. "last 61.2 kg · average 61.4 kg").

import type { Summary } from '../habits.ts';
import { readProperty } from './frontmatter.ts';

/**
 * The phone app's status file's properties: the Portuguese name (apps before 0.9.0, or set to Portuguese) and the
 * English one. Either is read.
 */
export const PHONE_STATUS_PROPERTIES = {
  lastSync: ['ultima_sincronizacao', 'last_sync'],
  result: ['resultado', 'result'],
  version: ['versao_app', 'app_version'],
  background: ['sincronizacao_em_segundo_plano', 'background_sync'],
} as const;

/** A status file property, under whichever of its names the file has. */
export function readStatusProperty(text: string, key: keyof typeof PHONE_STATUS_PROPERTIES): string | undefined {
  for (const name of PHONE_STATUS_PROPERTIES[key]) {
    const v = readProperty(text, name);
    if (v !== undefined) return v;
  }
  return undefined;
}

/** The steps line, in either language. */
const STEPS = /^- (?:Passos|Steps):/;

export interface Workout {
  name: string;
  /** The app that recorded it, e.g. "Hevy". */
  app: string;
  minutes: number;
}

export interface PhoneDay {
  /** Steps that day, if the app recorded them. */
  steps?: number;
  /** Number of workouts that day. */
  workouts: number;
  /** The workouts, as far as their lines could be read (name · app · minutes). */
  sessions?: Workout[];
}

const WORKOUT = /^- \d{1,2}:\d{2}[–-]\d{1,2}:\d{2} · (.*) · (.*) · (\d+) min[ \t]*$/;

/** Reads the days in a phone log. Anything it doesn't recognise is ignored. */
export function parsePhoneLog(text: string): Map<string, PhoneDay> {
  const days = new Map<string, PhoneDay>();
  let day: PhoneDay | null = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\r$/, '');
    const heading = /^###[ \t]+(\d{4}-\d{2}-\d{2})[ \t]*$/.exec(line);
    if (heading) {
      day = days.get(heading[1]) ?? { workouts: 0 };
      days.set(heading[1], day);
      continue;
    }
    if (/^#{1,6}[ \t]/.test(line)) {
      day = null; // any other heading ends the day
      continue;
    }
    if (!day || !line.startsWith('- ')) continue;
    const steps = /^- (?:Passos|Steps):[ \t]*(\d+)[ \t]*$/.exec(line);
    if (steps) day.steps = Number(steps[1]);
    else if (!STEPS.test(line)) {
      day.workouts++;
      const w = WORKOUT.exec(line);
      if (w) (day.sessions ??= []).push({ name: w[1], app: w[2], minutes: Number(w[3]) });
    }
  }
  return days;
}

/** A workout with when it began and ended (ms). */
export interface TimedWorkout extends Workout {
  from: number;
  to: number;
}

/** The workouts of each day in a phone log that say their hours. */
export function parseTimedWorkouts(text: string): Map<string, TimedWorkout[]> {
  const days = new Map<string, TimedWorkout[]>();
  let date = '';
  for (const line of text.split(/\r?\n/)) {
    if (/^#{1,6}[ \t]/.test(line)) date = /^###[ \t]+(\d{4}-\d{2}-\d{2})[ \t]*$/.exec(line)?.[1] ?? '';
    const w = date && WORKOUT.exec(line);
    if (!w) continue;
    const [h, m] = line.slice(2).split(':').map((n) => Number.parseInt(n, 10));
    const from = new Date(`${date}T00:00`).setHours(h, m);
    days.set(date, [...(days.get(date) ?? []), { name: w[1], app: w[2], minutes: Number(w[3]), from, to: from + Math.max(1, Number(w[3])) * 60_000 }]);
  }
  return days;
}

/** One day in a data file: its summaries (e.g. { duration: 7.42 }), or null for "no data". */
export type DataDay = Partial<Record<Summary, number>> | null;

/** Reads a data file's days. Anything it doesn't recognise is ignored. */
export function parseDataFile(text: string): Map<string, DataDay> {
  const days = new Map<string, DataDay>();
  for (const raw of text.split('\n')) {
    const m = /^- (\d{4}-\d{2}-\d{2}) · (.*?)[ \t]*$/.exec(raw.replace(/\r$/, ''));
    if (!m) continue;
    if (m[2] === 'no data') {
      days.set(m[1], null);
      continue;
    }
    const day: Partial<Record<Summary, number>> = {};
    for (const part of m[2].split(' · ')) {
      const p = /^(total|duration|last|average) (-?\d+(?:\.\d+)?)(?: \S+)?$/.exec(part.trim());
      if (p) day[p[1] as Summary] = Number(p[2]);
    }
    if (Object.keys(day).length) days.set(m[1], day);
  }
  return days;
}
