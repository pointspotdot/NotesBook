// SPDX-License-Identifier: GPL-3.0-or-later
// A divider kept as an area, such as an association or a job: what's coming, what's in its inbox, its projects and
// roles, its events, meetings, texts and ideas. The folders' names say what each one is for (sectionOf); the notes stay
// where they are.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import type { Config } from './config.ts';
import { localDate } from './dates.ts';
import {
  type Chapter, type NoteItem, type Section, type Where, byName, createIn, dateInName, dateSaid, entries, fold, folderLabel, isDate, isNote,
  item, moveNote, mustBeDivider, newestFirst, present, said, sectionOf, sheetLines,
} from './notebook.ts';
import { readTaskPage } from './notebookTasks.ts';
import { openTasks, taskSaid, withTask } from './roleTasks.ts';
import { NoteError } from './noteEditor.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import type { Make } from './notebookMakes.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

export interface DatedNote extends NoteItem {
  /** YYYY-MM-DD: in its name, or in its properties. */
  date?: string;
  time?: string;
  place?: string;
  cancelled?: boolean;
  /** The first thing written in it, for one that went by. */
  says?: string;
}

/** A project or a role: a folder with its notes, or a single note. */
export interface AreaCard {
  name: string;
  /** Its main note: the one with the folder's name. */
  note?: string;
  /** What the main note says before its first heading. */
  says?: string;
  /** When any of its notes last changed. */
  changed?: string;
  notes: NoteItem[];
  /** Its folder; none when it's a single note. */
  folder?: string;
  /** The tasks open in its main note. */
  toDo?: number;
}

/** What can be made here, each in its own folder. */
export const MADE = ['events', 'meetings', 'writing', 'ideas'] as const;
export type Made = (typeof MADE)[number];

export interface Area {
  folder: string;
  /** '' when the divider itself is the area. */
  name: string;
  /** Its main note: the one with its folder's name. */
  main?: string;
  /** The other notes in its own folder. */
  notes: NoteItem[];
  coming: DatedNote[];
  inbox: DatedNote[];
  projects: AreaCard[];
  roles: AreaCard[];
  events: DatedNote[];
  meetings: DatedNote[];
  writing: DatedNote[];
  ideas: DatedNote[];
  makes: Made[];
  /** Where a note of the inbox can go. */
  places: { folder: string; name: string }[];
  /** The folder of its events, where those waiting in the inbox go together. */
  eventsIn?: string;
}

export interface AreaPage {
  areas: Area[];
  /** The notes in no area. */
  others: Chapter[];
  /** The task lists with the name of the divider, an area, a project or a role, that have something to do. */
  tasks: { list: string; name: string; open: number }[];
}

const label = (rel: string) => folderLabel(path.posix.basename(rel)).name;
const same = (s: string) => fold(folderLabel(s).name);

/** A folder's own folders and notes, and all that's under it. */
export async function inside(vault: string, dir: string): Promise<{ folders: string[]; notes: string[] }> {
  const all = await entries(path.join(vault, dir));
  const named = (what: typeof all) => what.map((e) => (dir ? `${dir}/${e.name}` : e.name)).sort(byName);
  return { folders: named(all.filter((e) => e.isDirectory())), notes: named(all.filter((e) => e.isFile() && isNote(e.name))) };
}
export async function under(vault: string, dir: string): Promise<{ folders: string[]; notes: string[] }> {
  const own = await inside(vault, dir);
  const all = { folders: [] as string[], notes: own.notes };
  for (const f of own.folders) {
    const more = await under(vault, f);
    all.folders.push(f, ...more.folders);
    all.notes.push(...more.notes);
  }
  return all;
}

/** The areas in a divider, each with the folder of each section: a folder is one when a folder in it is a section. */
async function findAreas(vault: string, divider: string): Promise<{ areas: { folder: string; notes: string[]; sections: Map<Section, string[]> }[]; others: Map<string, string[]> }> {
  const areas: Awaited<ReturnType<typeof findAreas>>['areas'] = [];
  const others = new Map<string, string[]>();
  const visit = async (dir: string) => {
    const { folders, notes } = await inside(vault, dir);
    const sections = new Map<Section, string[]>();
    for (const f of folders) {
      const s = sectionOf(path.posix.basename(f));
      if (s) sections.set(s, [...(sections.get(s) ?? []), f]);
    }
    if (sections.size) areas.push({ folder: dir, notes, sections });
    else if (notes.length) others.set(dir.split('/').slice(1).map((f) => folderLabel(f).name).join(' / '), notes);
    for (const f of folders) if (!sectionOf(path.posix.basename(f))) await visit(f);
  };
  await visit(divider);
  return { areas, others };
}

