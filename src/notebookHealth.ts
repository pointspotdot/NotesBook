// SPDX-License-Identifier: GPL-3.0-or-later
// The divider that keeps the health notes: the last days' steps and sleep, a month at a glance, the workouts with how
// each one went, the medication, the appointments, and what is written once a month. The numbers are the phone app's
// and the training log's (healthMonth.ts), shown as they are; what is written goes to the user's own notes.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import type { Config } from './config.ts';
import { CYCLE_DAYS, type Cycle, cycleDay, cycleLine, cycleOn, daysBetween, isPeriodValue, parsePeriodFile, PERIOD_LABEL, type PeriodSpan, readCycle, usualLength } from './cycle.ts';
import { addDays, localDate } from './dates.ts';
import { type HabitDef, isDone, parseValue, readThresholds } from './habits.ts';
import { followedTask, taskTickedIn } from './habitTasks.ts';
import { type PlannedWorkout, type PlanWorkout, currentBlock, nextBlock, planNext, planSet, planWeek, readPlan, weekOf, workoutOf } from './healthPlan.ts';
import { type HealthDay, healthDays, healthHabits, trainingEntries } from './healthMonth.ts';
import { texts } from './i18n.ts';
import { yaml } from './mediaDetails.ts';
import { appointmentCalendar, hoursSaid } from './appointments.ts';
import { yamlValue } from './events.ts';
import type { PropertyNames } from './vault/propertyNames.ts';
import { monthlyNotes } from './monthlyNotes.ts';
import { type NoteItem, byName, createIn, fold, folderLabel, isDate, mustBeDivider, newestFirst, said, windowLanguage } from './notebook.ts';
import { inside, itemsOf, under, templateNamed } from './notebookArea.ts';
import { NoteError } from './noteEditor.ts';
import { eolOf, inPart, oneLine, partOf, typed, withoutAsides, withProperties } from './noteParts.ts';
import { monthPeriod } from './periodReview.ts';
import { addStubs, monthSessions, previousMonth, recordIn, stubTitle } from './trainingMonth.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { VaultIO } from './vault/io.ts';
import { habitsNotePath, phoneDataPath } from './vault/layout.ts';
import { parsePhoneLog, type PhoneDay } from './vault/phoneLog.ts';
import { anyMonth, dailyNote, phoneFiles, phoneLogNote, trainingLogNote } from './vault/roles.ts';
import type { Make } from './notebookMakes.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

const NAMES = {
  medication: /^(medication|medicines|medica[çc][ãa]o|medicamentos)$/i,
  routines: /^(routines?|rotinas?)$/i,
  goals: /^(goals|objetivos|metas)$/i,
  appointments: /^(appointments|consultas)$/i,
};
const HEADS = {
  current: /^(current|now|atual|agora)$/i,
  changes: /^(changes|history|evolution|log|evolu[çc][ãa]o|hist[óo]rico|mudan[çc]as)$/i,
  measurements: /^(measurements|medidas|medi[çc][õo]es)$/i,
  felt: /^(how i felt|como me senti)$/i,
  questions: /^(questions( to ask)?|perguntas( a fazer)?)$/i,
  next: /^(next steps|pr[óo]ximos passos)$/i,
};
const nameOf = (rel: string) => path.posix.basename(rel).replace(/\.md$/i, '');
const label = (rel: string) => folderLabel(nameOf(rel).normalize('NFC')).name;
const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const read = (c: Pick<Config, 'vaultPath'>, rel: string) => fs.readFile(path.join(c.vaultPath, rel), 'utf8').catch(() => null);

// --- Parts of a note -----------------------------------------------------------------------------------------

const same = (a: string, b: unknown) => a.trim() === (typeof b === 'string' ? b.replace(/\r\n?/g, '\n').trim() : '');
const CHANGED = 'This was changed in the meantime. Open the page again.';

export interface Table { head: string[]; rows: string[][] }
/** The first table in some lines, without its empty rows; null for none, or when nothing is filled in. */
function tableIn(lines: string[]): Table | null {
  const at = lines.findIndex((l, i) => /^\s*\|/.test(l) && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1] ?? ''));
  if (at < 0) return null;
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((x) => x.trim().replace(/\\\|/g, '|').replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').replace(/\*\*/g, ''));
  const rows: string[][] = [];
  for (let i = at + 2; /^\s*\|/.test(lines[i] ?? ''); i++) if (cells(lines[i]).some(Boolean)) rows.push(cells(lines[i]));
  return rows.length ? { head: cells(lines[at]), rows } : null;
}
const wordsIn = (lines: string[]) => lines.map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '').trim()).filter(Boolean);

// --- The training log ----------------------------------------------------------------------------------------

export interface TrainingEntry {
  date: string;
  routine: string;
  /** 1 to 5, as written; none when it wasn't. */
  energy?: number;
  words: string;
}
const ENTRY = /^###[ \t]+(\d{4}-\d{2}-\d{2})(?:[ \t]*[·-][ \t]*(.*?))?[ \t]*$/;
const ENERGY = /^(\s*(?:energy|energia)\s*:\s*)(\d*)(?=\s*\/\s*5)/i;

