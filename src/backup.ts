// SPDX-License-Identifier: GPL-3.0-or-later
// A copy of the whole vault once a day, in a folder of the user's choice outside it (General screen; off until there is
// one): "<vault> 2026-12-28", a plain folder with every note as it was, to open or to copy from. The newest `backupKeep`
// are kept. NotesBook's settings are in it too, as a file that "Import settings…" reads (settings/transfer.ts), without secrets.
//
// - The vault is only read. Only copies recorded in the state folder as made here are ever deleted.
// - A copy is made under another name and gets its own when it's whole: one with its date is always complete.
// - A picture, a PDF or the like that hasn't changed since the last copy is a hard link to that one's (NTFS), so a day
//   costs little room. Notes are always files of their own, so that changing one in a copy leaves the others as they are.
// - When the vault has lost more than half of its files, the newest of the copies from before is kept as well, however old.

import type { Dirent, Stats } from 'node:fs';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { localDate } from './dates.ts';
import type { Log } from './log.ts';

export const BACKUP_KEEP = 14;
export const SETTINGS_FILE = 'NotesBook settings.json';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The history and the inner folders of the vault's sync: not notes, and Git's can be larger than the vault. */
const LEFT_OUT = new Set(['.git', '.stfolder', '.stversions']);
/** What people don't change inside a copy. */
const LINKED = /\.(?:png|jpe?g|gif|webp|bmp|heic|avif|svg|pdf|mp3|m4a|wav|ogg|flac|mp4|mov|mkv|webm|zip|epub|apk)$/i;
/** A file open in another program doesn't stop the copy; this many mean that something else is wrong. */
const MAX_MISSED = 20;

export interface BackupCopy {
  /** The copy's folder, full path. */
  dir: string;
  /** The vault it is of. */
  vault: string;
  /** YYYY-MM-DD, and when it was finished (ISO). */
  date: string;
  at: string;
  files: number;
  /** Files that couldn't be read. */
  missed: number;
}
export interface BackupState {
  /** Oldest first. */
  copies: BackupCopy[];
  /** One being made, to clear away if it never finished. */
  making?: string;
  /** Why the last try failed; left out after one that worked. */
  failed?: { at: string; folder: string; reason: 'unreachable' | 'full' | 'emptyVault' | 'other'; message: string };
}

type C = Pick<Config, 'vaultPath' | 'stateDir' | 'backupFolder' | 'backupKeep'>;
const stateFile = (dir: string) => path.join(dir, 'backup.json');

export async function readBackups(stateDir: string): Promise<BackupState> {
  try {
    const s = JSON.parse(await fs.readFile(stateFile(stateDir), 'utf8'));
    return { ...s, copies: Array.isArray(s.copies) ? s.copies : [] };
  } catch {
    return { copies: [] }; // none yet, or damaged: older copies are then left alone for good
  }
}
async function writeBackups(stateDir: string, s: BackupState): Promise<void> {
  await fs.mkdir(stateDir, { recursive: true });
  await fs.writeFile(`${stateFile(stateDir)}.tmp`, JSON.stringify(s, null, 1));
  await fs.rename(`${stateFile(stateDir)}.tmp`, stateFile(stateDir));
}

const same = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
/** This vault's copies in the folder chosen now. */
const copiesHere = (c: C, s: BackupState) => s.copies.filter((x) => same(path.dirname(x.dir), c.backupFolder!) && same(x.vault, c.vaultPath));

/** Whether a copy should be made now: none today yet, and the last try in this folder didn't fail within the hour. */
export function backupDue(c: C, s: BackupState, now: Date): boolean {
  if (!c.backupFolder) return false;
  if (copiesHere(c, s).at(-1)?.date === localDate(now)) return false;
  return !s.failed || !same(s.failed.folder, c.backupFolder) || now.getTime() - Date.parse(s.failed.at) >= HOUR;
}

/** What to warn of: the last good copy's day when it's more than two days old, or '' when there was never one and it failed. */
export function backupLate(c: C, s: BackupState, now: Date): string | undefined {
  if (!c.backupFolder || !s.failed || !same(s.failed.folder, c.backupFolder)) return undefined;
  const last = copiesHere(c, s).at(-1);
  if (!last) return '';
  return now.getTime() - Date.parse(last.at) > 2 * DAY ? last.date : undefined;
}

const codeOf = (e: unknown) => (e as NodeJS.ErrnoException).code ?? '';
class Stopped extends Error {}

