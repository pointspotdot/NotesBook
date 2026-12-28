// SPDX-License-Identifier: GPL-3.0-or-later
// The people's notes: a card for each, with the birthday, how you met and the last day together; and who was there
// today, written in the day's note: in its `with` property, or under its "Who with" heading when it has one. Only what
// was written is shown: nothing is worked out about anyone, and no one is said to be missed.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import type { Config } from './config.ts';
import { loadState } from './state.ts';
import { noteAgenda } from './notebookDay.ts';
import { type PageTask, readTaskPage } from './notebookTasks.ts';
import { linkSaid, splitWith, type With } from './whoWith.ts';
import { dailyNote, mirrorNote } from './vault/roles.ts';
import { addDayMedia, dayListWithout, linkTarget, mediaKey } from './dailyMedia.ts';
import { localDate } from './dates.ts';
import { TEXTS } from './i18n.ts';
import { nameKey, notesNamed } from './listedMedia.ts';
import { yaml } from './mediaDetails.ts';
import { type Cover, type NoteItem, type Where, byName, createIn, fold, folderLabel, isDate, newestFirst, pictures, plain, said } from './notebook.ts';
import { itemsOf, under } from './notebookArea.ts';
import { dayNotes } from './notebookDays.ts';
import { templatesOf } from './notebookSystems.ts';
import { NoteError } from './noteEditor.ts';
import { eolOf, inPart, oneLine, partOf, withProperties } from './noteParts.ts';
import { readListProperty, readProperty } from './vault/frontmatter.ts';
import type { Make } from './notebookMakes.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

type C = Where & Pick<Config, 'language'> & Partial<Pick<Config, 'taskLists' | 'stateDir'>>;
const WITH = 'with';
const WHO = /^(who with|com quem)$/i;
const REMEMBER = /^(things to remember|to remember|coisas a lembrar|a lembrar)$/i;
/** The properties of a person's note, by the names either language gives them; the first is the one added. */
const BIRTHDAY = ['birthday', 'aniversario', 'aniversário'];
const MET = ['how_we_met', 'como_nos_conhecemos'];
const keyIn = (text: string, keys: string[]) => keys.find((k) => readProperty(text, k) !== undefined) ?? keys[0];
const tidy = (folder: string) => folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
const nameOf = (note: string) => path.posix.basename(note).replace(/\.md$/i, '');
const read = (c: Where, rel: string) => fs.readFile(path.join(c.vaultPath, rel), 'utf8').catch(() => '');

// --- Birthdays -----------------------------------------------------------------------------------------------

export interface Birthday { month: number; day: number; year?: number }

/** "17/11/2024" (the day first), "17/11", "2024-11-17", "--11-17", "17 November 2024", "17 de novembro". */
export function birthdayIn(text: string): Birthday | null {
  const t = text.trim();
  const iso = /^(?:(\d{4})|-)-(\d{1,2})-(\d{1,2})$/.exec(t);
  const said = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/.exec(t);
  const words = /^(\d{1,2})(?:\.|st|nd|rd|th|º)?(?: de)? (\p{L}{3,})\.?(?:,?(?: de)? (\d{4}))?$/u.exec(t);
  let [day, month, year]: (number | undefined)[] = [];
  if (iso) [year, month, day] = [iso[1] ? Number(iso[1]) : undefined, Number(iso[2]), Number(iso[3])];
  else if (said) [day, month, year] = [Number(said[1]), Number(said[2]), said[3] ? Number(said[3]) : undefined];
  else if (words) {
    const at = Object.values(TEXTS).map((x) => x.monthsLong.findIndex((m) => fold(m).startsWith(fold(words[2])))).find((i) => i >= 0);
    [day, month, year] = [Number(words[1]), (at ?? -1) + 1, words[3] ? Number(words[3]) : undefined];
  }
  if (!day || !month || !isDate(`${year ?? 2000}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`)) return null;
  return { month, day, ...(year ? { year } : {}) };
}

