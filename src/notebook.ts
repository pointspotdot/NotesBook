// SPDX-License-Identifier: GPL-3.0-or-later
// The vault as a notebook, for NotesBook's own window: its top folders are the dividers, their subfolders the
// chapters. Everything is read from the vault each time. Notes are edited through NoteEditor; here they are only
// listed, searched, made and filed.

import { promises as fs, realpathSync } from 'node:fs';
import path from 'node:path';
import { captureBody, createInboxNote, safeName } from './capture.ts';
import type { Config } from './config.ts';
import { addDays, localDate } from './dates.ts';
import { texts } from './i18n.ts';
import { lastMade, madeIn } from './making.ts';
import { detailKeys, shownTitle } from './mediaDetails.ts';
import { keptAsCrafts } from './notebookCrafts.ts';
import { keptAsSpirit } from './notebookSpirit.ts';
import { NoteError } from './noteEditor.ts';
import { type Move, movedPath, usedBySettings } from './folderMove.ts';
import { linearIssuesIn, type LinearPart } from './linearProjects.ts';
import { addUpdate, inProgress, lastUpdate, leftOffLines } from './projects.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import { VaultIO } from './vault/io.ts';
import { readProperty, setOrAddProperties, setProperties } from './vault/frontmatter.ts';
import { dailyTemplatePath } from './vault/layout.ts';
import { dailyNote, phoneFiles, vaultFile } from './vault/roles.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

/** Above this many, the last dividers go behind More. */
const MAX_DIVIDERS = 11;
const MAX_FOUND = 60;
/** Folders kept for what's finished with. */
export const ARCHIVE = /^(archive|arquivo)$/i;
const PROJECTS = /^(projects|projec?tos)$/i;
const IDEAS = /^(ideas|ideias)$/i;
/** By its name: the folder of recipes. */
const RECIPES = /^(recipes|cookbook|cooking|receitas|culin[áa]ria|cozinha)$/i;
const MISC = /^(misc|miscellaneous|reference|diversos|refer[êe]ncias?)$/i;

export interface Divider {
  /** The top folder's name; '' for the notes in no folder. */
  folder: string;
  /** Without the leading number and emoji. */
  name: string;
  icon: string;
  /** Behind More. */
  more: boolean;
  /** Turned off in the settings: not on the side nor behind More. Its notes are still found, and still open. */
  hidden: boolean;
}

/** The dividers' colours are numbered from 1 (notebook.css has them, and the phone app); 0 is grey. */
export const COLOURS = 10;

export interface NoteItem {
  /** Its path in the vault, with "/". */
  note: string;
  name: string;
  /** ISO: when the file last changed. */
  changed: string;
}

export interface Chapter {
  /** The subfolder's name ("2026 / 12" for one inside another); '' for the notes in the divider's own folder. */
  name: string;
  notes: NoteItem[];
}

export interface Found extends NoteItem {
  folder: string;
  /** The words around the match, when it's in the text and not only in the name. */
  around?: string;
}

export type Where = Pick<Config, 'vaultPath' | 'vault'>;

const LEADING = /^\s*(\d+(?=[\s._-]))?[\s._-]*((?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u200d\ufe0f\u20e3]|\p{Emoji_Modifier})+)?\s*/u;

/** "35 🎨 Crafts" → the name and the emoji apart. The number only orders the folders. */
export function folderLabel(folder: string): { name: string; icon: string } {
  const m = LEADING.exec(folder)!;
  const name = folder.slice(m[0].length).trim();
  return name ? { name, icon: m[2] ?? '' } : { name: folder.trim(), icon: '' };
}

/** Letters compared as people search: no capitals, no accents. One character stays one, so places still match. */
export const fold = (s: string) =>
  Array.from(s.normalize('NFC'), (c) => {
    const plain = c.normalize('NFD')[0].toLowerCase();
    return plain.length === c.length ? plain : c;
  }).join('');

const top = (role: string) => role.split(/[\\/]/).filter(Boolean)[0]?.toLowerCase() ?? '';
export const isNote = (name: string) => /\.md$/i.test(name);
export const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export async function entries(dir: string) {
  const all = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  // Dirent doesn't follow links, so a link to somewhere outside the vault is neither a file nor a folder here.
  return all.filter((e) => !e.name.startsWith('.'));
}

export async function* filesIn(vault: string, rel: string): AsyncGenerator<string> {
  for (const e of await entries(path.join(vault, rel))) {
    const child = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) yield* filesIn(vault, child);
    else if (e.isFile()) yield child;
  }
}

async function* notesIn(vault: string, rel: string): AsyncGenerator<string> {
  for await (const f of filesIn(vault, rel)) if (isNote(f)) yield f;
}

export async function item(vault: string, note: string): Promise<NoteItem | null> {
  const s = await fs.stat(path.join(vault, note)).catch(() => null);
  return s && { note, name: path.posix.basename(note).replace(/\.md$/i, ''), changed: s.mtime.toISOString() };
}

export const newestFirst = (a: NoteItem, b: NoteItem) => b.changed.localeCompare(a.changed) || byName(a.name, b.name);
export const present = <T>(x: T | null): x is T => x !== null;

/** By the number first, as in Obsidian; then by the name, so an emoji given to a folder doesn't move it. */
export const byPlace = (a: string, b: string) => {
  const at = (f: string) => Number(/^\s*(\d+)[\s._-]/.exec(f)?.[1] ?? Infinity);
  const [x, y] = [at(a), at(b)];
  return x !== y ? (x < y ? -1 : 1) : byName(folderLabel(a).name, folderLabel(b).name) || byName(a, b);
};

/** In the order chosen. A folder that isn't in it, as one made in Obsidian, comes after the one its name puts it after. */
function inOrder(folders: string[], order: readonly string[]): string[] {
  const out = order.filter((f) => folders.includes(f));
  if (!out.length) return folders;
  folders.forEach((f, i) => {
    if (!out.includes(f)) out.splice(i ? out.indexOf(folders[i - 1]) + 1 : 0, 0, f);
  });
  return out;
}

/** The top folders in order (`order`: the one chosen; else their names'). The templates and the inbox aren't dividers: one is a tool, the other has a page of its own (notebookInbox.ts). `off`: the folders turned off, which leave their place to others. `chosen`: those with a page chosen, shown also when empty. */
export async function dividers(c: Where, off: readonly string[] = [], chosen: readonly string[] = [], order: readonly string[] = []): Promise<Divider[]> {
  const all = await entries(c.vaultPath);
  const out: Divider[] = [];
  let shown = 0;
  for (const folder of inOrder(all.filter((e) => e.isDirectory()).map((e) => e.name).sort(byPlace), order)) {
    const key = folder.toLowerCase();
    // Only when the whole top folder has that use: "Notes/Inbox" doesn't hide "Notes".
    if ([c.vault.templatesFolder, c.vault.inboxFolder, c.vault.phone.folder].some((r) => top(r) === key && !/[\\/]./.test(r.replace(/^[\\/]+/, '')))) continue;
    const label = folderLabel(folder);
    const empty = (await notesIn(c.vaultPath, folder).next()).done === true;
    const more = ARCHIVE.test(label.name) || (empty && !chosen.includes(folder) && all.length > MAX_DIVIDERS) || shown >= MAX_DIVIDERS;
    const hidden = off.includes(folder);
    if (!more && !hidden) shown++;
    out.push({ folder, ...label, more, hidden });
  }
  if (all.some((e) => e.isFile() && isNote(e.name))) out.push({ folder: '', name: '', icon: '', more: true, hidden: off.includes('') });
  return out;
}

export async function mustBeDivider(c: Where, folder: unknown): Promise<string> {
  const known = (await dividers(c)).find((d) => d.folder === folder);
  if (!known) throw new NoteError('This folder is not in the vault any more.');
  return known.folder;
}