/** The log's entries, each with the lines it takes. */
function entriesAt(text: string): (TrainingEntry & { from: number; to: number; energyAt: number })[] {
  const lines = text.split(/\r?\n/);
  const seen = withoutAsides(text).split(/\r?\n/);
  return seen.flatMap((l, i) => {
    const m = ENTRY.exec(l);
    if (!m) return [];
    const next = seen.findIndex((x, n) => n > i && /^#{1,6}\s/.test(x));
    const to = next < 0 ? lines.length : next;
    const energyAt = seen.findIndex((x, n) => n > i && n < to && ENERGY.test(x));
    const energy = energyAt < 0 ? 0 : Number(ENERGY.exec(lines[energyAt])![2]);
    return [{ date: m[1], routine: (m[2] ?? '').trim(), ...(energy >= 1 && energy <= 5 ? { energy } : {}), words: lines.slice(i + 1, to).filter((_, n) => i + 1 + n !== energyAt).join('\n').trim(), from: i, to, energyAt }];
  });
}
export const readEntries = (text: string): TrainingEntry[] => entriesAt(text).map(({ from: _, to: _t, energyAt: _e, ...e }) => e);

/**
 * The log with the energy or the words of a day's entry, the `n`th of that day. A day the phone recorded and the log
 * hasn't gets its entry first, called `title`.
 */
export function trainingSet(text: string, body: any, title: string | undefined, language: Config['language'], cycle?: number | ''): string {
  const n = Number(body?.n ?? 0);
  let e = entriesAt(text).filter((x) => x.date === body?.date)[n];
  if (!e && n === 0 && title && isDate(body?.date)) {
    text = addStubs(text, [{ date: body.date, title, cycleDay: cycle }], texts(language));
    e = entriesAt(text).filter((x) => x.date === body.date)[0];
  }
  if (!e) throw new NoteError(CHANGED);
  const lines = text.split(/\r?\n/);
  if (body.energy !== undefined) {
    const energy = Number(body.energy);
    if (!Number.isInteger(energy) || energy < 0 || energy > 5) throw new NoteError('Energy goes from 1 to 5.');
    if (e.energyAt >= 0) lines[e.energyAt] = lines[e.energyAt].replace(ENERGY, (_, before) => `${before}${energy || ''}`);
    else lines.splice(e.from + 1, 0, `${language === 'pt' ? 'Energia' : 'Energy'}: ${energy || ''}/5`);
  }
  if (body.words !== undefined) {
    if (!same(e.words, body.was)) throw new NoteError(CHANGED);
    const words = typed(body.words);
    const energy = e.energyAt >= 0 ? [lines[e.energyAt]] : [];
    lines.splice(e.from + 1, e.to - e.from - 1, ...energy, ...(words.join('') ? words : []), '');
  }
  return lines.join(eolOf(text));
}

// --- Medication, the month's note, appointments --------------------------------------------------------------

/** The medication note with a change, dated, before the older ones. */
export function medicationChanged(text: string, body: any, today: string): string {
  const name = oneLine(body?.name, 100).replaceAll('%%', '%');
  const more = oneLine(body?.more).replaceAll('%%', '%');
  if (!name) throw new NoteError('Write the name of the medication.');
  const date = isDate(body?.date) ? body.date : today;
  if (date > today) throw new NoteError('Choose a day up to today.');
  const at = partOf(text, HEADS.changes);
  const pt = at ? /evolu|hist[óo]r|mudan/i.test(at.lines[at.from - 1]) : /medica[çc][ãa]o/i.test(text);
  const verbs: Record<string, [string, string]> = { started: ['Started', 'Começou'], stopped: ['Stopped', 'Parou'], dose: ['Changed the dose of', 'Mudou a dose de'] };
  if (!Object.hasOwn(verbs, String(body?.what))) throw new NoteError(CHANGED);
  const entry = `### ${date} · ${verbs[body.what][pt ? 1 : 0]} ${name}${more ? `: ${more}` : ''}`;
  const eol = eolOf(text);
  if (!at) return `${text.trimEnd()}${eol}${eol}## ${pt ? 'Evolução' : 'Changes'}${eol}${entry}${eol}`;
  const seen = withoutAsides(text).split(/\r?\n/);
  let to = seen.findIndex((l, i) => i >= at.from && i < at.to && (ENTRY.exec(l)?.[1] ?? '9') <= date);
  const last = to < 0;
  if (last) {
    to = at.to;
    while (to > at.from && !at.lines[to - 1].trim()) to--;
  }
  at.lines.splice(to, 0, ...(last && to > at.from ? [''] : []), entry, ...(last && to < at.lines.length ? [] : ['']));
  return at.lines.join(eol);
}

export interface MonthNote {
  note: string;
  /** The lines to fill in under Measurements: "Weight: ". */
  fields: { name: string; value: string }[];
  /** What is under "How I felt"; null when the note has no such part. */
  felt: string | null;
}
const FIELD = /^(\s*(?:[-*+]\s+)?)([^:|#%]{1,60}?)\s*:(?:[ \t]+(.*)|[ \t]*)$/;
/** Where the words of a part start: after the hints the template left there, which stay as they are. */
const HINTS = /^(?:\s*%%[^]*?%%[ \t]*(?:\n|$))*/;
export function monthNoteIn(note: string, text: string): MonthNote {
  const felt = partOf(text, HEADS.felt);
  return {
    note,
    fields: inPart(text, HEADS.measurements).flatMap((l) => {
      const m = FIELD.exec(l);
      return m ? [{ name: m[2].trim(), value: (m[3] ?? '').trim() }] : [];
    }),
    felt: felt ? felt.lines.slice(felt.from, felt.to).join('\n').replace(HINTS, '').trim() : null,
  };
}

/** The month's note with one of its fields filled in, or with how the month felt. */
export function monthNoteSet(text: string, body: any): string {
  const eol = eolOf(text);
  if (body?.field !== undefined) {
    const p = partOf(text, HEADS.measurements);
    const at = p ? p.lines.findIndex((l, i) => i >= p.from && i < p.to && FIELD.exec(l)?.[2].trim() === body.field) : -1;
    if (at < 0 || !same((FIELD.exec(p!.lines[at])![3] ?? '').trim(), body.was)) throw new NoteError(CHANGED);
    p!.lines[at] = p!.lines[at].replace(FIELD, (_, before, name) => `${before}${name}: ${oneLine(body.value).replaceAll('%%', '%')}`);
    return p!.lines.join(eol);
  }
  const p = partOf(text, HEADS.felt);
  const now = p?.lines.slice(p.from, p.to).join('\n') ?? '';
  const hints = HINTS.exec(now)![0];
  if (!p || !same(now.slice(hints.length), body?.was)) throw new NoteError(CHANGED);
  const words = [...(hints.trim() ? hints.trimEnd().split('\n') : []), ...typed(body?.value)];
  p.lines.splice(p.from, p.to - p.from, ...(words.join('') ? words : []), '');
  return p.lines.join(eol);
}

export interface Appointment extends NoteItem { date: string; /** As its note says it: "10:30–11:30". */ time?: string; place?: string; cancelled?: true; specialty: string; questions: string[]; next: string[] }

const APPOINTMENT = /^(appointment|consulta)$/i;
const appointmentText = (pt: boolean, names: PropertyNames) => ['---', 'date: ', `${names.eventTime}: `, `${names.eventPlace}: `, 'specialty: ', '---', '# {{title}}', '', ...(pt ? ['## Perguntas a fazer', '', '## O que foi dito', '', '## Próximos passos'] : ['## Questions to ask', '', '## What was said', '', '## Next steps']), ''].join('\n');
/** The appointments' folder: the one there is, or the one to make. */
export const appointmentsIn = async (c: Config, divider: string) =>
  (await inside(c.vaultPath, divider)).folders.find((f) => NAMES.appointments.test(label(f))) ?? `${divider}/${c.language === 'pt' ? 'Consultas' : 'Appointments'}`;

/** The notes in a section's appointments. */
const appointedIn = (notes: string[]) => notes.filter((n) => n.split('/').slice(0, -1).some((f) => NAMES.appointments.test(folderLabel(f.normalize('NFC')).name)));
export const appointmentNotes = async (c: Pick<Config, 'vaultPath'>, divider: string) => appointedIn((await under(c.vaultPath, divider)).notes);

/** An appointment's name, without its day, and its day: the note's `date`, or the one in its name. */
export function appointmentName(note: string, text: string): { name: string; date: string } {
  const file = path.posix.basename(note, '.md');
  return {
    name: file.replace(/^\d{4}-\d{2}-\d{2}[\s._-]*/, '') || file,
    date: [(readProperty(text, 'date') ?? '').trim().slice(0, 10), file.slice(0, 10)].find(isDate) ?? '',
  };
}

/** The text an appointment starts from: the vault's template, or NotesBook's own. */
export async function appointmentTemplate(c: Config): Promise<string> {
  const file = await templateNamed(c, APPOINTMENT);
  return (file && (await read(c, file))) || appointmentText(c.language === 'pt', c.vault.propertyNames);
}

/** What addAppointment makes, for the phone app. */
export async function healthMakes(c: Config, divider: string): Promise<Make[]> {
  const template = await templateNamed(c, APPOINTMENT);
  return [{ kind: 'appointment', folder: await appointmentsIn(c, divider), ...(template ? { template } : { templateText: appointmentText(c.language === 'pt', c.vault.propertyNames) }), dated: true, set: { date: '{{date:YYYY-MM-DD}}' }, visit: visitAsks(c) }];
}

const notInCalendar = (c: Config) => (c.language === 'pt' ? 'não' : 'no');
/** The properties an appointment's hour and place go in and, when there's a calendar for them, how its note says to stay out. */
const visitAsks = (c: Config): NonNullable<Make['visit']> => {
  const [names, to] = [c.vault.propertyNames, appointmentCalendar(c)];
  return { time: names.eventTime, place: names.eventPlace, ...(to ? { calendar: { name: to.cal.name, key: names.eventCalendar, no: notInCalendar(c) } } : {}) };
};

/** Makes an appointment's note, its day first, from its template if there is one. Returns its path. */
export async function addAppointment(c: Config, body: any, now: Date): Promise<string> {
  const divider = await mustBeDivider(c, body?.divider);
  const title = safeName(oneLine(body?.title, 80)).replace(/^[\s.]+/, '');
  if (!title) throw new NoteError('Give the note a name.');
  if (!isDate(body?.date)) throw new NoteError('Choose a day.');
  const dir = await appointmentsIn(c, divider);
  const template = await appointmentTemplate(c);
  const names = c.vault.propertyNames;
  const [time, place, out] = [hoursSaid(body.time, body.minutes), oneLine(body.place), body.calendar === false && appointmentCalendar(c)];
  const formats = templateFormats(await fs.readFile(templatesJsonPath(c.vaultPath), 'utf8').catch(() => null));
  return createIn(c, dir, `${body.date} ${title}`, (name) => {
    const text = fillTemplate(template, { title: name, date: body.date, now, ...formats });
    const values = { date: body.date as string, ...(time ? { [names.eventTime]: yamlValue(time) } : {}), ...(place ? { [names.eventPlace]: yamlValue(place) } : {}), ...(out ? { [names.eventCalendar]: notInCalendar(c) } : {}), ...(oneLine(body.specialty) ? { specialty: yaml(oneLine(body.specialty)) } : {}) };
    return setOrAddProperties(text, values) ?? `---\n${Object.entries(values).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${text}`;
  });
}

// --- The page ------------------------------------------------------------------------------------------------

export interface Workout {
  date: string;
  title: string;
  minutes?: number;
  /** Which of the day's entries it is in the log; none while the log has no entry. */
  n?: number;
  energy?: number;
  words: string;
  /** What the phone recorded, when this is its entry; and the workout of the plan joined to it. */
  record?: string;
  plan?: string;
  /** What the phone recorded that day, when no entry says it: a workout of the plan written by itself can get it. */
  beside?: string;
}

export interface HealthMonth {
  month: string;
  days: HealthDay[];
  sessions: number;
  minutes: number;
  before: { month: string; sessions: number; minutes: number };
  workouts: Workout[];
  /** Whether the month has a training log to write in. */
  log: string | null;
  own: MonthNote | null;
}

export interface HealthPage {
  week: HealthDay[];
  /** The habits' own marks for the steps and the sleep. */
  marks: { steps: { name: string; at: number }[]; sleep: { name: string; at: number }[] };
  /** The properties of the habits about health. */
  habits: string[];
  cycle?: string;
  /** The cycle in full, when the settings read it. */
  course?: Course;
  /** The health habits that are ticked or not: the last seven days (none: nothing to say of that day), and this month's count. */
  ticks: { name: string; property: string; /** A task followed here, without a habit. */ task?: true; days: (boolean | null)[]; month: number }[];
  month: HealthMonth;
  medication: { note: string; now: Table | null; changes: { date: string; text: string }[] } | null;
  /** `plan`: its workouts, with those done this week (healthPlan.ts). */
  routine: { note: string; words: string[]; plan: PlannedWorkout[]; /** The block being done, and the one to come. */ block?: string; next?: string } | null;
  goals: { note: string; table: Table | null } | null;
  appointments: { coming: Appointment[]; past: Appointment[]; /** The name of the calendar they go to. */ calendar?: string };
  /** The divider's own notes and what doesn't fit anywhere else. */
  notes: NoteItem[];
  others: NoteItem[];
  /** The months' notes and logs, and the files the phone writes. */
  months: NoteItem[];
  phone: NoteItem[];
}

const pieces = (sessions: { name: string; minutes?: number }[]) => sessions.map((s) => stubTitle([{ date: '', ...s }]));
const io = () => new VaultIO(false, () => {});

async function phoneMonth(c: Config, month: string): Promise<Map<string, PhoneDay>> {
  return parsePhoneLog((await read(c, phoneLogNote(c.vault, month))) ?? '');
}

export async function readHealthMonth(c: Config, asked: unknown, now: Date): Promise<HealthMonth> {
  const today = localDate(now);
  const month = isMonth(asked) && asked <= today.slice(0, 7) ? asked : today.slice(0, 7);
  const log = trainingLogNote(c.vault, month);
  const before = previousMonth(month);
  const files = io();
  const cycle = await readCycle(c, files, month === today.slice(0, 7) ? today : monthPeriod(month).dates.at(-1)!);
  const [days, text, phone, oldText, oldPhone] = await Promise.all([
    healthDays(c, files, monthPeriod(month).dates.filter((d) => d <= today), undefined, cycle),
    read(c, log), phoneMonth(c, month), read(c, trainingLogNote(c.vault, before)), phoneMonth(c, before),
  ]);
  const sessions = monthSessions(month, today, phone, trainingEntries(text ?? ''));
  const old = monthSessions(before, today, oldPhone, trainingEntries(oldText ?? ''));
  const total = (s: typeof sessions) => s.reduce((a, x) => a + (x.minutes ?? 0), 0);
  const entries = readEntries(text ?? '');
  const workouts = monthPeriod(month).dates.filter((d) => d <= today).reverse().flatMap((date): Workout[] => {
    const own = entries.filter((e) => e.date === date);
    const ofDay = sessions.filter((s) => s.date === date);
    const minutes = total(ofDay);
    const record = phone.get(date)?.sessions?.length ? stubTitle(ofDay) : undefined;
    if (!own.length) return ofDay.length ? [{ date, title: stubTitle(ofDay), ...(minutes ? { minutes } : {}), words: '', ...(record ? { record } : {}) }] : [];
    const splits = own.map((e) => (record ? recordIn(e.routine, pieces(ofDay)) : null));
    return own.map((e, n) => {
      const split = splits[n];
      // An entry made from the phone's sessions says all of them, also those recorded after it was made.
      const title = split && own.length === 1 ? [split.plan, record].filter(Boolean).join(' · ') : e.routine;
      return {
        date, title, ...(minutes && own.length === 1 ? { minutes } : {}), n, ...(e.energy ? { energy: e.energy } : {}), words: e.words,
        ...(split ? { record } : record && !splits.some(Boolean) ? { beside: record } : {}), ...(split?.plan ? { plan: split.plan } : {}),
      };
    });
  });
  let own: MonthNote | null = null;
  for (const m of monthlyNotes(c, month)) {
    const its = await read(c, m.note);
    if (its === null) continue;
    const found = monthNoteIn(m.note, its);
    if (found.fields.length || found.felt !== null) own ??= found;
  }
  return { month, days, sessions: sessions.length, minutes: total(sessions), before: { month: before, sessions: old.length, minutes: total(old) }, workouts, log: text === null ? null : log, own };
}

/** Where a habit's levels start (or, for the low ones, end); without levels, what makes it done. */
function marksOf(h: HabitDef | undefined, thresholds: Map<string, number>) {
  const at = (l: { min?: { property: string }; max?: { property: string } }) => thresholds.get((l.min ?? l.max)?.property ?? '');
  const levels = (h?.levels ?? []).map((l) => ({ name: l.name, at: at(l) }));
  const all = levels.length ? levels : h?.done.target ? [{ name: h.name, at: thresholds.get(h.done.target.property) }] : [];
  return all.filter((m): m is { name: string; at: number } => m.at !== undefined);
}

/** Some days' sleep and the energy of their workouts, on average; none with fewer than three to go by. */
export interface HowItWent { sleep?: number; energy?: number }
export interface Course {
  /** The daily note's property the page writes in; none: the settings name none. */
  property?: string;
  day?: number;
  periodDay?: number;
  next?: string;
  /** The average cycle, in days. */
  length?: number;
  /** How many days a period usually lasts. */
  lasts?: number;
  /** The days of this one's period, up to the last there is. */
  bleeding: number;
  /** The last ones, the newest first. */
  periods: PeriodSpan[];
  during?: HowItWent;
  others?: HowItWent;
  /** The phone is asked for the period, and there is none anywhere: the app that has it may not share it. */
  phoneHasNone?: true;
}

const LEAST = 3;
/** Where the cycle is on a day. */
export function courseAt(cycle: Cycle, today: string): Course {
  const at = cycleDay(cycle, today);
  const last = cycle.periods.at(-1);
  const lasts = usualLength(cycle, today);
  return { ...at, ...(lasts ? { lasts } : {}), ...(cycle.length ? { length: Math.round(cycle.length) } : {}), bleeding: at.day && last ? daysBetween(last.start, last.end) + 1 : 0, periods: cycle.periods.slice(-3).reverse() };
}
async function courseOf(c: Config, files: VaultIO, cycle: Cycle, today: string): Promise<Course> {
  const property = c.vault.cycle.property?.trim();
  const out: Course = { ...(property ? { property } : {}), ...courseAt(cycle, today) };
  if (!cycle.periods.length) return { ...out, ...(c.vault.cycle.phone ? { phoneHasNone: true as const } : {}) };
  // From the first period on: before it, a day without one may only be a day nobody wrote down.
  const dates = Array.from({ length: CYCLE_DAYS }, (_, i) => addDays(today, i - CYCLE_DAYS + 1)).filter((d) => d >= cycle.periods[0].start);
  const days = await healthDays(c, files, dates, dates.map(() => null), cycle);
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))];
  const entries = (await Promise.all(months.map(async (m) => readEntries((await read(c, trainingLogNote(c.vault, m))) ?? '')))).flat();
  return { ...out, ...compared(cycle, days, entries, today) };
}