export const itemsOf = async (vault: string, notes: string[]) => (await Promise.all(notes.map((n) => item(vault, n)))).filter(present);

/** Notes with their day, hour and place, when they say them. */
export async function datedNotes(c: Where, notes: string[]): Promise<DatedNote[]> {
  const p = c.vault.propertyNames;
  return Promise.all((await itemsOf(c.vaultPath, notes)).map(async (n) => {
    const t = await fs.readFile(path.join(c.vaultPath, n.note), 'utf8').catch(() => '');
    const date = dateInName(n.name) ?? dateSaid(c, t);
    const [time, place] = [said(t, p.eventTime), said(t, p.eventPlace)];
    return {
      ...n,
      // The day is shown apart.
      name: (date && n.name.replace(date, '').replace(/^[\s_.–-]+|[\s_–-]+$/g, '')) || n.name,
      ...(date ? { date } : {}), ...(time ? { time } : {}), ...(place ? { place } : {}),
      ...(said(t, p.eventStatus) === p.cancelled ? { cancelled: true } : {}),
    };
  }));
}
/** The first to come first. */
export const soonest = (x: DatedNote, y: DatedNote) => (x.date ?? '').localeCompare(y.date ?? '') || (x.time ?? '').localeCompare(y.time ?? '') || byName(x.name, y.name);
/** The last one first; one without a day by when it changed. */
export const latest = (a: DatedNote, b: DatedNote) => (b.date ?? localDate(new Date(b.changed))).localeCompare(a.date ?? localDate(new Date(a.changed))) || newestFirst(a, b);

export async function readArea(c: Where & Pick<Config, 'taskLists'>, divider: string, now: Date): Promise<AreaPage> {
  if (!(await mustBeDivider(c, divider))) return { areas: [], others: [], tasks: [] };
  const vault = c.vaultPath;
  const today = localDate(now);
  const items = (notes: string[]) => itemsOf(vault, notes);
  const text = (note: string) => fs.readFile(path.join(vault, note), 'utf8').catch(() => '');
  const card = async (dir: string): Promise<AreaCard> => {
    const notes = (await items((await under(vault, dir)).notes)).sort(newestFirst);
    const name = label(dir);
    const main = notes.find((n) => path.posix.dirname(n.note) === dir && same(n.name) === fold(name));
    return { name, folder: dir, ...(main ? await about(main) : {}), ...(notes[0] ? { changed: notes[0].changed } : {}), notes: notes.filter((n) => n !== main) };
  };
  const about = async (n: NoteItem) => {
    const its = await text(n.note);
    const [first] = sheetLines(its, folderLabel(n.name).name).lines;
    const toDo = openTasks(its);
    return { note: n.note, ...(toDo ? { toDo } : {}), ...(first && (!first.as || first.as === 'quote') ? { says: first.text } : {}) };
  };
  const cards = async (dirs: string[]) => {
    const out: AreaCard[] = [];
    for (const dir of dirs) {
      const own = await inside(vault, dir);
      for (const f of own.folders) out.push(await card(f));
      for (const n of await items(own.notes)) out.push({ name: folderLabel(n.name).name, ...(await about(n)), changed: n.changed, notes: [] });
    }
    return out;
  };
  const past = (list: DatedNote[]) => Promise.all(list.filter((n) => !n.date || n.date < today).sort(latest).map(async (n) => {
    const first = sheetLines(await text(n.note), n.name).lines.find((l) => l.as !== 'head');
    return { ...n, ...(first ? { says: first.text } : {}) };
  }));

  const found = await findAreas(vault, divider);
  const areas: Area[] = [];
  for (const a of found.areas) {
    const dirs = (s: Section) => a.sections.get(s) ?? [];
    const read = async (s: Section) => datedNotes(c, (await Promise.all(dirs(s).map((d) => under(vault, d)))).flatMap((u) => u.notes));
    const all = { inbox: await read('inbox'), projects: await read('projects'), roles: await read('roles'), events: await read('events'), meetings: await read('meetings'), writing: await read('writing'), ideas: await read('ideas') };
    const own = await items(a.notes);
    const main = own.find((n) => same(n.name) === fold(label(a.folder)));
    const places = await placesIn(vault, a.folder, a.sections);
    areas.push({
      folder: a.folder,
      name: a.folder === divider ? '' : label(a.folder),
      ...(main ? { main: main.note } : {}),
      notes: own.filter((n) => n !== main),
      coming: Object.values(all).flat().filter((n) => n.date && n.date >= today).sort(soonest),
      inbox: all.inbox.sort((x, y) => (x.date ?? '').localeCompare(y.date ?? '') || newestFirst(x, y)),
      projects: await cards(dirs('projects')),
      roles: await cards(dirs('roles')),
      events: await past(all.events), meetings: await past(all.meetings), writing: await past(all.writing), ideas: await past(all.ideas),
      makes: MADE.filter((k) => a.sections.has(k)),
      places,
      ...(a.sections.has('events') ? { eventsIn: a.sections.get('events')![0] } : {}),
    });
  }
  const others: Chapter[] = [];
  for (const [name, notes] of found.others) others.push({ name, notes: (await items(notes)).sort(newestFirst) });

  const called = new Set([divider, ...areas.flatMap((a) => [a.name, ...a.projects.map((x) => x.name), ...a.roles.map((x) => x.name)])].filter(Boolean).map(same));
  const t = c.taskLists.length ? await readTaskPage(c as Config, now) : null;
  const open = [...(t?.overdue ?? []), ...(t?.today ?? []), ...(t?.next ?? []), ...(t?.noDate ?? [])].filter((x) => !x.checked);
  const tasks = (t?.lists ?? []).filter((l) => called.has(same(l.name)))
    .map((l) => ({ list: l.key, name: l.name, open: open.filter((x) => x.list === l.key).length })).filter((l) => l.open);
  return { areas, others: others.sort((a, b) => byName(a.name, b.name)), tasks };
}

