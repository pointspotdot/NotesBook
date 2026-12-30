// SPDX-License-Identifier: GPL-3.0-or-later
// Habits: what each one is (the settings), where its value comes from, and the values the service writes.
//
// The STRUCTURE of each habit lives in the settings (`habits`); its TARGETS and LEVEL THRESHOLDS are properties of
// the habits note, so they can be tuned in Obsidian. Per habit and day:
//
// - A manual-only habit (e.g. ler): its property is the user's; the service never touches it.
// - A habit with an automatic source (phone, vault): the property named after it is the final value, written by
//   the service. "<property>_manual" is the user's: the service only reads it, and combines it with the automatic
//   sources. If the user types into the final property, the value moves to "<property>_manual" (never discarded).
// - Levels (optional, numeric habits): named thresholds; the level reached (1, 2… in the order listed; 0 for none)
//   is written to the habit's level property, if it has one (e.g. passos → nivel_atividade).

import { addDays } from './dates.ts';
import { TEXTS, type Texts } from './i18n.ts';
import { readProperty } from './vault/frontmatter.ts';

export const HABIT_TYPES = ['checkbox', 'number', 'text'] as const;
export type HabitType = (typeof HABIT_TYPES)[number];

export const SUMMARIES = ['total', 'duration', 'last', 'average', 'exists'] as const;
export type Summary = (typeof SUMMARIES)[number];

/**
 * The Health Connect data the phone app can read, and how a day of each can be summarised. Steps and exercise go in
 * the app's monthly log (as before); every other type in a monthly file of its own (phone.dataFile).
 */
export const PHONE_TYPES = {
  steps: { label: 'Steps', summaries: ['total', 'exists'], unit: '' },
  exercise: { label: 'Exercise', summaries: ['exists', 'total', 'duration'], unit: 'min' },
  sleep: { label: 'Sleep', summaries: ['duration', 'exists'], unit: 'h' },
  hydration: { label: 'Hydration', summaries: ['total', 'exists'], unit: 'L' },
  weight: { label: 'Weight', summaries: ['last', 'average', 'exists'], unit: 'kg' },
  restingHeartRate: { label: 'Resting heart rate', summaries: ['last', 'average', 'exists'], unit: 'bpm' },
  distance: { label: 'Distance', summaries: ['total', 'exists'], unit: 'km' },
  activeCalories: { label: 'Active calories', summaries: ['total', 'exists'], unit: 'kcal' },
  mindfulness: { label: 'Mindfulness', summaries: ['total', 'exists'], unit: 'min' },
  heartRateVariability: { label: 'Heart rate variability', summaries: ['last', 'average', 'exists'], unit: 'ms' },
  bodyFat: { label: 'Body fat', summaries: ['last', 'average', 'exists'], unit: '%' },
  floorsClimbed: { label: 'Floors climbed', summaries: ['total', 'exists'], unit: '' },
  // The period's days, for the cycle (cycle.ts): no summary, so no habit uses it.
  period: { label: 'Period', summaries: [], unit: '' },
} as const satisfies Record<string, { label: string; summaries: readonly Summary[]; unit: string }>;
export type PhoneType = keyof typeof PHONE_TYPES;
/** The types that go in the monthly log rather than a file of their own. */
export const LOG_TYPES: readonly PhoneType[] = ['steps', 'exercise'];

export type HabitSource =
  | { kind: 'manual' }
  /** From the phone app. Exercise can be filtered by the workout's name or the app that recorded it (e.g. Hevy). */
  | { kind: 'phone'; dataType: PhoneType; summary: Summary; filter?: { name?: string; app?: string } }
  /** Derived from other notes: a day with an entry in the training log. */
  | { kind: 'vault'; from: 'trainingLog' }
  /** A day whose note's `media` links a media note of this type (a book in it: read that day). */
  | { kind: 'media'; mediaType: MediaSourceType }
  /** A day whose note's making list has a project in it (making.ts). */
  | { kind: 'making' }
  /** A day whose note has this task ticked (habitTasks.ts). */
  | { kind: 'task'; title: string };

/** The media types a habit can follow, in the order of the language's media types (English names). */
export const MEDIA_SOURCE_TYPES = ['book', 'film', 'series', 'game', 'ttrpg', 'music', 'podcast', 'artist', 'other'] as const;
export type MediaSourceType = (typeof MEDIA_SOURCE_TYPES)[number];

export const COMBINE = ['highest', 'sum', 'any'] as const;
export type Combine = (typeof COMBINE)[number];

