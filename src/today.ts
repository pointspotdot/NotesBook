// SPDX-License-Identifier: GPL-3.0-or-later
// The day as data, for the Today screen of NotesBook's window: what the daily note's agenda and the Home's today
// section say in Markdown. It only reads. Events and tasks are those of the last refresh that could read Google (kept
// by the service, never on disk), or those in the day's note for a notebook that doesn't ask Google; everything else is read from the vault each time, so it's as the notes are now.

import { type AgendaDay, type AgendaTask, type DayEvent, cancelledLines, dayEvents, dayTasks, readTicks } from './agenda.ts';
import type { Config } from './config.ts';
import { localDate } from './dates.ts';
import { linkedCards, valueLinks } from './dayNote.ts';
import { habitParts } from './habitNote.ts';
import { readHabitRecords } from './habitRecords.ts';
import { formatValue, type HabitType, parseValue, readThresholds } from './habits.ts';
import { plain } from './notebook.ts';
import { habitInput, noteAgenda, withTyped } from './notebookDay.ts';
import { type DayTask, listedTasks, type PageTask, tasksNow } from './notebookTasks.ts';
import { type Named, namesIn } from './notebookPeople.ts';
import { loadState } from './state.ts';
import { isDayOff, REST_PROPERTY } from './habitStats.ts';
import { countNotes, monthLinks, type TodayHabit, todayHabits } from './home.ts';
import type { Log } from './log.ts';
import { type Project, projectsInProgress } from './projects.ts';
import { listMediaNow } from './sync.ts';
import { readProperty } from './vault/frontmatter.ts';
import type { VaultIO } from './vault/io.ts';
import { dailyNotePath, habitsNotePath } from './vault/layout.ts';
import { obsidianUri } from './vault/obsidianUri.ts';
import { vaultFile } from './vault/roles.ts';
import { findSection } from './vault/sections.ts';
import type { With } from './whoWith.ts';

/** `uri`: an obsidian:// link to the note. */
export interface TodayView {
  /** YYYY-MM-DD */
  date: string;
  /** Today's note; null while there's none. */
  note: { uri: string } | null;
  /** Null when no refresh has read today's events and tasks yet. */
  google: {
    /** ISO: when they were read; left out when they come from the day's note. */
    readAt?: string;
    /** What the refresh that wrote them in the note warned of. */
    says?: string;
    /** Accounts that must sign in again: what they have isn't here. */
    missing: string[];
    events: (Omit<DayEvent, 'event'> & { title: string; calendar: string; uri?: string; with?: Named; /** For one with its line in the day's note, where who it's with can be changed. */ key?: string; repeats?: true })[];
    overdue: TodayTask[];
    dueToday: TodayTask[];
  } | null;
  /** `value` and `target`: a number habit's, as the note writes them. `input`: one that can be filled in by hand, with what was `typed`.
   * `card`: what the note a text links to says of itself, as at the top of the day's note (dayNote.ts). `part`: the part its own note has for the day (habitNote.ts). */
  habits: (TodayHabit & { value?: string; target?: string; input?: HabitType; property?: string; typed?: string; ticked?: boolean; card?: { title: string; summary: string; uri: string }; part?: { title: string; says?: string; note: string } })[];
  /** The day's note says it's a rest day for every habit; left out when there's no habit, or no note to say it in. */
  rest?: boolean;
  projects: { name: string; uri: string; lastUpdate?: Project['lastUpdate']; leftOff: string[] }[];
  /** `total`: how many are in progress; `shown`: the most recently started. */
  media: { total: number; shown: { name: string; status: string; start?: string; uri: string }[] };
  /** The notes of the month and the week. */
  links: { label: string; uri: string }[];
  /** How many notes are in the inbox. */
  inbox: number;
}

/** `id`: only for one with its line in the day's note, where it can be ticked. */
export type TodayTask = Omit<DayTask, 'id' | 'with'> & { with?: Named; id?: string; /** Which of the synced lists it's in, for its colour. */ key?: string };

