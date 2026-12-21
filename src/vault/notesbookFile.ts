// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook.json, at the vault root: the settings other NotesBook apps need, written by the service.
// The phone app reads it to know where its files go, and which note "Open Home" opens. It is visible (not a dot-file) so that the
// vault's sync (Syncthing, Git...: see vaultSync.ts) carries it to the phone like any other file.

import { readStatusProperty } from './phoneLog.ts';
import type { Config } from '../config.ts';
import type { VaultIO } from './io.ts';
import { phoneStatusPath } from './layout.ts';
import { TYPE_TOKEN, vaultFile } from './roles.ts';
import { LOG_TYPES, PHONE_TYPES, phoneTypesInUse } from '../habits.ts';
import { syncCommand } from '../vaultSync.ts';
import { texts } from '../i18n.ts';

export const NOTESBOOK_FILE = 'NotesBook.json';

/** The settings NotesBook.json is made from (the ones left out: as in a settings file without them). */
export type NotesbookFileSettings = Pick<Config, 'vault' | 'habits'> & Partial<Pick<Config, 'language' | 'vaultSync' | 'syncCommand'>>;

/**
 * What NotesBook.json says for these settings. Kept in step with test/fixtures/notesbook.json.
 * `receivedSync`: the last sync the phone app's status file on this PC reports (its ultima_sincronizacao). The app
 * reads it back to know its files reached the PC, and then clears its "send to the PC" notification.
 * `capturesFile`: the app's file, in its folder, for what's shared to it (capture.ts), named in the vault's language.
 * `language`: what the app writes its files in (left out of the settings: Portuguese).
 * `sync`: how the vault reaches the PC (`method`), and the command that sends the app's files (`command`, left out when
 * the method has none): the app's Open Home runs it through Advanced URI.
 */
export function notesbookFileContent(c: NotesbookFileSettings, receivedSync?: string, attention?: PhoneAttention[]): string {
  const { folder, logFile, statusFile, dataFile } = c.vault.phone;
  // The Health Connect data the habits use: the app asks permission for these only. Steps and exercise go in
  // the monthly log; each other type in its own monthly file, named here.
  // And the period's days, when the cycle is read from the phone (cycle.ts).
  const dataTypes = [...phoneTypesInUse(c.habits), ...(c.vault.cycle?.phone ? (['period'] as const) : [])];
  const dataFiles = Object.fromEntries(
    dataTypes.filter((t) => !LOG_TYPES.includes(t)).map((t) => [t, dataFile.replaceAll(TYPE_TOKEN, PHONE_TYPES[t].label)]),
  );
  const capturesFile = texts(c.language ?? 'en').phoneCapturesFile;
  const phone = { folder, logFile, statusFile, capturesFile, dataTypes, dataFiles, ...(receivedSync ? { receivedSync } : {}) };
  const method = c.vaultSync ?? 'syncthing';
  const command = syncCommand(method, c.syncCommand);
  const sync = { method, ...(command ? { command } : {}) };
  return JSON.stringify({ version: 1, language: c.language ?? 'en', phone, home: c.vault.homeNote, sync, ...(attention?.length ? { attention } : {}) }, null, 2) + '\n';
}

/** The phone app's last sync as its status file on this PC says it, if the file is there and says one. */
async function receivedSync(c: Pick<Config, 'vaultPath' | 'vault'>, io: VaultIO): Promise<string | undefined> {
  const text = await io.read(phoneStatusPath(c));
  const when = text === null ? '' : readStatusProperty(text, 'lastSync');
  return when && !Number.isNaN(new Date(when).getTime()) ? when : undefined;
}

/** What needs attention, for the phone app to list (and notify for some): see attention.ts. */
export interface PhoneAttention {
  id: string;
  kind: string;
  level: string;
  text: string;
  /** A note to open (its path in the vault). */
  note?: string;
}

/** The attention items the file has now (so a write that doesn't know them keeps them). */
function attentionIn(text: string | null): PhoneAttention[] | undefined {
  try {
    const a = text === null ? undefined : JSON.parse(text).attention;
    return Array.isArray(a) ? a : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Writes NotesBook.json if it is missing or says something else; otherwise leaves it alone.
 * `attention`: what needs attention now (the service, after each refresh); left out, the file keeps the items it has.
 */
export async function writeNotesbookFile(c: NotesbookFileSettings & Pick<Config, 'vaultPath'>, io: VaultIO, attention?: PhoneAttention[]): Promise<boolean> {
  const file = vaultFile(c.vaultPath, NOTESBOOK_FILE);
  const current = await io.read(file);
  const next = notesbookFileContent(c, await receivedSync(c, io), attention ?? attentionIn(current));
  if (current === next) return false;
  if (current === null) return io.create(file, next);
  return io.update(file, current, next, 'the phone app settings');
}
