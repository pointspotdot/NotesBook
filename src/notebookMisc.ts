// SPDX-License-Identifier: GPL-3.0-or-later
// The divider with short notes to look things up in: each one's words on the page, by folder and by name. An encrypted
// note is only a name and a lock here: its file is never opened.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { type NoteItem, type SheetLine, type Where, byName, createIn, entries, fold, folderLabel, item, mustBeDivider, newestFirst, ownText, plain, present, said, sheetLines } from './notebook.ts';
import { safeName } from './capture.ts';
import { under } from './notebookArea.ts';
import { NoteError } from './noteEditor.ts';

/** The files of encrypted notes (Meld Encrypt's). */
const LOCKED = /\.(mdenc|encrypted)$/i;
const MAX_TEXT = 20_000;

export interface Locked { file: string; name: string }
export interface MiscGroup {
  /** The folder the notes are in, and its name; no name for the divider's own. */
  folder: string;
  name: string;
  notes: (NoteItem & { lines: SheetLine[]; cut: boolean })[];
  locked: Locked[];
}
export interface MiscPage {
  guides: NoteItem[];
  groups: MiscGroup[];
  /** How many notes there are, found or not. */
  all: number;
}

/** The encrypted notes in these folders, by their names alone. */
async function lockedIn(vault: string, folders: string[]): Promise<Locked[]> {
  const found = await Promise.all(folders.map(async (dir) => (await entries(path.join(vault, dir))).filter((e) => e.isFile() && LOCKED.test(e.name))
    .map((e) => ({ file: dir ? `${dir}/${e.name}` : e.name, name: e.name.replace(LOCKED, '') }))));
  return found.flat().sort((a, b) => byName(a.name, b.name));
}

/** The encrypted notes a text links to by their file's name; the vault is only looked through when there's such a link. */
export async function lockedLinks(c: Where, text: string): Promise<Locked[]> {
  const key = (s: string) => s.normalize('NFC').toLowerCase();
  const wanted = new Set([...text.matchAll(/\[\[([^\]|#^]+)/g)].map((m) => key(m[1].trim())).filter((t) => LOCKED.test(t)));
  if (!wanted.size) return [];
  const all = await lockedIn(c.vaultPath, ['', ...(await under(c.vaultPath, '')).folders]);
  return all.filter((l) => wanted.has(key(l.file)) || wanted.has(key(path.posix.basename(l.file))));
}

/** The words of `query`, all of them in the title or in the text, whatever their accents. */
const has = (query: string[], words: string) => query.every((q) => fold(words).includes(q));

export async function readMisc(c: Where, divider: unknown, query = ''): Promise<MiscPage> {
  const top = await mustBeDivider(c, divider);
  const { folders, notes } = await under(c.vaultPath, top);
  const asked = query.split(/\s+/).map(fold).filter(Boolean);
  const [locked, read] = await Promise.all([lockedIn(c.vaultPath, [top, ...folders]), Promise.all(notes.map(async (note) => {
    const [its, text] = await Promise.all([item(c.vaultPath, note), fs.readFile(path.join(c.vaultPath, note), 'utf8').catch(() => '')]);
    return its && { its, text };
  }))]);
  const all = read.filter(present);
  const isGuide = (text: string) => /^(guide|guia)$/i.test(said(text, 'type'));
  const kept = all.filter((n) => !isGuide(n.text));
  const label = (name: string) => folderLabel(name).name;
  return {
    guides: all.filter((n) => isGuide(n.text)).map((n) => n.its).sort(newestFirst),
    groups: [top, ...folders].map((folder) => ({
      folder, name: folder === top ? '' : folder.slice(top.length + 1).split('/').map(label).join(' / '),
      notes: kept.filter((n) => path.posix.dirname(n.its.note) === folder && has(asked, `${n.its.name}\n${plain(ownText(n.text))}`))
        .map((n) => ({ ...n.its, ...sheetLines(n.text, n.its.name) })).sort((a, b) => byName(label(a.name), label(b.name))),
      locked: locked.filter((l) => path.posix.dirname(l.file) === folder && has(asked, l.name)),
    })).sort((a, b) => Number(a.folder !== top) - Number(b.folder !== top) || byName(a.name, b.name)),
    all: kept.length + locked.length,
  };
}

/** Makes a note with its text, in the divider or in one of its folders. */
export async function addMisc(c: Where, body: any, template: (name: string) => string = () => ''): Promise<string> {
  const top = await mustBeDivider(c, body?.divider);
  const dir = body?.folder ?? top;
  if (dir !== top && !(await under(c.vaultPath, top)).folders.includes(dir)) throw new NoteError('This folder is not in the vault any more.');
  const name = safeName(typeof body?.title === 'string' ? body.title.replace(/\s+/g, ' ').slice(0, 80) : '').replace(/^[\s.]+/, '');
  if (!name) throw new NoteError('Give the note a name.');
  const text = typeof body?.text === 'string' ? body.text.replace(/\r\n?/g, '\n').trim() : '';
  if (text.length > MAX_TEXT) throw new NoteError('This text is too long.');
  return createIn(c, dir, name, (n) => {
    const own = template(n).trimEnd();
    return own ? `${own}\n${text ? `\n${text}\n` : ''}` : text ? `${text}\n` : '';
  });
}
