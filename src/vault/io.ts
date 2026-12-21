// SPDX-License-Identifier: GPL-3.0-or-later
import { promises as fs } from 'node:fs';
import path from 'node:path';

/**
 * Reads and writes vault files. In dry-run mode, writes are printed and kept in memory
 * (so later steps see them) but nothing touches the disk.
 */
export class VaultIO {
  readonly dryRun: boolean;
  readonly print: (msg: string) => void;
  /** Number of files actually written (or that would be, in dry-run mode). */
  writes = 0;
  private readonly virtual = new Map<string, string>();

  constructor(dryRun: boolean, print: (msg: string) => void = console.log) {
    this.dryRun = dryRun;
    this.print = print;
  }

  async read(file: string): Promise<string | null> {
    const v = this.virtual.get(file);
    if (v !== undefined) return v;
    try {
      return await fs.readFile(file, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  /** Creates a new file; never overwrites. Returns false if it already exists. */
  async create(file: string, content: string): Promise<boolean> {
    this.writes++;
    if (this.dryRun) {
      this.virtual.set(file, content);
      this.print(`[dry-run] would create ${file}`);
      return true;
    }
    await fs.mkdir(path.dirname(file), { recursive: true });
    try {
      await fs.writeFile(file, content, { encoding: 'utf8', flag: 'wx' });
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw e;
    }
  }

  /**
   * Replaces a file's content, but only if it still equals `expected` (what the caller
   * read and based its change on). Returns false if the file changed meanwhile.
   */
  async update(file: string, expected: string, next: string, what: string): Promise<boolean> {
    if (this.dryRun) {
      this.writes++;
      this.virtual.set(file, next);
      this.print(`[dry-run] would update ${file}: ${what}`);
      return true;
    }
    const current = await this.read(file);
    if (current !== expected) return false;
    this.writes++;
    await fs.writeFile(file, next, 'utf8');
    return true;
  }

  /**
   * Deletes a file, but only if it still equals `expected`. Returns false if it changed meanwhile or is gone.
   */
  async remove(file: string, expected: string, what: string): Promise<boolean> {
    if (this.dryRun) {
      this.writes++;
      this.print(`[dry-run] would remove ${file}: ${what}`);
      return true;
    }
    if ((await this.read(file)) !== expected) return false;
    this.writes++;
    await fs.unlink(file);
    return true;
  }
}
