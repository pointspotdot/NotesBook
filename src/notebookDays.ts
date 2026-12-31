// SPDX-License-Identifier: GPL-3.0-or-later
// The days a note is in: the Dataview lists NotesBook writes in the notes of projects (making.ts), of recipes
// (cooking.ts) and of books, films and the like (dailyMedia.ts), answered here for the notebook, which has no Dataview. Any other query stays as it is.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { dayCooking } from './cooking.ts';
import { ALL_DAY_MEDIA, dayMediaItems, mediaKey } from './dailyMedia.ts';
import { dayMaking, namesProject } from './making.ts';
import { under } from './notebookArea.ts';
import { dailyNote } from './vault/roles.ts';

type C = Pick<Config, 'vaultPath' | 'vault'>;

export interface DayList {
  /** The query as the note has it, without its fence. */
  query: string;
  /** What the second column is called, when it has one. */
  withWhom?: string;
  days: { date: string; note: string; with: { note: string; name: string }[] }[];
}

const BLOCK = /^```dataview[ \t]*\n([^]*?)\n```[ \t]*$/gm;
const QUERY = /^TABLE WITHOUT ID file\.link AS "[^"]*"(?:, filter\(file\.outlinks, \(l\) => startswith\(meta\(l\)\.path, "([^"]+)"\)\) AS "([^"]*)")?\nFROM "([^"]+)"\nWHERE contains\((.+), this\.file\.link\)\nSORT file\.day (ASC|DESC)$/;
const tidy = (folder: string) => folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').normalize('NFC');

/** Every day's note with its text, the oldest first. */
export async function dayNotes(c: C): Promise<{ date: string; note: string; text: string }[]> {
  const read = (rel: string) => fs.readFile(path.join(c.vaultPath, rel), 'utf8').catch(() => '');
  return (await Promise.all((await under(c.vaultPath, tidy(c.vault.dailyFolder))).notes.map(async (n) => {
    const date = /\d{4}-\d{2}-\d{2}/.exec(path.posix.basename(n))?.[0];
    return date && dailyNote(c.vault, date).normalize('NFC') === n.normalize('NFC') ? { date, note: n, text: await read(n) } : null;
  }))).filter((d) => d !== null).sort((a, b) => a.date.localeCompare(b.date));
}

/** The days a recipe was cooked, the latest first. */
export async function cookedDays(c: C, note: string): Promise<{ date: string; note: string }[]> {
  const me = { note, name: path.posix.basename(note).replace(/\.md$/i, '') };
  return (await dayNotes(c)).filter((d) => dayCooking(d.text).some((i) => namesProject(i, me))).map((d) => ({ date: d.date, note: d.note })).reverse();
}

/** Every note a text links to, once each: a day that mentions it (templateMaker.ts). */
const links = (text: string) => [...new Set([...text.matchAll(/\[\[([^\]|#^\n]+)/g)].map((m) => `[[${m[1].trim()}]]`))];

/** The lists of days in a note's text that can be answered, each with its days. */
export async function dayLists(c: C, note: string, text: string): Promise<DayList[]> {
  const asked = [...text.replace(/\r\n/g, '\n').matchAll(BLOCK)].flatMap(([, query]) => {
    const m = QUERY.exec(query.split('\n').map((l) => l.trim()).filter(Boolean).join('\n'));
    if (!m || tidy(m[3]) !== tidy(c.vault.dailyFolder)) return [];
    const items = m[4] === 'making' ? dayMaking : m[4] === 'cooking' ? dayCooking : m[4] === 'media' || m[4] === ALL_DAY_MEDIA ? dayMediaItems : m[4] === 'file.outlinks' ? links : null;
    return items ? [{ query, items, people: m[1], withWhom: m[2], newest: m[5] === 'DESC' }] : [];
  });
  if (!asked.length) return [];
  const days = await dayNotes(c);
  const me = { note: note.replace(/\.md$/i, ''), name: path.posix.basename(note).replace(/\.md$/i, '') };
  return Promise.all(asked.map(async ({ query, items, people, withWhom, newest }) => {
    const known = new Map<string, { note: string; name: string }>();
    for (const n of people ? (await under(c.vaultPath, tidy(people))).notes : []) {
      const who = { note: n, name: path.posix.basename(n).replace(/\.md$/i, '') };
      for (const key of [n, who.name]) if (!known.has(mediaKey(key))) known.set(mediaKey(key), who);
    }
    const mine = days.filter((d) => items(d.text).some((i) => namesProject(i, me))).map((d) => ({
      date: d.date, note: d.note,
      with: [...new Set([...d.text.matchAll(/\[\[([^\]|#^]+)/g)].map((m) => known.get(mediaKey(m[1]))).filter((x) => x !== undefined))],
    }));
    return { query, ...(withWhom ? { withWhom } : {}), days: newest ? mine.reverse() : mine };
  }));
}
