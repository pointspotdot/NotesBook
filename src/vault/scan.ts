// SPDX-License-Identifier: GPL-3.0-or-later
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { readProperty } from './frontmatter.ts';

export interface EventNoteScan {
  /** The event ID property's value → the note's path in the vault (forward slashes). */
  byEventId: Map<string, string>;
  /** How many notes were read. */
  notes: number;
}

/**
 * Finds every note with the event ID property (`evento_id`, or the vault's name for it), wherever it was moved or
 * however it was renamed.
 * Reads only notes (.md), and skips hidden folders (.obsidian, .trash, .git).
 */
export async function scanEventNotes(vault: string, idProperty = 'evento_id'): Promise<EventNoteScan> {
  const byEventId = new Map<string, string>();
  let notes = 0;
  async function walk(rel: string): Promise<void> {
    const entries = await fs.readdir(path.join(vault, rel), { withFileTypes: true });
    for (const e of entries) {
      const name = e.name.normalize('NFC');
      if (name.startsWith('.')) continue;
      const child = rel ? `${rel}/${name}` : name;
      if (e.isDirectory()) await walk(child);
      else if (e.isFile() && name.toLowerCase().endsWith('.md')) {
        notes++;
        const text = await fs.readFile(path.join(vault, child), 'utf8').catch(() => '');
        const id = readProperty(text, idProperty);
        if (id && !byEventId.has(id)) byEventId.set(id, child);
      }
    }
  }
  await walk('');
  return { byEventId, notes };
}
