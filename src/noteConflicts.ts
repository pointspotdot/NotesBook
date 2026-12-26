// SPDX-License-Identifier: GPL-3.0-or-later
// Any other note's conflict copy (a daily note's is dayConflicts.ts, a review's reviewConflicts.ts): a note written on
// the phone, in the app or in Obsidian, while it changed on the PC too. Syncthing keeps both, one as a copy next to the
// note ("Plan.sync-conflict-20261201-142501-ABCDEFG.md"). Each refresh joins the two, starting from the note as the PC
// last had it before they parted: that is why the state folder's note-versions remembers what each note said at the
// last refreshes it changed in. A copy that can't be joined safely is left, and the status line names it.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { joinTexts, nearest } from './dayConflicts.ts';
import { texts } from './i18n.ts';
import { filesIn } from './notebook.ts';
import type { RefreshContext } from './sync.ts';
import { dailyNotePath } from './vault/layout.ts';
import { mirrorNote, vaultFile } from './vault/roles.ts';

/** Syncthing's only: a cloud service's ("Plan-DESKTOP-PC.md") can't be told from a note of yours with that name. */
const COPY = /\.sync-conflict-\d{8}-\d{6}-[A-Z0-9]{7}(?=\.md$)/i;
/** How many versions of a note are remembered, and the longest note that is. */
const KEEP = 8;
const LONGEST = 1_000_000;

interface Version {
  at: string;
  text: string;
}
/** Each note's time and size when it was last read, so only those that changed are read again. */
type Index = Record<string, string>;

const lf = (text: string) => text.replace(/\r\n/g, '\n');
const key = (p: string) => p.split(/[\\/]/).filter(Boolean).join('/').normalize('NFC').toLowerCase();
const versionsDir = (stateDir: string) => path.join(stateDir, 'note-versions');
const indexFile = (stateDir: string) => path.join(versionsDir(stateDir), 'index.json');
const versionsFile = (stateDir: string, note: string) =>
  path.join(versionsDir(stateDir), `${createHash('sha256').update(key(note)).digest('hex').slice(0, 32)}.json`);

/** Damaged, or not there: as if nothing was remembered. The copies are then left for you, never joined by guess. */
async function readJson<T>(file: string, otherwise: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return otherwise;
  }
}
async function writeJson(file: string, what: unknown): Promise<void> {
  await fs.writeFile(`${file}.tmp`, JSON.stringify(what), 'utf8');
  await fs.rename(`${file}.tmp`, file);
}

export const noteVersions = (stateDir: string, note: string) => readJson<Version[]>(versionsFile(stateDir, note), []);

/** Whether a note is this file's to look after: the days being refreshed, the reviews and the phone app's files aren't. */
function others(c: Pick<Config, 'vaultPath' | 'vault'>, days: string[]): (note: string) => boolean {
  const refreshed = new Set(days.map((d) => key(path.relative(c.vaultPath, dailyNotePath(c, d)))));
  const folders = [c.vault.reviewsFolder, c.vault.phone.folder].filter(Boolean).map((f) => `${key(f)}/`);
  return (note) => /\.md$/i.test(note) && !refreshed.has(key(note.replace(COPY, ''))) && !folders.some((f) => key(note).startsWith(f));
}

