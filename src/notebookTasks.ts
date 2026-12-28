// SPDX-License-Identifier: GPL-3.0-or-later
// The Tasks page of the notebook: every synced list together, read from the lists' own notes (tasks/sync.ts). What is
// ticked or added there goes into those notes, and the next refresh sends it to Google.

import { promises as fs } from 'node:fs';
import type { AgendaTask } from './agenda.ts';
import type { Config } from './config.ts';
import { localDate } from './dates.ts';
import { plain, todayNote } from './notebook.ts';
import { dayWho, noteAgenda, taskMarked, taskTicked } from './notebookDay.ts';
import { NoteError } from './noteEditor.ts';
import { parseTaskLine, updateTaggedLine } from './tasks/lines.ts';
import { MIRROR, OTHERS } from './tasks/sync.ts';
import { mirrorNote, vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';
import { lineWith, splitWith, type With, withOne } from './whoWith.ts';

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
  /** Its words as the note has them, when links or signs make them other than the title: what is changed. */
  raw?: string;
  /** Its own page, for a Linear issue. */
  url?: string;
  /** It comes back by itself: only its tick is taken from the vault (tasks/merge.ts). */
  repeats?: true;
  /** Who it's with (whoWith.ts). */
  with?: With;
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
  // One marked `- [-]` only waits for the refresh to delete it.
  let leaving = false;
  for (const line of findSection(note, MIRROR)?.lines ?? []) {
    const t = /^\s/.test(line) ? null : parseTaskLine(line);
    if (t) leaving = t.cancelled === true;
    if (leaving) continue;
    if (t?.title) {
      out.push({ ...(t.id ? { id: t.id } : {}), title: plain(t.title), list, ...(t.due ? { due: t.due } : {}), checked: t.checked,
        ...(plain(t.title) !== t.title ? { raw: t.title } : {}), ...(t.recurring ? { repeats: true } : {}), ...(t.with ? { with: t.with } : {}) });
    } else if (/^\s+>/.test(line) && out.length) {
      const last = out.at(-1)!;
      const text = line.replace(/^\s+> ?/, '');
      last.details = last.details === undefined ? text : `${last.details}\n${text}`;
    }
  }
  for (const line of findSection(note, OTHERS)?.lines ?? []) {
    const t = parseTaskLine(line);
    const from = t && FROM.exec(t.title);
    const its = splitWith(from ? t.title.slice(0, from.index) : '');
    if (t?.id && from && !t.cancelled) out.push({ id: t.id, title: plain(its.text), list, checked: t.checked, from: { note: `${from[1]}.md`, name: from[2] }, ...(its.with ? { with: its.with } : {}) });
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
    ...(agenda ?? []).filter((t) => !inLists.has(t.id)).map((t): PageTask => ({ id: t.id, title: t.title, list: '', listName: t.list, due: t.due, checked: t.checked, ...(t.url ? { url: t.url } : {}), ...(t.with ? { with: t.with } : {}) })),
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
export const listTicked = (note: string, id: unknown, title: unknown, checked: unknown): string =>
  listMarked(note, id, title, typeof checked === 'boolean' ? (checked ? 'x' : ' ') : undefined);

/** The same, with any mark: `-` for the refresh to delete it in Google. */
export function listMarked(note: string, id: unknown, title: unknown, mark: 'x' | ' ' | '-' | undefined): string {
  for (const name of [MIRROR, OTHERS]) {
    const lines = findSection(note, name)?.lines ?? [];
    const at = lines.findIndex((l) => {
      const t = /^\s/.test(l) ? null : parseTaskLine(l);
      return t?.id && t.id === id && !t.cancelled && plain(splitWith(t.title.replace(FROM, '')).text) === title;
    });
    if (at < 0 || !mark) continue;
    if (mark === '-' && parseTaskLine(lines[at])!.recurring) throw new NoteError('This task repeats: it is deleted in Google Tasks.');
    lines[at] = lines[at].replace(/^([-*+] )\[[ xX]\]/, `$1[${mark}]`);
    return replaceSection(note, name, lines)!;
  }
  throw new NoteError('This task has just changed in the note. Try again.');
}

/** A task's words and day as they are written, when they can be. */
function written(title: unknown, due: unknown): { text: string; due: string | null; with?: With } {
  // "Call back @[[Ana]]": who it's with can be typed too.
  const its = splitWith(String(title ?? '').replace(/\s+/g, ' ').replace(/%+/g, '%').trim());
  const text = its.text.trim();
  if (!text) throw new NoteError('Write the task first.');
  if (due && (typeof due !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(due) || localDate(new Date(`${due}T12:00:00`)) !== due)) throw new NoteError('This is not a day.');
  const day = (due as string) || null;
  const back = parseTaskLine(`- [ ] ${text}${day ? ` 📅 ${day}` : ''}`);
  // These mean something to the sync: they would not stay in the title.
  if (back?.title !== text || back.due !== day) throw new NoteError('A task can’t have 📅, 🔁 or #gtask/ in its text.');
  return { text, due: day, ...(its.with ? { with: its.with } : {}) };
}

/** The list's note with a task's words and day changed, when its line still says `was`. */
export function listChanged(note: string, id: unknown, was: { title?: unknown; due?: unknown } | undefined, title: unknown, due: unknown): string {
  const lines = findSection(note, MIRROR)?.lines ?? [];
  const at = lines.findIndex((l) => {
    const t = /^\s/.test(l) ? null : parseTaskLine(l);
    return t?.id && t.id === id && t.title === was?.title && (t.due ?? '') === (was?.due ?? '');
  });
  if (at < 0) throw new NoteError('This task has just changed in the note. Try again.');
  if (parseTaskLine(lines[at])!.recurring) throw new NoteError('This task repeats: its words and days are changed in Google Tasks.');
  const to = written(title, due);
  lines[at] = updateTaggedLine(lines[at], { title: to.text, due: to.due, ...(to.with ? { with: to.with.who.reduce(withOne, parseTaskLine(lines[at])!.with) } : {}) });
  return replaceSection(note, MIRROR, lines)!;
}

/** The list's note with one more task at the end. */
export function listAdded(note: string, title: unknown, due: unknown): string {
  const lines = findSection(note, MIRROR)?.lines;
  if (!lines) throw new NoteError('The note of this list has lost its markers. Vault check, in Settings, can put them back.');
  const to = written(title, due);
  return replaceSection(note, MIRROR, [...lines, lineWith(`- [ ] ${to.text}${to.due ? ` 📅 ${to.due}` : ''}`, to.with)])!;
}

type Edit = (note: string, to: (now: string) => string) => Promise<void>;

/** Ticks a task in its list and, when it's there too, in the day: the two say the same without waiting for the refresh. */
export async function tickInList(c: Where, body: any, now: Date, edit: Edit): Promise<void> {
  await edit(known(c, body?.list), (t) => listTicked(t, body.id, body.title, body.checked));
  const day = todayNote(c, now);
  // The day keeps the words it was written with until the refresh.
  const there = noteAgenda(await read(c, day), localDate(now), '00:00')?.tasks.find((t) => t.id === body.id);
  if (there) await edit(day, (t) => taskTicked(t, body.id, there.title, body.checked)).catch(expected);
}

/**
 * The same from the day: the tick there is the one that counts. `past`: another day's, whose task's number may be
 * another task's by now, so its list only follows when the words are the same too.
 */
export async function tickInDay(c: Where, body: any, day: string, edit: Edit, past = false): Promise<void> {
  await edit(day, (t) => taskTicked(t, body.id, body.title, body.checked));
  for (const l of c.taskLists) {
    const note = mirrorNote(c.vault, l.note);
    const there = listTasks(await read(c, note), l.key).find((t) => t.id === body.id && (!past || [t.title, t.raw].includes(body.title)));
    if (!there) continue;
    return void (await edit(note, (t) => listTicked(t, body.id, there.title, body.checked)).catch(expected));
  }
}

/** The list's note with other people on a task's line. */
export function listWho(note: string, id: unknown, title: unknown, to: (w: With | undefined) => With | undefined): string {
  const lines = findSection(note, MIRROR)?.lines ?? [];
  const at = lines.findIndex((l) => {
    const t = /^\s/.test(l) ? null : parseTaskLine(l);
    return t?.id && t.id === id && plain(t.title) === title;
  });
  if (at < 0) throw new NoteError('This task has just changed in the note. Try again.');
  lines[at] = lineWith(lines[at], to(parseTaskLine(lines[at])!.with));
  return replaceSection(note, MIRROR, lines)!;
}

/**
 * Changes who an event of a day is with (`body.event`: its key), or a task, in its list and in the day. Returns them as
 * they are now. The refresh gives them to the next times of what repeats.
 */
export async function changeWho(c: Where, body: any, day: string, now: Date, edit: Edit, to: (w: With | undefined) => With | undefined): Promise<With | undefined> {
  let after: With | undefined;
  const and = (w: With | undefined) => (after = to(w));
  if (typeof body?.event === 'string') {
    await edit(day, (t) => dayWho(t, { event: body.event }, and));
    return after;
  }
  const inDay = noteAgenda(await read(c, day), localDate(now), '00:00')?.tasks.find((t) => t.id === body?.id);
  for (const l of c.taskLists) {
    const note = mirrorNote(c.vault, l.note);
    const there = listTasks(await read(c, note), l.key).find((t) => t.id === body?.id);
    if (!there) continue;
    if (there.from) throw new NoteError('This task is written in another note: say there who it is with.');
    await edit(note, (t) => listWho(t, there.id, there.title, and));
    if (inDay) await edit(day, (t) => dayWho(t, { id: inDay.id, title: inDay.title }, () => after)).catch(expected);
    return after;
  }
  await edit(day, (t) => dayWho(t, { id: body?.id, title: body?.title }, and));
  return after;
}

/** Marks a task to be deleted in Google by the refresh, in its list and in the day; without a list, from the day. */
export async function deleteTask(c: Where, body: any, now: Date, edit: Edit): Promise<void> {
  const day = todayNote(c, now);
  const inDay = async () => noteAgenda(await read(c, day), localDate(now), '00:00')?.tasks.find((t) => t.id === body?.id);
  const repeats = 'This task repeats: it is deleted in Google Tasks.';
  if (body?.list) {
    await edit(known(c, body.list), (t) => listMarked(t, body.id, body.title, '-'));
    const there = await inDay();
    if (there) await edit(day, (t) => taskMarked(t, body.id, there.title, '-')).catch(expected);
    return;
  }
  const there = await inDay();
  if (there?.recurring) throw new NoteError(repeats);
  // The list first: it knows of a task that repeats, which the day may not say.
  for (const l of c.taskLists) {
    const note = mirrorNote(c.vault, l.note);
    const listed = there && listTasks(await read(c, note), l.key).find((t) => t.id === body.id);
    if (!listed) continue;
    if (listed.repeats) throw new NoteError(repeats);
    await edit(note, (t) => listMarked(t, body.id, listed.title, '-')).catch(expected);
    break;
  }
  await edit(day, (t) => taskMarked(t, body?.id, body?.title, '-'));
}

/** The second place only follows the first, which has the tick: the refresh joins them. */
const expected = (e: unknown) => {
  if (!(e instanceof NoteError)) throw e;
};

export const changeInList = (c: Where, body: any, edit: Edit): Promise<void> => edit(known(c, body?.list), (t) => listChanged(t, body?.id, body?.was, body?.title, body?.due));

/** What the lists' notes say of each task now, by its number. */
export async function listedTasks(c: Where): Promise<Map<string, PageTask>> {
  const all = await Promise.all(c.taskLists.map(async (l) => listTasks(await read(c, mirrorNote(c.vault, l.note)), l.key)));
  return new Map(all.flat().flatMap((t) => (t.id ? [[t.id, t] as const] : [])));
}

/** A task of the day. `said`: its words in the day's note, when the list now has others. `pen`: what changes it, in its list. */
export type DayTask = AgendaTask & { said?: string; pen?: { list: string; title: string; due?: string; repeats?: true } };

/**
 * Today's tasks with what their lists say of them now: the day keeps the old words and day until the refresh. One left for
 * later, or without a day, isn't today's any more. The phone app does the same (TaskPage.inDay).
 */
export function tasksNow(tasks: AgendaTask[], listed: Map<string, PageTask>, today: string): DayTask[] {
  return tasks.flatMap((t): DayTask[] => {
    const l = listed.get(t.id);
    if (!l || l.from) return [t];
    if (!t.checked && !l.repeats && (!l.due || l.due > today)) return [];
    const { with: _, ...its } = t;
    return [{ ...its, ...(l.with ? { with: l.with } : {}), ...(t.title === l.title ? {} : { title: l.title, said: t.title }), ...(l.repeats || !l.due ? {} : { due: l.due }),
      ...(t.checked || l.checked ? {} : { pen: { list: l.list, title: l.raw ?? l.title, ...(l.due ? { due: l.due } : {}), ...(l.repeats ? { repeats: true } : {}) } }) }];
  });
}

export const addToList = (c: Where, body: any, edit: Edit): Promise<void> => edit(known(c, body?.list), (t) => listAdded(t, body?.title, body?.due));
