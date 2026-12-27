// SPDX-License-Identifier: GPL-3.0-or-later
// Deleting a note: it goes to the vault's own trash, the .trash folder Obsidian can use too, and can come back at once.
// NotesBook never empties it, and never writes over a note, there or on the way back.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { filesIn } from './notebook.ts';
import { LOCKED, freeIn, renameNoteFile } from './notebookFolders.ts';
import { mustMove } from './notebookMove.ts';
import { NoteError } from './noteEditor.ts';
import { NoteLinks } from './noteLinks.ts';

export const TRASH = '.trash';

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
  return { note, trash: path.posix.basename(to) };
}

/** Takes it out of the trash, to where it was, if no other note has its place by now. */
export async function undoDelete(c: Config, body: any): Promise<{ note: string }> {
  const { note, trash } = body ?? {};
  const inVault = (p: unknown): p is string => typeof p === 'string' && /\.md$/i.test(p) && !/[\\:\0]/.test(p) && p.split('/').every((part) => part !== '' && !part.startsWith('.'));
  if (!inVault(note) || !inVault(trash) || trash.includes('/')) throw new NoteError('This note is not in the trash any more.');
  const there = await fs.lstat(path.join(c.vaultPath, TRASH, trash)).catch(() => null);
  if (!there?.isFile()) throw new NoteError('This note is not in the trash any more.');
  await fs.mkdir(path.join(c.vaultPath, path.posix.dirname(note)), { recursive: true });
  await shift(c, `${TRASH}/${trash}`, note);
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
