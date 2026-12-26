// SPDX-License-Identifier: GPL-3.0-or-later
// Another name, another folder or the Archive for a note, asked for on the phone. The app can't put right the links to
// the note, so it only asks: a line for each in a file of its own, in its folder. Before each refresh the service does
// the ones it hasn't yet, once each, the same way as the notebook does (notebookMove.ts), and NotesBook.json tells the
// app how each went.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { filesIn, noteOrigins, windowLanguage } from './notebook.ts';
import type { Tools } from './notebookFolders.ts';
import { archiveNote, isKept, moveNoteTo, notTo, putNoteBack, renameNote } from './notebookMove.ts';
import { NoteError } from './noteEditor.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { WORDS } from './settings/static/page/notebookwords.js';
import { join, vaultFile } from './vault/roles.ts';

const DO = { rename: renameNote, move: moveNoteTo, archive: archiveNote, back: putNoteBack };

export interface PhoneMove {
  id: string;
  do: keyof typeof DO;
  note: string;
  /** The new name, or the folder it goes to. */
  name?: string;
  folder?: string;
  /** What the note said on the phone (textKey), when it was asked. */
  text?: string;
}
/** How one went: where the note is now, or why it stayed. */
interface Went {
  at: string;
  note?: string;
  why?: string;
}
interface Kept {
  went: Record<string, Went>;
  /** The ones that wait for the note itself to come from the phone, and since when. */
  waits: Record<string, string>;
}

/** How long a request waits for the note, or for what was written in it on the phone, to get here too. */
const WAIT_MINUTES = 30;
/** How long one is remembered after the phone's file no longer has it: an old copy of the file may still come. */
const REMEMBER_DAYS = 60;

/** The app's requests file, in its folder (NotesBook.json tells the app its name). */
export const phoneMovesNote = (c: Pick<Config, 'vault' | 'language'>) => join(c.vault.phone.folder, texts(c.language).phoneMovesFile);
const keptFile = (stateDir: string) => path.join(stateDir, 'phone-moves.json');

/** A note's text in short, the same here and on the phone (log/Moves.kt), whatever its line ends. */
export const textKey = (text: string) => createHash('sha256').update(text.replace(/\r/g, '')).digest('hex');

/** The requests in the app's file: one JSON object a line, after "- ". Lines that aren't one are skipped. */
export function parseMoves(text: string): PhoneMove[] {
  return text.split(/\r?\n/).flatMap((line) => {
    try {
      const o = JSON.parse(/^\s*-\s+(\{.*\})\s*$/.exec(line)?.[1] ?? '');
      if (typeof o.id !== 'string' || !o.id || typeof o.note !== 'string' || !Object.hasOwn(DO, o.do)) return [];
      const more = Object.fromEntries(['name', 'folder', 'text'].flatMap((k) => (typeof o[k] === 'string' ? [[k, o[k]]] : [])));
      return [{ id: o.id, do: o.do, note: o.note, ...more }];
    } catch {
      return [];
    }
  });
}

/** What is kept of them; null before a service that does them has run. */
async function readKept(stateDir: string): Promise<Kept | null> {
  const text = await fs.readFile(keptFile(stateDir), 'utf8').catch(() => null);
  if (text === null) return null;
  try {
    const { went, waits } = JSON.parse(text);
    return { went: went ?? {}, waits: waits ?? {} };
  } catch {
    return { went: {}, waits: {} };
  }
}

async function asked(c: Config): Promise<PhoneMove[]> {
  const text = await fs.readFile(vaultFile(c.vaultPath, phoneMovesNote(c)), 'utf8').catch((e) => {
    if (e.code === 'ENOENT') return '';
    throw e;
  });
  return parseMoves(text);
}

