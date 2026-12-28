// SPDX-License-Identifier: GPL-3.0-or-later
// Deleting a note: it goes to the vault's own trash, the .trash folder Obsidian can use too, and can come back, at once or
// later. Where each one was is kept in the trash itself, so that the PC and the phone both know it: a file for each of
// them, which only that one writes (log/Trash.kt is the phone's).
// NotesBook never empties it, and never writes over a note, there or on the way back.

import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { filesIn } from './notebook.ts';
import { LOCKED, freeIn, renameNoteFile } from './notebookFolders.ts';
import { mustMove, noteFolders } from './notebookMove.ts';
import { NoteError } from './noteEditor.ts';
import { NoteLinks } from './noteLinks.ts';

export const TRASH = '.trash';

/** What a PC deleted: a line for each note, "when, its name in the trash, where it was", with tabs between. */
const KEPT = 'notesbook-from-pc.txt';
/** Every one's, and the copies a sync makes of them. */
const KEPTS = /^notesbook-from-.*\.txt$/i;

export interface Deleted {
  /** Where it was. */
  note: string;
  /** Its name in the trash. */
  trash: string;
}

/** How many other notes link to this one: those links would lead nowhere. */
export async function linksTo(c: Pick<Config, 'vaultPath'>, note: string): Promise<number> {
  const gone = `${TRASH}/gone.md`;
  const files: string[] = [];
  for await (const f of filesIn(c.vaultPath, '')) files.push(f);
  const links = new NoteLinks(files.map((f) => (f === note ? gone : f)), { from: note, to: gone });
  let count = 0;
  for (const f of files) {
    if (f === note || !/\.md$/i.test(f)) continue;
    const text = await fs.readFile(path.join(c.vaultPath, f), 'utf8').catch(() => '');
    if (links.text(text, f) !== text) count++;
  }
  return count;
}

export async function deleteNote(c: Config, body: any, now: Date): Promise<Deleted> {
  const note = await mustMove(c, body?.note, now);
  await fs.mkdir(path.join(c.vaultPath, TRASH), { recursive: true });
  const to = await freeIn(c, TRASH, path.posix.basename(note).replace(/\.md$/i, ''), '.md');
  await shift(c, note, to);
  const trash = path.posix.basename(to);
  await keep(c, { at: now.toISOString(), trash, note });
  return { note, trash };
}

/** Takes it out of the trash, to where it was, if no other note has its place by now. */
export async function undoDelete(c: Config, body: any): Promise<{ note: string }> {
  const { note, trash } = body ?? {};
  if (!inVault(note) || !inVault(trash) || trash.includes('/')) throw new NoteError('This note is not in the trash any more.');
  const there = await fs.lstat(path.join(c.vaultPath, TRASH, trash)).catch(() => null);
  if (!there?.isFile()) throw new NoteError('This note is not in the trash any more.');
  await fs.mkdir(path.join(c.vaultPath, path.posix.dirname(note)), { recursive: true });
  await shift(c, `${TRASH}/${trash}`, note);
  await keep(c);
  return { note };
}

/** A note's path that stays in the vault, and out of its hidden folders. */
const inVault = (p: unknown): p is string => typeof p === 'string' && /\.md$/i.test(p) && !/[\\:\0]/.test(p) && p.split('/').every((part) => part !== '' && !part.startsWith('.'));

interface Was {
  at: string;
  trash: string;
  note: string;
}
export function parseKept(text: string): Was[] {
  return text.split(/\r?\n/).flatMap((line) => {
    const [at, trash, note, ...more] = line.split('\t');
    return !more.length && inVault(note) && inVault(trash) && !Number.isNaN(Date.parse(at)) ? [{ at, trash, note }] : [];
  });
}

/** Adds one to this PC's file, and takes out those no longer in the trash. Without it a note is only asked where it goes. */
async function keep(c: Pick<Config, 'vaultPath'>, one?: Was): Promise<void> {
  const file = path.join(c.vaultPath, TRASH, KEPT);
  const before = parseKept(await fs.readFile(file, 'utf8').catch(() => '')).filter((w) => w.trash !== one?.trash && existsSync(path.join(c.vaultPath, TRASH, w.trash)));
  const all = [...before, ...(one ? [one] : [])];
  await (all.length ? fs.writeFile(file, all.map((w) => `${w.at}\t${w.trash}\t${w.note}\n`).join('')) : fs.rm(file, { force: true })).catch(() => {});
}

export interface InTrash {
  /** Its path in the trash. */
  trash: string;
  name: string;
  /** Where it was and when it was deleted; null when NotesBook didn't do it. */
  note: string | null;
  at: string | null;
}

/** The notes in the trash, whoever put them there: the last ones deleted first, then those of no known day, by name. */
export async function trashed(c: Pick<Config, 'vaultPath'>): Promise<InTrash[]> {
  const bin = path.join(c.vaultPath, TRASH);
  const was = new Map<string, Was>();
  for (const f of (await fs.readdir(bin).catch(() => [])).filter((n) => KEPTS.test(n))) {
    for (const w of parseKept(await fs.readFile(path.join(bin, f), 'utf8').catch(() => ''))) if (!(was.get(w.trash)!?.at > w.at)) was.set(w.trash, w);
  }
  const all: InTrash[] = [];
  for await (const f of filesIn(c.vaultPath, TRASH)) {
    const trash = f.slice(TRASH.length + 1);
    if (!inVault(trash)) continue;
    const its = was.get(trash);
    all.push({ trash, name: path.posix.basename(its?.note ?? trash).replace(/\.md$/i, ''), note: its?.note ?? null, at: its?.at ?? null });
  }
  return all.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '') || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

async function mustBeThere(c: Pick<Config, 'vaultPath'>, trash: unknown): Promise<InTrash> {
  const its = (await trashed(c)).find((n) => n.trash === trash);
  if (!its) throw new NoteError('This note is not in the trash any more.');
  return its;
}

/** What one says, to know it before it is put back. */
export const trashedText = async (c: Pick<Config, 'vaultPath'>, trash: unknown): Promise<string> =>
  fs.readFile(path.join(c.vaultPath, TRASH, (await mustBeThere(c, trash)).trash), 'utf8');

/** Puts one back where it was, or in a `folder` of the vault: with a number after its name when that is taken there. */
export async function restoreNote(c: Config, body: any): Promise<{ note: string }> {
  const its = await mustBeThere(c, body?.trash);
  let dir: string;
  if (body.folder === undefined) {
    if (!its.note) throw new NoteError('Choose where this note goes.');
    dir = path.posix.dirname(its.note);
    await fs.mkdir(path.join(c.vaultPath, dir), { recursive: true });
  } else {
    const to = (await noteFolders(c)).flatMap((d) => [d.folder, ...d.inside.map((f) => f.folder)]).find((f) => f === body.folder);
    if (to === undefined) throw new NoteError('This folder is not in the vault any more.');
    dir = to;
  }
  const note = path.posix.normalize(await freeIn(c, dir, its.name, '.md'));
  await shift(c, `${TRASH}/${its.trash}`, note);
  await keep(c);
  return { note };
}

async function shift(c: Config, from: string, to: string): Promise<void> {
  for (let tries = 1; ; tries++) {
    try {
      return await renameNoteFile(path.join(c.vaultPath, from), path.join(c.vaultPath, to));
    } catch (e) {
      if (!LOCKED.includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
      if (tries >= 10) throw new NoteError('Another program is using this note. Try again in a moment.');
      await new Promise((done) => setTimeout(done, 200));
    }
  }
}
