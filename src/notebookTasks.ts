// SPDX-License-Identifier: GPL-3.0-or-later
// The Tasks page of the notebook: every synced list together, read from the lists' own notes (tasks/sync.ts). What is
// ticked or added there goes into those notes, and the next refresh sends it to Google.

import { promises as fs } from 'node:fs';
import type { AgendaTask } from './agenda.ts';
import type { Config } from './config.ts';
import { localDate } from './dates.ts';
import { plain, todayNote } from './notebook.ts';
import { noteAgenda, taskTicked } from './notebookDay.ts';
import { NoteError } from './noteEditor.ts';
import { parseTaskLine } from './tasks/lines.ts';
import { MIRROR, OTHERS } from './tasks/sync.ts';
import { mirrorNote, vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';

export interface PageTask {
  /** None until Google has it. */
  id?: string;
  title: string;
  /** The list's key; '' for a task only the day has, from a list without a note. */
  list: string;
  /** Then, the list's name in Google. */
  listName?: string;
  due?: string;
  checked: boolean;
  /** Google's details. */
  details?: string;
  /** The note it was written in, for one that isn't in the list's own. */
  from?: { note: string; name: string };
  /** Earlier times it was due and stayed open, the newest first: Google no longer lists them. */
  older?: string[];
}
export interface TaskPage {
  date: string;
  lists: { key: string; name: string }[];
  overdue: PageTask[];
  today: PageTask[];
  next: PageTask[];
  noDate: PageTask[];
  /** Open, but no longer in Google's lists, with none newer. */
  old: PageTask[];
  done: PageTask[];
}

type Where = Pick<Config, 'vaultPath' | 'vault' | 'taskLists'>;

const FROM = / · \[\[([^|\]]+)\|([^\]]*)\]\]$/;

/** The tasks in a list's note. */
export function listTasks(note: string, list: string): PageTask[] {
  const out: PageTask[] = [];
  for (const line of findSection(note, MIRROR)?.lines ?? []) {
    const t = /^\s/.test(line) ? null : parseTaskLine(line);
    if (t?.title) {
      out.push({ ...(t.id ? { id: t.id } : {}), title: plain(t.title), list, ...(t.due ? { due: t.due } : {}), checked: t.checked });
    } else if (/^\s+>/.test(line) && out.length) {
      const last = out.at(-1)!;
      const text = line.replace(/^\s+> ?/, '');
      last.details = last.details === undefined ? text : `${last.details}\n${text}`;
    }
  }
  for (const line of findSection(note, OTHERS)?.lines ?? []) {
    const t = parseTaskLine(line);
    const from = t && FROM.exec(t.title);
    if (t?.id && from) out.push({ id: t.id, title: plain(t.title.slice(0, from.index)), list, checked: t.checked, from: { note: `${from[1]}.md`, name: from[2] } });
  }
  return out;
}

const read = (c: Where, note: string) => fs.readFile(vaultFile(c.vaultPath, note), 'utf8').catch(() => '');

/**
 * The page. The day's agenda has every task Google lists as open and due by now, so an open one from before today that
 * isn't there is an old one. Without the agenda yet, only one with a newer time of its own is.
 */
export function taskPage(lists: { key: string; name: string }[], tasks: PageTask[], agenda: AgendaTask[] | null, today: string): TaskPage {
  const inDay = new Map(agenda?.map((t) => [t.id, t.checked]));
  const page: TaskPage = { date: today, lists, overdue: [], today: [], next: [], noDate: [], old: [], done: [] };
  const inLists = new Set(tasks.map((t) => t.id));
  const all = [
    ...tasks.map((t): PageTask => ({ ...t, checked: t.checked || (t.id !== undefined && inDay.get(t.id) === true) })),
    ...(agenda ?? []).filter((t) => !inLists.has(t.id)).map((t): PageTask => ({ id: t.id, title: t.title, list: '', listName: t.list, due: t.due, checked: t.checked })),
  ];
  const same = (t: PageTask) => JSON.stringify([t.list, t.listName, t.title]);
  const newest = new Map<string, string>();
  for (const t of all) if (t.due && t.due <= today && t.due > (newest.get(same(t)) ?? '')) newest.set(same(t), t.due);
  const isOld = (t: PageTask) => Boolean(t.id && t.due && !t.checked && t.due < today && (agenda ? !inDay.has(t.id) : t.due < newest.get(same(t))!));

  const shown = new Map<string, PageTask>();
  const byDue = (a: PageTask, b: PageTask) => (b.due ?? '').localeCompare(a.due ?? '');
  // An old one goes under the newest of its title, and a time that is still to do before one that is done.
  for (const t of all.filter((x) => !isOld(x)).sort((a, b) => Number(a.checked) - Number(b.checked) || byDue(a, b))) {
    if (t.due && !shown.has(same(t))) shown.set(same(t), t);
    const at = t.checked && t.due !== today ? 'done' : !t.due ? 'noDate' : t.due < today ? 'overdue' : t.due === today ? 'today' : 'next';
    page[at].push(t);
  }
  for (const t of all.filter(isOld).sort(byDue)) {
    const over = shown.get(same(t));
    if (over) (over.older ??= []).push(t.due!);
    else {
      shown.set(same(t), t);
      page.old.push(t);
    }
  }
  const byDay = (a: PageTask, b: PageTask) => Number(a.checked) - Number(b.checked) || (a.due ?? '').localeCompare(b.due ?? '') || a.title.localeCompare(b.title);
  for (const at of ['overdue', 'today', 'next', 'noDate'] as const) page[at].sort(byDay);
  return page;
}