/** A divider's page: its notes by chapter, newest first. */
export async function chapters(c: Where, folder: string): Promise<Chapter[]> {
  await mustBeDivider(c, folder);
  const byChapter = new Map<string, Promise<NoteItem | null>[]>([['', []]]);
  const add = (chapter: string, note: string) => {
    if (!byChapter.has(chapter)) byChapter.set(chapter, []);
    byChapter.get(chapter)!.push(item(c.vaultPath, note));
  };
  if (folder === '') {
    for (const e of await entries(c.vaultPath)) if (e.isFile() && isNote(e.name)) add('', e.name);
  } else {
    for await (const note of notesIn(c.vaultPath, folder)) {
      add(note.split('/').slice(1, -1).map((f) => folderLabel(f).name).join(' / '), note);
    }
  }
  const out: Chapter[] = [];
  for (const [name, notes] of byChapter) out.push({ name, notes: (await Promise.all(notes)).filter(present).sort(newestFirst) });
  return out.filter((ch) => ch.notes.length).sort((a, b) => byName(a.name, b.name));
}

/** Without the half of an emoji that a cut left at either end. */
const wholeSigns = (s: string) => s.replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, '');

/** The notes with every word searched for: those with them in the name first, then the newest. */
export async function search(c: Where, query: string): Promise<Found[]> {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const templates = c.vault.templatesFolder.replace(/[\\/]+/g, '/').replace(/^\/|\/$/g, '').toLowerCase();
  // The phone's own files don't open here.
  const phones = phoneFiles(c.vault);
  const found: { inName: boolean; f: Found }[] = [];
  for await (const note of notesIn(c.vaultPath, '')) {
    if (templates && note.toLowerCase().startsWith(`${templates}/`)) continue;
    if (phones.some((p) => p.test(note.normalize('NFC')))) continue;
    const name = fold(path.posix.basename(note).replace(/\.md$/i, ''));
    const text = (await fs.readFile(path.join(c.vaultPath, note), 'utf8').catch(() => '')).normalize('NFC');
    const plain = fold(text);
    if (!words.every((w) => name.includes(w) || plain.includes(w))) continue;
    const base = await item(c.vaultPath, note);
    if (!base) continue;
    const inName = words.every((w) => name.includes(w));
    const at = inName ? -1 : Math.min(...words.map((w) => plain.indexOf(w)).filter((i) => i >= 0));
    const around = at < 0 ? '' : wholeSigns(text.slice(Math.max(0, at - 40), at + 100)).replace(/\s+/g, ' ').trim();
    found.push({ inName, f: { ...base, folder: note.includes('/') ? note.split('/')[0] : '', ...(around ? { around } : {}) } });
  }
  return found.sort((a, b) => Number(b.inName) - Number(a.inName) || newestFirst(a.f, b.f)).slice(0, MAX_FOUND).map((x) => x.f);
}

