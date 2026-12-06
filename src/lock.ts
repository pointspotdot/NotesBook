// SPDX-License-Identifier: GPL-3.0-or-later
// One instance at a time: a lock file holding the owner's process ID.
// A lock is stale (and taken over) when its process is gone, or when it was written
// before the PC last started: after a crash or power cut, Windows may have given the
// old process ID to an unrelated program.

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface LockOptions {
  /**
   * Whether the lock's process is a running instance. Default: the process exists.
   * `ageMs` is how old the lock is (a just-started instance may not answer yet).
   */
  isAlive?: (pid: number, ageMs: number) => boolean | Promise<boolean>;
  /** For tests. Default: when the PC started (ms since epoch). */
  bootTime?: number;
}

export type Release = () => Promise<void>;

export function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'; // exists, but belongs to someone else
  }
}

export const lockPath = (dir: string) => path.join(dir, 'notesbook-os.lock');

/** The process ID in the lock file, or null. */
export async function lockHolder(dir: string): Promise<number | null> {
  const pid = Number((await fs.readFile(lockPath(dir), 'utf8').catch(() => '')).trim());
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

/** Takes the lock, or returns null if another running instance holds it. */
export async function tryLock(dir: string, opts: LockOptions = {}): Promise<Release | null> {
  const isAlive = opts.isAlive ?? processExists;
  const bootTime = opts.bootTime ?? Date.now() - os.uptime() * 1000;
  const file = lockPath(dir);
  const mine = String(process.pid);
  await fs.mkdir(dir, { recursive: true });

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await fs.writeFile(file, mine, { flag: 'wx' });
      return async () => {
        // Only remove the lock if it is still ours.
        if ((await fs.readFile(file, 'utf8').catch(() => '')) === mine) await fs.rm(file, { force: true });
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
    const pid = Number((await fs.readFile(file, 'utf8').catch(() => '')).trim());
    const stat = await fs.stat(file).catch(() => null);
    const stale =
      !Number.isInteger(pid) ||
      pid <= 0 ||
      (stat !== null && stat.mtimeMs < bootTime) ||
      !(await isAlive(pid, stat ? Date.now() - stat.mtimeMs : 0));
    if (!stale) return null;
    await fs.rm(file, { force: true }); // then try once more to create it
  }
  return null;
}
