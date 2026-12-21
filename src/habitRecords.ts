// SPDX-License-Identifier: GPL-3.0-or-later
// Each habit's streak now and its best, for the Home's habits section (%% vault-sync:start habits %%): from the daily
// notes of the last RECORD_DAYS days, by the habit's own "done when" rule, its rest days and its weekly goal (weeks
// instead of days). A best reached again now gets a 🏆.

import type { Config } from './config.ts';
import { addDays } from './dates.ts';
import { bestStreak, bestWeekStreak, habitDays, habitStreak, habitWeeks, weekStreak } from './habitStats.ts';
import { type HabitDef, readThresholds } from './habits.ts';
import type { Texts } from './i18n.ts';
import { inlineText } from './agenda.ts';
import { dailyNotePath, habitsNotePath } from './vault/layout.ts';
import type { VaultIO } from './vault/io.ts';

/** How far back the best is looked for: three years of daily notes. */
export const RECORD_DAYS = 1096;

export interface HabitRecord {
  name: string;
  /** Days (or, with a weekly goal, weeks) in a row up to today; today still under way. */
  current: number;
  /** The longest run in the days read. */
  best: number;
  /** Whether they count weeks (a weekly goal). */
  weeks: boolean;
}

/** Each habit's record over the days (`dates[i]` is `notes[i]`'s day, oldest first, today last). */
export function habitRecords(habits: HabitDef[], dates: string[], notes: (string | null)[], thresholds: Map<string, number>): HabitRecord[] {
  return habits.map((h) => {
    const days = habitDays(h, notes, thresholds, dates);
    if (!h.perWeek) return { name: h.name, current: habitStreak(days), best: bestStreak(days), weeks: false };
    const weeks = habitWeeks(h.perWeek, dates, days);
    return { name: h.name, current: weekStreak(weeks), best: bestWeekStreak(weeks), weeks: true };
  });
}

/** The Home's habits section: a callout with a line a habit ("Read · 🔥 12 days · best 30 days 🏆"); none, nothing. */
export function recordLines(records: HabitRecord[], t: Texts): string[] {
  if (!records.length) return [];
  const count = (n: number, weeks: boolean) => (weeks ? t.weeksCount(n) : t.daysCount(n));
  return [`> [!success] ${t.streaksTitle}`, ...records.map((r) => {
    const parts = [`> - **${inlineText(r.name)}**`];
    if (r.current > 0) parts.push(`🔥 ${count(r.current, r.weeks)}`);
    parts.push(r.best > 0 ? `${t.bestRecord(count(r.best, r.weeks))}${r.current >= 2 && r.current === r.best ? ' 🏆' : ''}` : '—');
    return parts.join(' · ');
  })];
}

/** The habits' records from the vault: the daily notes of the last RECORD_DAYS days up to today. */
export async function readHabitRecords(config: Pick<Config, 'vaultPath' | 'vault' | 'habits'>, io: Pick<VaultIO, 'read'>, today: string): Promise<HabitRecord[]> {
  if (!config.habits.length) return [];
  const dates = Array.from({ length: RECORD_DAYS }, (_, i) => addDays(today, i - RECORD_DAYS + 1));
  const notes = await Promise.all(dates.map((d) => io.read(dailyNotePath(config, d))));
  const { values: thresholds } = readThresholds(config.habits, await io.read(habitsNotePath(config)), '');
  return habitRecords(config.habits, dates, notes, thresholds);
}
