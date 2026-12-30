// SPDX-License-Identifier: GPL-3.0-or-later
// The training plan: the workouts of a week, each with its days and its exercises. It is kept in the routines' note, under
// "Current", as anyone would write it in Obsidian:
//
//   ### Monday, Thursday · Legs
//   - Squats · 3 × 10 · 20 kg
//
// After the days there may be an hour, or when it begins and ends: "Monday, Thursday 18:30–19:30 · Legs".
//
// A workout done from the plan goes in the training log, like any other.
//
// A plan in blocks has the ones to come under "Next blocks", each a heading with its workouts one level below:
//
//   ### Block 2 · Stronger
//   #### Monday · Legs
//   - Squats · 4 × 8
//
// A workout's line that isn't an exercise stays in the note, and shows on the page when it has a link.

import type { Config } from './config.ts';
import { addDays } from './dates.ts';
import { NoteError } from './noteEditor.ts';
import { eolOf, oneLine, partOf, withoutAsides } from './noteParts.ts';

export const CURRENT = /^(current|now|atual|agora)$/i;
const NEXT = /^(next blocks?|blocos? seguintes?|pr[óo]ximos? blocos?)$/i;
const BEFORE = /^(before|previous|past|anterior(es)?|antes)$/i;
const DAYS = { en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], pt: ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] };
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export interface PlanWorkout {
  /** The days of the week it's for, 0 Sunday to 6 Saturday; none: any day. */
  days: number[];
  /** "18:30", or "18:30–19:30"; only with days. */
  time?: string;
  name: string;
  exercises: string[];
  /** Its other lines that have a link, to a page of a PDF or a video, as they are written. */
  links?: string[];
}

/** "Mon", "segunda-feira", "Terças" → its day of the week. */
function weekday(word: string): number {
  const w = fold(word).replace(/-feiras?$/, '');
  return Object.values(DAYS).map((names) => names.findIndex((n) => w.length >= 3 && (fold(n).startsWith(w) || w === `${fold(n)}s`))).find((n) => n >= 0) ?? -1;
}

/** A line that isn't an exercise and has a link in it. */
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/;
const linked = (l: string) => !ITEM.test(l) && /\[\[[^\]]+\]\]|\]\([^)]+\)|https?:\/\/\S/.test(l);

const HEADING = /^#{3,6}\s+(.*?)\s*#*\s*$/;

const HOURS = /\s+(\d{1,2})[:h](\d{2})?(?:[–—-](\d{1,2})[:h](\d{2})?)?$/i;
/** "18h30-19:30" → "18:30–19:30"; undefined when it isn't an hour. */
function hoursOf(text: string): string | undefined {
  const m = HOURS.exec(` ${text.trim()}`);
  if (!m || m.index) return undefined;
  const all = [[m[1], m[2]], ...(m[3] ? [[m[3], m[4]]] : [])].map(([h, min]) => [Number(h), Number(min ?? 0)]);
  if (all.some(([h, min]) => h > 23 || min > 59)) return undefined;
  return all.map(([h, min]) => `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`).join('–');
}

function headed(title: string): Pick<PlanWorkout, 'days' | 'time' | 'name'> {
  const [first, ...rest] = title.split(/\s+[·-]\s+/);
  const time = hoursOf(HOURS.exec(first)?.[0] ?? '');
  const days = (time ? first.replace(HOURS, '') : first).split(/\s*(?:,|\/|\+|\band\b|\be\b)\s*/i).filter(Boolean).map(weekday);
  if (!days.length || days.includes(-1)) return { days: [], name: title };
  return { days: [...new Set(days)], ...(time ? { time } : {}), name: rest.join(' · ') || title };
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
    const links = lines.slice(at + 1, end).filter(linked).map((l) => l.trim());
    return { ...headed(HEADING.exec(lines[at])![1]), exercises, ...(links.length ? { links } : {}), from: at, to: end };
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
  // Without one said, the hour it has stays; an empty one takes it out.
  const time = body?.time === undefined ? old?.time : hoursOf(String(body.time));
  if (body?.time && !time) throw new NoteError('Write the hour like 18:30, or 18:30–19:30.');
  if (body?.time && !days.length) throw new NoteError('Choose the days for that hour.');
  const title = `### ${days.length ? `${days.map((d) => DAYS[language === 'pt' ? 'pt' : 'en'][d]).join(', ')}${time ? ` ${time}` : ''} · ` : ''}${name}`;
  if (old) {
    // What isn't an exercise (a sentence about the workout) stays, before them.
    const kept = lines.slice(old.from + 1, old.to).filter((l) => l.trim() && !ITEM.test(l));
    return swap(old.from, old.to, [title, ...kept, ...exercises.map((e: string) => `- ${e}`), '']);
  }
  const made = [title, ...exercises.map((e: string) => `- ${e}`), ''];
  const part = partOf(text, CURRENT);
  if (!part) return `${text.replace(/\s*$/, '')}${nl}${nl}${[`## ${language === 'pt' ? 'Atual' : 'Current'}`, ...made].join(nl)}`;
  let end = part.to;
  while (end > part.from && !lines[end - 1].trim()) end--;
  return swap(end, part.to, ['', ...made]);
}

// --- A plan in blocks ----------------------------------------------------------------------------------------

