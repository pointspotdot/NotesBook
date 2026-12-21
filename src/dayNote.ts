// SPDX-License-Identifier: GPL-3.0-or-later
// The top of a daily note (%% vault-sync:start day %% … %% vault-sync:end day %%, above the agenda): a callout with the
// day and its week, links to the day before and after (those that exist) and to the notes of the month and the week
// (the Home's), each habit as a chip (done or not, with its streak on today's note), and the notes a habit links to
// (the rune drawn, for example). Written in today's note and yesterday's (whose link to today appears then, and whose
// habits get their last values). A note without the markers is never written to: the Daily template has them.

import { inlineText, noteLink } from './agenda.ts';
import { addDays } from './dates.ts';
import { type HabitRecord } from './habitRecords.ts';
import { isDone, parseValue, readThresholds } from './habits.ts';
import { habitChips, isoWeek, monthLinks, type TodayHabit } from './home.ts';
import { type Texts, texts } from './i18n.ts';
import { type Cycle, cycleDay, cycleLine, readCycle } from './cycle.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty } from './vault/frontmatter.ts';
import { dailyNotePath, habitsNotePath } from './vault/layout.ts';
import { dailyNote } from './vault/roles.ts';
import { replaceSection } from './vault/sections.ts';

export const DAY_SECTION = 'day';

/** What the top of a daily note shows. */
export interface DaySummary {
  /** The notes of the day before and after, without ".md", when they exist. */
  before?: string;
  after?: string;
  /** Notes of the month and the week (the Home's monthLinks). */
  links: { note: string; label: string }[];
  habits: TodayHabit[];
  /** The notes a habit's value links to: the rune drawn, a book. */
  linked: { habit: string; links: string[] }[];
  /** The day in the menstrual cycle, as a line (cycle.ts), when the vault reads it. */
  cycle?: string;
}

const withoutMd = (rel: string) => rel.replace(/\\/g, '/').replace(/\.md$/i, '');

/** The wikilinks in a property's raw value ("[[Ansuz]]", or a list of them). */
export function valueLinks(raw: string | undefined): string[] {
  return [...(raw ?? '').matchAll(/\[\[[^\]\n]+\]\]/g)].map((m) => m[0]);
}

/** The callout at the top of a daily note. */
export function dayLines(s: DaySummary, date: string, t: Texts): string[] {
  const weekday = t.weekdays[new Date(`${date}T12:00:00Z`).getUTCDay()];
  const lines = [`> [!tip|today] 📔 ${weekday}, ${t.dayMonth(date)} · ${t.weekNumber(isoWeek(date))}`];
  const nav = [
    ...(s.before ? [noteLink(s.before, `← ${t.dayMonth(addDays(date, -1))}`)] : []),
    ...(s.after ? [noteLink(s.after, `${t.dayMonth(addDays(date, 1))} →`)] : []),
    ...s.links.map((l) => noteLink(l.note, l.label)),
  ];
  if (nav.length) lines.push(`> - ${nav.join(' · ')}`);
  if (s.habits.length) lines.push(`> - ${habitChips(s.habits, t)}`);
  if (s.cycle) lines.push(`> - ${s.cycle}`);
  if (s.linked.length) lines.push(`> - ${s.linked.map((l) => `${inlineText(l.habit)}: ${l.links.join(', ')}`).join(' · ')}`);
  return lines;
}

/**
 * Fills the top of today's and yesterday's daily notes, those with the markers. `records` gives each habit's streak
 * (habitRecords.ts), shown on today's note only: yesterday's streak is part of today's.
 */
export async function updateDayNotes(
  ctx: Pick<RefreshContext, 'config' | 'io' | 'log'>, today: string, records: () => Promise<HabitRecord[]>,
): Promise<void> {
  const { config, io, log } = ctx;
  const t = texts(config.language ?? 'en');
  const exists = async (date: string) => (await io.read(dailyNotePath(config, date))) !== null;
  let thresholds: Map<string, number> | undefined;
  let streaks: Map<string, HabitRecord> | undefined;
  let cycle: Promise<Cycle | undefined> | undefined;
  for (const date of [addDays(today, -1), today]) {
    const file = dailyNotePath(config, date);
    const text = await io.read(file);
    if (text === null || !text.includes(`%% vault-sync:start ${DAY_SECTION} %%`)) continue;
    thresholds ??= readThresholds(config.habits, await io.read(habitsNotePath(config)), '').values;
    if (date === today) streaks ??= new Map((config.habits.length ? await records() : []).map((r) => [r.name, r]));
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    const summary: DaySummary = {
      before: (await exists(addDays(date, -1))) ? withoutMd(dailyNote(config.vault, addDays(date, -1))) : undefined,
      after: (await exists(addDays(date, 1))) ? withoutMd(dailyNote(config.vault, addDays(date, 1))) : undefined,
      links: await monthLinks(config, date),
      habits: config.habits.map((h) => {
        const record = date === today ? streaks?.get(h.name) : undefined;
        return {
          name: h.name,
          done: isDone(h, parseValue(h.type, readProperty(text, h.property)), thresholds!),
          rest: h.restDays?.includes(weekday) ?? false,
          streak: record?.current ?? 0,
          weeks: record?.weeks ?? false,
        };
      }),
      linked: config.habits
        .map((h) => ({ habit: h.name, links: valueLinks(readProperty(text, h.property)) }))
        .filter((l) => l.links.length),
    };
    const c = await (cycle ??= readCycle(config, io, today));
    const line = c && cycleLine(cycleDay(c, date), date, t);
    if (line) summary.cycle = line;
    const next = replaceSection(text, DAY_SECTION, dayLines(summary, date, t));
    if (next === null || next === text) continue;
    if (await io.update(file, text, next, `day (${date})`)) log.info(`Updated the top of ${dailyNote(config.vault, date)}`);
  }
}

/** For the Daily template: the day's markers, above the agenda's. */
export const DAY_MARKERS = [`%% vault-sync:start ${DAY_SECTION} %%`, `%% vault-sync:end ${DAY_SECTION} %%`];
