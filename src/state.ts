// SPDX-License-Identifier: GPL-3.0-or-later
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { NoteState } from './agenda.ts';
import { addDays } from './dates.ts';
import { type EventNoteState, pruneEventNotes } from './eventNotes.ts';
import type { SentWorkout } from './workoutCalendar.ts';
import type { TaskSyncState } from './tasks/sync.ts';
import { pruneWho, type WhoStore } from './whoWith.ts';

export interface TaskRef {
  /** Left out: a Google task. 'linear': a Linear issue (account '', listId: its team, taskId: the issue). */
  source?: 'linear';
  account: string;
  listId: string;
  taskId: string;
}

/** A coming event with someone, for their page here and on the phone. `start`: HH:MM, unless it lasts all day. */
export interface AheadEvent {
  date: string;
  start?: string;
  title: string;
  calendar: string;
  who: string[];
}

export interface State {
  /** Next short task ID number (t1, t2, ...). Never reused. */
  nextId: number;
  /** Short task ID -> Google task. */
  tasks: Record<string, TaskRef>;
  /** Daily note date -> what the service wrote in its agenda. */
  notes: Record<string, NoteState>;
  /** Warnings at the last refresh, so the log only records new ones. */
  lastWarnings: string[];
  /** Event notes (feature 2), by account/calendar/event ID. */
  eventNotes: Record<string, EventNoteState>;
  /** When the appointments' calendar was last read a year ahead (appointments.ts), and which it was. */
  appointmentsRead?: { of: string; at: string };
  /**
   * The period in its calendar (periodCalendar.ts): which calendar and title, the days it and the notes agreed on, the IDs of
   * the events asked for and not seen there yet, by first day, and when it was last read as far as the cycle goes.
   */
  periodEvents?: { of: string; days: string[]; made: Record<string, string>; at?: string };
  /** The workouts' events (workoutCalendar.ts): in which calendar, and what was last sent of each. */
  workoutEvents?: { of: string; sent: Record<string, SentWorkout> };
  /** Who the tasks and the events are with (whoWith.ts). */
  who?: WhoStore;
  /** The next events that repeat with someone (whoAhead.ts): what they were asked for, and when. */
  whoAhead?: { asked: string; at: string; events: AheadEvent[] };
  /** Feature 3: tasks synced with mirror notes and tagged lines. */
  taskSync?: TaskSyncState;
  /**
   * Daily note date -> the habits' final values the service last wrote there (property -> value). A value in the
   * note that differs was typed by the user, and is kept as the habit's manual value.
   */
  habitWrites?: Record<string, Record<string, string>>;
  /** The same, with every value written there: after a conflict, an older one is the sync's doing, not typed. */
  habitEarlier?: Record<string, Record<string, string[]>>;
  /** Daily note date -> what was the user's in it at the last refreshes, oldest first (dayConflicts.ts). */
  dayVersions?: Record<string, { at: string; text: string }[]>;
  /** Daily note date -> what the note started from: as the PC made it, then as it was when one made apart was joined with it. */
  dayMade?: Record<string, string[]>;
  /** Daily note date -> its conflict copies that stay, by name, and which of the two was made apart from the other. */
  dayApart?: Record<string, Record<string, 'note' | 'copy'>>;
  /** When Google was first found unreachable (ISO), while it still is; cleared once it answers again. */
  googleOfflineSince?: string;
  /** Media notes looked up (mediaDetails.ts), by path: what was asked (name, year, author), and what came of it. */
  /** The days a training log entry was made for, from the phone (trainingMonth.ts): never made again; the last 3 months. */
  trainingStubs?: string[];
  /** The phone's captures made into inbox notes (capture.ts): id -> when (ISO); forgotten after 60 days. */
  captures?: Record<string, string>;
  /** Each media note's start and end as last seen (mediaStatus.ts): a change makes its status follow. */
  mediaDates?: Record<string, { start?: string; end?: string }>;
  /** Each project's state as last seen (projectDates.ts), by path: finishing it gives it the day. */
  projectStates?: Record<string, 'now' | 'other' | 'paused' | 'finished'>;
  /** Lines with #linear (linearNew.ts): the issues made from them, by "ENG-12", with the tick last known; and those still to be made. */
  linearLines?: {
    made: Record<string, { id: string; team: string; done: boolean }>;
    /** By the note and the line's text: the ID its issue will have. */
    next: Record<string, string>;
  };
  /** Your teams in Linear, as last read, for the phone to offer (notebookIssues.ts); left out without Linear. */
  linearTeams?: { id: string; key: string; name: string }[];
  /** The projects' notes that got the part with their Linear issues (linearProjects.ts): one taken out isn't put back. */
  linearProjects?: Record<string, true>;
  /** Linear's issues with a note of their own (linearNotes.ts), by the issue's ID. */
  linear?: {
    folder: string;
    notes: Record<string, { issue: string; team: string; state: string; assignee: string; due?: string; priority?: string; closed?: true;
      /** Its description when the note and Linear last agreed, as each says it (hashes); `seen`: one still being written; the comment on its way. */
      texts?: { mine: string; theirs: string; seen?: string; comment?: { id: string; said: string; sent?: true } } }>;
    /** Each team's statuses as Linear has them now, in the order work goes through them (notebookIssues.ts). */
    states?: Record<string, string[]>;
    /** The statuses the board has had a column for: one taken off it isn't put back. */
    columns: string[];
    /** The board was made: never again, even if it's deleted. */
    board?: true;
  };
  /** Each artist note's albums (discography.ts), by path: the name asked, and what came of it. */
  discographies?: Record<string, { name: string; at: string; result: 'found' | 'ambiguous' | 'none' | 'error'; albums: { title: string; year: string }[] }>;
  /** Each album note's tracks by disc (mediaDetails.ts), by path: the MusicBrainz id asked, and what came of it. */
  tracklists?: Record<string, { id: string; at: string; result: 'found' | 'none' | 'error'; discs: { title: string; seconds?: number }[][] }>;
  mediaLookups?: Record<string, { query: string; result: 'found' | 'ambiguous' | 'none' | 'error'; at: string }>;
  /** When each media note's cover was checked to be still at its address, and whether its site answered (mediaDetails.ts). */
  coverChecks?: Record<string, { url: string; at: string; answered: boolean }>;
  /** When each app's site was asked for its icon, and what came of it (appIcons.ts). */
  appIcons?: Record<string, { at: string; result: 'found' | 'none' | 'error' }>;
  /** IGDB's access token (from Twitch, for the client ID it was made for), until it expires (mediaDetails.ts). */
  igdbToken?: { client: string; token: string; expires: string };
}

