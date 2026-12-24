// SPDX-License-Identifier: GPL-3.0-or-later
// A divider with tabletop games, one folder for each system (a folder whose note has its name, also as its `system`):
// its games and where each was left off, sessions, characters, liveplays and books, the last used first. What is the
// game master's is kept apart, so that a player who runs a game alone doesn't read it unasked.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import type { Config } from './config.ts';
import { addDays, localDate } from './dates.ts';
import { dayMediaItems, linkTarget } from './dailyMedia.ts';
import { dayMaking, madeIn } from './making.ts';
import { yaml } from './mediaDetails.ts';
import {
  type Chapter, type NoteItem, type ProjectItem, type ProjectState, type Where, booksOpened, byName, createIn, entries, fold, folderLabel, isDate, isSystem, linkedNotes,
  mustBeDivider, moveNote, newestFirst, projectIn, projectItem, said, sectionOf,
} from './notebook.ts';
import { type DatedNote, datedNotes, inside, itemsOf, latest, soonest, under } from './notebookArea.ts';
import { NoteError } from './noteEditor.ts';
import { readProperty, setOrAddProperties, setProperties } from './vault/frontmatter.ts';
import { dailyNote } from './vault/roles.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

/** What the folders of a system or a game are for, by their names in either language. */
export const SESSIONS = /^(sessions|sess[õo]es|playthroughs|partidas)$/i;
export const CHARACTERS = /^(characters|personagens|investigators|investigadores)$/i;
const LIVEPLAYS = /^liveplays$/i;
export const RULES = /^(rules|regras)$/i;
const GM = /(^|[\s_-])gm([\s_-]|$)|secret|segredo/i;
const A_CHARACTER = /(^|[\s_-])(character|personagem|investigator|investigador)$/i;
const A_SESSION = /(^|[\s_-])(session|sess[ãa]o)$/i;
/** How far back the days are read to see when a game was played. */
const DAYS = 180;

export interface Book {
  book: string;
  name: string;
}

export interface Game extends Omit<ProjectItem, 'note'> {
  folder: string;
  note: string;
  /** `none`: its note has no status. */
  state: ProjectState | 'none';
  /** YYYY-MM-DD */
  used: string;
  sessions: DatedNote[];
  characters: NoteItem[];
  notes: NoteItem[];
  /** What the game master knows. */
  gm: NoteItem[];
  /** A new session's name, and whether its day goes before it. */
  next: { title: string; dated: boolean };
  /** It has a folder for characters, and there is a template for them. */
  makesCharacter: boolean;
  /** What answers in the game master's place: a note or a PDF. `ask`: it's played alone and nothing was chosen yet. */
  oracle: { note: string } | { book: string } | 'ask' | null;
}

export interface SystemPage {
  name: string;
  folder: string;
  note: string;
  used: string;
  games: Game[];
  oneShots: DatedNote[];
  characters: NoteItem[];
  liveplays: (NoteItem & { status: string })[];
  books: Book[];
  notes: NoteItem[];
  gm: NoteItem[];
  makesCharacter: boolean;
}

export interface SystemsPage {
  coming: DatedNote[];
  /** Games of days gone by that are still outside a system's folder. */
  toFile: DatedNote[];
  systems: SystemPage[];
  /** The divider's own notes. */
  notes: NoteItem[];
  others: Chapter[];
  /** It has a folder for ideas. */
  ideas: boolean;
}

export const last = (rel: string) => path.posix.basename(rel);
export const label = (rel: string) => folderLabel(last(rel).normalize('NFC')).name;
const same = (s: string) => fold(folderLabel(s.normalize('NFC')).name);
export const nameOf = (note: string) => last(note).replace(/\.md$/i, '');
export const read = (c: Where, rel: string) => fs.readFile(path.join(c.vaultPath, rel), 'utf8').catch(() => '');

interface Template {
  name: string;
  text: string;
}
export async function templatesOf(c: Where): Promise<Template[]> {
  const folder = c.vault.templatesFolder.split(/[\\/]/).filter(Boolean).join('/');
  if (!folder) return [];
  return Promise.all((await inside(c.vaultPath, folder)).notes.map(async (n) => ({ name: folderLabel(nameOf(n).normalize('NFC')).name, text: await read(c, n) })));
}
const speaksOf = (t: Template, system: string) => fold(`${t.name}\n${t.text}`).includes(fold(system));

