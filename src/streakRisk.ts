// SPDX-License-Identifier: GPL-3.0-or-later
// A habit's streak at risk (attention kind "streak"): late in the day, a habit done for some days in a row and not yet
// today. From notifications.streakFrom (19:00) until midnight, for streaks of notifications.streakDays (3) or more.
//
// The streak is the weekly review's (habitStats.ts habitStreak): the days done in a row before today, by the habit's
// own "done when" rule, from the daily notes. A habit whose every source is the phone waits for the phone's sync of
// today: until then its value for today is just not there yet. Sleep is never at risk: by the evening, the night it
// counts is over.

import type { Config } from './config.ts';
import { addDays, localDate } from './dates.ts';
import { type HabitDef, mayBeUnknown, readThresholds } from './habits.ts';
import { habitDays, weekStart } from './habitStats.ts';
import { minutesOf } from './morning.ts';
import { dailyNotePath, habitsNotePath } from './vault/layout.ts';
import { dailyNote } from './vault/roles.ts';

export const STREAK_FROM = '19:00';
export const STREAK_DAYS = 3;
/** How far back a streak is counted. */
const MAX_DAYS = 400;

export interface StreakAtRisk {
  name: string;
  /** Days done in a row, up to yesterday; for a weekly goal, the weeks before this one that met it. */
  days: number;
  /** A weekly goal (HabitDef.perWeek): the days it still needs this week, which are all the days left, today too. */
  needed?: number;
  /** Today's daily note, its path in the vault. */
  note: string;
}

export const phoneOnly = (h: HabitDef) => h.sources.length > 0 && h.sources.every((s) => s.kind === 'phone');

/** Whether `now` is in the warning's window: from `from` until midnight. */
export function streakWindow(now: Date, from: string): boolean {
  const m = minutesOf(from);
  return m !== undefined && now.getHours() * 60 + now.getMinutes() >= m;
}

/**
 * The habits whose streak is at risk now, longest streak first. `read` gives a file's text or null; `phoneToday` says
 * whether the phone has synced today.
 */
export async function streaksAtRisk(
  c: Pick<Config, 'vaultPath' | 'vault' | 'habits'> & { notifications: Pick<Config['notifications'], 'streakFrom' | 'streakDays'> },
  now: Date,
  read: (file: string) => Promise<string | null>,
  phoneToday: boolean,
): Promise<StreakAtRisk[]> {
  if (!streakWindow(now, c.notifications.streakFrom ?? STREAK_FROM)) return [];
  const min = c.notifications.streakDays ?? STREAK_DAYS;
  const habits = c.habits.filter((h) => !mayBeUnknown(h) && (phoneToday || !phoneOnly(h)));
  if (!habits.length) return [];
  const today = localDate(now);
  const { values: thresholds } = readThresholds(c.habits, await read(habitsNotePath(c)), '');
  const notes = new Map<string, Promise<string | null>>();
  const note = (date: string) => {
    if (!notes.has(date)) notes.set(date, read(dailyNotePath(c, date)));
    return notes.get(date)!;
  };
  const day = async (h: HabitDef, date: string) => habitDays(h, [await note(date)], thresholds, [date])[0];
  const done = async (h: HabitDef, date: string) => (await day(h, date)).done;
  const out: StreakAtRisk[] = [];
  for (const h of habits) {
    if (await done(h, today)) continue;
    if (h.perWeek) {
      // A weekly goal is at risk when every day left this week (today too) is needed for it, after weeks that met it.
      const monday = weekStart(today);
      const before: string[] = [];
      for (let d = monday; d < today; d = addDays(d, 1)) before.push(d);
      let doneThisWeek = 0;
      for (const d of before) if (await done(h, d)) doneThisWeek++;
      const needed = h.perWeek - doneThisWeek;
      if (needed <= 0 || needed !== 7 - before.length) continue;
      let weeks = 0;
      for (; weeks < MAX_DAYS / 7; weeks++) {
        const m = addDays(monday, -7 * (weeks + 1));
        let n = 0;
        for (let i = 0; i < 7; i++) if (await done(h, addDays(m, i))) n++;
        if (n < h.perWeek) break;
      }
      if (weeks >= 1) out.push({ name: h.name, days: weeks, needed, note: dailyNote(c.vault, today) });
      continue;
    }
    // A rest day today: nothing to keep. Before it, a rest day not done neither breaks the streak nor adds to it.
    if ((await day(h, today)).rest) continue;
    let days = 0;
    for (let back = 1; back <= MAX_DAYS; back++) {
      const d = await day(h, addDays(today, -back));
      if (d.done) days++;
      else if (!d.rest) break;
    }
    if (days >= min) out.push({ name: h.name, days, note: dailyNote(c.vault, today) });
  }
  return out.sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
}