/** The days of the period and the others, from the first period there is: how each went. */
export function compared(cycle: Cycle, days: { date: string; sleep?: number }[], entries: { date: string; energy?: number }[], today: string): { during: HowItWent; others: HowItWent } {
  const mean = (xs: number[]) => (xs.length < LEAST ? undefined : Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10);
  const went = (within: boolean): HowItWent => {
    const its = <T extends { date: string }>(all: T[]) => all.filter((d) => d.date >= cycle.periods[0].start && d.date <= today && cycle.days.has(d.date) === within);
    const sleep = mean(its(days).flatMap((d) => d.sleep ?? []));
    const energy = mean(its(entries).flatMap((e) => e.energy ?? []));
    return { ...(sleep === undefined ? {} : { sleep }), ...(energy === undefined ? {} : { energy }) };
  };
  return { during: went(true), others: went(false) };
}

/** The days to write a period in, or to take it from. */
export function periodDays(body: any, today: string): string[] {
  const { from, to } = body ?? {};
  if (!isDate(from) || !isDate(to) || to > today) throw new NoteError('Choose days up to today.');
  const n = daysBetween(from, to) + 1;
  if (n < 1) throw new NoteError('The last day comes before the first.');
  if (n > 15) throw new NoteError('Write one period at a time: up to 15 days.');
  return Array.from({ length: n }, (_, i) => addDays(from, i));
}

