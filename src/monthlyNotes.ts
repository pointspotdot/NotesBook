// SPDX-License-Identifier: GPL-3.0-or-later
// The monthly notes (health, training), created at the start of each month like the daily note.
//
// Create-only: a note that exists is never touched, only the current month's note is made (never a past
// month's), and folders are never created. A missing template or folder goes to the status line.

import { texts } from './i18n.ts';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import type { RefreshContext } from './sync.ts';
import { forMonth, noteName, vaultFile } from './vault/roles.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

export interface MonthlyNote {
  /** For the vault check: "the training log", "the monthly note \"YYYY-MM Health\"". */
  label: string;
  /** The note's path in the vault for this month, with "/". */
  note: string;
  /** The template's path in the vault, with "/". */
  template: string;
}

const slash = (p: string) => p.replace(/\\/g, '/');

/** The notes made each month (the other monthly notes, and the training log when it has a template), for `month` (YYYY-MM). */
export function monthlyNotes(config: Pick<Config, 'vault'>, month: string): MonthlyNote[] {
  const { trainingLog, monthlyNotes: others } = config.vault;
  const out: MonthlyNote[] = [];
  for (const m of others) {
    out.push({ label: `the monthly note "${noteName(m.note)}"`, note: forMonth(slash(m.note), month), template: slash(m.template) });
  }
  if (trainingLog.template) out.push({ label: 'the training log', note: forMonth(slash(trainingLog.note), month), template: slash(trainingLog.template) });
  return out;
}

const abs = vaultFile;
const isDir = (p: string) => fs.stat(p).then((s) => s.isDirectory()).catch(() => false);

/** Creates this month's monthly notes that don't exist yet, and fills those that are empty. Problems go to `warnings` (the status line). */
export async function createMonthlyNotes(ctx: RefreshContext, today: string, warnings: string[]): Promise<void> {
  const { config, io, log, now } = ctx;
  const vault = config.vaultPath;
  let formats: ReturnType<typeof templateFormats> | undefined;
  for (const m of monthlyNotes(config, today.slice(0, 7))) {
    const file = abs(vault, m.note);
    // An empty note (made by Obsidian, from a link to it, before NotesBook made it) is filled; any other is left alone.
    const existing = await io.read(file);
    if (existing !== null && existing.trim() !== '') continue;
    const name = noteName(m.note);
    const folder = m.note.split('/').slice(0, -1).join('/');
    if (folder && !(await isDir(abs(vault, folder)))) {
      warnings.push(texts(ctx.config.language).folderMissingNote(folder, name));
      continue;
    }
    const template = await io.read(abs(vault, m.template));
    if (template === null) {
      warnings.push(texts(ctx.config.language).templateMissingNote(m.template, name));
      continue;
    }
    formats ??= templateFormats(await io.read(templatesJsonPath(vault)));
    const text = fillTemplate(template, { title: name, date: `${today.slice(0, 7)}-01`, now, ...formats });
    if (existing === null) {
      if (await io.create(file, text)) log.info(`Created ${m.note}`);
    } else if (await io.update(file, existing, text, 'the empty note filled from the template')) {
      log.info(`Filled the empty note ${m.note} from the template`);
    }
  }
}
