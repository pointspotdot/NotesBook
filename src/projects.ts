// SPDX-License-Identifier: GPL-3.0-or-later
// Projects in progress: the notes anywhere in the vault whose status property says "in progress", listed in
// today's agenda with what their "Where I left off" section holds.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { readProperty } from './vault/frontmatter.ts';
import type { VaultIO } from './vault/io.ts';

/** The status property's values that mean in progress (case aside). */
const IN_PROGRESS = /^(in[ -]?progress|em curso)$/i;
/** The headings whose lines are shown under the project. */
const LEFT_OFF_HEADING = /^#{1,6}\s+(where i left off|onde parei|onde fiquei)\s*$/i;
/** The most lines shown from a project's "Where I left off". */
export const LEFT_OFF_LINES = 3;

export interface Project {
  /** The note's path in the vault, with "/" and without ".md". */
  note: string;
  /** Its name: the file name without ".md". */
  name: string;
  /** What "Where I left off" says: its lines with something in them, at most LEFT_OFF_LINES. */
  leftOff: string[];
}

/** Whether a note's text is a project in progress (its status property). */
export function inProgress(text: string): boolean {
  const status = readProperty(text, 'status');
  return status !== undefined && IN_PROGRESS.test(status.trim());
}

/**
 * The lines under the note's "Where I left off" heading, up to the next heading: without list markers, Obsidian
 * comments, empty lines and labels with nothing after them ("Step:" left empty).
 */
export function leftOffLines(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => LEFT_OFF_HEADING.test(l.trim()));
  if (start < 0) return [];
  const out: string[] = [];
  for (const raw of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(raw)) break;
    const line = raw.replace(/%%.*?%%/g, '').replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[.\]\s+)?/, '').trim();
    if (!line || /:$/.test(line)) continue;
    out.push(line);
    if (out.length === LEFT_OFF_LINES) break;
  }
  return out;
}

/** The vault's notes (paths with "/", without .md), skipping hidden folders and the given folders. */
async function notes(vault: string, skip: Set<string>, rel = '', out: string[] = []): Promise<string[]> {
  const entries = await fs.readdir(path.join(vault, rel), { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (!skip.has(p.normalize('NFC').toLowerCase())) await notes(vault, skip, p, out);
    } else if (e.name.toLowerCase().endsWith('.md')) out.push(p.slice(0, -3));
  }
  return out;
}

/** The projects in progress, by name. The templates folder is skipped: a project template says "in progress" too. */
export async function projectsInProgress(config: Pick<Config, 'vaultPath' | 'vault'>, io: Pick<VaultIO, 'read'>): Promise<Project[]> {
  const folder = (f: string) => f.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').normalize('NFC').toLowerCase();
  const skip = new Set([folder(config.vault.templatesFolder)].filter(Boolean));
  const projects: Project[] = [];
  for (const note of await notes(config.vaultPath, skip)) {
    const text = await io.read(path.join(config.vaultPath, ...note.split('/')) + '.md');
    if (text === null || !inProgress(text)) continue;
    projects.push({ note: note.normalize('NFC'), name: note.split('/').at(-1)!.normalize('NFC'), leftOff: leftOffLines(text) });
  }
  return projects.sort((a, b) => a.name.localeCompare(b.name) || a.note.localeCompare(b.note));
}