/** Does what the phone asked for. `settings`: read again for each, as a move can change them. */
export async function doPhoneMoves(settings: () => Config, tools: (c: Config) => Tools, now: Date, log: { info(m: string): void; warn(m: string): void }): Promise<void> {
  const c = settings();
  const before = await readKept(c.stateDir);
  const kept: Kept = structuredClone(before ?? { went: {}, waits: {} });
  const save = async () => {
    await fs.mkdir(c.stateDir, { recursive: true });
    await fs.writeFile(`${keptFile(c.stateDir)}.tmp`, JSON.stringify(kept, null, 1));
    await fs.rename(`${keptFile(c.stateDir)}.tmp`, keptFile(c.stateDir));
  };
  const all = await asked(c);
  const there = new Set(all.map((m) => m.id));
  for (const [id, { at }] of Object.entries(kept.went)) if (!there.has(id) && now.getTime() - Date.parse(at) > REMEMBER_DAYS * 86_400_000) delete kept.went[id];
  for (const id of Object.keys(kept.waits)) if (!there.has(id)) delete kept.waits[id];
  for (const m of all) {
    if (kept.went[m.id]) continue;
    const here = settings();
    if (await stillComing(here, m)) {
      const since = (kept.waits[m.id] ??= now.toISOString());
      if (now.getTime() - Date.parse(since) < WAIT_MINUTES * 60_000) continue;
    }
    try {
      const { folder: note } = await DO[m.do](here, m, tools(here), now);
      kept.went[m.id] = { at: now.toISOString(), note };
      log.info(`"${m.note}" is now "${note}", as asked on the phone.`);
    } catch (e) {
      // Open in another program, or something of this moment: tried again at the next refresh.
      if (!(e instanceof NoteError) || e.message.startsWith('Another program')) {
        log.warn(`"${m.note}" couldn't be changed as asked on the phone; it is tried again later: ${(e as Error).message}`);
        continue;
      }
      kept.went[m.id] = { at: now.toISOString(), why: e.message };
      log.info(`"${m.note}" stays as it is, though the phone asked: ${e.message}`);
    }
    delete kept.waits[m.id];
    // At once: a request done twice would be refused the second time.
    await save();
  }
  if (!before || JSON.stringify(before) !== JSON.stringify(kept)) await save();
}

/** The request came before the note did, or before what was last written in it. */
async function stillComing(c: Config, m: PhoneMove): Promise<boolean> {
  if (/(^|[\\/])\.\.?([\\/]|$)/.test(m.note)) return false;
  const text = await fs.readFile(vaultFile(c.vaultPath, m.note), 'utf8').catch(() => null);
  return text === null || (m.text !== undefined && textKey(text) !== m.text);
}

export interface PhoneMoves {
  /** The app's file for them, in its folder. */
  file: string;
  /** What keeps its name and place: whole folders, and notes. The days' notes, which the app knows by itself, aren't named. */
  stays: { folders: string[]; notes: string[] };
  /** The folders no note is moved to. */
  notTo: string[];
  /** Where each note in the Archive was. */
  from: Record<string, string>;
  /** How the ones in the phone's file went. */
  done: ({ id: string; note: string } | { id: string; why: string })[];
}

/** What the app needs to ask for them; undefined when no service here does them. */
export async function phoneMoves(c: Config): Promise<PhoneMoves | undefined> {
  const kept = await readKept(c.stateDir);
  if (!kept) return undefined;
  const plain = (f: string) => f.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const folders = [c.vault.templatesFolder, c.vault.reviewsFolder].map(plain).filter(Boolean);
  // The app writes in none of its own folder's notes, so they aren't named.
  const known = [...folders, plain(c.vault.phone.folder)].filter(Boolean);
  const notes: string[] = [];
  const all = new Set<string>();
  for await (const note of filesIn(c.vaultPath, '')) {
    if (!/\.md$/i.test(note)) continue;
    all.add(note);
    if (!known.some((f) => note.startsWith(`${f}/`)) && (await isKept(c, note))) notes.push(note);
  }
  const words: Record<string, string> = (await windowLanguage(c.stateDir)) === 'pt' ? WORDS.pt : {};
  const done = (await asked(c)).flatMap(({ id }): PhoneMoves['done'] => {
    const went = kept.went[id];
    return !went ? [] : went.note !== undefined ? [{ id, note: went.note }] : [{ id, why: words[went.why!] ?? went.why! }];
  });
  const from = Object.entries(await noteOrigins(c.stateDir)).filter(([note]) => all.has(note));
  return { file: texts(c.language).phoneMovesFile, stays: { folders, notes: notes.sort() }, notTo: notTo(c), from: Object.fromEntries(from.sort(([a], [b]) => (a < b ? -1 : 1))), done };
}