/** The template of a system's sessions: one that names the system, one of its own (a month of a journal), or the one for any. */
function sessionTemplate(all: Template[], system: string): { template?: Template; dated: boolean } {
  const own = all.find((t) => A_SESSION.test(t.name) && speaksOf(t, system));
  if (own) return { template: own, dated: true };
  const other = all.find((t) => fold(t.name).includes(fold(system)) && !A_CHARACTER.test(t.name));
  if (other) return { template: other, dated: false };
  return { template: all.find((t) => /^(session|sess[ãa]o)$/i.test(t.name)), dated: true };
}
/** The template of its characters: outside a game, the one with the system's name goes first; in a game, the other. */
function characterTemplate(all: Template[], system: string, inGame: boolean): Template | undefined {
  const fit = all.filter((t) => A_CHARACTER.test(t.name) && speaksOf(t, system));
  const named = (t: Template) => fold(t.name).startsWith(fold(system));
  return fit.find((t) => named(t) !== inGame) ?? fit[0];
}

/** A folder of a system that is never a game's. */
export const isKept = (folder: string) => [SESSIONS, CHARACTERS, LIVEPLAYS, RULES, GM].some((r) => r.test(label(folder)));

/** A game's oracle, from its `oracle` property. A system that is a single game has rules of its own: it's never asked for. */
export async function oracleOf(c: Where, note: string, text: string, alone: boolean): Promise<Game['oracle']> {
  const chosen = said(text, 'oracle');
  if (!chosen) return !alone && (/^solo$/i.test(said(text, 'play')) || /^solo-game$/i.test(said(text, 'type')) || /(^|[\s_-])solo$/i.test(nameOf(note))) ? 'ask' : null;
  const target = linkTarget(chosen);
  if (!target) return null;
  if (/\.pdf$/i.test(target)) {
    const book = await findBook(c, target);
    return book ? { book } : null;
  }
  const [found] = await linkedNotes(c, note, chosen);
  return found ? { note: found.note } : null;
}

/** A system's folders: its games' (each with a note of its name), and the rest. */
export async function layout(c: Where, folder: string) {
  const own = await inside(c.vaultPath, folder);
  const games: { folder: string; note: string }[] = [];
  const rest: string[] = [];
  for (const f of own.folders) {
    const note = isKept(f) ? undefined : (await inside(c.vaultPath, f)).notes.find((n) => same(nameOf(n)) === same(last(f)));
    if (note) games.push({ folder: f, note });
    else rest.push(f);
  }
  const main = own.notes.find((n) => fold(nameOf(n)) === fold(last(folder)))!;
  const text = await read(c, main);
  // A system that is a single game: the same note is both.
  const alone = !games.length && (rest.some((f) => SESSIONS.test(label(f))) || /^(kit|solo-game)$/i.test(said(text, 'type')));
  return { main, notes: own.notes.filter((n) => n !== main), games: alone ? [{ folder, note: main }] : games, rest, alone };
}