/**
 * The days to write a period in, and those to take it from. With `was`, a period there is gets other first and last days:
 * the days it no longer has are taken out, and a day missing in the middle of it stays so.
 */
export function periodChange(body: any, today: string): { on: string[]; off: string[] } {
  const days = periodDays(body, today);
  if (!body.was) return body.off === true ? { on: [], off: days } : { on: days, off: [] };
  const { from, to } = body.was;
  const n = isDate(from) && isDate(to) ? daysBetween(from, to) + 1 : 0;
  if (n < 1 || n > CYCLE_DAYS) throw new NoteError('Choose days up to today.');
  const had = Array.from({ length: n }, (_, i) => addDays(from, i));
  return { on: days.filter((d) => !had.includes(d) || d === body.from || d === body.to), off: had.filter((d) => !days.includes(d)) };
}

/** Of these days, those the phone's own files have as the period: taking them out of the notes would change nothing. */
export async function fromPhone(c: Config, days: string[]): Promise<string[]> {
  if (!c.vault.cycle.phone) return [];
  const files = io();
  const months = [...new Set(days.map((d) => d.slice(0, 7)))];
  const its = new Set((await Promise.all(months.map(async (m) => parsePeriodFile((await files.read(phoneDataPath(c, PERIOD_LABEL, m))) ?? '')))).flat());
  return days.filter((d) => its.has(d));
}