export async function readToday(
  ctx: { config: Config; io: VaultIO; log: Log }, day: AgendaDay | undefined, now: Date, fromNote = false,
  /** Another day, as its note has it: nothing of it is asked from Google or from the lists. */
  today: string = localDate(now),
): Promise<TodayView> {
  const { config, io, log } = ctx;
  const other = today !== localDate(now);
  const uri = (note: string) => obsidianUri(config.vaultPath, vaultFile(config.vaultPath, note));
  const file = dailyNotePath(config, today);
  const [note, habitsNote, records, projects, media, links, inbox, listed] = await Promise.all([
    io.read(file),
    io.read(habitsNotePath(config)),
    readHabitRecords(config, io, today),
    other ? [] : projectsInProgress(config, io).catch((e): Project[] => {
      log.warn(`Could not list the projects in progress: ${(e as Error).message}`);
      return [];
    }),
    other ? null : listMediaNow(ctx),
    monthLinks(config, today),
    countNotes(config.vaultPath, config.vault.inboxFolder),
    other ? new Map<string, PageTask>() : listedTasks(config),
  ]);
  const cards = note === null ? [] : await linkedCards(config, io, config.habits.filter((h) => h.type === 'text').map((h) => ({ habit: h.property, links: valueLinks(readProperty(note, h.property)).slice(0, 1) })));
  const counted = note === null ? null : withTyped(config.habits, note);
  // Which events repeat, only the service knows.
  const whoKeys = note === null || !findSection(note, 'agenda') ? {} : ((await loadState(config.stateDir).catch(() => null))?.notes[today]?.who ?? {});
  const named = async (g: Seen | null): Promise<TodayView['google']> => g && {
    ...g, overdue: await namesIn(config, g.overdue), dueToday: await namesIn(config, g.dueToday),
    events: (await namesIn(config, g.events)).map((e) => ({ ...e, ...(e.key && whoKeys[e.key]?.all ? { repeats: true as const } : {}) })),
  };
  const keyed = (g: TodayView['google']): TodayView['google'] => {
    const key = (t: TodayTask) => {
      // By its number, or by the list's name: its note has the same, less some signs.
      const its = (t.id && listed.get(t.id)?.list) || config.taskLists.find((l) => letters(l.note) === letters(t.list))?.key;
      return its ? { ...t, key: its } : t;
    };
    return g && { ...g, overdue: g.overdue.map(key), dueToday: g.dueToday.map(key) };
  };
  const thresholds = readThresholds(config.habits, habitsNote, '').values;
  const parts = new Map((await habitParts(config, io, today, thresholds)).map(({ property, title, says, note: its }) => [property, { title, ...(says ? { says } : {}), note: its }]));

  return {
    date: today,
    note: note === null ? null : { uri: obsidianUri(config.vaultPath, file) },
    // Yesterday's are no use after midnight: nothing until a refresh reads today's.
    google: keyed(await named(other ? (note === null ? null : otherDay(noteView(note, listed, today, now, uri))) : day?.date === today ? googleView(day, note, listed, now, uri) : fromNote && note !== null ? noteView(note, listed, today, now, uri) : null)),
    habits: todayHabits(config.habits, counted, today, thresholds, records).map((h, i) => {
      const def = config.habits[i];
      const part = parts.get(def.property);
      const by = { ...(note === null ? {} : habitInput(def, note)), ...(part ? { part } : {}) };
      const value = counted === null ? undefined : parseValue(def.type, readProperty(counted, def.property));
      if (def.type === 'checkbox') return { ...h, ...by, ...('input' in by ? { ticked: value === true } : {}) };
      if (def.type === 'text') {
        const card = cards?.find((k) => k.habit === def.property);
        return { ...h, ...by, ...(card ? { card: { title: plain(card.title), summary: plain(card.summary), uri: uri(card.note) } } : {}) };
      }
      const target = def.done.target && thresholds.get(def.done.target.property);
      return { ...h, ...by, ...(value === undefined ? {} : { value: formatValue(value) }), ...(target === undefined ? {} : { target: formatValue(target) }) };
    }),
    ...(note === null || !config.habits.length || config.habits.some((h) => h.property === REST_PROPERTY) ? {} : { rest: isDayOff(note) }),
    projects: projects.map((p) => ({ name: p.name, uri: uri(p.note), ...(p.lastUpdate ? { lastUpdate: p.lastUpdate } : {}), leftOff: p.leftOff })),
    media: {
      total: media?.total ?? 0,
      shown: (media?.shown ?? []).map((m) => ({ name: m.name, status: m.status, ...(m.start ? { start: m.start } : {}), uri: uri(m.note) })),
    },
    links: links.map((l) => ({ label: l.label, uri: uri(l.note) })),
    inbox,
  };
}

