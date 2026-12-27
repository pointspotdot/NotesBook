// SPDX-License-Identifier: GPL-3.0-or-later
// Reading and saving config.json for the settings page. The OAuth client secret never leaves here.
//
// Each screen saves only its own part of the settings (calendars, tasks, vault structure, habits, general), so saving one screen
// never undoes a change made on another (an account added, the theme). A save is refused if that part
// of the file changed since the page read it.

import { listedTasks, type PageTask } from '../notebookTasks.ts';
import { addDays, localDate } from '../dates.ts';
import { repeatingIn } from '../habitTasks.ts';
import { propertiesFor } from '../vault/propertyNames.ts';
import { NOTESBOOK_FILE } from '../vault/notesbookFile.ts';
import { ATTENTION_KIND_INFO } from '../attention.ts';
import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { type FieldError, type TaskListConfig, validateConfig } from '../config.ts';
import { dailyNote, DEFAULT_ROLES, vaultFile, type VaultRoles } from '../vault/roles.ts';
import { roleWarnings } from './roleWarnings.ts';
import { APP_TYPE_LABELS } from '../apps.ts';
import { COMBINE, DEFAULT_HABITS, DONE_WHEN, HABIT_TYPES, type HabitDef, PHONE_TYPES } from '../habits.ts';
import { VAULT_SYNC } from '../vaultSync.ts';

export const PARTS = ['calendars', 'tasks', 'structure', 'habits', 'apps', 'notifications', 'general'] as const;
export type Part = (typeof PARTS)[number];

/** The General screen's settings (plus oauth.clientId and the write-only client secret). */
export const GENERAL_FIELDS = [
  'vaultPath',
  'refreshMinutes',
  'tray',
  'language',
  'apkFolder',
  'vaultSync',
  'syncCommand',
] as const;

/** The Notifications screen's settings: the notifications block and the phone's thresholds. */
export const NOTIFICATION_FIELDS = ['notifications', 'phoneStaleHours', 'phoneFilesStaleHours'] as const;

export interface StoredSettings {
  /** The settings as written in the file, without the client secret. */
  settings: any;
  /** Identifies each part's version in the file: a save based on another version is refused. */
  versions: Record<Part, string>;
  clientSecretSet: boolean;
  /** Whether a TMDB key is stored (the key itself never leaves the file). */
  tmdbKeySet: boolean;
  /** Whether IGDB's client ID and secret are stored (never sent to the page either). */
  igdbKeySet: boolean;
  /** The vault roles in effect (the defaults for a file without a vault block), for Folders and notes. */
  roles: VaultRoles;
  /** Folders and templates the roles name that aren't in the vault (they don't block saving). */
  roleWarnings: FieldError[];
  /** The habits in effect (a new user's, for a file without a habits list). */
  habits: HabitDef[];
  /** What the Habits screen offers: the phone's data types (with their summaries and units) and the choices. */
  habitCatalog: typeof HABIT_CATALOG & { /** The titles of the lists' tasks, for a habit to follow: those that repeat first. */ tasks: { title: string; repeats: boolean }[] };
  /** What the Apps screen offers: the types, with their headings in the vault. */
  appTypes: typeof APP_TYPE_LABELS;
  /** What the Notifications screen offers: each kind, with its level. */
  attentionKinds: typeof ATTENTION_KIND_INFO;
  /** What the General screen offers for Vault sync: each method, with its plugin and its command. */
  vaultSyncMethods: typeof VAULT_SYNC;
}

export const HABIT_CATALOG = {
  // The types a habit can use: those with a summary (not the period's, which is the cycle's).
  phoneTypes: Object.fromEntries(Object.entries(PHONE_TYPES).filter(([, t]) => t.summaries.length)),
  habitTypes: HABIT_TYPES, combine: COMBINE, doneWhen: DONE_WHEN };

/** The habits in effect: the stored list (as stored, even with mistakes, so the screen can show them to correct). */
export function habitsOf(raw: any): HabitDef[] {
  if (raw.habits === undefined) return structuredClone(DEFAULT_HABITS);
  return validateConfig(raw).config?.habits ?? (Array.isArray(raw.habits) ? raw.habits : []);
}