/** A day's note with the period, or without it. What it already says of it (`heavy`) stays. */
export function periodSet(text: string, property: string, on: boolean): string {
  const said = readProperty(text, property);
  if (on ? isPeriodValue(said) : said === undefined) return text;
  return withProperties(text, { [property]: String(on) });
}

/** The ticked health habits. A tick in the day's tasks counts before the habit has it (habitTasks.ts). */
async function ticksOf(c: Config, files: VaultIO, today: string, thresholds: Map<string, number>): Promise<HealthPage['ticks']> {
  const habits = healthHabits(c.habits).filter((h) => h.type === 'checkbox');
  const followed = c.healthTasks ?? [];
  if (!habits.length && !followed.length) return [];
  const from = [addDays(today, -6), `${today.slice(0, 7)}-01`].sort()[0];
  const dates = Array.from({ length: daysBetween(from, today) + 1 }, (_, i) => addDays(from, i));
  const notes = await Promise.all(dates.map((d) => read(c, dailyNote(c.vault, d))));
  const row = (done: (note: string) => boolean) => {
    const said = notes.map((n) => (n === null ? null : done(n)));
    return { days: said.slice(-7), month: said.filter((x, i) => x && dates[i].startsWith(today.slice(0, 7))).length };
  };
  return [...habits.map((h) => ({ name: h.name, property: h.property, ...row((n) => {
    const value = parseValue(h.type, readProperty(n, h.property));
    return isDone(h, value === true ? value : (followedTask(h, n) ?? value), thresholds);
  }) })), ...followed.map((title) => ({ name: title, property: '', task: true as const, ...row((n) => taskTickedIn(n, title) === true) }))];
}

