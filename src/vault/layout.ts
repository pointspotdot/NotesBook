// SPDX-License-Identifier: GPL-3.0-or-later
// Full paths on this PC of the notes the service uses, from the vault roles (roles.ts).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.ts';
import { dailyNote, noteName, phoneDataNote, phoneLogNote, phoneStatusNote, trainingLogNote, vaultFile } from './roles.ts';

type Where = Pick<Config, 'vaultPath' | 'vault'>;

export function dailyNotePath(c: Where, date: string): string {
  return vaultFile(c.vaultPath, dailyNote(c.vault, date));
}

export function dailyTemplatePath(c: Where): string {
  return vaultFile(c.vaultPath, c.vault.dailyTemplate);
}

/** The phone app's monthly file (owned by the app; the service only reads it). `month` is YYYY-MM. */
/** The phone app's monthly file for a data type (by its label, e.g. "Sleep"). */
export function phoneDataPath(c: Where, label: string, month: string): string {
  return vaultFile(c.vaultPath, phoneDataNote(c.vault, label, month));
}

export function phoneLogPath(c: Where, month: string): string {
  return vaultFile(c.vaultPath, phoneLogNote(c.vault, month));
}

/** The phone app's status file (owned by the app). */
export function phoneStatusPath(c: Where): string {
  return vaultFile(c.vaultPath, phoneStatusNote(c.vault));
}

/** The month's training log, where the habits read the workouts. */
export function trainingLogPath(c: Where, month: string): string {
  return vaultFile(c.vaultPath, trainingLogNote(c.vault, month));
}

/** The habits note, whose properties hold the step goals. */
export function habitsNotePath(c: Where): string {
  return vaultFile(c.vaultPath, c.vault.habitsNote);
}

/** What follows the note's name in a conflict copy: Syncthing's, or a cloud service's. */
export const CONFLICT_SUFFIX = /^(?:\.sync-conflict-\d{8}-\d{6}-[A-Z0-9]{7}|-[A-Za-z0-9_-]+)\.md$/i;

/**
 * Conflict copies of a daily note, next to `2026-11-30.md`:
 * - Syncthing's, `2026-11-30.sync-conflict-20261130-142501-ABCDEFG.md` (the date and time, and the start of the ID of
 *   the device whose change lost);
 * - a cloud service's, `2026-11-30-DESKTOP-PC.md` (a hyphen and a computer name, no spaces).
 * Other notes named after the day, like `2026-11-30 Dentist.md`, aren't.
 */
export async function conflictCopies(c: Where, date: string): Promise<string[]> {
  const file = dailyNotePath(c, date);
  const base = noteName(file.replace(/\\/g, '/'));
  let names: string[];
  try {
    names = await fs.readdir(path.dirname(file));
  } catch {
    return [];
  }
  return names
    .map((n) => n.normalize('NFC'))
    .filter((n) => n.startsWith(base) && CONFLICT_SUFFIX.test(n.slice(base.length)));
}
