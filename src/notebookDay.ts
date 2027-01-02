// SPDX-License-Identifier: GPL-3.0-or-later
// The day in the notebook: what is ticked and typed there goes into the day's note, as if it were done in Obsidian. A
// notebook beside the service that refreshes doesn't ask Google: it reads the events and tasks that one left in the
// note, and a task ticked here is sent by its next refresh (agenda.ts).

import { promises as fs } from 'node:fs';
import { type AgendaTask, type DayEvent, LINKED, lineKey } from './agenda.ts';
import type { Config } from './config.ts';
import { dayLists, linkTarget } from './dailyMedia.ts';
import { addDays, localDate } from './dates.ts';
import { acceptsManual, combine, formatValue, type HabitDef, type HabitType, isAutomatic, manualProperty, parseValue, usersProperty } from './habits.ts';
import { followedTask } from './habitTasks.ts';
import { isDayOff, REST_PROPERTY } from './habitStats.ts';
import { TEXTS } from './i18n.ts';
import { nameKey, notesNamed } from './listedMedia.ts';
import { type Cover, pictures } from './notebook.ts';
import { inside } from './notebookArea.ts';
import { type DeckKind, deckKind, deckNotes, deckOf, habitFor, signOf } from './notebookDecks.ts';
import { NoteError } from './noteEditor.ts';
import { readListProperty, readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { dailyNote, vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';
import { lineWith, splitWith, type With } from './whoWith.ts';

export interface NoteAgenda {
  events: (Omit<DayEvent, 'event'> & { title: string; calendar: string; note?: string; with?: With; /** What its line is known by (lineKey). */ key: string })[];
  tasks: AgendaTask[];
  /** What the refresh warned of (an account to sign in again, Google out of reach). */
  says?: string;
}

const unquoted = (line: string) => line.replace(/^(?:> ?)*/, '');
const plain = (s: string) => s.replace(/\\([\\`*_[\]<>#~=^$|])/g, '$1');
/** Text in italics at the end of a line: the calendar's or the list's name. */
const ITALIC = String.raw`\*((?:\\.|[^*\\])+)\*`;
const EVENT = new RegExp(String.raw`^- (?:▶ )?(?:~~)?\*\*([^*]+)\*\* · (.*) · ${ITALIC}(?:~~)?$`);
const TASK = new RegExp(String.raw`^- \[([ xX])\] (.*) · ${ITALIC}(?: · ([^·🔁]+?))?( 🔁)? %%(t\d+)%%\s*(?:@[^%]*)?$`, 'u');
/** A task's title as it reads, and its page when its line links to one. */
function titleOf(said: string): Pick<AgendaTask, 'title' | 'url'> {
  const url = LINKED.exec(said)?.[2];
  return { title: plain(said.replace(LINKED, '$1 ')), ...(url ? { url } : {}) };
}
const LINK = /^\[\[([^|\]]+)\|(.*)\]\]$/;

/** The last day, from `today` back, that the note writes as `text` ("20 Dec", "20/12"); undefined for none. */
function dayWritten(text: string, today: string): string | undefined {
  for (let i = 1; i <= 366; i++) {
    const date = addDays(today, -i);
    if (Object.values(TEXTS).some((t) => t.dayMonth(date) === text)) return date;
  }
  return undefined;
}

/** When an event is: all day, "09:00–10:00", "09:00", or with "since 20 Dec" as its start. */
function when(text: string, today: string): Pick<DayEvent, 'start' | 'since' | 'end'> | null {
  if (Object.values(TEXTS).some((t) => t.allDay === text)) return {};
  const m = /^(.+?)(?:–(\d\d:\d\d))?$/.exec(text)!;
  const end = m[2] ? { end: m[2] } : {};
  if (/^\d\d:\d\d$/.test(m[1])) return { start: m[1], ...end };
  for (let i = 1; i <= 366; i++) {
    const date = addDays(today, -i);
    if (Object.values(TEXTS).some((t) => t.since(t.dayMonth(date)) === m[1])) return { since: date, ...end };
  }
  return null;
}

/** The events and tasks in a day's note, as its last refresh left them; null when it has none written yet. `clock`: HH:MM. */
export function noteAgenda(note: string, today: string, clock: string): NoteAgenda | null {
  const lines = findSection(note, 'agenda')?.lines;
  if (!lines?.some((l) => l.startsWith('> [!calendar'))) return null;
  const events: NoteAgenda['events'] = [];
  const tasks: AgendaTask[] = [];
  let next = false;
  for (const said of lines.map(unquoted)) {
    const { text: line, with: who } = splitWith(said);
    const task = TASK.exec(line);
    if (task) {
      const due = task[4] ? dayWritten(task[4], today) : today;
      tasks.push({ id: task[6], ...titleOf(task[2]), list: plain(task[3]), due: due ?? today, checked: task[1] !== ' ', ...(task[5] ? { recurring: true } : {}), ...(who ? { with: who } : {}) });
      continue;
    }
    const event = EVENT.exec(line);
    const at = event && when(event[1], today);
    if (!event || !at) continue;
    const link = LINK.exec(event[2]);
    const timed = Boolean(at.start || at.since);
    // The note says what was over at its last refresh; the time now says it better. "00:00" ends with the day.
    const over = timed && at.end !== undefined && at.end !== '00:00' && at.end <= clock;
    const state = !timed ? 'allDay' : over ? 'over' : next ? 'later' : 'next';
    if (state === 'next') next = true;
    events.push({ state, ...at, title: link ? link[2] : plain(event[2]), calendar: plain(event[3]), ...(link ? { note: `${link[1]}.md` } : {}), ...(who ? { with: who } : {}), key: lineKey(said)! });
  }
  const says = lines.find((l) => /^⚠️ NotesBook: /u.test(l))?.replace(/^⚠️ NotesBook: /u, '');
  return { events, tasks, ...(says ? { says } : {}) };
}

/** The day's note with a task ticked or not. A refresh may have given its number to another: the title must be the same. */
export const taskTicked = (note: string, id: unknown, title: unknown, checked: unknown): string =>
  taskMarked(note, id, title, typeof checked === 'boolean' ? (checked ? 'x' : ' ') : undefined);

/** The same, with any mark: `-` for the refresh to delete it in Google. */
export function taskMarked(note: string, id: unknown, title: unknown, mark: 'x' | ' ' | '-' | undefined): string {
  const lines = findSection(note, 'agenda')?.lines ?? [];
  const at = lines.findIndex(isTask(id, title));
  if (at < 0 || !mark) throw new NoteError('This task has just changed in the note. Try again.');
  lines[at] = lines[at].replace(/- \[[ xX]\]/, `- [${mark}]`);
  return replaceSection(note, 'agenda', lines)!;
}

const isTask = (id: unknown, title: unknown) => (l: string): boolean => {
  const m = TASK.exec(splitWith(unquoted(l)).text);
  return m !== null && m[6] === id && titleOf(m[2]).title.trim() === String(title).replace(/\s+/g, ' ').replace(/%+/g, '%').trim();
};

/** The day's note with other people on an event's line (`event`: its key) or on a task's. */
export function dayWho(note: string, on: { event?: unknown; id?: unknown; title?: unknown }, to: (w: With | undefined) => With | undefined): string {
  const lines = findSection(note, 'agenda')?.lines ?? [];
  const at = lines.findIndex(on.event === undefined ? isTask(on.id, on.title) : (l) => lineKey(l) === on.event);
  if (at < 0) throw new NoteError(on.event === undefined ? 'This task has just changed in the note. Try again.' : 'This event has just changed in the note. Try again.');
  lines[at] = lineWith(lines[at], to(splitWith(lines[at]).with));
  return replaceSection(note, 'agenda', lines)!;
}

/** What a habit can be given by hand, and what it was given; nothing for one filled in only by itself. */
export function habitInput(h: HabitDef, note: string): { input: HabitType; property: string; typed: string } | Record<string, never> {
  const key = usersProperty(h);
  return key ? { input: h.type, property: h.property, typed: (readProperty(note, key) ?? '').trim() } : {};
}

/**
 * The note with each habit's final value counting what was typed by hand and what the day's lists say (a book read
 * ticks the habit that follows books), which the service only joins at its next
 * refresh. A sum is left to it: the final value may have the typed one in it already.
 */
export function withTyped(habits: HabitDef[], note: string): string {
  const values: Record<string, string> = {};
  for (const h of habits.filter(isAutomatic)) {
    const final = parseValue(h.type, readProperty(note, h.property));
    const typed = acceptsManual(h) ? parseValue(h.type, readProperty(note, manualProperty(h))) : undefined;
    const listed = dayLists(h).some((l) => readListProperty(note, l).length) || followedTask(h, note) || undefined;
    if ((typed === undefined && !listed) || (h.combine === 'sum' && final !== undefined)) continue;
    values[h.property] = formatValue(combine(h.type, h.combine, [final, typed, listed])!);
  }
  return setOrAddProperties(note, values) ?? note;
}

/** How far back a text habit's links are looked for. */
const CHOICE_DAYS = 60;
export interface Choice {
  name: string;
  note: string;
  /** The note's own property of the habit's name: a rune's sign. */
  mark?: string;
  /** Its picture, when it's one of those drawn: a card's. */
  cover?: Cover;
  /** How the day links it. */
  link: string;
}

/** The folders in the sections that something is drawn from, runes and tarot first: an oracle can be a game's. */
async function deckFolders(c: Pick<Config, 'vaultPath' | 'vault' | 'habits'>): Promise<{ folder: string; kind: DeckKind }[]> {
  const sections = (await inside(c.vaultPath, '')).folders.filter((f) => f !== c.vault.templatesFolder);
  const folders = (await Promise.all(sections.map((f) => inside(c.vaultPath, f)))).flatMap((s) => s.folders);
  const decks = folders.flatMap((folder) => {
    const kind = deckKind(c, folder);
    return kind ? [{ folder, kind }] : [];
  });
  const sure = (d: { kind: DeckKind }) => d.kind === 'runes' || d.kind === 'tarot';
  return [...decks.filter(sure), ...decks.filter((d) => !sure(d))];
}

/**
 * What each text habit can be, by its property: when the last days link a note ([[Algiz]]), the notes of that one's
 * folder; for a tarot card, those of the whole tarot. Before the first one is drawn, those of the folder the habit is
 * named after. One that never links and has no such folder has none, and stays as typed.
 */
export async function habitChoices(c: Pick<Config, 'vaultPath' | 'vault' | 'habits' | 'language'>, now: Date): Promise<Record<string, Choice[]>> {
  const out: Record<string, Choice[]> = {};
  const habits = c.habits.filter((h) => h.type === 'text' && usersProperty(h));
  if (!habits.length) return out;
  const read = (note: string) => fs.readFile(vaultFile(c.vaultPath, note), 'utf8').catch(() => '');
  const days = await Promise.all(Array.from({ length: CHOICE_DAYS }, (_, i) => read(dailyNote(c.vault, addDays(localDate(now), -i)))));
  let decks: Awaited<ReturnType<typeof deckFolders>> | undefined;
  for (const h of habits) {
    const targets = days.map((d) => linkTarget(readProperty(d, usersProperty(h)!) ?? '')).filter((t) => t !== null);
    const there = await notesNamed(c.vaultPath, new Set(targets.map(nameKey)));
    const last = targets.map((t) => (there.get(nameKey(t)) ?? []).find((n) => n.includes('/'))).find(Boolean);
    const deck = last ? deckOf(c, last) : (decks ??= await deckFolders(c)).find((d) => habitFor(c, d.folder, d.kind) === h.property);
    if (!last && !deck) continue;
    const { notes } = await (deck ? deckNotes(c.vaultPath, deck.folder) : inside(c.vaultPath, last!.split('/').slice(0, -1).join('/')));
    const named = await notesNamed(c.vaultPath, new Set(notes.map(nameKey)));
    const texts = await Promise.all(notes.map(async (note) => ({ note, text: await read(note) })));
    const covers = deck ? await pictures(c, texts) : {};
    out[h.property] = texts.map(({ note, text }) => {
      const name = note.split('/').at(-1)!.replace(/\.md$/i, '');
      const mark = (readProperty(text, h.property) ?? '').trim() || (deck ? signOf(text) : '');
      return { name, note, ...(mark && mark.length <= 4 ? { mark } : {}), ...(covers[note] ? { cover: covers[note] } : {}), link: named.get(nameKey(name))!.length > 1 ? `[[${note.replace(/\.md$/i, '')}|${name}]]` : `[[${name}]]` };
    });
    out[h.property].sort((a, b) => a.name.localeCompare(b.name));
  }
  return out;
}

/** What was typed as the link to its note, when it's the name of one of the choices. */
export function linkChosen(value: unknown, choices: Choice[] | undefined): unknown {
  return (typeof value === 'string' && value.trim() && choices?.find((k) => nameKey(k.name) === nameKey(value.trim()))?.link) || value;
}

/** A line of text as a property's value. */
function yamlText(text: string): string {
  if (/^\p{L}[\p{L}\p{N} .,()!?-]*$/u.test(text) && !/^(true|false|null|yes|no|on|off)$/i.test(text)) return text;
  return /["\\]/.test(text) ? `'${text.replace(/'/g, '’')}'` : `"${text}"`;
}

/** The day's note with a habit ticked, or its value typed; an empty value clears it. */
export function habitGiven(note: string, habits: HabitDef[], property: unknown, given: unknown): string {
  const h = habits.find((x) => x.property === property);
  const key = h && usersProperty(h);
  if (!h || !key || typeof given !== 'string') throw new NoteError('This habit is not filled in by hand.');
  const text = given.replace(/\s+/g, ' ').trim();
  const value = parseValue(h.type, text);
  if (text && (value === undefined || (typeof value === 'number' && value < 0))) throw new NoteError('Write a number.');
  const written = value === undefined ? '' : h.type === 'text' ? yamlText(text) : formatValue(value);
  if ((readProperty(note, key) ?? '').trim() === (h.type === 'text' ? text : written)) return note;
  const values: Record<string, string> = { [key]: written };
  if (key !== h.property && h.combine !== 'sum') {
    // The final value is the service's. When it would hide what was typed (a box unticked, a lower number), it's
    // emptied, and the next refresh works it out again; another value there would look typed by hand.
    const final = parseValue(h.type, readProperty(note, h.property));
    if (final !== undefined && (value === undefined || combine(h.type, h.combine, [final, value]) !== value)) values[h.property] = '';
  }
  const next = setOrAddProperties(note, values);
  if (next === null) throw new NoteError("The day's note has no properties to write this in.");
  return next;
}

/** The day's note said to be a rest day for every habit, or not any more. */
export function restGiven(note: string, rest: unknown): string {
  if (typeof rest !== 'boolean') throw new NoteError('Say if it is a rest day.');
  if (isDayOff(note) === rest) return note;
  const next = setOrAddProperties(note, { [REST_PROPERTY]: String(rest) });
  if (next === null) throw new NoteError("The day's note has no properties to write this in.");
  return next;
}
