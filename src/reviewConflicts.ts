// SPDX-License-Identifier: GPL-3.0-or-later
// A review's conflict copy: the service refreshes a review's section while you tick its boxes on the phone, and the
// vault's sync (Syncthing, a cloud service) keeps both, the phone's as a copy next to the note
// ("2026-W51 Review.sync-conflict-20261220-230120-ABCDEFG.md"). Each refresh brings the copy's ticks back: a box ticked
// in it is ticked in the note, a stalled project's Update field filled in it is filled in the note. Then the copy, which
// holds nothing else, is moved out of the vault (to the state folder's conflict-copies). A copy with something more of
// yours (a line you wrote) is left where it is, and the status line names it.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { RefreshContext } from './sync.ts';
import { texts } from './i18n.ts';
import { REVIEW } from './review.ts';
import { CONFLICT_SUFFIX } from './vault/layout.ts';
import { vaultFile } from './vault/roles.ts';
import { findSection } from './vault/sections.ts';

/** A box: its start ("- ", "> - ", indented), its state and its text. */
const BOX = /^(\s*(?:>\s*)*[-*] )\[([ xX])\](.*)$/;
/** A stalled project's Update field (projects.ts), in either language, and what's after it. */
const UPDATE_FIELD = /^(\s+[-*] (?:update|atualiza[çc][ãa]o):)[ \t]*(.*?)\s*$/i;
/** The project a field is under: a line that links one. */
const PROJECT_LINE = /^[-*] \[\[([^\]|]+)(?:\|[^\]]*)?\]\]/;

/** Each line with the project it's under (the line above it that links one), for the Update fields. */
function underProjects(lines: string[]): (string | undefined)[] {
  let project: string | undefined;
  return lines.map((l) => {
    const p = PROJECT_LINE.exec(l);
    if (p) project = p[1];
    else if (!/^\s/.test(l)) project = undefined;
    return project;
  });
}

/** A line as it reads with no box ticked and no field filled: what's yours in it, apart from what's merged. */
const bare = (l: string) => {
  const b = BOX.exec(l);
  if (b) return `${b[1]}[ ]${b[3]}`;
  const u = UPDATE_FIELD.exec(l);
  return u ? u[1] : l;
};

/** The lines outside the review's section (the ones the service doesn't write). */
function ownLines(text: string): string[] {
  const sec = findSection(text, REVIEW);
  const own = sec ? text.slice(0, sec.innerStart) + text.slice(sec.innerEnd) : text;
  return own.split(/\r?\n/);
}

/**
 * The note with the copy's ticks and Update fields brought in (null: nothing to bring), and whether the copy holds
 * anything else of yours: a line outside the section that the note doesn't have, ticks and fields aside.
 */
export function mergeConflict(note: string, copy: string): { text: string | null; more: boolean } {
  const eol = note.includes('\r\n') ? '\r\n' : '\n';
  const lines = note.split(/\r?\n/);
  const copyLines = copy.split(/\r?\n/);
  const ticked = new Set(copyLines.map((l) => BOX.exec(l)).filter((b) => b && b[2] !== ' ').map((b) => `${b![1]}[ ]${b![3]}`));
  const copyProjects = underProjects(copyLines);
  const updates = new Map<string, string>();
  copyLines.forEach((l, i) => {
    const u = UPDATE_FIELD.exec(l);
    if (u && u[2] && copyProjects[i]) updates.set(copyProjects[i]!, u[2]);
  });
  const projects = underProjects(lines);
  let changed = false;
  const out = lines.map((l, i) => {
    const b = BOX.exec(l);
    if (b && b[2] === ' ' && ticked.has(l)) {
      changed = true;
      return `${b[1]}[x]${b[3]}`;
    }
    const u = UPDATE_FIELD.exec(l);
    const text = u && !u[2] && projects[i] ? updates.get(projects[i]!) : undefined;
    if (u && text) {
      changed = true;
      return `${u[1]} ${text}`;
    }
    return l;
  });
  const mine = new Set(ownLines(note).map(bare));
  const more = ownLines(copy).some((l) => l.trim() && !mine.has(bare(l)));
  return { text: changed ? out.join(eol) : null, more };
}

/** The conflict copies next to a note (`file`): their names. */
export async function conflictCopiesOf(file: string): Promise<string[]> {
  const base = path.basename(file).replace(/\.md$/i, '').normalize('NFC');
  const names = await fs.readdir(path.dirname(file)).catch(() => [] as string[]);
  return names.map((n) => n.normalize('NFC')).filter((n) => n.startsWith(base) && CONFLICT_SUFFIX.test(n.slice(base.length)));
}

/**
 * The reviews folder's notes with a conflict copy: each copy's ticks and Update fields go into the note, and a copy
 * with nothing else of yours is moved to the state folder. One with more is left, and named in `warnings`.
 */
export async function mergeReviewConflicts(ctx: Pick<RefreshContext, 'config' | 'io' | 'log'>, warnings: string[]): Promise<void> {
  const { config, io, log } = ctx;
  const folder = config.vault.reviewsFolder;
  if (!folder) return;
  const dir = vaultFile(config.vaultPath, folder);
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  for (const name of names.filter((n) => n.toLowerCase().endsWith('.md'))) {
    const file = path.join(dir, name);
    const copies = (await conflictCopiesOf(file)).filter((c) => c !== name.normalize('NFC'));
    for (const copyName of copies) {
      const copyFile = path.join(dir, copyName);
      const note = await io.read(file);
      const copy = await io.read(copyFile);
      if (note === null || copy === null) continue;
      const { text, more } = mergeConflict(note, copy);
      if (text !== null && (await io.update(file, note, text, `ticks from ${copyName}`))) log.info(`Brought the ticks of ${copyName} into ${folder}/${name}`);
      if (more) {
        warnings.push(texts(config.language).conflictCopy(copyName));
        continue;
      }
      if (io.dryRun) {
        io.print(`[dry-run] would move ${copyFile} out of the vault`);
        continue;
      }
      const to = path.join(config.stateDir, 'conflict-copies', copyName);
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.copyFile(copyFile, to);
      await fs.unlink(copyFile);
      log.info(`Moved ${copyName} out of the vault (to the state folder's conflict-copies): nothing else in it`);
    }
  }
}