/** Remembers what each note says now, if it changed since the last time. Not while a copy waits: the two sides differ then. */
export async function rememberNotes({ config, io, now }: Pick<RefreshContext, 'config' | 'io' | 'now'>, days: string[]): Promise<void> {
  if (io.dryRun || config.vaultSync !== 'syncthing') return;
  const isOther = others(config, days);
  const notes: string[] = [];
  const waiting = new Set<string>();
  for await (const f of filesIn(config.vaultPath, '')) {
    if (!isOther(f)) continue;
    if (COPY.test(f)) waiting.add(key(f.replace(COPY, '')));
    else notes.push(f);
  }
  const before = await readJson<Index>(indexFile(config.stateDir), {});
  const after: Index = {};
  await fs.mkdir(versionsDir(config.stateDir), { recursive: true });
  for (const note of notes) {
    const k = key(note);
    const file = path.join(config.vaultPath, note);
    const s = await fs.stat(file).catch(() => null);
    if (!s) continue;
    const seen = `${s.mtimeMs}:${s.size}`;
    if (before[k] === seen || waiting.has(k) || s.size > LONGEST) {
      if (before[k]) after[k] = before[k];
      continue;
    }
    const text = await fs.readFile(file, 'utf8').then(lf, () => null);
    // Empty: nearly always a note another program is still writing.
    if (!text?.trim()) continue;
    const had = await noteVersions(config.stateDir, note);
    if (had.at(-1)?.text !== text) {
      await writeJson(versionsFile(config.stateDir, note), [...had.filter((v) => v.text !== text), { at: now.toISOString(), text }].slice(-KEEP));
    }
    after[k] = seen;
  }
  // A note that's gone, or has another name, is forgotten.
  const here = new Set(notes.map(key));
  for (const k of Object.keys(before)) if (!here.has(k)) await fs.rm(versionsFile(config.stateDir, k), { force: true });
  if (JSON.stringify(before) !== JSON.stringify(after)) await writeJson(indexFile(config.stateDir), after);
}

/**
 * The note with the copy's changes, or null when they can't be joined safely. `strict`: lines both sides added at the
 * same place aren't both kept, but left to you (in a task list, that could be the same task twice).
 */
export function mergeNoteConflict(note: string, copy: string, versions: string[], newer = false, strict = false): string | null {
  const [mine, theirs] = [lf(note), lf(copy)];
  if (mine === theirs) return note;
  const base = nearest(versions, theirs, newer);
  const joined = base === undefined ? null : joinTexts(base, mine, theirs, strict);
  if (joined === null) return null;
  return note.includes('\r\n') ? joined.replace(/\n/g, '\r\n') : joined;
}

/** Joins the notes' conflict copies. One that's left is named in `warnings`. */
export async function mergeNoteConflicts(
  { config, io, log }: Pick<RefreshContext, 'config' | 'io' | 'log'>,
  days: string[],
  warnings: string[],
): Promise<void> {
  if (config.vaultSync !== 'syncthing') return;
  const isOther = others(config, days);
  const lists = new Set(config.taskLists.map((l) => key(mirrorNote(config.vault, l.note))));
  const copies: string[] = [];
  for await (const f of filesIn(config.vaultPath, '')) if (COPY.test(f) && isOther(f)) copies.push(f);
  for (const rel of copies.sort()) {
    const note = rel.replace(COPY, '');
    const name = path.posix.basename(rel);
    const left = () => warnings.push(texts(config.language).conflictCopy(name));
    try {
      const [file, copyFile] = [vaultFile(config.vaultPath, note), vaultFile(config.vaultPath, rel)];
      const [now, copy] = [await io.read(file), await io.read(copyFile)];
      if (copy === null) continue;
      const versions = await noteVersions(config.stateDir, note);
      const newer = versions.length > 0 && (await fs.stat(copyFile)).mtime.toISOString() > versions.at(-1)!.at;
      const next = now === null ? null : mergeNoteConflict(now, copy, versions.map((v) => v.text), newer, lists.has(key(note)));
      if (now === null || next === null) {
        left();
        continue;
      }
      if (!io.dryRun) {
        const dir = path.join(config.stateDir, 'conflict-copies');
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, name), copy, 'utf8');
        if (next !== now) await fs.writeFile(path.join(dir, name.replace(/\.md$/i, '.note-before.md')), now, 'utf8');
      }
      // Changed while it was being read: the next refresh joins it.
      if (next !== now && !(await io.update(file, now, next, `the changes from ${name}`))) {
        left();
        continue;
      }
      if (await io.remove(copyFile, copy, 'joined with the note')) {
        log.info(`Joined ${name} with its note; the copy is now in the state folder's conflict-copies`);
      }
    } catch (e) {
      log.warn(`${name} not joined with its note: ${(e as Error).message}`);
      left();
    }
  }
}