/** `unticked`: a habit to avoid, a checkbox you tick on a day you did it; the days it isn't ticked are the ones done. */
export const DONE_WHEN = ['ticked', 'unticked', 'filled', 'atLeast', 'atMost', 'equals'] as const;
export type DoneWhen = (typeof DONE_WHEN)[number];

/** A threshold or target: a property of the habits note, and the value used while it's missing there. */
export interface Threshold {
  property: string;
  default: number;
}

export interface HabitLevel {
  name: string;
  /** Reached at or above this. */
  min?: Threshold;
  /** Reached below this. */
  max?: Threshold;
}

export interface HabitDef {
  /** How the habit is named on screens ("Steps"). */
  name: string;
  /** The daily-note property with its (final) value. */
  property: string;
  type: HabitType;
  sources: HabitSource[];
  combine: Combine;
  done: { when: DoneWhen; target?: Threshold };
  levels?: HabitLevel[];
  /** Where the level reached is written (a number: 0 none, 1 the first level…). */
  levelProperty?: string;
  /**
   * A weekly goal: done on this many days of a week (Monday to Sunday) is the week done, and its streak counts weeks.
   * Left out: every day.
   */
  perWeek?: number;
  /** Days of the week that don't count (0 Sunday … 6 Saturday): not done, they don't break a streak. Left out: none. */
  restDays?: number[];
  /** Whether the health page and the month's health note show it. Left out: a number, or one from the phone or the training log. */
  health?: boolean;
  /** false: no heatmap, in the habits note or in the phone app. Left out: it has one. */
  heatmap?: boolean;
  /** A note with a part for each day it's done, shown on the day (habitNote.ts), and the day its first part is for. */
  parts?: { note: string; since: string };
}

const manual = { kind: 'manual' } as const;
const phone = (dataType: PhoneType, summary: Summary) => ({ kind: 'phone', dataType, summary }) as const;

/** A new user's habits (in English). All editable or removable on the settings page. */
export const DEFAULT_HABITS: HabitDef[] = [
  { name: 'Read', property: 'read', type: 'checkbox', sources: [manual], combine: 'any', done: { when: 'ticked' } },
  {
    name: 'Water', property: 'water', type: 'number', sources: [manual, phone('hydration', 'total')], combine: 'highest',
    done: { when: 'atLeast', target: { property: 'water_goal', default: 1.5 } },
  },
  {
    name: 'Steps', property: 'steps', type: 'number', sources: [phone('steps', 'total')], combine: 'highest',
    done: { when: 'atLeast', target: { property: 'steps_active', default: 6100 } },
    levels: [
      { name: 'active', min: { property: 'steps_active', default: 6100 } },
      { name: 'power', min: { property: 'steps_power', default: 8400 } },
    ],
    levelProperty: 'steps_level',
  },
  { name: 'Exercise', property: 'exercise', type: 'checkbox', sources: [phone('exercise', 'exists')], combine: 'any', done: { when: 'ticked' } },
];

// --- The settings ----------------------------------------------------------------------------------------

/** A property name the service can read and write: letters, digits, "_" and "-", starting with a letter or "_". */
const PROPERTY = /^[\p{L}_][\p{L}\p{N}_-]*$/u;

/**
 * Checks the settings' `habits` list and returns it with defaults filled in. Each problem goes to `err` with the
 * field it belongs to (e.g. "habits[2].sources[0].summary").
 */
