// SPDX-License-Identifier: GPL-3.0-or-later
// The dividers as folders: a new one, another name or emoji, and removing one, which moves its folder to the Archive.
// Nothing is ever deleted. The folder changes in one step; then everything that names it follows (folderMove.ts). What
// is left to do is written down first (folder-move.json), so a move that was cut short is finished at the next start.

import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import { type Config, loadConfig } from './config.ts';
import { type Move, OBSIDIAN_FILES, moveInObsidian, moveInSettings, moveInState, movedLinks, usedBySettings } from './folderMove.ts';
import { ARCHIVE, byName, byPlace, dividerOrder, dividerPages, entries, filesIn, folderLabel, mustBeDivider, orderByNames, orderDividers, saveTemplate, setPageKind, windowMoved } from './notebook.ts';
import { NoteLinks } from './noteLinks.ts';
import { NEW_KINDS, mustBeFolders, mustBeTemplate } from './notebookTemplates.ts';
import { NoteEditor, NoteError } from './noteEditor.ts';
import { editSettings } from './settings/save.ts';
import { loadState, saveState } from './state.ts';

export interface Moved {
  /** Where the folder, or the note, is now. */
  folder: string;
  /** How many notes had links to put right. */
  links: number;
  /** Files that still name the old folder: they couldn't be read or written. */
  left: string[];
}

export interface Tools {
  configPath: string;
  editor: NoteEditor;
}

const MAX_NAME = 60;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
export const LOCKED = ['EBUSY', 'EPERM', 'EACCES'];
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const same = (a: string, b: string) => a.normalize('NFC').toLowerCase() === b.normalize('NFC').toLowerCase();
const journal = (stateDir: string) => path.join(stateDir, 'folder-move.json');
const topFolders = async (c: Pick<Config, 'vaultPath'>) => (await entries(c.vaultPath)).filter((e) => e.isDirectory()).map((e) => e.name).sort(byName);
const numberOf = (folder: string) => /^\s*(\d+)[\s._-]+/.exec(folder);

/** A folder's name from what was typed, with the number that keeps its place. */
function named(body: any, number: string): string {
  if (typeof body?.name !== 'string' || (body.icon !== undefined && typeof body.icon !== 'string')) throw new NoteError('Give the section a name.');
  let name = body.name.normalize('NFC').trim();
  let icon = (body.icon ?? '').normalize('NFC').trim();
  const typed = folderLabel(name);
  // The emoji typed with the name.
  if (!icon && typed.icon && !numberOf(name)) ({ name, icon } = typed);
  if (!name) throw new NoteError('Give the section a name.');
  if (name.length > MAX_NAME) throw new NoteError('This name is too long.');
  if (safeName(name) !== name.replace(/\s+/g, ' ') || RESERVED.test(name)) throw new NoteError('A folder can’t have this name. Leave out signs like / : ? # and a full stop at the end.');
  const folder = `${number}${icon ? `${icon} ` : ''}${name.replace(/\s+/g, ' ')}`;
  const label = folderLabel(folder);
  if (icon && (label.icon !== icon || label.name === folder.trim())) throw new NoteError('The picture has to be one emoji.');
  if (label.name !== name.replace(/\s+/g, ' ')) throw new NoteError('Start the name with a letter.');
  return folder;
}

async function mustBeFree(c: Config, folder: string, but = ''): Promise<void> {
  const label = folderLabel(folder).name;
  for (const f of await topFolders(c)) if (f !== but && (same(f, folder) || same(folderLabel(f).name, label))) throw new NoteError('There is already a folder with this name.');
}

/** After the last one, before the Archive, when the folders are numbered. */
function nextNumber(folders: string[]): string {
  const at = (list: string[]) => list.map((f) => Number(numberOf(f)?.[1] ?? NaN)).filter((n) => !Number.isNaN(n));
  const others = folders.filter((f) => !ARCHIVE.test(folderLabel(f).name));
  const used = at(others);
  if (!used.length || at(folders).length < 2) return '';
  const end = Math.min(...at(folders.filter((f) => ARCHIVE.test(folderLabel(f).name))), Infinity);
  const before = used.filter((n) => n < end);
  const last = before.length ? Math.max(...before) : 0;
  const next = last + 5 < end ? last + 5 : last + 1 < end ? last + 1 : last;
  return `${String(next).padStart(2, '0')} `;
}

