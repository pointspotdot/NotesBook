// SPDX-License-Identifier: GPL-3.0-or-later
// The week's page: the weekly review's own note (review.ts), shown with its days as cards and its stalled projects with
// buttons. What it shows is what the note says; a button does what its box in the note would do at the next refresh.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { localDate } from './dates.ts';
import { texts } from './i18n.ts';
import { type Cover, dayWords, entries, linkedNotes, MEDIA_KINDS, pictures } from './notebook.ts';
import { waiting } from './notebookInbox.ts';
import { type Named, namesIn } from './notebookPeople.ts';
import { type PageTask, readTaskPage } from './notebookTasks.ts';
import { NoteError } from './noteEditor.ts';
import { addUpdate, projectAfter } from './projects.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { weekIn as readWeekIn, weekOf as readWeekOf } from './settings/static/page/week.js';
import { readProperty } from './vault/frontmatter.ts';

export interface WeekDates { n: number; from: string; to: string }
interface Piece { text: string; note?: string }
export interface WeekProject { note: string; name: string; says: string; about: { name: string; text: string }[]; did?: string; asked?: 'pause' | 'finish' | 'update'; update?: string }
export interface Week extends WeekDates {
  numbers: string[];
  /** `words`: the first ones written in the day's note. */
  days: { date: string; note?: string; events: number; tasks: number; making: boolean; words?: string }[];
  /** The Linear issues finished in it. */
  issues: { issue: string; url: string; title: string; day: string }[];
  /** Whether the review says what is to clear. */
  clears: boolean;
  inboxes: { name: string; count: number }[];
  overdue: { title: string; list: string; due: string }[];
  unread?: string;
  next: { day?: string; says: Piece[] }[] | null;
  stalled: WeekProject[];
  habits: { name: string; strip: string; done: number; of: number; more: string }[];
  /** `kind`: a title's, as its note says it. */
  cards: { name: string; note?: string; made?: true; says: string; kind?: string; picture?: Cover }[];
}
export const weekIn = readWeekIn as (text: string, name: string) => Week | null;
export const weekOf = readWeekOf as (name: string) => WeekDates | null;

type C = Pick<Config, 'vaultPath' | 'vault' | 'taskLists' | 'language' | 'stateDir'>;
const folderOf = (c: Pick<Config, 'vault'>) => c.vault.reviewsFolder.split(/[\\/]/).filter(Boolean).join('/');
const nameOf = (note: string) => path.posix.basename(note).replace(/\.md$/i, '');
const read = (c: Pick<Config, 'vaultPath'>, note: string) => fs.readFile(path.join(c.vaultPath, note), 'utf8').catch(() => '');

/** Whether a note has the week's page. */
export const isWeek = (c: Pick<Config, 'vault'>, note: string, text: string): boolean =>
  folderOf(c) !== '' && path.posix.dirname(note).normalize('NFC') === folderOf(c).normalize('NFC') && weekIn(text, nameOf(note)) !== null;

/** Every week's review, the oldest first. */
export async function weekNotes(c: Pick<Config, 'vaultPath' | 'vault'>): Promise<string[]> {
  const folder = folderOf(c);
  if (!folder) return [];
  return (await entries(path.join(c.vaultPath, folder))).filter((e) => e.isFile() && /\.md$/i.test(e.name) && weekOf(e.name)).map((e) => `${folder}/${e.name}`).sort();
}

/** What is still to clear now: the notes in the inboxes, and the tasks late. */
async function toClear(c: C, now: Date): Promise<{ date: string; notes: number; overdue: (Omit<PageTask, 'with'> & { listName: string; with?: Named })[] }> {
  const [notes, tasks] = await Promise.all([waiting(c), readTaskPage(c, now)]);
  const names = new Map(tasks.lists.map((l) => [l.key, l.name]));
  return { date: tasks.date, notes, overdue: (await namesIn(c, tasks.overdue.filter((t) => !t.checked))).map((t) => ({ ...t, listName: t.listName ?? names.get(t.list) ?? '' })) };
}

export interface WeekPage extends Week {
  /** The reviews beside this one. */
  before?: string;
  after?: string;
  /** For the last one: what is still to clear now, whatever it was when the note was written. */
  now?: Awaited<ReturnType<typeof toClear>>;
}

