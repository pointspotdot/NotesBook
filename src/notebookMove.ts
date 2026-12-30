// SPDX-License-Identifier: GPL-3.0-or-later
// One note's name and place: another name, another folder, the Archive, and back from it. Nothing is written over,
// or deleted here (that is notebookTrash.ts). The moving itself, with all that names the note, is the same as a folder's (notebookFolders.ts).

import path from 'node:path';
import { phoneCapturesNote, safeName } from './capture.ts';
import type { Config } from './config.ts';
import { addDays, localDate } from './dates.ts';
import { usedBySettings } from './folderMove.ts';
import { ARCHIVE, dailyDate, dividers, entries, filesIn, folderLabel, isSystem, noteOrigins } from './notebook.ts';
import { deckOf } from './notebookDecks.ts';
import { type Moved, type Tools, archiveMade, freeIn, moveNoteFile } from './notebookFolders.ts';
import { NoteError } from './noteEditor.ts';
import { phoneMovesNote } from './phoneMoves.ts';
import { anyMonth, dailyNote, mirrorNote, phoneFiles } from './vault/roles.ts';

const slash = (p: string) => p.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').normalize('NFC').toLowerCase();
const within = (note: string, folder: string) => folder !== '' && slash(note).startsWith(`${slash(folder)}/`);
const dirOf = (note: string) => note.split('/').slice(0, -1).join('/');
const baseOf = (note: string) => path.posix.basename(note).replace(/\.md$/i, '');
const archivedIn = (note: string) => note.includes('/') && ARCHIVE.test(folderLabel(note.split('/')[0]).name);

/** A day's own note, whatever its month's folder and its format. */
function isDaily(c: Pick<Config, 'vault'>, note: string, now: Date): boolean {
  if (!within(note, c.vault.dailyFolder)) return false;
  const is = (date: string) => slash(dailyNote(c.vault, date)) === slash(note);
  const said = /\d{4}-\d{2}-\d{2}/.exec(baseOf(note))?.[0];
  if (said && !Number.isNaN(Date.parse(said)) && is(said)) return true;
  for (let d = addDays(localDate(now), 400), n = 0; n < 15_000; d = addDays(d, -1), n++) if (is(d)) return true;
  return false;
}

/** Whether something finds this note by its name and place, so it has to keep them. */
export const staysPut = async (c: Config, note: string, now: Date): Promise<boolean> => (await isKept(c, note)) || isDaily(c, note, now);

/** The same for any note but the days' own. */
export async function isKept(c: Config, note: string): Promise<boolean> {
  const { vault: v } = c;
  if (within(note, v.templatesFolder) || within(note, v.reviewsFolder)) return true;
  if (phoneFiles(v).some((p) => p.test(note.normalize('NFC'))) || [phoneCapturesNote(c), phoneMovesNote(c)].some((f) => slash(f) === slash(note))) return true;
  if (usedBySettings(c, note)) return true;
  if ([...v.monthlyNotes, v.trainingLog].some((m) => m.note && anyMonth(m.note).test(note.normalize('NFC')))) return true;
  if (c.taskLists.some((l) => slash(mirrorNote(v, l.note)) === slash(note))) return true;
  // A tabletop game's own note: its folder is known by it.
  return dirOf(note) !== '' && slash(baseOf(note)) === slash(path.posix.basename(dirOf(note))) && (await isSystem(c, dirOf(note)));
}

export interface Place {
  /** It keeps its name and place. */
  stays: boolean;
  /** It's a day's own note. */
  day: boolean;
  /** Which day, for a day's note. */
  date?: string;
  /** It's of something drawn, a rune or a tarot card: what it says one is has a box of its own. */
  drawn?: true;
  archived: boolean;
  /** In the Archive: where it was, when that's known. */
  from: string | null;
}
export async function placeOf(c: Config, note: string, now: Date): Promise<Place> {
  const archived = archivedIn(note);
  const day = isDaily(c, note, now);
  const date = day ? dailyDate(c, note) : undefined;
  return { stays: day || (await isKept(c, note)), day, ...(date ? { date } : {}), ...(['runes', 'tarot'].includes(deckOf(c, note)?.kind ?? '') ? { drawn: true as const } : {}), archived, from: archived ? ((await noteOrigins(c.stateDir))[note] ?? null) : null };
}