export async function addDivider(c: Config, body: any): Promise<{ folder: string }> {
  const folder = named(body, nextNumber(await topFolders(c)));
  if (ARCHIVE.test(folderLabel(folder).name) && (await archiveOf(c))) throw new NoteError('There is already a folder with this name.');
  await mustBeFree(c, folder);
  // All that was chosen is checked before anything is made.
  if (body.kind !== undefined && !NEW_KINDS.includes(body.kind)) throw new NoteError('Unknown kind of page.');
  const inside = mustBeFolders(c, body.kind, body.folders);
  const template = await mustBeTemplate(c, body.template);
  await fs.mkdir(path.join(c.vaultPath, folder));
  for (const name of inside) await fs.mkdir(path.join(c.vaultPath, folder, name));
  // A page chosen, so it isn't put behind More for having no notes yet.
  const { kind } = (await dividerPages(c)).find((d) => d.folder === folder)!;
  await setPageKind(c, folder, body.kind ?? kind);
  if (template) await saveTemplate(c.stateDir, folder, template);
  // With an order chosen, the new one is the last of it.
  const order = await dividerOrder(c.stateDir);
  if (order.length) await orderDividers(c, [...(await dividerPages(c)).map((d) => d.folder).filter((f) => f && f !== folder), folder]);
  return { folder };
}

export async function renameDivider(c: Config, body: any, tools: Tools): Promise<Moved> {
  const from = await realDivider(c, body?.folder);
  const number = numberOf(from)?.[0].trimStart() ?? '';
  const to = named(body, number);
  if (to === from) return { folder: from, links: 0, left: [] };
  if (ARCHIVE.test(folderLabel(from).name) !== ARCHIVE.test(folderLabel(to).name)) throw new NoteError('The Archive keeps its name: that is how NotesBook knows it.');
  await mustBeFree(c, to, from);
  return moveFolder(c, { from, to }, tools);
}

// --- The order, in the folders' names ----------------------------------------------------------------------------

/** The same folder with this number. A year in front is part of the name, and stays. */
function renumbered(folder: string, n: number): string {
  const m = numberOf(folder);
  const bare = m && Number(m[1]) < 1000 ? folder.slice(m[0].length) : folder.trim();
  return `${String(n).padStart(2, '0')} ${bare}`;
}

/** The longest run of folders whose numbers go up already: they keep them. */
function rising(numbers: number[]): Set<number> {
  const best = numbers.map(() => 1);
  const before = numbers.map(() => -1);
  numbers.forEach((n, i) => {
    for (let j = 0; j < i; j++) if (numbers[j] < n && best[j] + 1 > best[i]) [best[i], before[i]] = [best[j] + 1, j];
    if (Number.isNaN(n)) best[i] = 0;
  });
  const kept = new Set<number>();
  for (let i = best.indexOf(Math.max(0, ...best)); i >= 0 && best[i] > 0; i = before[i]) kept.add(i);
  return kept;
}

/** The fewest folders to give another number, for their names to say this order. */
export function numbersFor(folders: string[]): Move[] {
  if (folders.every((f, i) => !i || byPlace(folders[i - 1], f) < 0)) return [];
  const numbers = folders.map((f) => Number(numberOf(f)?.[1] ?? NaN));
  // A year keeps its place only at the end: the ones after it would count on from there.
  const kept = rising(numbers.map((n, i) => (n >= 1000 && i < numbers.length - 1 ? NaN : n)));
  const next = numbers.slice();
  for (let i = 0; i < next.length; i++) {
    if (kept.has(i)) continue;
    let end = i;
    while (end < next.length && !kept.has(end)) end++;
    const low = i ? next[i - 1] : 0;
    const step = end < next.length ? (next[end] - low) / (end - i + 1) : 5;
    // No room between the two: every one gets a new number.
    if (step < 1) {
      const by = folders.length < 10 ? 10 : 5;
      return moves(folders, folders.map((_, at) => (at + 1) * by));
    }
    for (let at = i; at < end; at++) next[at] = Math.floor(low + step * (at - i + 1));
    i = end;
  }
  return moves(folders, next);
}
const moves = (folders: string[], numbers: number[]): Move[] =>
  folders.map((from, i) => ({ from, to: Number(numberOf(from)?.[1] ?? NaN) === numbers[i] ? from : renumbered(from, numbers[i]) })).filter((m) => m.from !== m.to);