export async function readSystems(c: Where & Pick<Config, 'stateDir' | 'language'>, divider: string, now: Date): Promise<SystemsPage> {
  const today = localDate(now);
  const page: SystemsPage = { coming: [], toFile: [], systems: [], notes: [], others: [], ideas: false };
  if (!(await mustBeDivider(c, divider))) return page;
  const own = await inside(c.vaultPath, divider);
  const templates = await templatesOf(c);
  const opened = await booksOpened(c.stateDir);
  const dates = Array.from({ length: DAYS }, (_, i) => addDays(today, -i));
  const days = await Promise.all(dates.map((d) => read(c, dailyNote(c.vault, d))));
  const made = madeIn(dates, days);
  // What each day says was played or worked on, by name.
  const played = new Map<string, string>();
  days.forEach((text, i) => {
    for (const x of text ? [...dayMediaItems(text), ...dayMaking(text)] : []) {
      const name = fold(nameOf(linkTarget(x) ?? x));
      if (!played.has(name)) played.set(name, dates[i]);
    }
  });
  const upcoming: DatedNote[] = [];

  /** The last day something was used, and the moment when it's known: two of the same day are told apart by it. */
  const lastUse = (names: string[], notes: NoteItem[], sessions: DatedNote[], updates: (string | undefined)[], books: Book[] = []) => {
    const moments = [...notes.map((n) => n.changed), ...books.map((b) => opened[b.book] ?? '')].sort();
    const at = moments.at(-1) ?? '';
    const told = [...sessions.map((s) => s.date), ...updates, ...names.map((n) => played.get(fold(n)) ?? played.get(`${fold(n)} (ttrpg)`))].filter((d): d is string => d !== undefined && d <= today);
    return { used: [at ? localDate(new Date(at)) : '', ...told].sort().at(-1)!, at };
  };
  const byUse = (a: { used: string; at: string; name: string }, b: { used: string; at: string; name: string }) => b.used.localeCompare(a.used) || b.at.localeCompare(a.at) || byName(a.name, b.name);
  /** Splits what's in some folders: sessions, characters, the game master's, and the rest. */
  const sorted = async (from: string, notes: string[]) => {
    const at = (r: RegExp, n: string) => n.slice(from.length + 1).split('/').slice(0, -1).some((f) => r.test(folderLabel(f.normalize('NFC')).name));
    const out = { sessions: [] as string[], characters: [] as string[], liveplays: [] as string[], gm: [] as string[], notes: [] as string[] };
    for (const n of notes) {
      const kind = at(GM, n) || GM.test(nameOf(n)) ? 'gm' : at(LIVEPLAYS, n) || /^liveplay$/i.test(said(await read(c, n), 'type')) ? 'liveplays' : at(SESSIONS, n) ? 'sessions' : at(CHARACTERS, n) ? 'characters' : 'notes';
      out[kind].push(n);
    }
    return out;
  };
  const dated = async (notes: string[]) => {
    const all = await datedNotes(c, notes);
    // Today's is being played, not coming.
    upcoming.push(...all.filter((n) => n.date && n.date > today));
    return all.filter((n) => !n.date || n.date <= today).sort(latest);
  };
  const list = async (notes: string[]) => (await itemsOf(c.vaultPath, notes)).sort(newestFirst);

  const systems: (SystemPage & { at: string })[] = [];
  const loose: string[] = [];
  for (const folder of own.folders) {
    if (!(await isSystem(c, folder))) {
      loose.push(folder);
      continue;
    }
    const name = last(folder);
    const { main, notes, games, rest, alone } = await layout(c, folder);
    const all = await under(c.vaultPath, folder);
    const kit = sessionTemplate(templates, name);
    const out: (Game & { at: string })[] = [];
    for (const g of games) {
      const [item] = await itemsOf(c.vaultPath, [g.note]);
      if (!item) continue;
      const text = await read(c, g.note);
      const { state, item: p } = projectItem(c, item, text, made, today);
      const mine = (alone ? (await Promise.all(rest.filter((f) => !RULES.test(label(f)) && !LIVEPLAYS.test(label(f))).map((f) => under(c.vaultPath, f)))) : [await under(c.vaultPath, g.folder)]).flatMap((u) => u.notes).filter((n) => n !== g.note);
      const s = await sorted(g.folder, mine);
      const sessions = await dated(s.sessions);
      const { moved: _, ...shown } = p;
      const title = nameOf(g.note);
      const files = await itemsOf(c.vaultPath, [g.note, ...mine]);
      out.push({
        ...shown, name: folderLabel(p.name).name, folder: g.folder, state: p.status ? state : 'none',
        ...lastUse([title], files, sessions, [p.update?.date]),
        sessions, characters: await list(s.characters), notes: await list([...s.notes, ...s.liveplays]), gm: await list(s.gm),
        next: { title: kit.dated ? `${folderLabel(title).name} ${c.language === 'pt' ? 'Sessão' : 'Session'} ${s.sessions.length + 1}` : '', dated: kit.dated },
        makesCharacter: (await inside(c.vaultPath, g.folder)).folders.some((f) => CHARACTERS.test(label(f))) && characterTemplate(templates, name, true) !== undefined,
        oracle: await oracleOf(c, g.note, text, alone),
      });
    }
    // What is the system's and not a game's.
    const games_ = alone ? rest.filter((f) => RULES.test(label(f)) || LIVEPLAYS.test(label(f))) : rest;
    const s = await sorted(folder, (await Promise.all(games_.map((f) => under(c.vaultPath, f)))).flatMap((u) => u.notes));
    const own = await sorted(folder, notes);
    const plays = await datedNotes(c, own.notes);
    const oneShots = plays.filter((n) => n.date);
    upcoming.push(...oneShots.filter((n) => n.date! >= today));
    const pdfs = (await Promise.all([folder, ...all.folders].map(async (f) => (await entries(path.join(c.vaultPath, f))).filter((e) => e.isFile() && /\.pdf$/i.test(e.name)).map((e) => `${f}/${e.name}`)))).flat();
    const books = pdfs.map((b) => ({ book: b, name: last(b).replace(/\.pdf$/i, '').replace(/[_]+/g, ' ') }))
      .sort((a, b) => (opened[b.book] ?? '').localeCompare(opened[a.book] ?? '') || byName(a.name, b.name));
    const past = [...oneShots.filter((n) => n.date! < today), ...(await dated(s.sessions))].sort(latest);
    systems.push({
      name, folder, note: main, games: out.sort(byUse).map(({ at: _, ...g }) => g), oneShots: past,
      ...lastUse([name, ...out.map((g) => g.name)], await itemsOf(c.vaultPath, all.notes), [...past, ...out.flatMap((g) => g.sessions)], out.map((g) => g.used), books),
      characters: await list([...own.characters, ...s.characters]),
      liveplays: await Promise.all((await list([...own.liveplays, ...s.liveplays])).map(async (n) => ({ ...n, status: said(await read(c, n.note), 'status') }))),
      books, notes: await list([...plays.filter((n) => !n.date).map((n) => n.note), ...s.notes]), gm: await list([...own.gm, ...s.gm]),
      makesCharacter: !alone && characterTemplate(templates, name, false) !== undefined,
    });
  }
  page.systems = systems.sort(byUse).map(({ at: _, ...s }) => s);

  const mine = await datedNotes(c, own.notes);
  page.toFile = mine.filter((n) => n.date && n.date < today).sort(latest);
  page.coming = [...upcoming, ...mine.filter((n) => n.date && n.date >= today)].sort(soonest);
  const undated = new Set(mine.filter((n) => !n.date).map((n) => n.note));
  page.notes = (await itemsOf(c.vaultPath, [...undated])).sort((a, b) => Number(same(b.name) === same(divider)) - Number(same(a.name) === same(divider)) || byName(a.name, b.name));
  page.ideas = loose.some((f) => sectionOf(last(f)) === 'ideas');
  for (const f of loose) {
    const byFolder = new Map<string, string[]>();
    for (const n of (await under(c.vaultPath, f)).notes) {
      const chapter = n.split('/').slice(1, -1).map((x) => folderLabel(x).name).join(' / ');
      byFolder.set(chapter, [...(byFolder.get(chapter) ?? []), n]);
    }
    for (const [name, notes] of byFolder) page.others.push({ name, notes: await list(notes) });
  }
  return page;
}