interface Inside {
  folder: string;
  name: string;
  deep: number;
}
/** The folders that are NotesBook's or a tool's: no note is moved to them. */
export const notTo = ({ vault: v }: Pick<Config, 'vault'>) => [v.templatesFolder, v.tasksFolder, v.phone.folder].map((f) => f.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')).filter(Boolean);

/** The dividers a note can go to, each with the folders in it, by their paths. */
export async function noteFolders(c: Config): Promise<{ folder: string; name: string; icon: string; inside: Inside[] }[]> {
  const no = notTo(c).map(slash);
  const inside = async (dir: string, deep: number): Promise<Inside[]> => {
    const names = (await entries(path.join(c.vaultPath, dir))).filter((e) => e.isDirectory() && !e.name.startsWith('_') && !no.includes(slash(`${dir}/${e.name}`))).map((e) => e.name);
    names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    return (await Promise.all(names.map(async (n) => [{ folder: `${dir}/${n}`, name: n, deep }, ...(await inside(`${dir}/${n}`, deep + 1))]))).flat();
  };
  const to = (await dividers(c)).filter((d) => d.folder && !ARCHIVE.test(d.name) && !no.includes(slash(d.folder)));
  return Promise.all(to.map(async ({ folder, name, icon }) => ({ folder, name, icon, inside: await inside(folder, 0) })));
}

export async function mustMove(c: Config, note: unknown, now: Date): Promise<string> {
  if (typeof note === 'string' && /\.md$/i.test(note)) {
    for await (const f of filesIn(c.vaultPath, '')) {
      if (f !== note) continue;
      if (await staysPut(c, note, now)) throw new NoteError('This note has to keep its name and place: NotesBook finds it by them.');
      return note;
    }
  }
  throw new NoteError('This note is not in the vault any more.');
}

export async function renameNote(c: Config, body: any, tools: Tools, now: Date): Promise<Moved> {
  const from = await mustMove(c, body?.note, now);
  const name = typeof body?.name === 'string' ? body.name.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  if (!name) throw new NoteError('Give the note a name.');
  if (safeName(name) !== name || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) throw new NoteError('A note can’t have this name. Make it shorter, or leave out signs like / : ? # and a full stop at the end.');
  return moveNoteFile(c, { from, to: `${dirOf(from) ? `${dirOf(from)}/` : ''}${name}.md` }, tools);
}

export async function moveNoteTo(c: Config, body: any, tools: Tools, now: Date): Promise<Moved> {
  const from = await mustMove(c, body?.note, now);
  const to = (await noteFolders(c)).flatMap((d) => [d.folder, ...d.inside.map((f) => f.folder)]).find((f) => f === body?.folder);
  if (to === undefined) throw new NoteError('This folder is not in the vault any more.');
  return moveNoteFile(c, { from, to: `${to}/${path.posix.basename(from)}` }, tools);
}

export async function archiveNote(c: Config, body: any, tools: Tools, now: Date): Promise<Moved> {
  const from = await mustMove(c, body?.note, now);
  if (archivedIn(from)) throw new NoteError('This note is in the Archive already.');
  return moveNoteFile(c, { from, to: await freeIn(c, await archiveMade(c), baseOf(from), '.md') }, tools);
}

export async function putNoteBack(c: Config, body: any, tools: Tools, now: Date): Promise<Moved> {
  const from = await mustMove(c, body?.note, now);
  const to = (await noteOrigins(c.stateDir))[from];
  if (!archivedIn(from) || !to) throw new NoteError('NotesBook doesn’t know where this note was. Choose “Move to…” instead.');
  if (dirOf(to) && !(await folderThere(c, dirOf(to)))) throw new NoteError('The folder this note was in is not there any more. Choose “Move to…” instead.');
  return moveNoteFile(c, { from, to }, tools);
}

async function folderThere(c: Config, dir: string): Promise<boolean> {
  const name = path.posix.basename(dir);
  return (await entries(path.join(c.vaultPath, dirOf(dir)))).some((e) => e.isDirectory() && slash(e.name) === slash(name));
}