/** The plan's note changed; made beside the training log when there is none yet. */
export async function planChange(c: Config, body: any): Promise<{ note: string; change: (text: string) => string }> {
  const divider = await mustBeDivider(c, body?.divider);
  const there = (await under(c.vaultPath, divider)).notes.find((n) => NAMES.routines.test(label(n)));
  const change = (text: string) => planSet(text, body, c.language);
  if (there) return { note: there, change };
  const pt = c.language === 'pt';
  const log = trainingLogNote(c.vault, 'YYYY-MM').split('/').slice(0, -1);
  const dir = log.length && `${log.join('/')}/`.startsWith(`${divider}/`) ? log.join('/') : divider;
  const name = pt ? 'Rotinas' : 'Routines';
  // Checked before the note is made: a refusal leaves nothing behind.
  const text = `# ${name}\n\n## ${pt ? 'Atual' : 'Current'}\n`;
  change(text);
  return { note: await createIn(c, dir, name, () => text), change };
}

function blocksIn(text: string): { block?: string; next?: string } {
  const [block, next] = [currentBlock(text), nextBlock(text)];
  return { ...(block ? { block } : {}), ...(next ? { next } : {}) };
}

/** The plan's next block, started: it goes under Current, and what was there under Before. */
export async function planStart(c: Config, body: any, now: Date): Promise<{ note: string; change: (text: string) => string }> {
  const divider = await mustBeDivider(c, body?.divider);
  const note = (await under(c.vaultPath, divider)).notes.find((n) => NAMES.routines.test(label(n)));
  if (!note) throw new NoteError(CHANGED);
  return { note, change: (text) => planNext(text, body.next, localDate(now)) };
}

/** A workout of the plan, done: its entry in the training log, with its exercises to correct there. */
export async function planDone(c: Config, body: any, now: Date): Promise<{ note: string; change: (text: string) => string }> {
  const today = localDate(now);
  if (!isDate(body?.date) || body.date > today) throw new NoteError('Choose a day up to today.');
  const divider = await mustBeDivider(c, body?.divider);
  const note = (await under(c.vaultPath, divider)).notes.find((n) => NAMES.routines.test(label(n)));
  const workout = note && readPlan((await read(c, note)) ?? '').find((w) => w.name === body.name);
  if (!workout) throw new NoteError(CHANGED);
  const log = trainingLogNote(c.vault, body.date.slice(0, 7));
  if ((await read(c, log)) === null) throw new NoteError("This month's training log isn't there yet: it is made at the next refresh.");
  const cycle = await readCycle(c, io(), today);
  return { note: log, change: (text) => planLogged(text, body.date, workout, cycle && (cycleDay(cycle, body.date).day ?? ''), c.language) };
}