/** The notes a note links to that are in the vault, in the order they come. */
export async function linkedNotes(c: Where, note: string, text: string): Promise<{ note: string; name: string; folder: string }[]> {
  const wanted = [...text.matchAll(/\[\[([^\]|#^]+)/g)].map((m) => m[1].trim().replace(/\.md$/i, '').normalize('NFC').toLowerCase()).filter(Boolean);
  if (!wanted.length) return [];
  const byKey = new Map<string, string>();
  for await (const n of notesIn(c.vaultPath, '')) {
    const full = n.replace(/\.md$/i, '').normalize('NFC').toLowerCase();
    byKey.set(full, n);
    const short = full.split('/').at(-1)!;
    if (!byKey.has(short)) byKey.set(short, n);
  }
  const hits = new Set(wanted.map((w) => byKey.get(w)).filter((n) => n !== undefined && n !== note) as string[]);
  return [...hits].map((n) => ({ note: n, name: path.posix.basename(n).replace(/\.md$/i, ''), folder: n.includes('/') ? n.split('/')[0] : '' }));
}

/** How a link names a note: by its name, or by its whole path when another note has the same, or the one to be made (`coming`) will. Null when it isn't there. */
export async function linkTo(c: Where, note: string, coming = ''): Promise<string | null> {
  const same = (n: string) => n.replace(/\.md$/i, '').normalize('NFC').toLowerCase();
  const [full, name] = [same(note), same(path.posix.basename(note))];
  let found: string | null = null, others = same(coming) === name ? 1 : 0;
  for await (const n of notesIn(c.vaultPath, '')) {
    if (same(n) === full) found = n;
    else if (same(path.posix.basename(n)) === name) others++;
  }
  return found && (others ? found : path.posix.basename(found)).replace(/\.md$/i, '');
}

/** Makes an empty note in a divider's folder, never over another one. Returns its path in the vault. */
export async function newNote(c: Where, folder: unknown, title: unknown, text: (name: string) => string = () => ''): Promise<string> {
  const name = safeName(typeof title === 'string' ? title : '').replace(/^[\s.]+/, '');
  if (!name) throw new NoteError('Give the note a name.');
  return createIn(c, await mustBeDivider(c, folder), name, text);
}

/** Makes a note in a folder of the vault, with a number after its name when that's taken. `text` is given the name it got. */
export async function createIn(c: Where, dir: string, name: string, text: (name: string) => string): Promise<string> {
  const io = new VaultIO(false, () => {});
  for (let n = 1; n < 100; n++) {
    const free = `${name}${n > 1 ? ` ${n}` : ''}`;
    const note = `${dir ? `${dir}/` : ''}${free}.md`;
    if (await io.create(path.join(c.vaultPath, note), text(free))) return note;
  }
  throw new NoteError('There are too many notes with this name.');
}

export const inboxOf = (c: Where) => c.vault.inboxFolder.split(/[\\/]/).filter(Boolean).join('/');

/** The notes in the inbox, by their paths. */
export async function inboxFiles(c: Where): Promise<string[]> {
  const inbox = inboxOf(c);
  return inbox ? (await entries(path.join(c.vaultPath, inbox))).filter((e) => e.isFile() && isNote(e.name)).map((e) => `${inbox}/${e.name}`) : [];
}

export const inboxNotes = async (c: Where): Promise<NoteItem[]> =>
  (await Promise.all((await inboxFiles(c)).map((n) => item(c.vaultPath, n)))).filter(present).sort(newestFirst);

/** Writes something down in the inbox. */
export async function addToInbox(c: Pick<Config, 'vaultPath' | 'vault' | 'language'>, text: unknown, now: Date): Promise<void> {
  const capture = { text: typeof text === 'string' ? text : '' } as Parameters<typeof captureBody>[0];
  if (!captureBody(capture)) throw new NoteError('Write something first.');
  if (!(await createInboxNote(c, new VaultIO(false, () => {}), capture, now))) throw new NoteError('It could not be added to the inbox.');
}

/** Moves a note from the inbox to a divider's folder, never over another one. Returns its new path. */
export async function fileNote(c: Where, note: unknown, folder: unknown): Promise<string> {
  const from = (await inboxNotes(c)).find((n) => n.note === note);
  if (!from) throw new NoteError('This note is not in the inbox any more.');
  return moveNote(c, from, await mustBeDivider(c, folder));
}

/** Moves a note to a folder of the vault, never over another one. Returns its new path. */
export async function moveNote(c: Where, from: NoteItem, dir: string): Promise<string> {
  const old = path.join(c.vaultPath, from.note);
  for (let n = 1; n < 100; n++) {
    const to = `${dir ? `${dir}/` : ''}${from.name}${n > 1 ? ` ${n}` : ''}.md`;
    try {
      // A second name for the same file, which fails if the name is taken; then the first name goes.
      await fs.link(old, path.join(c.vaultPath, to));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue;
      // A disk or a cloud folder without second names: an ordinary move, to a name that's free.
      if (await fs.stat(path.join(c.vaultPath, to)).catch(() => null)) continue;
      await fs.rename(old, path.join(c.vaultPath, to));
      return to;
    }
    await fs.unlink(old);
    return to;
  }
  throw new NoteError('There are too many notes with this name there.');
}

export const todayNote = (c: Where, now: Date) => dailyNote(c.vault, localDate(now));
export function dailyNoteOf(c: Where, date: unknown): string {
  if (typeof date !== 'string' || !isDate(date)) throw new NoteError('Unknown day.');
  return dailyNote(c.vault, date);
}

/** What the window remembers: for now in the state folder, apart from the settings. */
export const LANGUAGES = ['en', 'pt'] as const;
export type WindowLanguage = (typeof LANGUAGES)[number];
const windowFile = (stateDir: string) => path.join(stateDir, 'notebook.json');

/** How a divider's page looks: its notes in a list, on a calendar, as covers on a shelf, as projects by their status,
 * as loose sheets with what each one says, or as an area: what's coming, its projects, roles, events (notebookArea.ts). `systems`: tabletop games by system (notebookSystems.ts). `crafts`: things made by hand (notebookCrafts.ts). `health`: the health notes (notebookHealth.ts). `people`: people's notes (notebookPeople.ts). `spirit`: runes, the wheel of the year, practices and study (notebookSpirit.ts). `misc`: short notes to look things up in (notebookMisc.ts). */
export const PAGE_KINDS = ['list', 'calendar', 'shelf', 'projects', 'sheets', 'tasks', 'area', 'systems', 'crafts', 'health', 'people', 'spirit', 'misc', 'recipes', 'issues'] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

async function windowSettings(stateDir: string): Promise<{ language?: unknown; going?: unknown; lists?: unknown; columns?: unknown; folded?: unknown; books?: unknown; hidden?: unknown; kinds?: Record<string, unknown>; templates?: Record<string, unknown>; filters?: Record<string, unknown>; shopping?: unknown; origins?: unknown; order?: unknown; own?: Record<string, unknown>; colours?: Record<string, unknown>; obsidianColours?: unknown }> {
  const saved = await fs.readFile(windowFile(stateDir), 'utf8').then(JSON.parse).catch(() => null);
  return saved && typeof saved === 'object' ? saved : {};
}

type WindowSettings = Awaited<ReturnType<typeof windowSettings>>;
let saving: Promise<unknown> = Promise.resolve();
/** One at a time: each change starts from what the one before saved. */
function saveWindow(stateDir: string, changed: object | ((now: WindowSettings) => object)): Promise<void> {
  const save = saving.catch(() => {}).then(async () => {
    await fs.mkdir(stateDir, { recursive: true });
    const now = await windowSettings(stateDir);
    await fs.writeFile(windowFile(stateDir), JSON.stringify({ ...now, ...(typeof changed === 'function' ? changed(now) : changed) }));
  });
  saving = save;
  return save;
}

/** What goes to another PC, or into the vault's backup, with the settings (settings/transfer.ts), and the shape of each. Not when
 * each book was opened, nor whether this PC's Obsidian has the colours. */
const MOVED_ALONG = {
  order: 'array', hidden: 'array', own: 'object', colours: 'object', kinds: 'object', templates: 'object', lists: 'array', columns: 'array',
  folded: 'array', filters: 'object', shopping: 'string', language: 'string', going: 'string', origins: 'object',
} as const;
const shapeOf = (v: unknown) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
export type SectionSettings = Partial<Record<keyof typeof MOVED_ALONG, unknown>>;

/** Only what is known here, in the shape it should have. */
function sectionsOf(v: unknown): SectionSettings {
  const from = (shapeOf(v) === 'object' ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(MOVED_ALONG).filter(([k, shape]) => shapeOf(from[k]) === shape).map(([k]) => [k, from[k]]));
}
/** The sections' order, colours, pages and templates, and how the window was left. */
export const sectionSettings = async (stateDir: string): Promise<SectionSettings> => sectionsOf(await windowSettings(stateDir));

/** What the window's settings would be with a file's. Where the notes in the Archive were is added to what is known here. */
export async function withSections(stateDir: string, file: unknown): Promise<SectionSettings> {
  const [here, theirs] = [await sectionSettings(stateDir), sectionsOf(file)];
  const origins = { ...(theirs.origins as object), ...(here.origins as object) };
  return { ...theirs, ...(theirs.origins || here.origins ? { origins } : {}) };
}
/** Takes a file's; the ones from before are kept as notebook.json.bak. */
export async function importSections(stateDir: string, file: unknown): Promise<void> {
  const next = await withSections(stateDir, file);
  await fs.copyFile(windowFile(stateDir), `${windowFile(stateDir)}.bak`).catch((e) => { if (e.code !== 'ENOENT') throw e; });
  await saveWindow(stateDir, { ...Object.fromEntries(Object.keys(MOVED_ALONG).map((k) => [k, undefined])), ...next });
}

const turnedOff = ({ hidden }: WindowSettings): string[] => (Array.isArray(hidden) ? hidden.filter((f) => typeof f === 'string') : []);

/** The notebook's own pages at the side with the dividers. A "/" before their names keeps them apart from any folder. */
const OWN_TABS = ['/home', '/today'] as const;
export interface OwnTab {
  folder: (typeof OWN_TABS)[number];
  own: string;
  hidden: boolean;
  /** null: the one it came with. */
  colour: number | null;
  /** Its place in the settings' list, from 0. */
  at: number;
}
const isOwnTab = (folder: unknown): folder is OwnTab['folder'] => OWN_TABS.includes(folder as OwnTab['folder']);
const isColour = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= COLOURS;

/** Home and Today: whether they show, their colours and their places. */
export async function ownTabs(stateDir: string): Promise<OwnTab[]> {
  const { own } = await windowSettings(stateDir);
  return OWN_TABS.map((folder, i) => {
    const its = (own?.[folder] ?? {}) as Partial<OwnTab>;
    return { folder, own: folder.slice(1), hidden: its.hidden === true, colour: isColour(its.colour) ? its.colour : null, at: Number.isInteger(its.at) && its.at! >= 0 ? its.at! : i };
  });
}
const saveOwn = (stateDir: string, changed: Record<string, Partial<OwnTab>>) =>
  saveWindow(stateDir, ({ own }) => ({ own: { ...own, ...Object.fromEntries(Object.entries(changed).map(([f, its]) => [f, { ...(own?.[f] as object), ...its }])) } }));

/** Shows a divider, or hides it: the folder and its notes stay as they are. */
export async function showDivider(c: Where & Pick<Config, 'stateDir'>, folder: unknown, shown: unknown): Promise<void> {
  if (typeof shown !== 'boolean') throw new NoteError('Say whether the section shows.');
  if (isOwnTab(folder)) return saveOwn(c.stateDir, { [folder]: { hidden: !shown } });
  const known = await mustBeDivider(c, folder);
  await saveWindow(c.stateDir, (now) => ({ hidden: [...turnedOff(now).filter((f) => f !== known), ...(shown ? [] : [known])] }));
}

/** The dividers' order, when it was chosen here; [] when it's their folders' names that say it. */
export async function dividerOrder(stateDir: string): Promise<string[]> {
  return orderIn(await windowSettings(stateDir));
}
const orderIn = ({ order }: WindowSettings): string[] => (Array.isArray(order) ? order.filter((f) => typeof f === 'string') : []);

/** Puts the dividers in this order, Home and Today among them. The folders stay as they are; and each divider keeps the colour it had. */
export async function orderDividers(c: Parameters<typeof dividerPages>[0], folders: unknown): Promise<void> {
  const pages = await dividerPages(c);
  const known = new Set(pages.map((d) => d.folder).filter(Boolean));
  if (!Array.isArray(folders) || folders.some((f) => !known.has(f) && !isOwnTab(f))) throw new NoteError('This folder is not in the vault any more.');
  const said = [...new Set(folders as string[])];
  const own = said.filter(isOwnTab);
  if (own.length) await saveOwn(c.stateDir, Object.fromEntries(own.map((f) => [f, { at: said.indexOf(f) }])));
  // The ones not said, new meanwhile, keep their places.
  const order = said.filter((f) => !isOwnTab(f));
  // Only Home or Today moved: the folders still go by their names.
  if (own.length && pages.map((d) => d.folder).filter((f) => order.includes(f)).every((f, i) => f === order[i])) return;
  await saveWindow(c.stateDir, ({ colours }) => ({ order, colours: { ...Object.fromEntries(pages.filter((d) => !d.more).map((d) => [d.folder, d.colour])), ...colours } }));
}

/** Back to the order the folders' names say. */
export async function orderByNames(stateDir: string): Promise<void> {
  await saveWindow(stateDir, { order: undefined });
}

export async function colourDivider(c: Where & Pick<Config, 'stateDir'>, folder: unknown, colour: unknown): Promise<void> {
  if (isOwnTab(folder) && colour === null) return saveOwn(c.stateDir, { [folder]: { colour } });
  if (!isColour(colour)) throw new NoteError('Unknown colour.');
  if (isOwnTab(folder)) return saveOwn(c.stateDir, { [folder]: { colour } });
  const known = await mustBeDivider(c, folder);
  await saveWindow(c.stateDir, ({ colours }) => ({ colours: { ...colours, [known]: colour } }));
}

/** Whether Obsidian shows the dividers' colours too (sectionColours.ts); `waiting`: still to be turned on there. */
export async function coloursInObsidian(stateDir: string): Promise<'on' | 'waiting' | null> {
  const { obsidianColours: is } = await windowSettings(stateDir);
  return is === 'on' || is === 'waiting' ? is : null;
}
export const setColoursInObsidian = (stateDir: string, is: 'on' | 'waiting' | null) => saveWindow(stateDir, { obsidianColours: is ?? undefined });

/** The template of each divider's new notes, for those with one (notebookTemplates.ts). */
export async function templatesChosen(stateDir: string): Promise<Record<string, string>> {
  const { templates } = await windowSettings(stateDir);
  return Object.fromEntries(Object.entries(templates ?? {}).filter((t): t is [string, string] => typeof t[1] === 'string' && t[1] !== ''));
}
export async function saveTemplate(stateDir: string, folder: string, template: string): Promise<void> {
  await saveWindow(stateDir, ({ templates }) => {
    const { [folder]: _, ...others } = templates ?? {};
    return { templates: template ? { ...others, [folder]: template } : others };
  });
}

/** The tasks list the last shopping went to. */
export async function shoppingList(stateDir: string): Promise<string> {
  const { shopping } = await windowSettings(stateDir);
  return typeof shopping === 'string' ? shopping : '';
}
export const saveShopping = (stateDir: string, list: string): Promise<void> => saveWindow(stateDir, { shopping: list });

export async function windowLanguage(stateDir: string): Promise<WindowLanguage> {
  const { language } = await windowSettings(stateDir);
  return LANGUAGES.includes(language as WindowLanguage) ? (language as WindowLanguage) : 'en';
}

export async function setWindowLanguage(stateDir: string, language: unknown): Promise<void> {
  if (!LANGUAGES.includes(language as WindowLanguage)) throw new NoteError('Unknown language.');
  await saveWindow(stateDir, { language });
}

/** How Today shows the titles of the day. */
export const GOING = ['cards', 'list'] as const;
export type Going = (typeof GOING)[number];

export async function goingAs(stateDir: string): Promise<Going> {
  const { going } = await windowSettings(stateDir);
  return GOING.includes(going as Going) ? (going as Going) : 'cards';
}

export async function setGoingAs(stateDir: string, going: unknown): Promise<void> {
  if (!GOING.includes(going as Going)) throw new NoteError('Unknown way to show it.');
  await saveWindow(stateDir, { going });
}

/** The pages left as a list, by their folder; Home's covers are `home-now`. */
export async function pagesAsList(stateDir: string): Promise<string[]> {
  const { lists } = await windowSettings(stateDir);
  return Array.isArray(lists) ? lists.filter((p) => typeof p === 'string') : [];
}

export async function setPageAs(stateDir: string, page: unknown, as: unknown): Promise<void> {
  if (typeof page !== 'string' || !page || page.length > 300 || (as !== 'columns' && !GOING.includes(as as Going))) throw new NoteError('Unknown way to show it.');
  const kept = (all: unknown, on: boolean) => [...(Array.isArray(all) ? all : []).filter((p) => p !== page), ...(on ? [page] : [])];
  await saveWindow(stateDir, ({ lists, columns }) => ({ lists: kept(lists, as === 'list'), columns: kept(columns, as === 'columns') }));
}

/** The pages left as columns, by their folder: only the Linear issues' has them. */
export async function pagesAsColumns(stateDir: string): Promise<string[]> {
  const { columns } = await windowSettings(stateDir);
  return Array.isArray(columns) ? columns.filter((p) => typeof p === 'string') : [];
}

/** What was chosen last to find a section's notes by, and their order (notebookFilters.ts). */
export async function filtersLeft(stateDir: string, folder: string): Promise<{ by: Record<string, string>; sort: string }> {
  const { filters } = await windowSettings(stateDir);
  const its = filters?.[folder] as { by?: unknown; sort?: unknown } | undefined;
  return { by: its?.by && typeof its.by === 'object' ? (its.by as Record<string, string>) : {}, sort: typeof its?.sort === 'string' ? its.sort : '' };
}

export async function setFilters(c: Where & Pick<Config, 'stateDir'>, body: any): Promise<void> {
  const folder = await mustBeDivider(c, body?.folder);
  const by = Object.entries(body?.by ?? {}).filter((x): x is [string, string] => typeof x[1] === 'string' && x[1] !== '' && x[1].length <= 200 && x[0].length <= 100).slice(0, 30);
  const sort = typeof body?.sort === 'string' ? body.sort.slice(0, 110) : '';
  await saveWindow(c.stateDir, ({ filters }) => {
    const { [folder]: _, ...others } = filters ?? {};
    return { filters: by.length || sort ? { ...others, [folder]: { by: Object.fromEntries(by), sort } } : others };
  });
}

/** The parts of Today, of Home and of the shelf that can be folded, and which of them were left so. */
export const FOLDS = ['agenda', 'tasks', 'media', 'home-now', 'home-month', 'home-streaks', 'home-before'] as const;
/** On a shelf, a type, or one of its states: `shelf:book`, `shelf:book:want`. */
const foldable = (part: unknown): part is string => {
  if ((FOLDS as readonly unknown[]).includes(part)) return true;
  const [page, kind, shelf, ...more] = typeof part === 'string' ? part.split(':') : [];
  return page === 'shelf' && ([...MEDIA_KINDS, 'liveplay'] as string[]).includes(kind) && (shelf === undefined || (SHELVES as readonly string[]).includes(shelf)) && !more.length;
};

export async function foldedParts(stateDir: string): Promise<string[]> {
  const { folded } = await windowSettings(stateDir);
  return Array.isArray(folded) ? [...FOLDS.filter((part) => folded.includes(part)), ...folded.filter((part) => foldable(part) && !(FOLDS as readonly string[]).includes(part))] : [];
}

export async function setFolded(stateDir: string, part: unknown, folded: unknown): Promise<void> {
  if (!foldable(part) || typeof folded !== 'boolean') throw new NoteError('Unknown part of Today.');
  await saveWindow(stateDir, (now) => {
    const others = (Array.isArray(now.folded) ? now.folded : []).filter((p) => p !== part);
    return { folded: folded ? [...others, part] : others };
  });
}

/** When each book was last opened here, by its path in the vault. */
export async function booksOpened(stateDir: string): Promise<Record<string, string>> {
  const { books } = await windowSettings(stateDir);
  return books && typeof books === 'object' ? (books as Record<string, string>) : {};
}
export async function bookOpened(stateDir: string, book: string, now: Date): Promise<void> {
  const last = Object.entries({ ...(await booksOpened(stateDir)), [book]: now.toISOString() }).sort((a, b) => String(b[1]).localeCompare(String(a[1])));
  await saveWindow(stateDir, { books: Object.fromEntries(last.slice(0, 200)) });
}

/** The dividers with the page each one has: the one chosen, or the tasks for their folder (`tasks`, and no other), a calendar for the daily notes', a shelf for the media's, the health page for the training log's or the phone's files, the people's for theirs, projects and loose sheets for folders called Projects and Ideas, the systems for one with a tabletop game's folder, crafts for one with projects and their patterns or materials, an area for one kept in projects, roles, events or meetings, and a list for the rest. */
export async function dividerPages(c: Where & Pick<Config, 'stateDir' | 'taskLists'> & Partial<Pick<Config, 'accounts'>>): Promise<(Divider & { colour: number; kind: PageKind; tasks: boolean; issues: boolean; used: boolean; archive: boolean; template: string })[]> {
  const saved = await windowSettings(c.stateDir);
  const kinds = saved.kinds ?? {};
  const templates = await templatesChosen(c.stateDir);
  return Promise.all((await dividers(c, turnedOff(saved), Object.keys(kinds), orderIn(saved))).map(async (d, i) => {
    const its = saved.colours && Object.hasOwn(saved.colours, d.folder) ? saved.colours[d.folder] : undefined;
    // Without one chosen, its place gives it; behind More, grey.
    const colour = isColour(its) ? its : d.more ? 0 : (i % COLOURS) + 1;
    const chosen = Object.hasOwn(kinds, d.folder) ? (kinds[d.folder] as PageKind) : undefined;
    const holds = (role: string | undefined) => d.folder !== '' && d.folder.toLowerCase() === top(role ?? '');
    const tasks = c.taskLists.length > 0 && holds(c.vault.tasksFolder);
    // Only the folder itself: one inside another section leaves that section's page as it is.
    const issues = d.folder !== '' && d.folder === (c.vault.linearFolder ?? '').replace(/^[\\/]+|[\\/]+$/g, '');
    const usual = tasks ? 'tasks' : issues ? 'issues' : holds(c.vault.dailyFolder) ? 'calendar' : holds(c.vault.mediaFolder) ? 'shelf' : holds(c.vault.trainingLog.note) || holds(c.vault.phone.folder) ? 'health' : holds(c.vault.peopleFolder) ? 'people' : PROJECTS.test(d.name) ? 'projects' : IDEAS.test(d.name) ? 'sheets' : MISC.test(d.name) ? 'misc' : (await holdsSystems(c, d.folder)) ? 'systems' : (await holdsCrafts(c, d.folder)) ? 'crafts' : (await holdsSpirit(c, d.folder)) ? 'spirit' : (await keptAsArea(c, d.folder)) ? 'area' : RECIPES.test(d.name) ? 'recipes' : 'list';
    return { ...d, colour, tasks, issues, used: d.folder !== '' && usedBySettings(c, d.folder), archive: ARCHIVE.test(d.name), template: templates[d.folder] ?? '', kind: chosen && PAGE_KINDS.includes(chosen) && (chosen !== 'tasks' || tasks) && (chosen !== 'issues' || issues) ? chosen : usual };
  }));
}

/** What an area's folders are for, by their names in either language. */
const SECTIONS = {
  inbox: /^(inbox|caixa de entrada)$/i,
  projects: PROJECTS,
  roles: /^(roles|pap[ée]is|cargos|fun[çc][õo]es)$/i,
  events: /^(events|eventos)$/i,
  meetings: /^(meetings|reuni[õo]es)$/i,
  writing: /^(writing|texts|escrita|textos)$/i,
  ideas: IDEAS,
};
export type Section = keyof typeof SECTIONS;
export function sectionOf(folder: string): Section | undefined {
  const { name } = folderLabel(folder.normalize('NFC'));
  return (Object.keys(SECTIONS) as Section[]).find((s) => SECTIONS[s].test(name));
}

/** Whether a folder is a tabletop game's: its note has its name, also as its `system` (as liveplay.ts knows them). */
export async function isSystem(c: Where, folder: string): Promise<boolean> {
  const name = path.posix.basename(folder);
  const text = await fs.readFile(path.join(c.vaultPath, folder, `${name}.md`), 'utf8').catch(() => '');
  return fold(said(text, 'system')) === fold(name);
}
async function holdsSystems(c: Where, folder: string): Promise<boolean> {
  if (!folder) return false;
  for (const e of await entries(path.join(c.vaultPath, folder))) if (e.isDirectory() && (await isSystem(c, `${folder}/${e.name}`))) return true;
  return false;
}

async function holdsCrafts(c: Where, folder: string): Promise<boolean> {
  return folder !== '' && keptAsCrafts((await entries(path.join(c.vaultPath, folder))).filter((e) => e.isDirectory()).map((e) => e.name));
}

async function holdsSpirit(c: Where, folder: string): Promise<boolean> {
  return folder !== '' && keptAsSpirit((await entries(path.join(c.vaultPath, folder))).filter((e) => e.isDirectory()).map((e) => e.name));
}

/** Whether a divider, or a folder in it, has at least two of these: projects, roles, events, meetings. */
async function keptAsArea(c: Where, folder: string): Promise<boolean> {
  if (!folder) return false;
  const inside = async (rel: string) => (await entries(path.join(c.vaultPath, rel))).filter((e) => e.isDirectory()).map((e) => e.name);
  const kept = (names: string[]) => new Set(names.map(sectionOf).filter((s) => s === 'projects' || s === 'roles' || s === 'events' || s === 'meetings')).size > 1;
  const first = await inside(folder);
  if (kept(first)) return true;
  for (const sub of first) if (kept(await inside(`${folder}/${sub}`))) return true;
  return false;
}

const originsIn = ({ origins }: WindowSettings): Record<string, string> =>
  Object.fromEntries(Object.entries(origins && typeof origins === 'object' ? origins : {}).filter((e): e is [string, string] => typeof e[1] === 'string'));
/** Where each note in the Archive was, to put it back there. */
export const noteOrigins = async (stateDir: string) => originsIn(await windowSettings(stateDir));

function originsAfter(origins: Record<string, string>, move: Move): Record<string, string> {
  const inArchive = (p: string) => p.includes('/') && ARCHIVE.test(folderLabel(p.split('/')[0]).name);
  const isNote = /\.md$/i.test(move.to);
  const out: Record<string, string> = {};
  for (const [at, was] of Object.entries(origins)) {
    const now = movedPath(at, move);
    if (!inArchive(now)) continue; // It's back.
    // Another name while it's there: it goes back with it.
    out[now] = isNote && now !== at ? path.posix.join(path.posix.dirname(was), path.posix.basename(now)) : movedPath(was, move);
  }
  if (isNote && inArchive(move.to) && !inArchive(move.from)) out[move.to] = move.from;
  return out;
}

/** The window's own settings after a folder, or a note, moved: its page, whether it's hidden, and the books opened in it. */
export async function windowMoved(c: Where & Pick<Config, 'stateDir' | 'taskLists'>, move: Move, kind?: string): Promise<void> {
  const its = <T>(x: Record<string, T> | undefined) => Object.fromEntries(Object.entries(x ?? {}).map(([k, v]) => [movedPath(k, move), v]));
  await saveWindow(c.stateDir, (now) => ({
    ...(now.kinds ? { kinds: its(now.kinds) } : {}),
    ...(now.templates ? { templates: Object.fromEntries(Object.entries(its(now.templates)).map(([k, t]) => [k, typeof t === 'string' ? movedPath(t, move) : t])) } : {}),
    ...(now.books && typeof now.books === 'object' ? { books: its(now.books as Record<string, unknown>) } : {}),
    ...(now.filters ? { filters: its(now.filters) } : {}),
    ...(now.colours ? { colours: its(now.colours) } : {}),
    ...(now.order ? { order: orderIn(now).map((f) => movedPath(f, move)).filter((f) => !f.includes('/')) } : {}),
    // In the Archive it is no divider: back from there, it shows.
    hidden: turnedOff(now).map((f) => movedPath(f, move)).filter((f) => !f.includes('/')),
    origins: originsAfter(originsIn(now), move),
  }));
  const now = (await dividerPages(c)).find((d) => d.folder === move.to);
  if (kind && now && now.kind !== kind) await setPageKind(c, move.to, kind);
}

export async function setPageKind(c: Where & Pick<Config, 'stateDir'>, folder: unknown, kind: unknown): Promise<void> {
  if (!PAGE_KINDS.includes(kind as PageKind)) throw new NoteError('Unknown kind of page.');
  const known = await mustBeDivider(c, folder);
  await saveWindow(c.stateDir, ({ kinds }) => ({ kinds: { ...kinds, [known]: kind } }));
}

// --- Calendar ------------------------------------------------------------------------------------------------

export interface CalendarDay {
  /** YYYY-MM-DD */
  date: string;
  /** The day's own note, and the first words written in it. */
  note?: string;
  text?: string;
  /** Other notes of that day. */
  others: { note: string; name: string }[];
}

const MAX_WORDS = 90;

/** What a person wrote in a note: without the properties, the service's sections, code and comments. */
export const ownText = (text: string) => text
  .replace(/\r\n?/g, '\n')
  .replace(/^---\n[^]*?\n---[ \t]*(?:\n|$)/, '')
  .replace(/^%% vault-sync:start (.+?) %%[^]*?^%% vault-sync:end \1 %%[ \t]*$/gm, '')
  .replace(/^(```|~~~)[^]*?^\1[ \t]*$/gm, '')
  .replace(/%%[^]*?%%/g, '');

/** A line's words, without the signs of its links and its bold. */
export const plain = (line: string) => line
  .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/\*\*|==|~~|`/g, '')
  .replace(/(^|[\s(])([*_])(\S(?:.*?\S)?)\2(?=$|[\s.,;:!?)])/g, '$1$3')
  .trim();

/** The first words a person wrote in a day's note: not the properties, the service's sections, headings or signs. */
export function dayWords(text: string): string {
  const words = ownText(text)
    .split('\n')
    .filter((l) => !/^\s*(#{1,6}\s|>|\||!\[|<|-{3,}\s*$)/.test(l))
    .map((l) => plain(l.replace(/^\s*(?:[-*+]|\d+[.)])(?:\s+|$)(?:\[.\](?:\s+|$))?/, '')))
    .filter(Boolean)
    .join(' · ');
  const letters = Array.from(words);
  return letters.length > MAX_WORDS ? `${letters.slice(0, MAX_WORDS).join('').trimEnd()}…` : words;
}

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T12:00:00Z`).toISOString().startsWith(s);

export function dateInName(name: string): string | undefined {
  const found = /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/.exec(name)?.[0];
  return found && isDate(found) ? found : undefined;
}
/** A property's value without its quotes. */
export const said = (text: string, key: string) => (readProperty(text, key) ?? '').trim().replace(/^["']|["']$/g, '');
/** The day in a note's own date property. */
export function dateSaid(c: Where, text: string): string | undefined {
  const day = said(text, c.vault.propertyNames.eventDate).slice(0, 10);
  return isDate(day) ? day : undefined;
}

/** The daily notes' paths and their dates, for any name format: the dates are named, as the names can't be read back. */
let dailyNames: { format: string; dates: Map<string, string> } | null = null;
export function dailyDate(c: Where, note: string): string | undefined {
  const format = `${c.vault.dailyFolder}\n${c.vault.dailyFormat}`;
  if (dailyNames?.format !== format) {
    const dates = new Map<string, string>();
    for (let date = '1990-01-01'; date < '2061'; date = addDays(date, 1)) dates.set(dailyNote(c.vault, date).normalize('NFC').toLowerCase(), date);
    dailyNames = { format, dates };
  }
  return dailyNames.dates.get(note.normalize('NFC').toLowerCase());
}

/** A divider's month: its days with notes, and the notes of no day at all, by chapter. */
export async function calendarMonth(c: Where, folder: string, month: string): Promise<{ days: CalendarDay[]; undated: Chapter[] }> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new NoteError('Unknown month.');
  const days = new Map<string, CalendarDay>();
  const day = (date: string) => days.get(date) ?? days.set(date, { date, others: [] }).get(date)!;
  const undated: Chapter[] = [];
  for (const ch of await chapters(c, folder)) {
    const rest: NoteItem[] = [];
    for (const n of ch.notes) {
      const daily = dailyDate(c, n.note);
      let date = daily ?? dateInName(n.name);
      if (date && !date.startsWith(month)) continue;
      const text = date && !daily ? '' : await fs.readFile(path.join(c.vaultPath, n.note), 'utf8').catch(() => '');
      date ??= dateSaid(c, text);
      if (!date) rest.push(n);
      else if (!date.startsWith(month)) continue;
      else if (daily) Object.assign(day(date), { note: n.note, text: dayWords(text) });
      else day(date).others.push({ note: n.note, name: n.name });
    }
    if (rest.length) undated.push({ name: ch.name, notes: rest });
  }
  for (const d of days.values()) d.others.sort((a, b) => byName(a.name, b.name));
  return { days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), undated };
}

/** Makes a day's note from the daily template, as the service does for today's; the one there is stays. */
export async function newDayNote(c: Where, date: unknown, now: Date): Promise<string> {
  if (typeof date !== 'string' || !isDate(date)) throw new NoteError('Unknown day.');
  const io = new VaultIO(false, () => {});
  const template = await io.read(dailyTemplatePath(c));
  if (template === null) throw new NoteError('The template of the daily notes was not found.');
  const formats = templateFormats(await io.read(templatesJsonPath(c.vaultPath)));
  const note = dailyNote(c.vault, date);
  await io.create(vaultFile(c.vaultPath, note), fillTemplate(template, { title: date, date, now, ...formats }));
  return note;
}

/** The time to write in a note, in the vault's own format; with the day too, in a note that isn't a day's. */
export async function stamp(c: Where, note: string, now: Date): Promise<string> {
  const formats = templateFormats(await fs.readFile(templatesJsonPath(c.vaultPath), 'utf8').catch(() => null));
  return fillTemplate(dailyDate(c, note) ? '{{time}}' : '{{date}} {{time}}', { title: '', date: localDate(now), now, ...formats });
}

// --- Shelf ---------------------------------------------------------------------------------------------------

/** In this order: what's going on, what's wanted, what's finished, what was dropped, and what doesn't say. */
export const SHELVES = ['now', 'want', 'done', 'dropped', 'none'] as const;
export type Shelf = (typeof SHELVES)[number];
/** The kinds of media, in the order of the vault's own words for them (i18n.ts, mediaTypes). */
export const MEDIA_KINDS = ['book', 'film', 'series', 'game', 'ttrpg', 'music', 'podcast', 'artist', 'other'] as const;

/** A web address, or an image of the vault as its path. */
export type Cover = { url: string } | { image: string };

export interface ShelfItem {
  note: string;
  name: string;
  /** `liveplay`: a tabletop game watched or listened to, whose `creator` is the game's system (liveplay.ts). */
  kind: (typeof MEDIA_KINDS)[number] | 'liveplay';
  cover?: Cover;
  creator?: string;
  /** 1 to 5. */
  rating?: number;
  /** YYYY-MM-DD: since when it's going on, or when it was finished. */
  day?: string;
  /** YYYY-MM-DD: the last day it was used, when that's lately (recentMedia.ts). */
  used?: string;
}

const IMAGES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif' };
const isImage = (name: string) => path.extname(name).toLowerCase() in IMAGES;

/** Finds an image as Obsidian names it: by its path, from the vault or from the note's folder, or only by its name. */
export function imagesOf(c: Where): (name: string, from?: string) => Promise<string | undefined> {
  let images: Map<string, string> | undefined;
  return async (name, from = '') => {
    if (!isImage(name)) return undefined;
    if (!images) {
      images = new Map();
      for await (const f of filesIn(c.vaultPath, '')) {
        if (!isImage(f)) continue;
        images.set(f.normalize('NFC').toLowerCase(), f);
        const short = path.posix.basename(f).normalize('NFC').toLowerCase();
        if (!images.has(short)) images.set(short, f);
      }
    }
    const key = (p: string) => path.posix.normalize(p.replace(/\\/g, '/')).replace(/^\//, '').normalize('NFC').toLowerCase();
    return images.get(key(name)) ?? images.get(key(`${from}/${name}`));
  };
}

/** The cover a property gives: a web address, or an image of the vault, as a link or by its name. */
async function coverSaid(said: string, inVault: ReturnType<typeof imagesOf>, from = ''): Promise<Cover | undefined> {
  if (/^https:\/\/[^\s"<>]+$/i.test(said)) return { url: said };
  const image = await inVault(said.replace(/^!?\[\[([^\]|#]+).*$/, '$1').trim(), from);
  return image ? { image } : undefined;
}

/** A note's picture: its cover, or else the first image in its text that can be shown (a project's photo). */
export async function pictures(c: Where & Pick<Config, 'language'>, notes: { note: string; text: string }[]): Promise<Record<string, Cover>> {
  const key = detailKeys(texts(c.language)).cover;
  const inVault = imagesOf(c);
  const found: Record<string, Cover> = {};
  for (const { note, text } of notes) {
    const inText = [...text.matchAll(/!\[\[([^\]|#]+)[^\]]*\]\]|!\[[^\]]*\]\(<?([^\s)>]+)[^)]*\)/g)].map((m) => {
      try {
        return m[1] ?? decodeURIComponent(m[2]);
      } catch {
        return m[2];
      }
    });
    for (const said of [(readProperty(text, key) ?? '').trim(), ...inText]) {
      const cover = said && (await coverSaid(said, inVault, path.posix.dirname(note)));
      if (!cover) continue;
      found[note] = cover;
      break;
    }
  }
  return found;
}

/** A liveplay's own properties: the same in every language, as its template has them. */
export const PLAY_KEYS = { status: 'status', start: 'start', end: 'end', rating: 'rating' };

/** A tabletop game watched or listened to, and the game's system. */
export interface Play {
  note: string;
  text: string;
  system: string;
}

/** A divider's notes about books, films and the like (those with a type or a cover), by shelf; and the others, by chapter. `plays` join them; `lately` says when a title was used, by its note and its days. */
export async function shelves(c: Where & Pick<Config, 'language'>, folder: string, plays: Play[] = [], lately: (note: string, own: string[]) => string | undefined = () => undefined): Promise<{ shelves: { shelf: Shelf; items: ShelfItem[] }[]; others: Chapter[] }> {
  const t = texts(c.language);
  const k = { ...mediaKeys(t), ...detailKeys(t) };
  const status = (text: string, key: string): Shelf => {
    const v = (readProperty(text, key) ?? '').trim().toLowerCase();
    const s = t.mediaStatus;
    return s.now.includes(v) ? 'now' : v === s.want ? 'want' : s.done.includes(v) ? 'done' : v === s.dropped ? 'dropped' : 'none';
  };
  const inVault = imagesOf(c);
  const by = new Map<Shelf, ShelfItem[]>(SHELVES.map((s) => [s, []]));
  const others: Chapter[] = [];
  const put = async (note: string, name: string, kind: ShelfItem['kind'], text: string, creator: string, keys = PLAY_KEYS) => {
    const get = (key: string) => (readProperty(text, key) ?? '').trim();
    const shelf = status(text, keys.status);
    const cover = await coverSaid(get(k.cover), inVault);
    const rating = Math.round(Number(get(keys.rating).replace(',', '.')));
    const day = get(shelf === 'done' || shelf === 'dropped' ? keys.end : keys.start).slice(0, 10);
    const used = lately(note, [keys.start, keys.end].map((key) => get(key).slice(0, 10)).filter(isDate));
    by.get(shelf)!.push({
      note, name, kind,
      ...(cover ? { cover } : {}),
      ...(creator && !/^[[{]/.test(creator) ? { creator } : {}),
      ...(rating >= 1 && rating <= 5 ? { rating } : {}),
      ...(isDate(day) ? { day } : {}),
      ...(used ? { used } : {}),
    });
  };
  const isPlay = new Set(plays.map((p) => p.note));
  for (const p of plays) await put(p.note, path.posix.basename(p.note).replace(/\.md$/i, ''), 'liveplay', p.text, p.system);
  for (const ch of await chapters(c, folder)) {
    const rest: NoteItem[] = [];
    for (const n of ch.notes) {
      if (isPlay.has(n.note)) continue;
      const text = await fs.readFile(path.join(c.vaultPath, n.note), 'utf8').catch(() => '');
      const get = (key: string) => (readProperty(text, key) ?? '').trim();
      const type = mediaType(get(k.type), t);
      const said = get(k.cover);
      if (type === null && !said) {
        rest.push(n);
        continue;
      }
      await put(n.note, shownTitle(n.note, text, t).name, MEDIA_KINDS[type === null ? -1 : t.mediaTypes.indexOf(type)] ?? 'other', text, get(k.creator).replace(/!?\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1'), k);
    }
    if (rest.length) others.push({ name: ch.name, notes: rest });
  }
  // By name; what has a day, the newest first and before the rest.
  for (const items of by.values()) items.sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '') || byName(a.name, b.name));
  by.get('want')!.sort((a, b) => byName(a.name, b.name));
  return { shelves: SHELVES.map((shelf) => ({ shelf, items: by.get(shelf)! })).filter((s) => s.items.length), others };
}

/** An image of the vault, for a cover: only images, only inside the vault (also after links), and not in hidden folders. */
export const vaultImage = (c: Where, image: string): Promise<{ type: string; bytes: Buffer }> => fileInside(c, image, IMAGES, 'That is not an image in this vault.');
/** A PDF of the vault. */
export const vaultBook = (c: Where, book: string): Promise<{ type: string; bytes: Buffer }> => fileInside(c, book, { '.pdf': 'application/pdf' }, 'That is not a book in this vault.');

async function fileInside(c: Where, asked: string, types: Record<string, string>, no: string): Promise<{ type: string; bytes: Buffer }> {
  const none = new NoteError(no);
  try {
    const vault = realpathSync(c.vaultPath);
    const file = realpathSync(path.resolve(vault, asked));
    const rel = path.relative(vault, file);
    const type = types[path.extname(file).toLowerCase()];
    if (!type || rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep).some((s) => s.startsWith('.'))) throw none;
    return { type, bytes: await fs.readFile(file) };
  } catch {
    throw none;
  }
}

// --- Projects ------------------------------------------------------------------------------------------------

/** A project's status, for the page: one of these, or `other` for a word of the person's own. */
export const PROJECT_STATES = ['now', 'other', 'paused', 'finished'] as const;
export type ProjectState = (typeof PROJECT_STATES)[number];

/** The words of either language: the language may have changed since they were written. */
export const PAUSED = /^(paused|on hold|em pausa|pausad[oa])$/i;
const FINISHED = /^(finished|done|acabad[oa]|terminad[oa]|conclu[ií]d[oa])$/i;

export interface ProjectItem {
  note: string;
  name: string;
  /** The status as written. */
  status: string;
  category?: string;
  /** YYYY-MM-DD */
  started?: string;
  finished?: string;
  /** What "Where I left off" says. */
  leftOff: string[];
  /** The newest line of its Updates. */
  update?: { date: string; text: string };
  /** Its own tasks: how many are done, how many there are, and the first one to do. */
  tasks?: { done: number; all: number; next?: string };
  /** Its project in Linear, and the issues open there, as its note says them. */
  linear?: LinearPart;
  /** In progress, and still for longer than the settings allow: for how many days. */
  still?: number;
}

function projectTasks(text: string): ProjectItem['tasks'] {
  const boxes = [...ownText(text).matchAll(/^\s*(?:[-*+]|\d+[.)]) \[([ xX])\] +(\S.*)$/gm)];
  if (!boxes.length) return undefined;
  const next = boxes.find((b) => b[1] === ' ');
  return { done: boxes.filter((b) => b[1] !== ' ').length, all: boxes.length, ...(next ? { next: plain(next[2]) } : {}) };
}

/** Where a project is, by its status. */
export function projectState(text: string): ProjectState {
  const status = (readProperty(text, 'status') ?? '').trim();
  return inProgress(text) ? 'now' : PAUSED.test(status) ? 'paused' : FINISHED.test(status) ? 'finished' : 'other';
}

/** The word NotesBook writes for a project in progress. */
export const nowWord = (language: Config['language']): string => (language === 'pt' ? 'em curso' : 'in progress');

/** A project from its note's text; `made`: the days that say what was worked on. */
export function projectItem(c: Where, n: NoteItem, text: string, made: ReturnType<typeof madeIn>, today: string): { state: ProjectState; item: ProjectItem & { moved: string } } {
  const get = (key: string) => (readProperty(text, key) ?? '').trim();
  const status = get('status');
  const state = projectState(text);
  const update = lastUpdate(text);
  const worked = lastMade({ note: n.note.replace(/\.md$/i, ''), name: n.name }, made) ?? '';
  const last = update?.date ?? localDate(new Date(n.changed));
  const moved = worked > last ? worked : last;
  const still = Math.round((Date.parse(today) - Date.parse(moved)) / 86_400_000);
  const [started, finished] = ['started', 'finished'].map((k) => get(k).slice(0, 10));
  const tasks = projectTasks(text);
  const linear = linearIssuesIn(text);
  return {
    state,
    item: {
      note: n.note, name: n.name, status, moved,
      ...(get('category') ? { category: plain(get('category')) } : {}),
      ...(isDate(started) ? { started } : {}),
      ...(isDate(finished) ? { finished } : {}),
      leftOff: leftOffLines(text).map(plain).filter(Boolean),
      ...(update ? { update: { date: update.date, text: plain(update.text) } } : {}),
      ...(tasks ? { tasks } : {}),
      ...(linear ? { linear } : {}),
      ...(state === 'now' && still > c.vault.staleProjectDays ? { still } : {}),
    },
  };
}

/** A divider's projects (its notes with a `status`), by state, the last to move first; and its other notes, by chapter. */
export async function projects(c: Where, folder: string, now: Date): Promise<{ groups: { state: ProjectState; status: string; items: ProjectItem[] }[]; others: Chapter[] }> {
  const today = localDate(now);
  // The days whose note says it was worked on also count as moving, as in the weekly review.
  const dates = Array.from({ length: c.vault.staleProjectDays + 1 }, (_, i) => addDays(today, -i));
  const made = madeIn(dates, await Promise.all(dates.map((d) => fs.readFile(path.join(c.vaultPath, dailyNote(c.vault, d)), 'utf8').catch(() => null))));
  const groups = new Map<string, { state: ProjectState; status: string; items: (ProjectItem & { moved: string })[] }>();
  const others: Chapter[] = [];
  for (const ch of await chapters(c, folder)) {
    const rest: NoteItem[] = [];
    for (const n of ch.notes) {
      const text = await fs.readFile(path.join(c.vaultPath, n.note), 'utf8').catch(() => '');
      const status = (readProperty(text, 'status') ?? '').trim();
      if (!status) {
        rest.push(n);
        continue;
      }
      const { state, item } = projectItem(c, n, text, made, today);
      const key = state === 'other' ? `other ${fold(status)}` : state;
      if (!groups.has(key)) groups.set(key, { state, status, items: [] });
      groups.get(key)!.items.push(item);
    }
    if (rest.length) others.push({ name: ch.name, notes: rest });
  }
  const day = (p: ProjectItem & { moved: string }) => p.finished ?? p.moved;
  return {
    groups: [...groups.values()]
      .sort((a, b) => PROJECT_STATES.indexOf(a.state) - PROJECT_STATES.indexOf(b.state) || byName(a.status, b.status))
      .map((g) => ({ ...g, items: g.items.sort((a, b) => day(b).localeCompare(day(a)) || byName(a.name, b.name)).map(({ moved: _, ...p }) => p) })),
    others,
  };
}

/** A project's text in another state: its status in the vault's language, and the day it finished, which goes when it goes on again. */
export function projectIn(text: string, state: unknown, today: string, language: Config['language']): string {
  if (!readProperty(text, 'status')) throw new NoteError('This note has no status any more.');
  const t = texts(language);
  switch (state) {
    case 'now':
      return setProperties(text, { status: nowWord(language), finished: '' }) ?? text;
    case 'paused':
      return setProperties(text, { status: t.statusPaused, finished: '' }) ?? text;
    case 'finished':
      return setOrAddProperties(text, { status: t.statusFinished, finished: today }) ?? text;
    default:
      throw new NoteError('Unknown status.');
  }
}

/** A project's text with today's update at the top of its Updates. */
export function projectUpdated(text: string, said: unknown, today: string, language: Config['language']): string {
  const words = typeof said === 'string' ? said.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
  if (!words) throw new NoteError('Write something first.');
  return addUpdate(text, { date: today, text: words }, texts(language).updatesHeading);
}

// --- Loose sheets --------------------------------------------------------------------------------------------

const SHEET_LINES = 9;
const SHEET_LETTERS = 320;

export interface SheetLine {
  text: string;
  as?: 'head' | 'item' | 'todo' | 'done' | 'quote';
}

/** How a note begins, line by line, for its sheet: without the properties, the service's sections and its own title said again. */
export function sheetLines(text: string, name: string): { lines: SheetLine[]; cut: boolean } {
  const lines: SheetLine[] = [];
  let left = SHEET_LETTERS;
  for (const raw of ownText(text).split('\n')) {
    if (/^\s*([-*_])(\s*\1){2,}\s*$|^\s*\||^\s*<|^\s*!\[/.test(raw)) continue;
    const m = /^\s*(?:(#{1,6})\s+|(>)\s?(?:\[![^\]]*\][+-]?)?\s*|(?:[-*+]|\d+[.)])\s+(?:\[(.)\]\s+)?)?(.*)$/.exec(raw)!;
    const said = plain(m[4]);
    if (!said || (m[1] && !lines.length && fold(said) === fold(name))) continue;
    if (lines.length === SHEET_LINES || left <= 0) return { lines, cut: true };
    const letters = Array.from(said);
    const as = m[1] ? 'head' : m[2] ? 'quote' : m[3] !== undefined ? (m[3] === ' ' ? 'todo' : 'done') : /^\s*(?:[-*+]|\d+[.)])\s/.test(raw) ? 'item' : undefined;
    lines.push({ text: letters.length > left ? `${letters.slice(0, left).join('').trimEnd()}…` : said, ...(as ? { as } : {}) });
    left -= letters.length;
  }
  return { lines, cut: left < 0 };
}

/** A divider's notes with how each one begins, by chapter, the newest first. */
export async function sheets(c: Where, folder: string): Promise<{ name: string; notes: (NoteItem & ReturnType<typeof sheetLines>)[] }[]> {
  return Promise.all((await chapters(c, folder)).map(async (ch) => ({
    name: ch.name,
    notes: await Promise.all(ch.notes.map(async (n) => ({ ...n, ...sheetLines(await fs.readFile(path.join(c.vaultPath, n.note), 'utf8').catch(() => ''), n.name) }))),
  })));
}