/** An area's inbox. */
export interface AreaInbox {
  /** The area's folder, and its name: '' when the divider itself is the area. */
  area: string;
  name: string;
  notes: DatedNote[];
  waiting: number;
  places: { folder: string; name: string }[];
  /** Where a note with a day goes most often. */
  eventsIn?: string;
}

/** Where a note of an area's inbox can go: the folders of its other parts, and those in them. */
async function placesIn(vault: string, area: string, sections: Map<Section, string[]>): Promise<Area['places']> {
  const places: Area['places'] = [];
  for (const [s, list] of sections) {
    if (s === 'inbox') continue;
    for (const d of list) {
      for (const f of [d, ...(await under(vault, d)).folders]) places.push({ folder: f, name: f.slice(area.length + 1).split('/').map((x) => folderLabel(x).name).join(' / ') });
    }
  }
  return places;
}

/** The inboxes of a divider's areas, without the folders in `not`. Without `whole`, only how many notes wait in each. */
export async function areaInboxes(c: Where, divider: string, not: string[], whole = true): Promise<AreaInbox[]> {
  const out: AreaInbox[] = [];
  for (const a of (await findAreas(c.vaultPath, divider)).areas) {
    const dirs = (a.sections.get('inbox') ?? []).filter((d) => !not.includes(d));
    if (!dirs.length) continue;
    const files = (await Promise.all(dirs.map((d) => under(c.vaultPath, d)))).flatMap((u) => u.notes);
    out.push({
      area: a.folder, name: a.folder === divider ? '' : label(a.folder), waiting: files.length,
      notes: whole ? (await datedNotes(c, files)).sort((x, y) => (x.date ?? '').localeCompare(y.date ?? '') || newestFirst(x, y)) : [],
      places: whole ? await placesIn(c.vaultPath, a.folder, a.sections) : [],
      ...(a.sections.has('events') ? { eventsIn: a.sections.get('events')![0] } : {}),
    });
  }
  return out;
}

/** The areas of a divider and the folders of each part, for the phone app to show the same page. */
export interface PhoneArea { folder: string; name: string; sections: Partial<Record<Section, string[]>> }
export const phoneAreas = async (c: Where, divider: string): Promise<PhoneArea[]> =>
  (await findAreas(c.vaultPath, divider)).areas.map((a) => ({ folder: a.folder, name: a.folder === divider ? '' : label(a.folder), sections: Object.fromEntries(a.sections) }));

/** The template of each kind of note, by its name in the templates folder, in either language. */
const TEMPLATES: Record<Made, RegExp> = {
  events: /^(event|evento)$/i, meetings: /^(meeting|reuni[ãa]o)$/i, writing: /^(text|writing|texto)$/i, ideas: /^(idea|ideia)$/i,
};

/** A template by its name in the templates folder. */
export async function templateNamed(c: Where, is: RegExp): Promise<string | undefined> {
  const folder = c.vault.templatesFolder.split(/[\\/]/).filter(Boolean).join('/');
  return folder ? (await inside(c.vaultPath, folder)).notes.find((n) => is.test(folderLabel(path.posix.basename(n).replace(/\.md$/i, '').normalize('NFC')).name)) : undefined;
}