/** The log with a workout of the plan in it; once a day. */
export function planLogged(text: string, date: string, workout: { name: string; exercises: string[] }, day: number | '' | undefined, language: Config['language']): string {
  if (readEntries(text).some((e) => e.date === date && workoutOf([workout], e.routine))) throw new NoteError('This workout is already in the log for this day.');
  const next = addStubs(text, [{ date, title: workout.name, cycleDay: day }], texts(language));
  const n = readEntries(next).filter((e) => e.date === date).findIndex((e) => e.routine === workout.name);
  return workout.exercises.length ? trainingSet(next, { date, n, words: workout.exercises.map((e) => `- ${e}`).join('\n'), was: '' }, undefined, language) : next;
}

/**
 * A workout of the plan joined to what the phone recorded that day, in one entry: "Legs · Strength training 45 min", with
 * its exercises before what was written. Without a name, the two are apart again.
 */
export async function planJoin(c: Config, body: any, now: Date): Promise<{ note: string; change: (text: string) => string }> {
  const today = localDate(now);
  if (!isDate(body?.date) || body.date > today) throw new NoteError('Choose a day up to today.');
  const divider = await mustBeDivider(c, body?.divider);
  const note = (await under(c.vaultPath, divider)).notes.find((n) => NAMES.routines.test(label(n)));
  const plan = note ? readPlan((await read(c, note)) ?? '') : [];
  const month = body.date.slice(0, 7);
  const log = trainingLogNote(c.vault, month);
  if ((await read(c, log)) === null) throw new NoteError("This month's training log isn't there yet: it is made at the next refresh.");
  const sessions = pieces((await phoneMonth(c, month)).get(body.date)?.sessions ?? []);
  const cycle = await readCycle(c, io(), today);
  return { note: log, change: (text) => planJoined(text, body, plan, sessions, cycle && (cycleDay(cycle, body.date).day ?? ''), c.language) };
}

/** The log with the `n`th entry of a day joined to the plan's workout `name`, or to none. `was`: its words, as the page showed them. */
export function planJoined(text: string, body: any, plan: Pick<PlanWorkout, 'name' | 'exercises'>[], sessions: string[], day: number | '' | undefined, language: Config['language']): string {
  const n = Number(body?.n ?? 0);
  const workout = body?.name ? plan.find((w) => w.name === body.name) : undefined;
  if (!sessions.length || (body?.name && !workout)) throw new NoteError(CHANGED);
  const record = sessions.join(' · ');
  const ofDay = () => entriesAt(text).filter((x) => x.date === body.date);
  if (!ofDay().length && n === 0) text = addStubs(text, [{ date: body.date, title: record, cycleDay: day }], texts(language));
  const all = ofDay();
  const e = all[n];
  if (!e || !same(e.words, body.was)) throw new NoteError(CHANGED);
  const is = (title: string, w?: { name: string }) => Boolean(w) && fold(title).trim() === fold(w!.name).trim();
  const split = recordIn(e.routine, sessions);
  // The record's own entry, or the plan's workout written by itself, which gets the record. No other is touched.
  if (!split && !is(e.routine, workout)) throw new NoteError(CHANGED);
  const list = (w?: Pick<PlanWorkout, 'exercises'>) => (w?.exercises.length ? typed(w.exercises.map((x) => `- ${x}`).join('\n')).join('\n') : '');
  const named = language === 'pt' ? 'Energia' : 'Energy';
  let words = e.words;
  let energy = e.energy;
  let other: (typeof all)[number] | undefined;
  if (split && !is(split.plan, workout)) {
    // The exercises of the workout it was joined to go with it, unless they were corrected.
    const its = list(plan.find((w) => is(split.plan, w)));
    if (its && `${words}\n`.startsWith(`${its}\n`)) words = words.slice(its.length).trim();
    // The same workout said to be done, in an entry of its own: the two become one.
    other = all.find((x) => x !== e && is(x.routine, workout));
    const more = other?.energy && energy && other.energy !== energy ? `${named}: ${other.energy}/5` : '';
    words = [other ? other.words : list(workout), more, words].filter(Boolean).join('\n');
    energy ??= other?.energy;
  }
  const lines = text.split(/\r?\n/);
  const said = e.energyAt >= 0 ? [lines[e.energyAt].replace(ENERGY, (_, before) => `${before}${energy ?? ''}`)] : energy ? [`${named}: ${energy}/5`] : [];
  const entry = [`### ${e.date} · ${workout ? `${workout.name} · ` : ''}${record}`, ...said, ...(words ? words.split('\n') : []), ''];
  const cuts = [{ at: e, to: entry }, ...(other ? [{ at: other, to: [] as string[] }] : [])].sort((a, b) => b.at.from - a.at.from);
  for (const { at, to } of cuts) lines.splice(at.from, at.to - at.from, ...to);
  return lines.join(eolOf(text));
}