export const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v ?? null)).digest('hex').slice(0, 16);

/** The part of the settings a screen edits. */
export function partOf(raw: any, part: Part): unknown {
  const accounts: any[] = Array.isArray(raw.accounts) ? raw.accounts : [];
  if (part === 'calendars') return accounts.map((a) => [a?.key, a?.calendars ?? []]);
  if (part === 'tasks') return { taskSync: accounts.map((a) => [a?.key, a?.taskSync, a?.syncNewLists]), taskLists: raw.taskLists ?? [] };
  if (part === 'structure') return raw.vault;
  if (part === 'habits') return raw.habits;
  if (part === 'apps') return { apps: raw.apps, tmdb: hash(raw.tmdbKey), igdb: hash(raw.igdbKey) };
  if (part === 'notifications') return NOTIFICATION_FIELDS.map((k) => raw[k]);
  return { ...Object.fromEntries(GENERAL_FIELDS.map((k) => [k, raw[k]])), clientId: raw.oauth?.clientId, secret: hash(raw.oauth?.clientSecret) };
}
const versionsOf = (raw: any) => Object.fromEntries(PARTS.map((p) => [p, hash(partOf(raw, p))])) as Record<Part, string>;

/** The tasks of the synced lists, and those that repeat in the last week's notes, each title once. */
export async function tasksToFollow(raw: any, vault: VaultRoles): Promise<{ title: string; repeats: boolean }[]> {
  if (typeof raw.vaultPath !== 'string' || !Array.isArray(raw.taskLists)) return [];
  const all = await listedTasks({ vaultPath: raw.vaultPath, vault, taskLists: raw.taskLists.filter((l: any) => typeof l?.note === 'string') }).catch(() => new Map<string, PageTask>());
  const byTitle = new Map<string, boolean>();
  for (const t of all.values()) if (!t.checked || t.repeats) byTitle.set(t.title, byTitle.get(t.title) || Boolean(t.repeats));
  await Promise.all([0, 1, 2, 3, 4, 5, 6].map(async (n) => {
    const note = await fs.readFile(vaultFile(raw.vaultPath, dailyNote(vault, addDays(localDate(new Date()), -n))), 'utf8').catch(() => '');
    for (const title of repeatingIn(note)) byTitle.set(title, true);
  }));
  return [...byTitle].map(([title, repeats]) => ({ title, repeats })).sort((a, b) => Number(b.repeats) - Number(a.repeats) || a.title.localeCompare(b.title));
}

export async function readSettings(file: string): Promise<StoredSettings> {
  const raw = JSON.parse(await fs.readFile(file, 'utf8'));
  const settings = structuredClone(raw);
  if (settings.oauth) delete settings.oauth.clientSecret;
  delete settings.tmdbKey;
  delete settings.igdbKey;
  const roles = rolesOf(raw);
  return {
    settings, versions: versionsOf(raw), clientSecretSet: !!raw.oauth?.clientSecret, tmdbKeySet: !!raw.tmdbKey, igdbKeySet: !!raw.igdbKey, roles, roleWarnings: roleWarnings(raw.vaultPath, roles, undefined, Boolean(raw.accounts?.length)),
    habits: habitsOf(raw), habitCatalog: { ...HABIT_CATALOG, tasks: await tasksToFollow(raw, roles) }, appTypes: APP_TYPE_LABELS, attentionKinds: ATTENTION_KIND_INFO, vaultSyncMethods: VAULT_SYNC,
  };
}

/**
 * The roles in effect: from the vault block (what it leaves out: the defaults), or the defaults.
 * Read even from a block with mistakes, so the screen can show them to correct.
 */