/** Makes today's copy, with what `settings` gives in it, and deletes the ones past `backupKeep`. A failure is recorded and logged, never thrown. */
export async function makeBackup(c: C, now: Date, log: Log, stopped: () => boolean = () => false, settings?: () => Promise<object>): Promise<void> {
  const folder = c.backupFolder;
  if (!folder) return;
  const s = await readBackups(c.stateDir);
  try {
    if (s.making) await fs.rm(s.making, { recursive: true, force: true });
    delete s.making;
    await fs.mkdir(folder, { recursive: true });
    const date = localDate(now);
    const dir = await freeName(path.join(folder, `${path.basename(path.resolve(c.vaultPath))} ${date}`));
    const making = `${dir} (unfinished)`;
    // Not one of ours: never written into, nor cleared away.
    if (await there(making)) throw new Error(`"${making}" is there already`);
    s.making = making;
    await writeBackups(c.stateDir, s);

    const before = copiesHere(c, s).at(-1)?.dir;
    const count = { files: 0, missed: 0 };
    await copyFolder(c.vaultPath, making, before, count, stopped);
    if (!count.files) throw Object.assign(new Error('The vault has no files'), { code: 'EMPTY' });
    // Without them it is still a good copy of the notes.
    const file = await settings?.().catch((e) => log.warn(`The settings aren't in this backup: ${(e as Error).message}`));
    if (file) await fs.writeFile(await freeName(path.join(making, SETTINGS_FILE)), JSON.stringify(file, null, 2) + '\n');
    await fs.rename(making, dir);
    delete s.making;
    delete s.failed;
    s.copies.push({ dir, vault: path.resolve(c.vaultPath), date, at: now.toISOString(), ...count });
    await writeBackups(c.stateDir, s);
    log.info(`Backup of the vault: ${dir} (${count.files} files${count.missed ? `; ${count.missed} could not be read` : ''})`);
    await deleteOld(c, s, log);
  } catch (e) {
    if (e instanceof Stopped) return; // the next start clears it away and begins again
    const code = codeOf(e);
    const reason = code === 'EMPTY' ? 'emptyVault' : code === 'ENOSPC' ? 'full' : ['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'EROFS', 'ENXIO', 'UNKNOWN'].includes(code) ? 'unreachable' : 'other';
    s.failed = { at: now.toISOString(), folder, reason, message: (e as Error).message };
    log.warn(`The vault could not be copied to ${folder}: ${(e as Error).message}`);
    // A half-made copy would keep a full disk full.
    if (s.making) await fs.rm(s.making, { recursive: true, force: true }).then(() => delete s.making, () => {});
    await writeBackups(c.stateDir, s).catch((err) => log.warn(`Could not record the backup: ${(err as Error).message}`));
  }
}

const there = (p: string) => fs.lstat(p).then(() => true, (e) => { if (codeOf(e) === 'ENOENT') return false; throw e; });
async function freeName(wanted: string): Promise<string> {
  const ext = /\.json$/.exec(wanted)?.[0] ?? '';
  for (let n = 1; ; n++) {
    const at = n === 1 ? wanted : `${wanted.slice(0, wanted.length - ext.length)} (${n})${ext}`;
    if (!(await there(at))) return at;
  }
}

async function copyFolder(from: string, to: string, before: string | undefined, count: { files: number; missed: number }, stopped: () => boolean): Promise<void> {
  const entries: Dirent[] = await fs.readdir(from, { withFileTypes: true });
  await fs.mkdir(to);
  for (const e of entries) {
    if (stopped()) throw new Stopped();
    if (LEFT_OUT.has(e.name)) continue;
    const [src, dest, old] = [path.join(from, e.name), path.join(to, e.name), before && path.join(before, e.name)];
    if (e.isDirectory()) await copyFolder(src, dest, old, count, stopped);
    else if (e.isFile()) {
      try {
        await copyFile(src, dest, old);
        count.files++;
      } catch (err) {
        // Deleted or moved since the folder was listed: not there to copy. If it is, it's the copy's folder that's gone.
        if (codeOf(err) === 'ENOENT' && !(await there(src))) continue;
        if (!['EBUSY', 'EACCES', 'EPERM'].includes(codeOf(err)) || ++count.missed > MAX_MISSED) throw err;
      }
    }
    // A link to somewhere else isn't followed: it could lead out of the vault, or round in circles.
  }
}

async function copyFile(src: string, dest: string, old: string | undefined): Promise<void> {
  if (old && LINKED.test(src)) {
    const [a, b]: (Stats | null)[] = await Promise.all([fs.stat(src), fs.lstat(old).catch(() => null)]);
    if (a && b?.isFile() && a.size === b.size && Math.abs(a.mtimeMs - b.mtimeMs) < 2000) {
      try {
        return await fs.link(old, dest);
      } catch {} // a disk without links, or a file with too many: a copy
    }
  }
  await fs.copyFile(src, dest);
}

async function deleteOld(c: C, s: BackupState, log: Log): Promise<void> {
  const here = copiesHere(c, s);
  const old = here.slice(0, -(c.backupKeep ?? BACKUP_KEEP));
  const kept = old.findLast((x) => x.files > here.at(-1)!.files * 2);
  for (const x of old) {
    if (x === kept) continue;
    try {
      await fs.rm(x.dir, { recursive: true, force: true, maxRetries: 3 });
      s.copies.splice(s.copies.indexOf(x), 1);
      await writeBackups(c.stateDir, s);
      log.info(`Deleted the old backup ${x.dir}`);
    } catch (e) {
      log.warn(`Could not delete the old backup ${x.dir}: ${(e as Error).message}`);
    }
  }
}
