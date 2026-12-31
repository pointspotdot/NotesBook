// SPDX-License-Identifier: GPL-3.0-or-later
// The notebook's Home: everything at a glance. What's on the go, what each day of the month has, the habits' days in a
// row, and this day in other years. It only reads the notes. The phone app shows the same (Glance.kt), held to the
// same rules by test/fixtures/home-page.json and home-signs.json.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { appIcons, siteOf } from './appIcons.ts';
import { type AppShown, appsByType } from './apps.ts';
import type { Config } from './config.ts';
import { dayCooking } from './cooking.ts';
import { DAILY_MEDIA_FIELDS } from './dailyMedia.ts';
import { addDays, localDate } from './dates.ts';
import { type HabitRecord, habitRecords, RECORD_DAYS } from './habitRecords.ts';
import { readThresholds } from './habits.ts';
import { countedDays, habitDays } from './habitStats.ts';
import { dayMaking } from './making.ts';
import { byName, type Cover, dayWords, dividerPages, pictures, projects, type ShelfItem } from './notebook.ts';
import { NoteError } from './noteEditor.ts';
import { withTyped } from './notebookDay.ts';
import { dayNotes } from './notebookDays.ts';
import { whoIn } from './notebookPeople.ts';
import { shelfPage } from './notebookPlays.ts';
import { lastWeek } from './notebookWeek.ts';
import { readListProperty } from './vault/frontmatter.ts';
import { habitsNotePath } from './vault/layout.ts';

/** What a day can have, in the order it's shown. */
export const SIGNS = ['wrote', ...DAILY_MEDIA_FIELDS, 'making', 'cooking', 'with'] as const;
export type Sign = (typeof SIGNS)[number];

export interface HomeDay {
  date: string;
  note: string;
  signs: Sign[];
  /** The habits done, of the ones that count that day. */
  done: number;
  of: number;
}
export interface GoingOn {
  note: string;
  name: string;
  kind: ShelfItem['kind'] | 'project';
  day?: string;
  creator?: string;
  cover?: Cover;
}
export interface HomeMonth {
  month: string;
  days: HomeDay[];
}
export interface HomePage extends HomeMonth {
  today: string;
  going: GoingOn[];
  /** The last weekly review, when there is one. */
  week: Awaited<ReturnType<typeof lastWeek>>;
  /** The user's own pages on media apps, from the settings. */
  apps: AppShown[];
  records: HabitRecord[];
  /** This day in other years, the latest first: its first words. */
  before: { date: string; note: string; text: string }[];
}

type C = Pick<Config, 'vaultPath' | 'vault' | 'habits' | 'language' | 'stateDir' | 'taskLists'> & Partial<Pick<Config, 'apps'>>;
type Day = Awaited<ReturnType<typeof dayNotes>>[number];

/** What a day's note says there was, whatever it was: words of one's own, what was read, watched or made, and who was there. */
export function daySigns(text: string): Sign[] {
  const has: Record<Sign, boolean> = {
    wrote: dayWords(text) !== '',
    ...(Object.fromEntries(DAILY_MEDIA_FIELDS.map((f) => [f, readListProperty(text, f).some((i) => i.trim())])) as Record<(typeof DAILY_MEDIA_FIELDS)[number], boolean>),
    making: dayMaking(text).length > 0,
    cooking: dayCooking(text).length > 0,
    with: whoIn(text).length > 0,
  };
  return SIGNS.filter((s) => has[s]);
}

/** The same day in the years before, back to the first; 29 February only in its own years. */
export function yearsBefore(today: string, first: number): string[] {
  const out: string[] = [];
  for (let y = Number(today.slice(0, 4)) - 1; y >= first; y--) {
    const date = `${y}${today.slice(4)}`;
    if (addDays(addDays(date, 1), -1) === date) out.push(date);
  }
  return out;
}

const goals = async (c: C) => readThresholds(c.habits, await fs.readFile(habitsNotePath(c), 'utf8').catch(() => null), '').values;

function monthOf(c: C, notes: Day[], month: string, today: string, targets: Map<string, number>): HomeMonth {
  const days = notes.filter((d) => d.date.startsWith(`${month}-`) && d.date <= today);
  const texts = days.map((d) => d.text);
  const dates = days.map((d) => d.date);
  const marks = c.habits.map((h) => habitDays(h, texts, targets, dates));
  return {
    month,
    days: days.map((d, i) => {
      const its = marks.map((m) => m[i]);
      return { date: d.date, note: d.note, signs: daySigns(d.text), done: its.filter((x) => x.done).length, of: countedDays(its) };
    }),
  };
}

/** The days' notes, with what was typed by hand in the habits counting at once, as on Today. */
const readDays = async (c: C) => (await dayNotes(c)).map((d) => ({ ...d, text: withTyped(c.habits, d.text) }));

export async function homeMonth(c: C, month: string, now: Date): Promise<HomeMonth> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new NoteError('Unknown month.');
  const [notes, targets] = await Promise.all([readDays(c), goals(c)]);
  return monthOf(c, notes, month, localDate(now), targets);
}

/** The titles and the projects in progress: the titles first, each the last begun first. */
async function goingOn(c: C, now: Date): Promise<GoingOn[]> {
  const pages = (await dividerPages(c)).filter((d) => d.folder && !d.archive && !d.hidden);
  const titles = (await Promise.all(pages.filter((d) => d.kind === 'shelf').map((d) => shelfPage(c, d.folder))))
    .flatMap((s) => s.shelves.find((x) => x.shelf === 'now')?.items ?? []);
  const made = (await Promise.all(pages.filter((d) => ['crafts', 'projects', 'systems'].includes(d.kind)).map((d) => projects(c, d.folder, now))))
    .flatMap((p) => p.groups.find((g) => g.state === 'now')?.items ?? [])
    .sort((a, b) => byName(a.name, b.name));
  const covers = await pictures(c, await Promise.all(made.map(async ({ note }) => ({ note, text: await fs.readFile(path.join(c.vaultPath, note), 'utf8').catch(() => '') }))));
  return [
    ...titles.map(({ rating: _, ...t }) => t),
    ...made.map((p) => ({ note: p.note, name: p.name, kind: 'project' as const, ...(p.started ? { day: p.started } : {}), ...(covers[p.note] ? { cover: covers[p.note] } : {}) })),
  ];
}

export async function readHome(c: C, now: Date): Promise<HomePage> {
  const today = localDate(now);
  const [all, targets, going, week, icons] = await Promise.all([readDays(c), goals(c), goingOn(c, now), lastWeek(c, now), appIcons(c)]);
  const notes = all.filter((d) => d.date <= today);
  const by = new Map(notes.map((d) => [d.date, d]));
  const dates = Array.from({ length: RECORD_DAYS }, (_, i) => addDays(today, i - RECORD_DAYS + 1));
  return {
    today,
    going,
    week,
    apps: appsByType(c.apps, c.language).map((a) => {
      const image = icons.get(siteOf(a.url));
      return image ? { ...a, image } : a;
    }),
    ...monthOf(c, notes, today.slice(0, 7), today, targets),
    records: habitRecords(c.habits, dates, dates.map((d) => by.get(d)?.text ?? null), targets),
    before: yearsBefore(today, Number(notes[0]?.date.slice(0, 4) ?? today.slice(0, 4))).flatMap((date) => {
      const d = by.get(date);
      const text = d ? dayWords(d.text) : '';
      return d && text ? [{ date, note: d.note, text }] : [];
    }),
  };
}