/** The folders whose names have to change for Obsidian to have the order chosen here; [] when it has it already. */
export async function orderNames(c: Config): Promise<Move[]> {
  if (!(await dividerOrder(c.stateDir)).length) return [];
  const pages = (await dividerPages(c)).filter((d) => d.folder);
  // The Archive isn't in the order: it's always behind More. It stays last if it was.
  const its = pages.filter((d) => !d.archive).map((d) => d.folder);
  const archive = pages.find((d) => d.archive)?.folder;
  return numbersFor(archive && its.every((f) => byPlace(f, archive) < 0) ? [...its, archive] : its);
}

/** Writes the order in the folders' names, one after the other; from then on it's they that say it. */
export async function orderInNames(c: Config, _: unknown, tools: Tools): Promise<Moved & { moved: number }> {
  const all = await orderNames(c);
  const there = await topFolders(c);
  for (const m of all) if (there.some((f) => same(f, m.to))) throw new NoteError('There is already a folder with this name.');
  const done = { folder: '', links: 0, left: [] as string[], moved: 0 };
  for (const m of all) {
    // The settings can name the folder that has just moved.
    const r = await moveFolder(loadConfig(tools.configPath), m, tools);
    done.links += r.links;
    done.left.push(...r.left);
    done.moved++;
  }
  await orderByNames(c.stateDir);
  return { ...done, left: [...new Set(done.left)] };
}

/** The folder of what's finished with, if there is one. */
const archiveOf = async (c: Pick<Config, 'vaultPath'>) => (await topFolders(c)).find((f) => ARCHIVE.test(folderLabel(f).name));

export async function archiveDivider(c: Config, body: any, tools: Tools): Promise<Moved> {
  const from = await realDivider(c, body?.folder);
  if (ARCHIVE.test(folderLabel(from).name)) throw new NoteError('The Archive is where the removed sections go. You can hide it instead.');
  if (usedBySettings(c, from)) throw new NoteError('NotesBook keeps notes of its own in this folder, so it can’t be removed. You can hide it instead.');
  return moveFolder(c, { from, to: await freeIn(c, await archiveMade(c), from) }, tools);
}

/** The Archive, made if there is none yet. */
export async function archiveMade(c: Config): Promise<string> {
  const there = await archiveOf(c);
  if (there) return there;
  const archive = c.language === 'pt' ? 'Arquivo' : 'Archive';
  await fs.mkdir(path.join(c.vaultPath, archive));
  return archive;
}

/** The folders in the Archive, which can be dividers again. */
export async function archived(c: Pick<Config, 'vaultPath'>): Promise<{ folder: string; name: string; icon: string }[]> {
  const archive = await archiveOf(c);
  if (!archive) return [];
  return (await entries(path.join(c.vaultPath, archive))).filter((e) => e.isDirectory() && !e.name.startsWith('_')).map((e) => e.name).sort(byName)
    .map((f) => ({ folder: `${archive}/${f}`, ...folderLabel(f) }));
}

export async function restoreDivider(c: Config, body: any, tools: Tools): Promise<Moved> {
  const known = (await archived(c)).find((a) => a.folder === body?.folder);
  if (!known) throw new NoteError('This folder is not in the vault any more.');
  const to = known.folder.split('/')[1];
  await mustBeFree(c, to);
  return moveFolder(c, { from: known.folder, to }, tools);
}

async function realDivider(c: Config, folder: unknown): Promise<string> {
  const known = await mustBeDivider(c, folder);
  if (!known) throw new NoteError('These notes are in no folder.');
  return known;
}