const levelOf = (line: string) => /^(#{1,6})\s/.exec(line)?.[1].length ?? 0;
/** The lines with their headings moved, so that the highest is at `to`. */
function moved(lines: string[], to: number): string[] {
  const by = to - Math.min(...lines.map(levelOf).filter(Boolean));
  return lines.map((l) => (levelOf(l) ? '#'.repeat(Math.min(6, levelOf(l) + by)) + l.slice(levelOf(l)) : l));
}
const trimmed = (lines: string[]) => lines.slice(Math.max(0, lines.findIndex((l) => l.trim())), lines.findLastIndex((l) => l.trim()) + 1);

/** The first block to come that has workouts in it, and the lines it takes. */
function blockAt(text: string): { name: string; from: number; to: number } | null {
  const seen = withoutAsides(text);
  const part = partOf(seen, NEXT);
  if (!part) return null;
  const current = partOf(seen, CURRENT);
  // One part inside the other isn't a plan in blocks: moving a block would lose its place.
  if (current && part.from <= current.to && current.from <= part.to && part.from - 1 !== current.to && current.from - 1 !== part.to) return null;
  const { lines, to } = part;
  for (let at = part.from; at < to; at++) {
    const level = levelOf(lines[at]);
    if (!level) continue;
    let end = at + 1;
    while (end < to && !(levelOf(lines[end]) && levelOf(lines[end]) <= level)) end++;
    if (lines.slice(at + 1, end).some(levelOf)) return { name: lines[at].replace(/^#+\s+/, '').replace(/\s+#*\s*$/, ''), from: at, to: end };
    at = end - 1;
  }
  return null;
}
export const nextBlock = (text: string): string | null => blockAt(text)?.name ?? null;

const BOLD = /^\*\*(.+)\*\*$/;
/** Where the block being done says its name: a line in bold before the workouts of Current, which starting a block writes. */
function nameAt(lines: string[]): number {
  const first = lines.findIndex(levelOf);
  return lines.slice(0, first < 0 ? lines.length : first).findIndex((l) => BOLD.test(l.trim()));
}
export function currentBlock(text: string): string | null {
  const part = partOf(withoutAsides(text), CURRENT);
  const lines = part ? part.lines.slice(part.from, part.to) : [];
  const at = nameAt(lines);
  return at < 0 ? null : BOLD.exec(lines[at].trim())![1];
}

/**
 * The note with the next block under Current, and what was there under Before, the newest first: nothing is thrown away.
 * `was`: the block's name as the page shows it, so that a second click doesn't start another.
 */
export function planNext(text: string, was: unknown, today: string): string {
  const block = blockAt(text);
  if (!block || block.name !== was) throw new NoteError('This was changed in the meantime. Open the page again.');
  let lines = text.split(/\r?\n/);
  const find = (is: RegExp) => partOf(lines.join('\n'), is);
  const [, ...its] = lines.splice(block.from, block.to - block.from);

  // In the note's own language, which needn't be the settings'.
  const part = find(CURRENT);
  const pt = /atual|agora|seguinte|pr[óo]ximo/i.test(lines[(part ?? find(NEXT)!).from - 1]);
  const level = part ? levelOf(lines[part.from - 1]) : 2;
  const old = part ? trimmed(lines.slice(part.from, part.to).filter((l) => !/^(since|desde):\s*$/i.test(l.trim()))) : [];
  const first = its.findIndex(levelOf);
  const said = trimmed(its.slice(0, first));
  const now = [`${pt ? 'Desde' : 'Since'}: ${today}`, '', `**${block.name}**`, '', ...(said.length ? [...said, ''] : []), ...trimmed(moved(its.slice(first), Math.max(3, level + 1))), ''];
  if (part) lines.splice(part.from, part.to - part.from, ...now);
  else lines.splice(find(NEXT)!.from - 1, 0, `## ${pt ? 'Atual' : 'Current'}`, ...now);

  if (old.length) {
    const at = nameAt(old);
    const title = at < 0 ? `${pt ? 'Até' : 'Until'} ${today}` : BOLD.exec(old[at].trim())![1];
    if (at >= 0) old.splice(at, old[at + 1]?.trim() === '' ? 2 : 1);
    const before = find(BEFORE);
    const under = before ? levelOf(lines[before.from - 1]) : 2;
    const kept = [`${'#'.repeat(Math.min(6, under + 1))} ${title}`, ...trimmed(old.some(levelOf) ? moved(old, under + 2) : old), ''];
    if (before) lines.splice(before.from, 0, ...kept);
    else lines = [...lines.slice(0, lines.findLastIndex((l) => l.trim()) + 1), '', `## ${pt ? 'Anteriores' : 'Before'}`, ...kept];
  }
  if (/\n$/.test(text) && lines.at(-1)) lines.push('');
  return lines.join(eolOf(text));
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

/**
 * The workout of the plan an entry of the log is, by its title: the workout's name, alone or before what the phone recorded
 * ("Legs · Strength training 45 min"). With two that fit, the longer name.
 */
export function workoutOf<T extends { name: string }>(plan: T[], title: string): T | undefined {
  const said = fold(title);
  return plan.filter((w) => said === fold(w.name) || said.startsWith(`${fold(w.name)} · `)).sort((a, b) => b.name.length - a.name.length)[0];
}

/** The plan with what of it is in the log this week. */
export function planWeek(plan: PlanWorkout[], entries: { date: string; routine: string; energy?: number }[], today: string): PlannedWorkout[] {
  const week = new Set(weekOf(today));
  return plan.map((w) => {
    const last = entries.filter((e) => week.has(e.date) && e.date <= today && fold(workoutOf(plan, e.routine)?.name ?? '') === fold(w.name)).sort((a, b) => b.date.localeCompare(a.date))[0];
    return { ...w, ...(last ? { done: { date: last.date, ...(last.energy ? { energy: last.energy } : {}) } } : {}) };
  });
}