const letters = (name: string) => name.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** The day's events and tasks, before the people's notes are looked for. */
type Seen = Omit<NonNullable<TodayView['google']>, 'events' | 'overdue' | 'dueToday'> & {
  events: (Omit<NonNullable<TodayView['google']>['events'][number], 'with'> & { with?: With })[];
  overdue: (Omit<TodayTask, 'with'> & { with?: With })[];
  dueToday: (Omit<TodayTask, 'with'> & { with?: With })[];
};

/** On another day nothing is over or next, and what a refresh warned of then no longer matters. */
function otherDay(g: Seen | null): Seen | null {
  if (!g) return null;
  const { says: _, ...rest } = g;
  return { ...rest, events: g.events.map((e) => ({ ...e, state: e.state === 'allDay' ? e.state : 'later' })) };
}

function noteView(note: string, listed: Map<string, PageTask>, today: string, now: Date, uri: (note: string) => string): Seen | null {
  const a = noteAgenda(note, today, `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
  if (!a) return null;
  return {
    missing: [], ...(a.says ? { says: a.says } : {}),
    events: a.events.map(({ note: its, ...e }) => ({ ...e, ...(its ? { uri: uri(its) } : {}) })),
    ...dayTasks(tasksNow(a.tasks, listed, today), today),
  };
}

function googleView(day: AgendaDay, note: string | null, listed: Map<string, PageTask>, now: Date, uri: (note: string) => string): Seen {
  // Ticked in the note since the refresh: shown as ticked already, before Google knows.
  const lines = (note === null ? null : findSection(note, 'agenda'))?.lines ?? [];
  const ticks = readTicks(lines);
  // Marked `- [-]` since: no longer shown, though the refresh is still to delete it.
  const leaving = cancelledLines(lines);
  // Who each is with is as the note says now; what Google was asked for doesn't have it.
  const said = note === null ? null : noteAgenda(note, day.date, '00:00');
  const inNote = new Map(said?.tasks.map((t) => [t.id, t.with]));
  const { overdue, dueToday } = dayTasks(tasksNow(day.tasks.filter((t) => !leaving.has(t.id)).map(({ with: w, whoKeys: _, ...t }) => {
    const its = inNote.has(t.id) ? inNote.get(t.id) : w;
    return { ...t, checked: ticks.get(t.id) ?? t.checked, ...(its ? { with: its } : {}) };
  }), listed, day.date), day.date);
  const task = ({ id, ...t }: DayTask) => (ticks.has(id) ? { id, ...t } : t);
  return {
    readAt: day.readAt.toISOString(),
    missing: day.missing,
    events: dayEvents(day.events, day.date, now).map(({ event, ...e }) => {
      const line = said?.events.find((x) => x.calendar === event.calendar && x.start === e.start && x.since === e.since && (x.title === event.title.replace(/\s+/g, ' ').trim() || (event.note !== undefined && x.note === event.note)));
      const w = line ? line.with : event.with;
      return { ...e, title: event.title, calendar: event.calendar, ...(event.note ? { uri: uri(event.note) } : {}), ...(w ? { with: w } : {}), ...(line ? { key: line.key } : {}) };
    }),
    overdue: overdue.map(task),
    dueToday: dueToday.map(task),
  };
}