export async function freeIn(c: Config, dir: string, name: string, end = ''): Promise<string> {
  const there = (await fs.readdir(path.join(c.vaultPath, dir))).map((n) => n.normalize('NFC').toLowerCase());
  for (let i = 1; ; i++) {
    const next = `${i === 1 ? name : `${name} ${i}`}${end}`;
    if (!there.includes(next.normalize('NFC').toLowerCase())) return `${dir}/${next}`;
  }
}

// --- Moving --------------------------------------------------------------------------------------------------

const TAKEN = 'There is already a note with this name there.';

/** Another name or place for one note, never over another one. */
export async function moveNoteFile(c: Config, move: Move, tools: Tools): Promise<Moved> {
  if (move.to === move.from) return { folder: move.from, links: 0, left: [] };
  if (!same(move.from, move.to) && existsSync(path.join(c.vaultPath, move.to))) throw new NoteError(TAKEN);
  return moveFolder(c, move, tools, true);
}

/** The note's file: a second name for it, which fails if the name is taken; then the first name goes. */
export async function renameNoteFile(from: string, to: string): Promise<void> {
  if (same(from, to)) return fs.rename(from, to);
  try {
    await fs.link(from, to);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new NoteError(TAKEN);
    // A disk or a cloud folder without second names: an ordinary move, to a name that's free.
    if (existsSync(to)) throw new NoteError(TAKEN);
    return fs.rename(from, to);
  }
  try {
    await fs.unlink(from);
  } catch (e) {
    // It stays with its first name only.
    await fs.unlink(to).catch(() => {});
    throw e;
  }
}

async function moveFolder(c: Config, move: Move, tools: Tools, note = false): Promise<Moved> {
  await finishMove(c, tools);
  // The page a divider opens on can come from its name: it stays the same with another one.
  const kind = note ? undefined : (await dividerPages(c)).find((d) => d.folder === move.from)?.kind;
  await fs.mkdir(c.stateDir, { recursive: true });
  // Before anything changes: a damaged state is an error now, and not halfway.
  await loadState(c.stateDir);
  await fs.writeFile(journal(c.stateDir), JSON.stringify({ ...move, kind, note }));
  const at = (rel: string) => path.join(c.vaultPath, ...rel.split('/'));
  for (let tries = 1; ; tries++) {
    try {
      await (note ? renameNoteFile : fs.rename)(at(move.from), at(move.to));
      break;
    } catch (e) {
      if (LOCKED.includes((e as NodeJS.ErrnoException).code ?? '') && tries < 10) {
        await wait(200);
        continue;
      }
      await fs.rm(journal(c.stateDir), { force: true });
      if (LOCKED.includes((e as NodeJS.ErrnoException).code ?? '')) {
        throw new NoteError(note ? 'Another program is using this note. Close it there and try again. Nothing was changed.' : 'Another program is using this folder. Close it there and try again. Nothing was changed.');
      }
      throw e;
    }
  }
  try {
    await inSettings(tools.configPath, move);
  } catch (e) {
    await fs.rename(at(move.to), at(move.from));
    await fs.rm(journal(c.stateDir), { force: true });
    throw e;
  }
  return follow(c, move, kind, tools, note);
}

/** A move that was cut short (the PC turned off): what was left is done now. */
export async function finishMove(c: Config, tools: Tools): Promise<Moved | null> {
  const text = await fs.readFile(journal(c.stateDir), 'utf8').catch(() => null);
  if (text === null) return null;
  let move: Move & { kind?: string; note?: boolean };
  try {
    move = JSON.parse(text);
    if (typeof move.from !== 'string' || typeof move.to !== 'string') throw new Error();
  } catch {
    // It ended before the note of it was whole, so before the folder moved.
    await fs.rm(journal(c.stateDir), { force: true });
    return null;
  }
  if (!existsSync(path.join(c.vaultPath, move.to))) {
    await fs.rm(journal(c.stateDir), { force: true });
    return null;
  }
  // It ended between the note's second name and the end of the first.
  if (move.note && !same(move.from, move.to)) {
    const [old, now] = await Promise.all([move.from, move.to].map((p) => fs.stat(path.join(c.vaultPath, p), { bigint: true }).catch(() => null)));
    if (old && now && old.ino === now.ino) await fs.unlink(path.join(c.vaultPath, move.from));
  }
  await inSettings(tools.configPath, move);
  return follow(c, move, move.kind, tools, move.note === true);
}

