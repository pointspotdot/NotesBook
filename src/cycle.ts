// SPDX-License-Identifier: GPL-3.0-or-later
// The menstrual cycle, when the vault's cycle settings ask for it (vault.cycle): the days of the period come from the
// daily notes' property (any value but empty, false, no or 0) and/or the phone app's Period files (Health Connect's
// periods), a day counting if either has it. From them:
//
// - the periods: runs of days, a gap of up to two days without one still the same period;
// - the cycle's length: the days between one period's start and the next, on average over the last six (only those of
//   15 to 60 days: a gap of months is missing data, not a cycle);
// - each day's place in it: the cycle's day (its period's start is day 1), the next period expected, and how many days
//   one usually lasts (the average of the last six that were over by then).
//
// The daily note's top, the health cards, the training log's new entries and the monthly review show them.

import type { Config } from './config.ts';
import { addDays } from './dates.ts';
import type { Texts } from './i18n.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty } from './vault/frontmatter.ts';
import { dailyNotePath, phoneDataPath } from './vault/layout.ts';

/** How far back the days are read: enough for six cycles. */
export const CYCLE_DAYS = 200;
/** A gap of this many days or fewer without the period is still the same period. */
const SAME_PERIOD_GAP = 2;
/** Cycles outside this range are missing data, not cycles. */
const MIN_CYCLE = 15;
const MAX_CYCLE = 60;
/** The cycles the average is taken over. */
const LAST_CYCLES = 6;

export const PERIOD_LABEL = 'Period';

export interface PeriodSpan {
  start: string;
  end: string;
}

export interface Cycle {
  /** The days of the period, oldest first. */
  days: Set<string>;
  periods: PeriodSpan[];
  /** The average cycle, in days; undefined with no whole cycle yet. */
  length?: number;
}

/** A day's place in the cycle. */
export interface CycleDay {
  /** The cycle's day (its period's start is day 1); undefined when the last start is too long ago to tell. */
  day?: number;
  /** The day of the period, on one of its days. */
  periodDay?: number;
  /** The next period's expected start, with the average cycle known. */
  next?: string;
  /** How many days a period usually lasts, once one is over. */
  lasts?: number;
}

const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;
export const daysBetween = (from: string, to: string) => Math.round(dayNumber(to) - dayNumber(from));

/** Whether a property's value marks a day of the period: anything but empty, false, no, não or 0. */
export function isPeriodValue(value: string | undefined): boolean {
  const v = (value ?? '').trim().toLowerCase().replace(/^["']|["']$/g, '');
  return v !== '' && !['false', 'no', 'não', 'nao', '0', 'null', '[]'].includes(v);
}

/** The days in a phone Period file: each day line but "no data". */
export function parsePeriodFile(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    const m = /^- (\d{4}-\d{2}-\d{2}) · (.*?)[ \t]*$/.exec(raw.replace(/\r$/, ''));
    if (m && m[2] !== 'no data') out.push(m[1]);
  }
  return out;
}

/** The cycle from the days of the period. */
export function cycleOf(periodDays: Iterable<string>): Cycle {
  const days = new Set([...periodDays].sort());
  const periods: PeriodSpan[] = [];
  for (const d of days) {
    const last = periods.at(-1);
    if (last && daysBetween(last.end, d) <= SAME_PERIOD_GAP + 1) last.end = d;
    else periods.push({ start: d, end: d });
  }
  const cycles = periods.slice(1).map((p, i) => daysBetween(periods[i].start, p.start)).filter((n) => n >= MIN_CYCLE && n <= MAX_CYCLE).slice(-LAST_CYCLES);
  return { days, periods, length: average(cycles) };
}

const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined);

/** How many days a period usually lasts, from the last ones over by `date`: one that may still be going on says nothing yet. */
export function usualLength(c: Cycle, date: string): number | undefined {
  const over = c.periods.filter((p) => daysBetween(p.end, date) > SAME_PERIOD_GAP + 1).slice(-LAST_CYCLES);
  const days = average(over.map((p) => daysBetween(p.start, p.end) + 1));
  return days && Math.round(days);
}

/** Where `date` is in the cycle. */
export function cycleDay(c: Cycle, date: string): CycleDay {
  const period = [...c.periods].reverse().find((p) => p.start <= date);
  if (!period) return {};
  const day = daysBetween(period.start, date) + 1;
  if (day > MAX_CYCLE) return {};
  const out: CycleDay = { day };
  if (date <= period.end || c.days.has(date)) out.periodDay = day;
  if (c.length) out.next = addDays(period.start, Math.round(c.length));
  const lasts = usualLength(c, date);
  if (lasts) out.lasts = lasts;
  return out;
}

/** The periods that fall (at least in part) in these dates. */
export function periodsIn(c: Cycle, from: string, to: string): PeriodSpan[] {
  return c.periods.filter((p) => p.end >= from && p.start <= to);
}

/** Whether the vault's settings read the cycle at all. */
export const cycleOn = (config: Pick<Config, 'vault'>) => !config.vault.cycle?.hidden && Boolean(config.vault.cycle?.property || config.vault.cycle?.phone);

/**
 * The cycle up to `today`, from the last CYCLE_DAYS days' notes and phone files; undefined when the settings don't read
 * it. `notes` are those days' notes when already read (oldest first, ending today).
 */
export async function readCycle(config: Pick<Config, 'vaultPath' | 'vault'>, io: Pick<RefreshContext['io'], 'read'>, today: string): Promise<Cycle | undefined> {
  if (!cycleOn(config)) return undefined;
  const { property, phone } = config.vault.cycle;
  const dates = Array.from({ length: CYCLE_DAYS }, (_, i) => addDays(today, i - CYCLE_DAYS + 1));
  const days: string[] = [];
  if (property) {
    const notes = await Promise.all(dates.map((d) => io.read(dailyNotePath(config as Config, d))));
    notes.forEach((n, i) => {
      if (n !== null && isPeriodValue(readProperty(n, property))) days.push(dates[i]);
    });
  }
  if (phone) {
    for (const month of new Set(dates.map((d) => d.slice(0, 7)))) {
      days.push(...parsePeriodFile((await io.read(phoneDataPath(config as Config, PERIOD_LABEL, month))) ?? '').filter((d) => d >= dates[0] && d <= today));
    }
  }
  return cycleOf(days);
}

/** A day's place in the cycle, as a line: the period's day, or the cycle's day and the next period (how late, or how long it should last). */
export function cycleLine(cd: CycleDay, date: string, t: Texts): string | undefined {
  // Past the usual days, how many they are says nothing.
  if (cd.periodDay) return t.cyclePeriod(cd.periodDay, cd.lasts && cd.periodDay <= cd.lasts ? cd.lasts : undefined);
  if (!cd.day) return undefined;
  const parts = [t.cycleDay(cd.day)];
  if (cd.next) {
    const late = daysBetween(cd.next, date);
    parts.push(late > 0 ? `${t.nextPeriod(t.dayMonth(cd.next))} (${t.periodLate(late)})` : t.nextPeriod(t.dayMonth(cd.next), cd.lasts));
  }
  return parts.join(' · ');
}

/** Periods as dates: "2–6 Dec", "28 Nov–3 Dec", "9 Dec" (one day). */
export function periodRanges(periods: PeriodSpan[], t: Texts): string {
  return periods
    .map((p) => (p.start === p.end ? t.dayMonth(p.start) : p.start.slice(0, 7) === p.end.slice(0, 7) ? `${Number(p.start.slice(8, 10))}–${t.dayMonth(p.end)}` : `${t.dayMonth(p.start)}–${t.dayMonth(p.end)}`))
    .join(', ');
}