export async function readHealth(c: Config, folder: string, month: unknown, now: Date): Promise<HealthPage> {
  const divider = await mustBeDivider(c, folder);
  const today = localDate(now);
  const files = io();
  const [cycle, all, own, { values: thresholds }, language] = await Promise.all([
    readCycle(c, files, today), under(c.vaultPath, divider), inside(c.vaultPath, divider),
    files.read(habitsNotePath(c)).then((n) => readThresholds(c.habits, n, '')), windowLanguage(c.stateDir),
  ]);
  const t = texts(language);
  const phoneHabit = (type: string) => c.habits.find((h) => h.sources.some((s) => s.kind === 'phone' && s.dataType === type));
  const nfc = (s: string) => s.normalize('NFC');
  const roles = { medication: c.vault.medicationNote ? nfc(c.vault.medicationNote) : '' };
  const find = (what: 'medication' | 'routines' | 'goals') => all.notes.find((n) => what === 'medication' && nfc(n) === roles.medication) ?? all.notes.find((n) => NAMES[what].test(label(n)));
  const [medication, routines, goals] = [find('medication'), find('routines'), find('goals')];
  const appointed = appointedIn(all.notes);
  const named = c.vault.propertyNames;

  const appointments = await Promise.all((await itemsOf(c.vaultPath, appointed)).map(async (n): Promise<Appointment> => {
    const text = (await read(c, n.note)) ?? '';
    const [time, place] = [said(text, named.eventTime), said(text, named.eventPlace)];
    return { ...n, ...appointmentName(n.note, text), ...(time ? { time } : {}), ...(place ? { place } : {}), ...(readProperty(text, named.eventStatus) === named.cancelled ? { cancelled: true as const } : {}), specialty: said(text, 'specialty'), questions: wordsIn(inPart(text, HEADS.questions)).slice(0, 5), next: wordsIn(inPart(text, HEADS.next)).slice(0, 5) };
  }));

  // The files of a month, by their names in the settings.
  const fromPhone = phoneFiles(c.vault);
  const monthly = [trainingLogNote(c.vault, 'YYYY-MM'), ...monthlyNotes(c, 'YYYY-MM').map((m) => m.note)].filter((p) => p.includes('YYYY-MM')).map(anyMonth);
  const is = (all: RegExp[], n: string) => all.some((r) => r.test(nfc(n)));
  const rest = all.notes.filter((n) => ![medication, routines, goals].includes(n) && !appointed.includes(n));
  const written = rest.filter((n) => is(fromPhone, n));
  const monthFiles = rest.filter((n) => !written.includes(n) && is(monthly, n));
  const others = rest.filter((n) => !written.includes(n) && !monthFiles.includes(n));
  const items = async (notes: string[]) => (await itemsOf(c.vaultPath, notes)).sort((a, b) => b.name.localeCompare(a.name));
  const isHub = (n: NoteItem) => fold(label(n.note)) === fold(label(divider));

  const medText = medication ? ((await read(c, medication)) ?? '') : '';
  const routineText = routines ? ((await read(c, routines)) ?? '') : '';
  const goalText = goals ? ((await read(c, goals)) ?? '') : '';
  return {
    week: await healthDays(c, files, Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)), undefined, cycle),
    marks: { steps: marksOf(phoneHabit('steps'), thresholds), sleep: marksOf(phoneHabit('sleep'), thresholds) },
    habits: healthHabits(c.habits).map((h) => h.property),
    ticks: await ticksOf(c, files, today, thresholds),
    ...(cycle && cycleOn(c) ? { course: await courseOf(c, files, cycle, today) } : {}),
    ...(cycle?.periods.length ? { cycle: cycleLine(cycleDay(cycle, today), today, t) } : {}),
    month: await readHealthMonth(c, month, now),
    medication: medication ? { note: medication, now: tableIn(inPart(medText, HEADS.current)), changes: trainingEntries(medText).filter((e) => e.routine).map((e) => ({ date: e.date, text: e.routine })).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5) } : null,
    routine: routines ? { note: routines, words: wordsIn(inPart(routineText, HEADS.current)).filter((l) => !/:$/.test(l)).slice(0, 8), plan: planWeek(readPlan(routineText), await weekEntries(c, today), today), ...blocksIn(routineText) } : null,
    goals: goals ? { note: goals, table: tableIn(withoutAsides(goalText).split(/\r?\n/)) } : null,
    appointments: {
      coming: appointments.filter((a) => a.date >= today).sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '')),
      past: appointments.filter((a) => a.date < today).sort((a, b) => b.date.localeCompare(a.date)),
      ...(appointmentCalendar(c) ? { calendar: appointmentCalendar(c)!.cal.name } : {}),
    },
    notes: (await itemsOf(c.vaultPath, own.notes.filter((n) => others.includes(n)))).sort((a, b) => Number(isHub(b)) - Number(isHub(a)) || byName(a.name, b.name)),
    others: (await itemsOf(c.vaultPath, others.filter((n) => !own.notes.includes(n)))).sort(newestFirst),
    months: await items(monthFiles), phone: await items(written),
  };
}

/** This week's workouts in the log, which may be of two months. */
async function weekEntries(c: Config, today: string): Promise<TrainingEntry[]> {
  const months = [...new Set(weekOf(today).map((d) => d.slice(0, 7)))];
  return (await Promise.all(months.map(async (m) => readEntries((await read(c, trainingLogNote(c.vault, m))) ?? '')))).flat();
}

/** What to write in the training log for a day: its note, and how its text changes. */
export async function trainingChange(c: Config, body: any, now: Date): Promise<{ note: string; change: (text: string) => string }> {
  const today = localDate(now);
  if (!isDate(body?.date) || body.date > today) throw new NoteError('Choose a day up to today.');
  const month = body.date.slice(0, 7);
  const sessions = monthSessions(month, today, await phoneMonth(c, month), []).filter((s) => s.date === body.date);
  const cycle = await readCycle(c, io(), today);
  return { note: trainingLogNote(c.vault, month), change: (text) => trainingSet(text, body, sessions.length ? stubTitle(sessions) : undefined, c.language, cycle && (cycleDay(cycle, body.date).day ?? '')) };
}