const stateFile = (dir: string) => path.join(dir, 'state.json');

export function emptyState(): State {
  return { nextId: 1, tasks: {}, notes: {}, lastWarnings: [], eventNotes: {} };
}

/** Loads the state. A missing file is a fresh start; a damaged one is an error (never silently reset). */
export async function loadState(dir: string): Promise<State> {
  let text: string;
  try {
    text = await fs.readFile(stateFile(dir), 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return emptyState();
    throw e;
  }
  try {
    return { ...emptyState(), ...JSON.parse(text) };
  } catch {
    throw new Error(`State file ${stateFile(dir)} is damaged. Fix or remove it before running again.`);
  }
}

export async function saveState(dir: string, state: State): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
  const tmp = stateFile(dir) + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(state, null, 1), 'utf8');
  await fs.rename(tmp, stateFile(dir));
}

export function findShortId(state: State, ref: TaskRef): string | undefined {
  for (const [id, r] of Object.entries(state.tasks)) {
    if (r.account === ref.account && r.taskId === ref.taskId) return id;
  }
  return undefined;
}

export function shortId(state: State, ref: TaskRef): string {
  const existing = findShortId(state, ref);
  if (existing) {
    state.tasks[existing].listId = ref.listId; // a task can move between lists
    return existing;
  }
  const id = `t${state.nextId++}`;
  state.tasks[id] = { ...ref };
  return id;
}

/** Forgets notes older than the tick window, and tasks no remembered note refers to. */
export function pruneState(state: State, today: string, keepDays: number): void {
  pruneEventNotes(state.eventNotes, today);
  pruneWho(state.who ?? {}, today);
  const oldest = addDays(today, -keepDays);
  for (const date of Object.keys(state.notes)) if (date < oldest) delete state.notes[date];
  for (const date of Object.keys(state.habitWrites ?? {})) if (date < oldest) delete state.habitWrites![date];
  for (const days of [state.habitEarlier, state.dayVersions, state.dayMade, state.dayApart]) for (const date of Object.keys(days ?? {})) if (date < oldest) delete days![date];
  const used = new Set<string>();
  for (const ns of Object.values(state.notes)) for (const r of ns.renders) for (const id of Object.keys(r.ticks)) used.add(id);
  // Tasks synced by feature 3 keep their IDs (their lines in the vault carry them).
  for (const id of Object.keys(state.taskSync?.tasks ?? {})) used.add(id);
  for (const id of Object.keys(state.tasks)) if (!used.has(id)) delete state.tasks[id];
}