/** The next one, today's included, and the age it brings. On 29 February, the 28th in the other years. */
export function nextBirthday(b: Birthday, today: string): { date: string; turns?: number } {
  for (let year = Number(today.slice(0, 4)); ; year++) {
    const on = (day: number) => `${year}-${String(b.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const date = isDate(on(b.day)) ? on(b.day) : on(28);
    if (date >= today) return { date, ...(b.year && year > b.year ? { turns: year - b.year } : {}) };
  }
}

// --- Who was there -------------------------------------------------------------------------------------------

/** Who a day's note says was there: each name, and the note it links when it's a link. */
export function whoIn(text: string): { name: string; target?: string }[] {
  const one = (item: string) => {
    const target = linkTarget(item);
    return target ? { name: nameOf(target), target } : { name: item };
  };
  const lines = inPart(text, WHO).flatMap((l) => {
    const words = l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').trim();
    const links = [...words.matchAll(/\[\[[^\]]+\]\]/g)].map((m) => m[0]);
    return links.length ? links : words.startsWith('#') ? [] : words.split(',').map((x) => plain(x)).filter(Boolean);
  });
  const all = [...readListProperty(text, WITH), ...lines].map(one);
  return all.filter((x, i) => all.findIndex((y) => nameKey(y.name) === nameKey(x.name)) === i);
}

/** The day's note with someone more, once. */
export function withSomeone(text: string, item: string): string {
  const name = nameKey(linkTarget(item) ?? item);
  if (whoIn(text).some((x) => nameKey(x.name) === name)) return text;
  const p = partOf(text, WHO);
  if (p) {
    let to = p.to;
    while (to > p.from && !p.lines[to - 1].trim()) to--;
    p.lines.splice(to, 0, `- ${item}`, ...(to === p.to && to < p.lines.length ? [''] : []));
    return p.lines.join(eolOf(text));
  }
  const next = addDayMedia(text, WITH, item);
  if (next === null) throw new NoteError("The day's note has no properties to write this in.");
  return next;
}

/** The day's note without someone; a line that says more than the name is left for its writer to change. */
export function withoutSomeone(text: string, name: unknown): string {
  const key = nameKey(typeof name === 'string' ? name : '');
  const is = (item: string) => nameKey(linkTarget(item) ?? item) === key;
  let next = dayListWithout(text, WITH, is);
  const p = partOf(next, WHO);
  const at = p ? p.lines.findIndex((l, i) => i >= p.from && i < p.to && is(l.replace(/^\s*[-*+]\s+/, '').trim())) : -1;
  if (at >= 0) {
    p!.lines.splice(at, 1);
    next = p!.lines.join(eolOf(text));
  }
  if (whoIn(next).some((x) => nameKey(x.name) === key)) throw new NoteError("Take this name out in the day's text: its line says more.");
  return next;
}

// --- The people ----------------------------------------------------------------------------------------------

/** The notes of people, with their texts: neither the folder's own note nor a guide. */
async function peopleNotes(c: Where): Promise<{ note: string; text: string }[]> {
  const folder = tidy(c.vault.peopleFolder);
  if (!folder) return [];
  const all = await Promise.all((await under(c.vaultPath, folder)).notes.map(async (note) => ({ note, text: await read(c, note) })));
  return all.filter((p) => isPerson(c, p.note, p.text)).sort((a, b) => byName(nameOf(a.note), nameOf(b.note)));
}
function isPerson(c: Where, note: string, text: string): boolean {
  const folder = tidy(c.vault.peopleFolder);
  const label = (s: string) => fold(folderLabel(s.normalize('NFC')).name);
  return folder !== '' && note.normalize('NFC').toLowerCase().startsWith(`${folder.normalize('NFC').toLowerCase()}/`)
    && !/^(guide|guia)$/i.test(said(text, 'type')) && label(nameOf(note)) !== label(path.posix.basename(folder));
}
/** Finds a person's note by its path or its name. */
function finder(people: { note: string }[]) {
  const known = new Map<string, string>();
  for (const { note } of people) for (const k of [mediaKey(note), nameKey(note)]) if (!known.has(k)) known.set(k, note);
  return (who: { name: string; target?: string }) => (who.target && known.get(mediaKey(who.target))) || known.get(nameKey(who.name));
}

/** The people whose note says a birthday that could be read as a day. */
export async function readBirthdays(c: Where): Promise<{ note: string; name: string; birthday: Birthday }[]> {
  return (await peopleNotes(c)).flatMap(({ note, text }) => {
    const birthday = birthdayIn(said(text, keyIn(text, BIRTHDAY)));
    return birthday ? [{ note, name: nameOf(note), birthday }] : [];
  });
}

export interface PersonCard {
  note: string;
  name: string;
  /** As written; the next two when it could be read as a day. */
  birthday: string;
  /** MM-DD: on 29 February, `next` is another day in most years. */
  on?: string;
  next?: { date: string; turns?: number };
  met: string;
  remember: string[];
  /** The last day together, up to today. */
  last?: { date: string; note: string };
  cover?: Cover;
}

function cardOf(note: string, text: string, today: string): PersonCard {
  const birthday = said(text, keyIn(text, BIRTHDAY));
  const day = birthdayIn(birthday);
  const remember = inPart(text, REMEMBER).map((l) => plain(l.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, '').replace(/^#+\s+/, ''))).filter((l) => l && !/^!\[/.test(l));
  return { note, name: nameOf(note), birthday, ...(day ? { on: `${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`, next: nextBirthday(day, today) } : {}), met: said(text, keyIn(text, MET)), remember: remember.slice(0, 3) };
}

export async function readPeople(c: C, now: Date): Promise<{ people: PersonCard[]; notes: NoteItem[] }> {
  const today = localDate(now);
  const [people, days] = await Promise.all([peopleNotes(c), dayNotes(c)]);
  const find = finder(people);
  const last = new Map<string, { date: string; note: string }>();
  for (const d of days) if (d.date <= today) for (const who of whoIn(d.text)) last.set(find(who) ?? '', { date: d.date, note: d.note });
  const covers = await pictures(c, people);
  const own = new Set(people.map((p) => p.note));
  return {
    people: people.map(({ note, text }) => ({ ...cardOf(note, text, today), ...(last.has(note) ? { last: last.get(note)! } : {}), ...(covers[note] ? { cover: covers[note] } : {}) })),
    notes: await itemsOf(c.vaultPath, (await under(c.vaultPath, tidy(c.vault.peopleFolder))).notes.filter((n) => !own.has(n))),
  };
}

/** Who a task or an event is with, to show: the names, and their notes when they have one. */
export interface Named {
  who: { name: string; link: string; note?: string }[];
  once?: true;
}
/** Says the names in what has people: tasks or events. The people's notes are only read when something has. */
export async function namesIn<T extends { with?: With }>(c: Where, items: T[]): Promise<(Omit<T, 'with'> & { with?: Named })[]> {
  const find = items.some((t) => t.with) ? finder(await peopleNotes(c)) : () => undefined;
  return items.map(({ with: w, ...t }) => ({
    ...t,
    ...(w ? { with: { who: w.who.map((link) => ({ ...linkSaid(link), link })).map(({ name, link, target }) => ({ name, link, ...(find({ name: nameOf(target), target }) ? { note: find({ name: nameOf(target), target }) } : {}) })), ...(w.once ? { once: true } : {}) } } : {}),
  }));
}

/** A coming event with someone. */
export interface PersonEvent {
  date: string;
  start?: string;
  title: string;
  /** The others it is with. */
  others: string[];
}

export interface PersonPage {
  person: PersonCard;
  /** What is still to do with them, by its day; left out when there's nothing. */
  tasks?: (Omit<PageTask, 'with'> & { listName: string; with?: Named })[];
  /** Today's events and the next ones with them; left out when there are none. */
  events?: PersonEvent[];
  /** The days together, the newest first. */
  days: { date: string; note: string }[];
  /** The other notes that link to them, the newest first. */
  mentions: (NoteItem & { folder: string })[];
}

/** What the rest of the vault says of a person; null for a note that isn't one's. */
export async function readPerson(c: C, note: string, text: string, now: Date): Promise<PersonPage | null> {
  if (!isPerson(c, note, text)) return null;
  const find = finder(await peopleNotes(c));
  const is = (link: string) => find({ name: nameOf(linkSaid(link).target), target: linkSaid(link).target }) === note;
  const { tasks, events, own } = await plansWith(c, is, now);
  const days = (await dayNotes(c)).filter((d) => whoIn(d.text).some((who) => find(who) === note)).map(({ date, note: at }) => ({ date, note: at })).reverse();
  const together = new Set([note, ...days.map((d) => d.note)]);
  const templates = tidy(c.vault.templatesFolder);
  const others = (await under(c.vaultPath, '')).notes.filter((n) => !together.has(n) && !(templates && n.startsWith(`${templates}/`)));
  const mine = await Promise.all(others.map(async (n) => {
    const text = await read(c, n);
    // The lists' notes and today's say it above already; what else they say of them is still theirs.
    const its = own.has(n) ? text.split('\n').map((l) => splitWith(l).text).join('\n') : text;
    return !/^(guide|guia)$/i.test(said(its, 'type')) && [...its.matchAll(/\[\[([^\]|#^]+)/g)].some((m) => find({ name: nameOf(m[1]), target: m[1] }) === note);
  }));
  return {
    person: cardOf(note, text, localDate(now)), ...(tasks.length ? { tasks } : {}), ...(events.length ? { events } : {}), days,
    mentions: (await itemsOf(c.vaultPath, others.filter((_, i) => mine[i]))).sort(newestFirst).map((n) => ({ ...n, folder: n.note.includes('/') ? n.note.split('/')[0] : '' })),
  };
}

/** What is still to do and to come with a person, and the notes that say it. */
async function plansWith(c: C, is: (link: string) => boolean, now: Date): Promise<{ tasks: NonNullable<PersonPage['tasks']>; events: PersonEvent[]; own: Set<string> }> {
  const lists = c.taskLists ?? [];
  const today = dailyNote(c.vault, localDate(now));
  const has = (w: With | undefined) => w?.who.some(is) === true;
  const page = await readTaskPage({ ...c, taskLists: lists }, now);
  const tasks = [...page.overdue, ...page.today, ...page.next, ...page.noDate].filter((t) => !t.checked && has(t.with));
  const names = new Map(page.lists.map((l) => [l.key, l.name]));
  const others = (who: string[]) => who.filter((l) => !is(l)).map((l) => linkSaid(l).name);
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const inDay = noteAgenda(await read(c, today), localDate(now), clock)?.events ?? [];
  const ahead = c.stateDir ? ((await loadState(c.stateDir).catch(() => null))?.whoAhead?.events ?? []) : [];
  return {
    tasks: (await namesIn(c, tasks)).map((t) => ({ ...t, listName: names.get(t.list) ?? t.listName ?? '' })),
    events: [
      ...inDay.filter((e) => e.state !== 'over' && has(e.with)).map((e) => ({ date: localDate(now), ...(e.start ? { start: e.start } : {}), title: e.title, others: others(e.with!.who) })),
      ...ahead.filter((e) => e.date > localDate(now) && e.who.some(is)).map((e) => ({ date: e.date, ...(e.start ? { start: e.start } : {}), title: e.title, others: others(e.who) })),
    ],
    own: new Set([today, ...lists.map((l) => mirrorNote(c.vault, l.note))]),
  };
}

/** Who can be chosen, and who the day's note has. `makes`: whether there is a folder for a new person's note. */
export async function readWith(c: C, day: string): Promise<{ known: string[]; today: { name: string; note?: string }[]; makes: boolean; there: boolean; /** In the day's events, and not said to have been there yet. */ planned?: string[] }> {
  const people = await peopleNotes(c);
  const find = finder(people);
  const text = await fs.readFile(path.join(c.vaultPath, day), 'utf8').catch(() => null);
  const there = new Set(whoIn(text ?? '').map((x) => nameKey(x.name)));
  const planned = [...new Set((noteAgenda(text ?? '', '2000-01-01', '00:00')?.events ?? []).flatMap((e) => (e.with?.who ?? []).map((l) => linkSaid(l).name)))].filter((n) => !there.has(nameKey(n)));
  return {
    ...(planned.length ? { planned } : {}),
    known: people.map((p) => nameOf(p.note)), makes: tidy(c.vault.peopleFolder) !== '', there: text !== null,
    today: whoIn(text ?? '').map((who) => ({ name: who.name, ...(find(who) ? { note: find(who) } : {}) })),
  };
}

/**
 * What to write in the day for a name: the link to their note, made first with `how` "make", or only the name with
 * "name". Null when there's no such note, and what to do has to be asked.
 */
export async function whoToWrite(c: C, body: any, now: Date): Promise<string | null> {
  const name = safeName(oneLine(body?.name, 80)).replace(/[[\]]/g, '').trim();
  if (!name) throw new NoteError('Write a name first.');
  let note = (await peopleNotes(c)).find((p) => nameKey(p.note) === nameKey(name))?.note;
  if (!note && body?.how === 'name') return name;
  if (!note && body?.how !== 'make') return null;
  note ??= await addPerson(c, { name }, now);
  const alone = ((await notesNamed(c.vaultPath, new Set([nameKey(note)]))).get(nameKey(note)) ?? []).length < 2;
  return alone ? `[[${nameOf(note)}]]` : `[[${note.replace(/\.md$/i, '')}|${nameOf(note)}]]`;
}

/** A person's note with the birthday and how you met, as typed. */
export function personSet(text: string, body: any): string {
  const values: Record<string, string> = {};
  const birthday = oneLine(body?.birthday, 40);
  if (body?.birthday !== undefined && birthday !== said(text, keyIn(text, BIRTHDAY))) {
    if (birthday && !birthdayIn(birthday)) throw new NoteError('Write the birthday as 17/11 or 17/11/1990.');
    values[keyIn(text, BIRTHDAY)] = birthday && yaml(birthday);
  }
  const met = oneLine(body?.met);
  if (body?.met !== undefined && met !== said(text, keyIn(text, MET))) values[keyIn(text, MET)] = met && yaml(met);
  if (!Object.keys(values).length) return text;
  return withProperties(text, values);
}

const PERSON = /^(person|pessoa)$/i;
const personText = (language: Config['language']) => `---\nbirthday: \nhow_we_met: \n---\n# {{title}}\n\n## ${language === 'pt' ? 'Coisas a lembrar' : 'Things to remember'}\n`;

/** What addPerson makes, for the phone app. */
export async function peopleMakes(c: C): Promise<Make[]> {
  const folder = tidy(c.vault.peopleFolder);
  const own = (await templatesOf(c)).find((t) => PERSON.test(t.name));
  return folder ? [{ kind: 'person', folder, ...(own?.text ? { template: own.note } : { templateText: personText(c.language) }), once: true }] : [];
}

/** Makes a person's note from the Person template, or a plain one. Returns its path. */
export async function addPerson(c: C, body: any, now: Date): Promise<string> {
  const folder = tidy(c.vault.peopleFolder);
  if (!folder) throw new NoteError('There is no people folder in the settings.');
  const name = safeName(oneLine(body?.name, 80)).replace(/^[\s.]+/, '').replace(/[[\]]/g, '').trim();
  if (!name) throw new NoteError('Write a name first.');
  if ((await peopleNotes(c)).some((p) => nameKey(p.note) === nameKey(name))) throw new NoteError('There is a note with this name already.');
  const template = (await templatesOf(c)).find((t) => PERSON.test(t.name))?.text || personText(c.language);
  const formats = templateFormats(await fs.readFile(templatesJsonPath(c.vaultPath), 'utf8').catch(() => null));
  const make = (title: string) => personSet(fillTemplate(template, { title, date: localDate(now), now, ...formats }), body);
  make(name); // so that a birthday that can't be read says so before anything is made
  return createIn(c, folder, name, make);
}