/** What addToArea makes, for the phone app. */
export async function areaMakes(c: Where, divider: string): Promise<Make[]> {
  const { areas } = await findAreas(c.vaultPath, divider);
  const out: Make[] = [];
  for (const a of areas) for (const kind of MADE) {
    const folder = a.sections.get(kind)?.[0];
    if (!folder) continue;
    const template = await templateNamed(c, TEMPLATES[kind]);
    const day = kind === 'events' || kind === 'meetings';
    out.push({ kind, ...(areas.length > 1 ? { group: label(a.folder) } : {}), folder, ...(template ? { template } : {}), ...(day ? { dated: true, day: [c.vault.propertyNames.eventDate] } : {}) });
  }
  return out;
}

async function areaOf(c: Where, divider: unknown, area: unknown) {
  const top = await mustBeDivider(c, divider);
  const known = top ? (await findAreas(c.vaultPath, top)).areas.find((a) => a.folder === area) : undefined;
  if (!known) throw new NoteError('This folder is not in the vault any more.');
  return known;
}

/** Makes an event, a meeting, a text or an idea in its folder, from its template if there is one. Returns its path. */
export async function addToArea(c: Where, body: any, now: Date): Promise<string> {
  const kind = MADE.find((k) => k === body?.kind);
  const dir = kind && (await areaOf(c, body.divider, body.area)).sections.get(kind)?.[0];
  if (!dir) throw new NoteError('This folder is not in the vault any more.');
  const title = safeName(typeof body.title === 'string' ? body.title : '').replace(/^[\s.]+/, '');
  if (!title) throw new NoteError('Give the note a name.');
  const day = kind === 'events' || kind === 'meetings' ? String(body.date ?? '') : '';
  if ((kind === 'events' || kind === 'meetings') && !isDate(day)) throw new NoteError('Choose the day.');

  const file = await templateNamed(c, TEMPLATES[kind]);
  const template = file ? await fs.readFile(path.join(c.vaultPath, file), 'utf8') : '';
  const formats = templateFormats(await fs.readFile(templatesJsonPath(c.vaultPath), 'utf8').catch(() => null));
  const key = c.vault.propertyNames.eventDate;
  return createIn(c, dir, day ? `${day} ${title}` : title, (name) => {
    const text = fillTemplate(template, { title: name, date: day || localDate(now), now, ...formats });
    if (!day || readProperty(text, key) === day) return text;
    return setOrAddProperties(text, { [key]: day }) ?? `---\n${key}: ${day}\n---\n${text}`;
  });
}

/** Makes a note in a role's folder, or adds a task to the role's own note, which is made if it has none. Returns the note's path. */
export async function addToRole(c: Where & Pick<Config, 'language'>, body: any, edit: (note: string, to: (now: string) => string) => Promise<void>): Promise<string> {
  const gone = () => new NoteError('This folder is not in the vault any more.');
  // Its folder, or its note when that is all it is.
  const role = body?.role;
  let own: { folder: string; name: string; main?: string } | undefined;
  for (const dir of (await areaOf(c, body?.divider, body?.area)).sections.get('roles') ?? []) {
    const { folders, notes } = await inside(c.vaultPath, dir);
    if (notes.includes(role)) own = { folder: '', name: '', main: role };
    if (folders.includes(role)) own = { folder: role, name: label(role), main: (await inside(c.vaultPath, role)).notes.find((n) => same(path.posix.basename(n).replace(/\.md$/i, '')) === fold(label(role))) };
  }
  if (!own) throw gone();
  if (body.kind === 'note') {
    const title = safeName(typeof body.title === 'string' ? body.title : '').replace(/^[\s.]+/, '');
    if (!title) throw new NoteError('Give the note a name.');
    if (!own.folder) throw gone();
    return createIn(c, own.folder, title, () => '');
  }
  const task = taskSaid(body.title);
  if (!task) throw new NoteError('Write something first.');
  if (!own.main) return createIn(c, own.folder, own.name, () => withTask('', task, c.language));
  await edit(own.main, (text) => withTask(text, task, c.language));
  return own.main;
}

/** Moves a note from an area's inbox to one of its folders. Returns its new path. */
export async function sortInArea(c: Where, body: any): Promise<string> {
  const a = await areaOf(c, body?.divider, body?.area);
  const all = async (dirs: string[]) => Promise.all(dirs.map((d) => under(c.vaultPath, d)));
  const inbox = (await all(a.sections.get('inbox') ?? [])).flatMap((u) => u.notes);
  const note = inbox.includes(body?.note) ? await item(c.vaultPath, body.note) : null;
  if (!note) throw new NoteError('This note is not in the inbox any more.');
  const places = [...a.sections].filter(([s]) => s !== 'inbox').flatMap(([, dirs]) => dirs);
  if (![...places, ...(await all(places)).flatMap((u) => u.folders)].includes(body.to)) throw new NoteError('This folder is not in the vault any more.');
  return moveNote(c, note, body.to);
}