export const gone = () => new NoteError('This folder is not in the vault any more.');
export async function knownSystem(c: Where, divider: unknown, system: unknown): Promise<string> {
  const top = await mustBeDivider(c, divider);
  const folder = top ? (await inside(c.vaultPath, top)).folders.find((f) => f === system) : undefined;
  if (!folder || !(await isSystem(c, folder))) throw gone();
  return folder;
}

/** Makes a session, a character, a one-shot or an idea, in its folder and from its template, already linked to its game. Returns its path. */
export async function addToSystem(c: Where & Pick<Config, 'language'>, body: any, now: Date): Promise<string> {
  const title = safeName(typeof body?.title === 'string' ? body.title : '').replace(/^[\s.]+/, '');
  if (!title) throw new NoteError('Give the note a name.');
  const today = localDate(now);
  if (body.kind === 'idea') {
    const top = await mustBeDivider(c, body.divider);
    const dir = top ? (await inside(c.vaultPath, top)).folders.find((f) => sectionOf(last(f)) === 'ideas') : undefined;
    if (!dir) throw gone();
    return createIn(c, dir, title, () => '');
  }
  const system = await knownSystem(c, body.divider, body.system);
  const { games, alone } = await layout(c, system);
  const game = body.game ? games.find((g) => g.folder === body.game) : undefined;
  if (body.game && !game) throw gone();
  const templates = await templatesOf(c);
  const folderFor = async (home: string, is: RegExp, otherwise: string) => (await inside(c.vaultPath, home)).folders.find((f) => is.test(label(f))) ?? `${home}/${otherwise}`;
  const pt = c.language === 'pt';
  let dir: string;
  let template: Template | undefined;
  let day = '';
  if (body.kind === 'session' && game) {
    const own = sessionTemplate(templates, last(system));
    template = own.template;
    if (own.dated) day = String(body.date || today);
    dir = await folderFor(game.folder, SESSIONS, pt ? 'Sessões' : 'Sessions');
  } else if (body.kind === 'character') {
    template = characterTemplate(templates, last(system), Boolean(game) && !alone);
    dir = await folderFor(game?.folder ?? system, CHARACTERS, pt ? 'Personagens' : 'Characters');
  } else if (body.kind === 'oneshot') {
    template = templates.find((t) => /^one-?shot$/i.test(t.name));
    day = String(body.date ?? '');
    dir = system;
  } else throw gone();
  if ((day || body.kind === 'oneshot') && !isDate(day)) throw new NoteError('Choose the day.');

  const formats = templateFormats(await fs.readFile(templatesJsonPath(c.vaultPath), 'utf8').catch(() => null));
  return createIn(c, dir, day ? `${day} ${title}` : title, (name) => {
    let text = fillTemplate(template?.text ?? '', { title: name, date: day || today, now, ...formats });
    if (day) text = readProperty(text, c.vault.propertyNames.eventDate) === day ? text : setOrAddProperties(text, { [c.vault.propertyNames.eventDate]: day }) ?? `---\n${c.vault.propertyNames.eventDate}: ${day}\n---\n${text}`;
    // The properties the template leaves empty for it, and only those.
    const link = game && `"[[${nameOf(game.note)}]]"`;
    const empty = Object.entries({ system: yaml(last(system)), ...(link ? { kit: link, game: link, campaign: link } : {}) }).filter(([k]) => readProperty(text, k)?.trim() === '');
    return setProperties(text, Object.fromEntries(empty)) ?? text;
  });
}