export function validateHabits(raw: unknown, err: (field: string, message: string) => void): HabitDef[] {
  if (!Array.isArray(raw)) {
    err('habits', '"habits" must be a list.');
    return [];
  }
  const out: HabitDef[] = [];
  const properties = new Map<string, string>();
  const claim = (prop: string, field: string, label: string) => {
    const other = properties.get(prop);
    if (other) err(field, `"${prop}" is already used by ${other}.`);
    else properties.set(prop, label);
  };
  const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
  const prop = (v: unknown, field: string): string => {
    if (typeof v === 'string' && PROPERTY.test(v.trim().normalize('NFC'))) return v.trim().normalize('NFC');
    err(field, `Use a property name: letters, digits, _ or -, starting with a letter or _ (like sleep_goal).`);
    return '';
  };
  const threshold = (t: unknown, field: string): Threshold | undefined => {
    if (t === undefined) return undefined;
    if (!isObj(t)) {
      err(field, `"${field}" must be { "property": ..., "default": ... }.`);
      return undefined;
    }
    const d = typeof t.default === 'number' && Number.isFinite(t.default) && t.default > 0 ? t.default : (err(`${field}.default`, `"${field}.default" must be a number above 0.`), 1);
    return { property: prop(t.property, `${field}.property`), default: d };
  };
  raw.forEach((h: unknown, i: number) => {
    const f = `habits[${i}]`;
    if (!isObj(h)) return err(f, `"${f}" must be an object.`);
    const name = typeof h.name === 'string' && h.name.trim() ? h.name.trim() : (err(`${f}.name`, 'Give the habit a name.'), '');
    const property = prop(h.property, `${f}.property`);
    const type = HABIT_TYPES.includes(h.type) ? (h.type as HabitType) : (err(`${f}.type`, `"${f}.type" must be ${HABIT_TYPES.join(', ')}.`), 'text');
    const sources: HabitSource[] = [];
    if (!Array.isArray(h.sources) || !h.sources.length) err(`${f}.sources`, 'Give the habit at least one source.');
    (Array.isArray(h.sources) ? h.sources : []).forEach((s: any, j: number) => {
      const sf = `${f}.sources[${j}]`;
      if (!isObj(s)) return err(sf, `"${sf}" must be an object.`);
      if (s.kind === 'manual') sources.push({ kind: 'manual' });
      else if (s.kind === 'vault') {
        if (s.from !== 'trainingLog') err(`${sf}.from`, `"${sf}.from" must be "trainingLog".`);
        sources.push({ kind: 'vault', from: 'trainingLog' });
      } else if (s.kind === 'media') {
        if (!MEDIA_SOURCE_TYPES.includes(s.mediaType)) return err(`${sf}.mediaType`, `"${sf}.mediaType" must be one of ${MEDIA_SOURCE_TYPES.join(', ')}.`);
        sources.push({ kind: 'media', mediaType: s.mediaType });
      } else if (s.kind === 'making') sources.push({ kind: 'making' });
      else if (s.kind === 'task') {
        const title = typeof s.title === 'string' ? s.title.replace(/\s+/g, ' ').trim() : '';
        if (!title) return err(`${sf}.title`, 'Choose the task this habit follows.');
        sources.push({ kind: 'task', title });
      } else if (s.kind === 'phone') {
        const info = PHONE_TYPES[s.dataType as PhoneType];
        if (!info) return err(`${sf}.dataType`, `"${sf}.dataType" must be one of ${Object.keys(PHONE_TYPES).join(', ')}.`);
        if (!(info.summaries as readonly string[]).includes(s.summary)) return err(`${sf}.summary`, `${info.label} can be summarised as ${info.summaries.join(', ')}.`);
        const filter = isObj(s.filter) ? { ...(typeof s.filter.name === 'string' && s.filter.name.trim() ? { name: s.filter.name.trim() } : {}), ...(typeof s.filter.app === 'string' && s.filter.app.trim() ? { app: s.filter.app.trim() } : {}) } : undefined;
        if (filter && Object.keys(filter).length && s.dataType !== 'exercise') err(`${sf}.filter`, 'Only exercise can be filtered (by workout name or app).');
        sources.push({ kind: 'phone', dataType: s.dataType, summary: s.summary, ...(filter && Object.keys(filter).length ? { filter } : {}) });
      } else err(`${sf}.kind`, `"${sf}.kind" must be "manual", "phone", "vault", "media", "making" or "task".`);
    });
    const combineHow = h.combine === undefined ? 'highest' : COMBINE.includes(h.combine) ? (h.combine as Combine) : (err(`${f}.combine`, `"${f}.combine" must be ${COMBINE.join(', ')}.`), 'highest');
    const doneRaw = isObj(h.done) ? h.done : {};
    const when = doneRaw.when === undefined ? (type === 'checkbox' ? 'ticked' : 'filled') : DONE_WHEN.includes(doneRaw.when) ? (doneRaw.when as DoneWhen) : (err(`${f}.done.when`, `"${f}.done.when" must be ${DONE_WHEN.join(', ')}.`), 'filled');
    const target = threshold(doneRaw.target, `${f}.done.target`);
    if (['atLeast', 'atMost', 'equals'].includes(when) && !target) err(`${f}.done.target`, 'This needs a target.');
    if (type !== 'number' && ['atLeast', 'atMost', 'equals'].includes(when)) err(`${f}.done.when`, 'Only number habits can have a target.');
    if (when === 'unticked' && type !== 'checkbox') err(`${f}.done.when`, 'Only a checkbox can be a habit to avoid (done when not ticked).');
    if (when === 'ticked' && type !== 'checkbox') err(`${f}.done.when`, 'Only a checkbox can be ticked: a number or text habit is done when filled in (or against a target).');
    let levels: HabitLevel[] | undefined;
    if (h.levels !== undefined) {
      if (type !== 'number') err(`${f}.levels`, 'Only number habits can have levels.');
      levels = (Array.isArray(h.levels) ? h.levels : []).map((l: any, k: number) => {
        const lf = `${f}.levels[${k}]`;
        const lv: HabitLevel = { name: isObj(l) && typeof l.name === 'string' && l.name.trim() ? l.name.trim() : (err(`${lf}.name`, 'Give the level a name.'), '') };
        const min = threshold(isObj(l) ? l.min : undefined, `${lf}.min`);
        const max = threshold(isObj(l) ? l.max : undefined, `${lf}.max`);
        if (min) lv.min = min;
        if (max) lv.max = max;
        if (!min && !max) err(lf, 'A level needs a threshold: "min" (at or above) or "max" (below).');
        return lv;
      });
    }
    const levelProperty = h.levelProperty === undefined ? undefined : prop(h.levelProperty, `${f}.levelProperty`);
    if (property) claim(property, f, name || f);
    const def: HabitDef = { name, property, type, sources, combine: combineHow, done: { when, ...(target ? { target } : {}) } };
    if (levels) def.levels = levels;
    if (h.perWeek !== undefined && h.perWeek !== null) {
      if (Number.isInteger(h.perWeek) && h.perWeek >= 1 && h.perWeek <= 6) def.perWeek = h.perWeek;
      else err(`${f}.perWeek`, 'A weekly goal is a number of days, from 1 to 6 (7 is every day: leave it out).');
    }
    if (h.restDays !== undefined && h.restDays !== null) {
      const ok = Array.isArray(h.restDays) && h.restDays.length < 7 && h.restDays.every((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6);
      if (!ok) err(`${f}.restDays`, 'Rest days are days of the week, 0 (Sunday) to 6 (Saturday), and not all seven.');
      else if (h.restDays.length) def.restDays = [...new Set<number>(h.restDays)].sort();
    }
    if (typeof h.health === 'boolean') def.health = h.health;
    if (h.heatmap === false) def.heatmap = false;
    if (h.parts !== undefined && h.parts !== null) {
      const note = isObj(h.parts) && typeof h.parts.note === 'string' ? h.parts.note.trim().normalize('NFC').replace(/\\/g, '/') : '';
      const since = isObj(h.parts) ? h.parts.since : undefined;
      const inVault = /\.md$/i.test(note) && !/^([a-z]:|\/)/i.test(note) && !note.split('/').some((x) => x === '' || x.startsWith('.'));
      const isDay = typeof since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(since) && addDays(addDays(since, 1), -1) === since;
      if (!inVault) err(`${f}.parts.note`, 'Choose a .md note inside the vault, like "Notes/Thirty days.md".');
      if (!isDay) err(`${f}.parts.since`, 'Choose the day the first part is for.');
      if (inVault && isDay) def.parts = { note, since };
    }
    if (levelProperty) {
      def.levelProperty = levelProperty;
      claim(levelProperty, `${f}.levelProperty`, name || f);
    }
    if (property && isAutomatic(def) && acceptsManual(def)) claim(manualProperty(def), f, name || f);
    out.push(def);
  });
  return out;
}

// --- What a habit means for notes -------------------------------------------------------------------------

export const isAutomatic = (h: HabitDef) => h.sources.some((s) => s.kind !== 'manual');
export const acceptsManual = (h: HabitDef) => h.sources.some((s) => s.kind === 'manual');
export const manualProperty = (h: HabitDef) => `${h.property}_manual`;
/**
 * Whether a day without a value says nothing of the habit: the hours of sleep, which only a watch or a phone worn at
 * night knows. With other habits, nothing written most often means it wasn't done.
 */
export const mayBeUnknown = (h: HabitDef) => isAutomatic(h) && h.sources.every((s) => s.kind === 'manual' || (s.kind === 'phone' && s.dataType === 'sleep'));
/** The property that is the user's to fill in; undefined when the habit is only filled in by itself. */
export const usersProperty = (h: HabitDef) => (!isAutomatic(h) ? h.property : acceptsManual(h) ? manualProperty(h) : undefined);

/** The daily-note properties the habits use, with the value a new note starts with. */
export function dailyProperties(habits: HabitDef[]): [string, string][] {
  const out: [string, string][] = [];
  for (const h of habits) {
    out.push([h.property, h.type === 'checkbox' ? 'false' : '']);
    if (isAutomatic(h) && acceptsManual(h)) out.push([manualProperty(h), '']);
    if (h.levelProperty) out.push([h.levelProperty, '']);
  }
  return out;
}

/** The habits note's properties (targets and level thresholds), each once, with its default. */
export function habitsNoteProperties(habits: HabitDef[]): [string, string][] {
  const seen = new Map<string, string>();
  for (const h of habits) {
    for (const t of [h.done.target, ...(h.levels ?? []).flatMap((l) => [l.min, l.max])]) {
      if (t && !seen.has(t.property)) seen.set(t.property, formatNumber(t.default));
    }
  }
  return [...seen];
}

/** The phone data the habits use (what NotesBook.json asks the phone app for). */
export function phoneTypesInUse(habits: HabitDef[]): PhoneType[] {
  const used = new Set<PhoneType>();
  for (const h of habits) for (const s of h.sources) if (s.kind === 'phone') used.add(s.dataType);
  return (Object.keys(PHONE_TYPES) as PhoneType[]).filter((t) => used.has(t));
}

// --- Targets and thresholds, from the habits note -----------------------------------------------------------

/** Threshold property → value, read from the habits note; missing or invalid ones use their default, with a warning. */
export function readThresholds(habits: HabitDef[], habitsNote: string | null, noteName: string, t: Texts = TEXTS.pt): { values: Map<string, number>; warnings: string[] } {
  const values = new Map<string, number>();
  const warnings: string[] = [];
  const all = habitsNoteProperties(habits);
  if (habitsNote === null) {
    for (const [key, def] of all) values.set(key, Number(def));
    if (all.length) warnings.push(t.habitsNoteMissing(noteName, all.map(([k, v]) => `${k} ${v}`).join(', ')));
    return { values, warnings };
  }
  for (const [key, def] of all) {
    const raw = readProperty(habitsNote, key);
    const n = raw === undefined ? NaN : parseNumber(raw);
    if (raw !== undefined && Number.isFinite(n) && n > 0) values.set(key, n);
    else {
      values.set(key, Number(def));
      warnings.push(t.habitValueMissing(key, raw === undefined || raw === '' ? null : raw, noteName, Number(def)));
    }
  }
  // Levels reached at or above a threshold must go up, in the order listed (e.g. ativo below power).
  for (const h of habits) {
    const mins = (h.levels ?? []).map((l) => l.min).filter((t): t is Threshold => !!t);
    for (let i = 1; i < mins.length; i++) {
      const [a, b] = [mins[i - 1], mins[i]];
      if (values.get(a.property)! >= values.get(b.property)!) {
        warnings.push(t.habitThresholdOrder(a.property, values.get(a.property)!, b.property, values.get(b.property)!, noteName, `${formatNumber(a.default)}/${formatNumber(b.default)}`));
        for (const m of mins) values.set(m.property, m.default);
        break;
      }
    }
  }
  return { values, warnings };
}

// --- Values ------------------------------------------------------------------------------------------------

export type HabitValue = boolean | number | string;

/** "7.5", "7,5" → 7.5; anything else NaN. */
export function parseNumber(raw: string): number {
  const s = raw.trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/** Whole numbers as they are; others with at most 2 decimals. */
export function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/** A property's text as a value of this habit's type; undefined when empty or not one. */
export function parseValue(type: HabitType, raw: string | undefined): HabitValue | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  if (type === 'checkbox') return raw.trim() === 'true' ? true : raw.trim() === 'false' ? false : undefined;
  if (type === 'number') {
    const n = parseNumber(raw);
    return Number.isFinite(n) ? n : undefined;
  }
  return raw.trim();
}

export function formatValue(v: HabitValue): string {
  return typeof v === 'number' ? formatNumber(v) : String(v);
}

/** Combines the values a habit got from its sources; undefined when none had one. */
export function combine(type: HabitType, how: Combine, values: (HabitValue | undefined)[]): HabitValue | undefined {
  const got = values.filter((v): v is HabitValue => v !== undefined);
  if (!got.length) return undefined;
  if (type === 'checkbox') return got.some((v) => v === true);
  if (type === 'number') {
    const ns = got.map((v) => (typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v) : parseNumber(v))).filter(Number.isFinite);
    if (!ns.length) return undefined;
    return how === 'sum' ? ns.reduce((a, b) => a + b, 0) : how === 'highest' ? Math.max(...ns) : ns[0];
  }
  return String(got[0]);
}