export function rolesOf(raw: any): VaultRoles {
  const valid = validateConfig(raw).config?.vault;
  if (valid) return valid;
  const v = typeof raw.vault === 'object' && raw.vault !== null && !Array.isArray(raw.vault) ? raw.vault : {};
  const obj = (x: unknown) => (typeof x === 'object' && x !== null && !Array.isArray(x) ? x : {});
  return {
    ...structuredClone(DEFAULT_ROLES),
    ...v,
    // Left out: the review is off (as validateConfig reads it).
    reviewsFolder: typeof v.reviewsFolder === 'string' ? v.reviewsFolder : '',
    reviewTemplate: typeof v.reviewTemplate === 'string' ? v.reviewTemplate : '',
    monthReviewTemplate: typeof v.monthReviewTemplate === 'string' ? v.monthReviewTemplate : '',
    yearReviewTemplate: typeof v.yearReviewTemplate === 'string' ? v.yearReviewTemplate : '',
    ...Object.fromEntries((['mediaFolder', 'mediaHub', 'mediaTemplate', 'peopleFolder', 'medicationNote'] as const).map((k) => [k, typeof v[k] === 'string' ? v[k] : ''])),
    trainingLog: { ...DEFAULT_ROLES.trainingLog, ...obj(v.trainingLog) },
    monthlyNotes: Array.isArray(v.monthlyNotes) ? v.monthlyNotes : structuredClone(DEFAULT_ROLES.monthlyNotes),
    phone: { ...DEFAULT_ROLES.phone, ...obj(v.phone) },
    cycle: { ...DEFAULT_ROLES.cycle, ...obj(v.cycle) },
    propertyNames: { ...propertiesFor(raw.language ?? 'en'), ...obj(v.propertyNames) },
  };
}

export type SaveResult =
  | { ok: true; versions: Record<Part, string>; roles: VaultRoles; roleWarnings: FieldError[] }
  | { ok: false; conflict: true }
  | { ok: false; conflict?: false; errors: FieldError[] };

/**
 * Checks that go beyond the file's own rules: the vault folder must exist and, when it is another than `before`, look like a
 * vault, so a wrong folder isn't chosen by mistake. The one already in use may never have been opened in Obsidian.
 */
export function checkVaultPath(vaultPath: unknown, before?: unknown): FieldError[] {
  if (typeof vaultPath !== 'string' || !vaultPath.trim()) return []; // reported by validateConfig
  if (!existsSync(vaultPath)) return [{ field: 'vaultPath', message: "This folder doesn't exist." }];
  if (vaultPath !== before && !existsSync(path.join(vaultPath, '.obsidian')) && !existsSync(path.join(vaultPath, NOTESBOOK_FILE))) {
    return [{ field: 'vaultPath', message: "This folder isn't an Obsidian vault: it has no .obsidian folder." }];
  }
  return [];
}

/**
 * Changes the settings file with `edit` (which changes the parsed settings in place, or returns errors):
 * validated (every error, with its field), the previous file kept as config.json.bak, the new one
 * replacing it in one step.
 */
export async function editSettings(
  file: string,
  edit: (raw: any) => FieldError[] | 'conflict' | void,
): Promise<SaveResult> {
  const text = await fs.readFile(file, 'utf8');
  const next = JSON.parse(text);
  const before = next.vaultPath;
  const r = edit(next);
  if (r === 'conflict') return { ok: false, conflict: true };
  const errors = [...(r ?? []), ...validateConfig(next).errors, ...checkVaultPath(next.vaultPath, before)];
  if (errors.length) {
    // Never echo a secret back, even inside an error message.
    const secrets = [next.oauth?.clientSecret, next.tmdbKey, ...(typeof next.igdbKey === 'string' ? next.igdbKey.split(':') : [])].filter((s) => typeof s === 'string' && s);
    const hide = (m: string) => secrets.reduce((out, s) => out.split(s).join('…'), m);
    return { ok: false, errors: errors.map((e) => ({ ...e, message: hide(e.message) })) };
  }
  const out = JSON.stringify(next, null, 2) + '\n';
  await fs.writeFile(file + '.bak', text);
  await fs.writeFile(file + '.tmp', out);
  await fs.rename(file + '.tmp', file);
  const roles = rolesOf(next);
  return { ok: true, versions: versionsOf(next), roles, roleWarnings: roleWarnings(next.vaultPath, roles, undefined, Boolean(next.accounts?.length)) };
}