/** Moves a game's note from the divider's own folder to its system's, or to a game's in it. Returns its new path. */
export async function sortInSystem(c: Where, body: any): Promise<string> {
  const system = await knownSystem(c, body?.divider, body?.to);
  const note = (await itemsOf(c.vaultPath, (await inside(c.vaultPath, String(body.divider))).notes)).find((n) => n.note === body.note);
  if (!note) throw new NoteError('This note is not there any more.');
  return moveNote(c, note, system);
}

/** A game's text in another state: the note of one that never had a status gets it. */
export function gameIn(text: string, state: unknown, today: string, language: Config['language']): string {
  const has = readProperty(text, 'status') ? text : setOrAddProperties(text, { status: 'x' }) ?? `---\nstatus: x\n---\n${text}`;
  return projectIn(has, state, today, language);
}

/** The PDF a link names ("Rules.pdf", with its folder or not), wherever it is in the vault. */
export async function findBook(c: Where, name: string): Promise<string | null> {
  const wanted = fold(name.trim().replace(/\\/g, '/'));
  if (!/\.pdf$/.test(wanted)) return null;
  const look = async (dir: string): Promise<string | null> => {
    const all = await entries(path.join(c.vaultPath, dir));
    const at = (e: { name: string }) => (dir ? `${dir}/${e.name}` : e.name);
    const here = all.find((e) => e.isFile() && (fold(at(e)) === wanted || fold(e.name) === wanted || fold(at(e)).endsWith(`/${wanted}`)));
    if (here) return at(here);
    for (const e of all) if (e.isDirectory()) {
      const found = await look(at(e));
      if (found) return found;
    }
    return null;
  };
  return look('');
}