/** The level reached: the last of the habit's levels whose condition holds (1-based); 0 for none. */
export function levelOf(h: HabitDef, value: number, thresholds: Map<string, number>): number {
  let reached = 0;
  (h.levels ?? []).forEach((l, i) => {
    const min = l.min ? thresholds.get(l.min.property) ?? l.min.default : undefined;
    const max = l.max ? thresholds.get(l.max.property) ?? l.max.default : undefined;
    if ((min === undefined || value >= min) && (max === undefined || value < max)) reached = i + 1;
  });
  return reached;
}

/** Whether a day's value counts as done. */
export function isDone(h: HabitDef, value: HabitValue | undefined, thresholds: Map<string, number>): boolean {
  // A habit to avoid: not ticked, an empty box included (the day's note is there: see habitDays).
  if (h.done.when === 'unticked') return value !== true;
  if (value === undefined) return false;
  const target = h.done.target ? thresholds.get(h.done.target.property) ?? h.done.target.default : undefined;
  const n = typeof value === 'number' ? value : typeof value === 'string' ? parseNumber(value) : value ? 1 : 0;
  switch (h.done.when) {
    case 'ticked': return value === true;
    // A number counts when it isn't 0: templates start number properties at 0.
    case 'filled': return value !== false && value !== '' && value !== 0;
    case 'atLeast': return target !== undefined && n >= target;
    case 'atMost': return target !== undefined && n <= target;
    case 'equals': return target !== undefined && n === target;
  }
}