/**
 * Adds task lists to the settings (the service, for new lists of accounts with "sync new lists" on). A list already
 * there (same ID) is not added twice. False: the file would not be valid with them, and nothing was written.
 */
export async function addTaskLists(file: string, lists: TaskListConfig[]): Promise<boolean> {
  const r = await editSettings(file, (raw) => {
    const have = new Set((Array.isArray(raw.taskLists) ? raw.taskLists : []).map((l: any) => l?.listId));
    raw.taskLists = [...(Array.isArray(raw.taskLists) ? raw.taskLists : []), ...lists.filter((l) => !have.has(l.listId)).map(({ recurring, ...l }) => ({ ...l, ...(recurring ? { recurring } : {}) }))];
  });
  return r.ok;
}

/**
 * Saves one screen's part of the settings. `value`:
 *   calendars: { [account key]: calendars[] }
 *   tasks:     { taskSync: { [account key]: boolean }, syncNewLists: { [account key]: boolean }, taskLists: [...] }
 *   structure: the whole vault block (it replaces the settings from before it)
 *   habits:    the whole habits list (it replaces the step goals from before it)
 *   apps:      the whole apps list (empty: none); and the TMDB key, kept unless a new one is given or it's cleared
 *   notifications: the NOTIFICATION_FIELDS (missing or empty: the default)
 *   general:   the GENERAL_FIELDS and clientId (missing or empty: the default)
 * The stored client secret is kept unless a new one is given.
 */
export async function saveSettings(
  file: string,
  input: { part: Part; value: any; version: string; newClientSecret?: string; newTmdbKey?: string; clearTmdbKey?: boolean; newIgdbKey?: string; clearIgdbKey?: boolean },
): Promise<SaveResult> {
  if (!PARTS.includes(input.part)) return { ok: false, errors: [{ field: '', message: `Unknown part "${input.part}".` }] };
  const v = input.value ?? {};
  return editSettings(file, (raw) => {
    if (hash(partOf(raw, input.part)) !== input.version) return 'conflict';
    const accounts: any[] = Array.isArray(raw.accounts) ? raw.accounts : [];
    if (input.part === 'calendars') {
      for (const a of accounts) if (Array.isArray(v[a.key])) a.calendars = v[a.key];
    } else if (input.part === 'tasks') {
      for (const a of accounts) if (typeof v.taskSync?.[a.key] === 'boolean') a.taskSync = v.taskSync[a.key];
      for (const a of accounts) {
        if (v.syncNewLists?.[a.key] === true) a.syncNewLists = true;
        else if (v.syncNewLists?.[a.key] === false) delete a.syncNewLists;
      }
      raw.taskLists = Array.isArray(v.taskLists) ? v.taskLists : [];
    } else if (input.part === 'structure') {
      raw.vault = v;
    } else if (input.part === 'habits') {
      raw.habits = input.value;
    } else if (input.part === 'apps') {
      if (Array.isArray(input.value) && input.value.length) raw.apps = input.value;
      else delete raw.apps;
      if (input.clearTmdbKey) delete raw.tmdbKey;
      if (typeof input.newTmdbKey === 'string' && input.newTmdbKey.trim()) raw.tmdbKey = input.newTmdbKey.trim();
      if (input.clearIgdbKey) delete raw.igdbKey;
      if (typeof input.newIgdbKey === 'string' && input.newIgdbKey.trim()) raw.igdbKey = input.newIgdbKey.trim();
    } else if (input.part === 'notifications') {
      for (const k of NOTIFICATION_FIELDS) {
        if (v[k] === undefined || v[k] === '') delete raw[k];
        else raw[k] = v[k];
      }
    } else {
      for (const k of GENERAL_FIELDS) {
        if (v[k] === undefined || v[k] === '') delete raw[k];
        else raw[k] = v[k];
      }
      raw.oauth = { ...(raw.oauth ?? {}), clientId: v.clientId };
      if (input.newClientSecret?.trim()) raw.oauth.clientSecret = input.newClientSecret.trim();
    }
  });
}