async function inSettings(configPath: string, move: Move): Promise<void> {
  // Most notes aren't named there: then the file isn't touched.
  const now = JSON.parse((await fs.readFile(configPath, 'utf8')).replace(/^\uFEFF/, ''));
  const next = structuredClone(now);
  moveInSettings(next, move);
  if (JSON.stringify(next) === JSON.stringify(now)) return;
  const r = await editSettings(configPath, (raw) => moveInSettings(raw, move));
  if (!r.ok) throw new NoteError('The settings could not be changed, so everything stays as it was.');
}

async function follow(c: Config, move: Move, kind: string | undefined, { configPath, editor }: Tools, note = false): Promise<Moved> {
  await saveState(c.stateDir, moveInState(await loadState(c.stateDir), move));
  await windowMoved(loadConfig(configPath), move, kind);
  const left: string[] = [];
  const kept = path.join(c.stateDir, 'folder-moves', new Date().toISOString().replace(/[:.]/g, '-'));
  /** A file that isn't a note: a copy of it as it was stays outside the vault. */
  const rewrite = async (rel: string, change: (text: string) => string): Promise<boolean> => {
    const file = path.join(c.vaultPath, rel);
    try {
      const text = await fs.readFile(file, 'utf8');
      const next = change(text);
      if (next === text) return false;
      await fs.mkdir(path.dirname(path.join(kept, rel)), { recursive: true });
      await fs.writeFile(path.join(kept, rel), text);
      await fs.writeFile(file, next);
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') left.push(rel);
      return false;
    }
  };
  for (const f of Object.keys(OBSIDIAN_FILES)) await rewrite(`.obsidian/${f}`, (text) => moveInObsidian(text, f, move));
  const files: string[] = [];
  for await (const rel of filesIn(c.vaultPath, '')) files.push(rel);
  const its = note ? new NoteLinks(files, move) : null;
  const follows = (text: string, rel: string) => (its ? titled(its.text(text, rel), rel, move) : movedLinks(text, move));
  let links = 0;
  for (const rel of files) {
    const ext = path.extname(rel).toLowerCase();
    if (ext === '.canvas' || ext === '.base') {
      if (await rewrite(rel, (text) => (its ? (ext === '.canvas' ? its.canvas(text) : its.queries(text)) : movedLinks(text, move, ext === '.canvas' ? 'canvas' : 'base')))) links++;
    } else if (ext === '.md') {
      try {
        const raw = await fs.readFile(path.join(c.vaultPath, rel), 'utf8');
        if (follows(raw, rel) === raw) continue;
        for (let tries = 1; ; tries++) {
          const before = await editor.open(rel);
          if (before === null) break;
          const done = await editor.sync(rel, before, follows(before, rel));
          if (done.state === 'ok') {
            if (!note || rel !== move.to) links++;
            break;
          }
          if (tries === 3) throw new NoteError('changed meanwhile');
        }
      } catch {
        left.push(rel);
      }
    }
  }
  await fs.rm(journal(c.stateDir), { force: true });
  return { folder: move.to, links, left };
}

/** The note's first heading, when it says its old name: it gets the new one, with the sign it had before. */
function titled(text: string, rel: string, { from, to }: Move): string {
  const name = (p: string) => path.posix.basename(p).replace(/\.md$/i, '');
  if (rel !== to || path.posix.dirname(from) !== path.posix.dirname(to)) return text;
  return text.replace(/^((?:---\r?\n[^]*?\n---\r?\n)?\s*# )([^\r\n]*)/, (all, start: string, said: string) => {
    const sign = /^[^\p{L}\p{N}]+ (?=[\p{L}\p{N}])/u.exec(said)?.[0] ?? '';
    if (same(said.trim(), name(from))) return start + name(to);
    return same(said.slice(sign.length).trim(), name(from)) ? start + sign + name(to) : all;
  });
}