export async function readWeek(c: C, note: string, now: Date): Promise<WeekPage> {
  const text = await read(c, note);
  if (!isWeek(c, note, text)) throw new NoteError('This is not a week’s review.');
  const week = weekIn(text, nameOf(note))!;
  const all = await weekNotes(c);
  const at = all.indexOf(note);
  for (const d of week.days) {
    const said = d.note ? dayWords(await read(c, `${d.note}.md`)) : '';
    if (said) d.words = said;
  }
  // A title is linked by its name or its path: its note, with its picture.
  const found = await linkedNotes(c, note, week.cards.map((x) => (x.note ? `[[${x.note}]]` : '')).join('\n'));
  const key = (s: string) => s.replace(/\.md$/i, '').normalize('NFC').toLowerCase();
  const byName = new Map(found.flatMap((n) => [[key(n.name), n.note], [key(n.note), n.note]] as const));
  const notes = await Promise.all(found.map(async (n) => ({ note: n.note, text: await read(c, n.note) })));
  const covers = await pictures(c, notes);
  const t = texts(c.language ?? 'en');
  const kinds = new Map(notes.map((n) => [n.note, mediaType(readProperty(n.text, mediaKeys(t).type) ?? '', t)]));
  for (const x of week.cards) {
    const its = x.note && byName.get(key(x.note));
    if (its) x.note = its;
    else delete x.note;
    if (its && covers[its]) x.picture = covers[its];
    const type = its && !x.made ? kinds.get(its) : null;
    if (type) x.kind = MEDIA_KINDS[t.mediaTypes.indexOf(type)];
  }
  const last = at === all.length - 1;
  return { ...week, ...(at > 0 ? { before: all[at - 1] } : {}), ...(at >= 0 && !last ? { after: all[at + 1] } : {}), ...(last && week.clears ? { now: await toClear(c, now) } : {}) };
}

/** The last review, for Home. `ready`: its week isn't over, or was over yesterday; `left`: how much there is to clear then. */
export async function lastWeek(c: C, now: Date): Promise<(WeekDates & { note: string; ready: boolean; left: number }) | null> {
  const note = (await weekNotes(c)).at(-1);
  if (!note) return null;
  const week = weekOf(nameOf(note))!;
  const yesterday = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12));
  const ready = week.to >= yesterday;
  const clear = ready && weekIn(await read(c, note), nameOf(note))?.clears ? await toClear(c, now) : null;
  return { ...week, note, ready, left: clear ? clear.notes + clear.overdue.length : 0 };
}

const PROJECT = /^[-*] \[\[([^\]|]+)(?:\|[^\]]*)?\]\]/;
const BOX = { pause: /^(\s+)[-*] \[.\] (?:pause|pausar)\s*$/i, finish: /^(\s+)[-*] \[.\] (?:finish|terminar)\s*$/i, update: /^(\s+)[-*] (?:update|atualiza[çc][ãa]o):.*$/i };

/** The review with a stalled project's line saying what was done to it, as review.ts leaves it. Null when the line isn't there. */
export function projectSaid(text: string, project: string, action: keyof typeof BOX, said: string): string | null {
  const lines = text.split('\n');
  let own = false;
  for (const [i, raw] of lines.entries()) {
    const line = raw.replace(/\r$/, '');
    const p = PROJECT.exec(line);
    if (p) own = p[1] === project;
    else if (!/^\s/.test(line)) own = false;
    const m = own ? BOX[action].exec(line) : null;
    if (!m) continue;
    lines[i] = `${m[1]}- ${said}${raw.endsWith('\r') ? '\r' : ''}`;
    return lines.join('\n');
  }
  return null;
}

/** Pauses or finishes a stalled project, or adds an update to it, from its line in a week's review. */
export async function weekProject(c: C, body: any, now: Date, edit: (note: string, to: (now: string) => string) => Promise<void>): Promise<void> {
  const { note, project, action } = body ?? {};
  const gone = () => new NoteError('This project is not in the review any more.');
  const review = typeof note === 'string' ? await read(c, note) : '';
  const week = typeof note === 'string' && isWeek(c, note, review) ? weekIn(review, nameOf(note)) : null;
  if (!week?.stalled.some((p) => p.note === project) || !Object.hasOwn(BOX, action)) throw gone();
  const t = texts(c.language ?? 'en');
  const today = localDate(now);
  const day = t.dayMonth(today);
  const update = String(body.text ?? '').replace(/\s+/g, ' ').trim();
  if (action === 'update' && !update) throw new NoteError('Write something first.');
  const said = action === 'update' ? `*${t.updated(day)}:* ${update}` : `[x] ${action === 'pause' ? t.projectPaused(day) : t.projectFinished(day)}`;
  if (projectSaid(review, project, action, said) === null) throw gone();
  await edit(`${project}.md`, (text) => {
    const after = action === 'update' ? addUpdate(text, { date: today, text: update }, t.updatesHeading) : projectAfter(text, action, today, { paused: t.statusPaused, finished: t.statusFinished });
    if (after === null) throw new NoteError('This project is not in progress any more.');
    return after;
  });
  await edit(note, (text) => projectSaid(text, project, action, said) ?? text);
}