export async function readTaskPage(c: Where, now: Date): Promise<TaskPage> {
  const today = localDate(now);
  const lists: TaskPage['lists'] = [];
  const tasks: PageTask[] = [];
  for (const l of c.taskLists) {
    const note = await read(c, mirrorNote(c.vault, l.note));
    if (!findSection(note, MIRROR)) continue;
    lists.push({ key: l.key, name: l.note });
    tasks.push(...listTasks(note, l.key));
  }
  return taskPage(lists, tasks, noteAgenda(await read(c, todayNote(c, now)), today, '00:00')?.tasks ?? null, today);
}

const known = (c: Where, key: unknown) => {
  const list = c.taskLists.find((l) => l.key === key);
  if (!list) throw new NoteError('This list is not synced any more.');
  return mirrorNote(c.vault, list.note);
};

/** The list's note with a task ticked or not. */
export function listTicked(note: string, id: unknown, title: unknown, checked: unknown): string {
  for (const name of [MIRROR, OTHERS]) {
    const lines = findSection(note, name)?.lines ?? [];
    const at = lines.findIndex((l) => {
      const t = /^\s/.test(l) ? null : parseTaskLine(l);
      return t?.id && t.id === id && plain(t.title.replace(FROM, '')) === title;
    });
    if (at < 0 || typeof checked !== 'boolean') continue;
    lines[at] = lines[at].replace(/^([-*+] )\[[ xX]\]/, `$1[${checked ? 'x' : ' '}]`);
    return replaceSection(note, name, lines)!;
  }
  throw new NoteError('This task has just changed in the note. Try again.');
}

/** The list's note with one more task at the end. */
export function listAdded(note: string, title: unknown, due: unknown): string {
  const lines = findSection(note, MIRROR)?.lines;
  if (!lines) throw new NoteError('The note of this list has lost its markers. Vault check, in Settings, can put them back.');
  const text = String(title ?? '').replace(/\s+/g, ' ').replace(/%+/g, '%').trim();
  if (!text) throw new NoteError('Write the task first.');
  if (due && (typeof due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(due) || localDate(new Date(`${due}T12:00:00`)) !== due)) throw new NoteError('This is not a day.');
  const line = `- [ ] ${text}${due ? ` 📅 ${due}` : ''}`;
  const back = parseTaskLine(line);
  // These mean something to the sync: they would not stay in the title.
  if (back?.title !== text || back.due !== (due || null)) throw new NoteError('A task can’t have 📅, 🔁 or #gtask/ in its text.');
  return replaceSection(note, MIRROR, [...lines, line])!;
}

type Edit = (note: string, to: (now: string) => string) => Promise<void>;

/** Ticks a task in its list and, when it's there too, in the day: the two say the same without waiting for the refresh. */
export async function tickInList(c: Where, body: any, now: Date, edit: Edit): Promise<void> {
  await edit(known(c, body?.list), (t) => listTicked(t, body.id, body.title, body.checked));
  const day = todayNote(c, now);
  if (noteAgenda(await read(c, day), localDate(now), '00:00')?.tasks.some((t) => t.id === body.id)) {
    await edit(day, (t) => taskTicked(t, body.id, body.title, body.checked)).catch(expected);
  }
}

/** The same from the day: the tick there is the one that counts. */
export async function tickInDay(c: Where, body: any, day: string, edit: Edit): Promise<void> {
  await edit(day, (t) => taskTicked(t, body.id, body.title, body.checked));
  for (const l of c.taskLists) {
    const note = mirrorNote(c.vault, l.note);
    if (!listTasks(await read(c, note), l.key).some((t) => t.id === body.id)) continue;
    return void (await edit(note, (t) => listTicked(t, body.id, plain(String(body.title)), body.checked)).catch(expected));
  }
}

/** The second place only follows the first, which has the tick: the refresh joins them. */
const expected = (e: unknown) => {
  if (!(e instanceof NoteError)) throw e;
};

export const addToList = (c: Where, body: any, edit: Edit): Promise<void> => edit(known(c, body?.list), (t) => listAdded(t, body?.title, body?.due));