// --- One day -------------------------------------------------------------------------------------------------

/** What the automatic sources say about one day: the value per source (undefined: no data). */
export type SourceReader = (s: Exclude<HabitSource, { kind: 'manual' }>) => HabitValue | undefined;

export interface DayResult {
  /** Properties to set in the daily note (only those that change are written). */
  values: Record<string, string>;
  /** Final values the service decided (to remember, so a value typed over them is recognised). */
  owned: Record<string, string>;
  warnings: string[];
}

/**
 * The values the service writes in one daily note. `written` is what it wrote there last time (property → value),
 * so a final value that differs from it was typed by the user: it moves to "<property>_manual" (if that's empty),
 * or, if that already has a different value, nothing is written for the habit and a warning says so.
 * `earlier`: after a conflict, all the values the service wrote; the sync may have put one back, and it isn't typed.
 */
export function habitDay(
  habits: HabitDef[],
  note: string,
  date: string,
  read: SourceReader,
  thresholds: Map<string, number>,
  written: Record<string, string> = {},
  t: Texts = TEXTS.pt,
  earlier: Record<string, string[]> = {},
): DayResult {
  const values: Record<string, string> = {};
  const owned: Record<string, string> = {};
  const warnings: string[] = [];
  for (const h of habits) {
    if (!isAutomatic(h)) continue; // the user's property: never touched
    const current = readProperty(note, h.property);
    const manualKey = manualProperty(h);
    let manualRaw = readProperty(note, manualKey);
    const last = written[h.property];
    const old = current !== undefined && earlier[h.property]?.includes(current.trim());
    if (last !== undefined && current !== undefined && current.trim() !== '' && current.trim() !== last && !old) {
      // Typed over the service's value: keep it, as the manual value.
      if (manualRaw === undefined || manualRaw.trim() === '' || manualRaw.trim() === current.trim()) {
        values[manualKey] = current.trim();
        manualRaw = current.trim();
        warnings.push(t.typedByHand(h.property, date));
      } else {
        warnings.push(t.typedByHandConflict(h.property, date));
        continue;
      }
    }
    const auto = h.sources.filter((s) => s.kind !== 'manual').map((s) => read(s as Exclude<HabitSource, { kind: 'manual' }>));
    const value = combine(h.type, h.combine, [...auto, parseValue(h.type, manualRaw)]);
    if (value === undefined) continue; // no data: stays empty, never zero
    values[h.property] = owned[h.property] = formatValue(value);
    if (h.levelProperty && h.levels?.length && typeof value === 'number') values[h.levelProperty] = String(levelOf(h, value, thresholds));
  }
  return { values, owned, warnings };
}
