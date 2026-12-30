// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { texts } from './i18n.ts';
import { parsePropertyNames, propertiesFor } from './vault/propertyNames.ts';
import { DEFAULT_HABITS, type HabitDef, validateHabits } from './habits.ts';
import { type AppLink, validateApps } from './apps.ts';
import { ATTENTION_KINDS, type AttentionKind, DEFAULT_NOTIFICATIONS, type NotificationSettings } from './attention.ts';
import { BACKUP_KEEP } from './backup.ts';
import { minutesOf } from './morning.ts';
import os from 'node:os';
import path from 'node:path';
import { localDataDir } from './paths.ts';
import { DEFAULT_ROLES, MONTH_TOKEN, type MonthlyNoteRole, REVIEW_DAYS, REVIEW_PARTS, TYPE_TOKEN, type VaultRoles } from './vault/roles.ts';
import { COMMAND_ID, VAULT_SYNC, VAULT_SYNC_METHODS, type VaultSyncMethod } from './vaultSync.ts';

/** What a calendar's events do in the vault (feature 2). */
export type NotesRule =
  | { kind: 'ignore' }
  /** Notes go in `folder` (a path in the vault); recurring events get one note per series or per occurrence. */
  | { kind: 'folder'; folder: string; perSeries: boolean; /** The "inbox" rule: the folder is the inbox role. */ inbox?: boolean };

/**
 * A calendar's title rule: events whose title contains (or starts with) `text` get their note in `folder`, from
 * `template` (empty: the event template). Case and accents don't matter. The first rule that matches wins; an event
 * no rule matches follows the calendar's `notes`. Used when a note is created: existing notes never move.
 */
export interface TitleRule {
  match: 'contains' | 'startsWith';
  text: string;
  folder: string;
  template: string;
  perSeries: boolean;
}

export interface CalendarConfig {
  id: string;
  /** The name shown in the agenda and in event notes. */
  name: string;
  /** Show its events in the daily agenda (default true). */
  agenda: boolean;
  notes: NotesRule;
  /** Title rules (none: every event follows `notes`). Always set by validateConfig. */
  titleRules?: TitleRule[];
  /**
   * The appointments' calendar (one at most): what the events' titles start with, like "Appointment:". A new appointment
   * of the health section becomes an event here, and an event here with the prefix gets its note there (appointments.ts).
   */
  appointments?: string;
  /** The period's calendar (one at most): the title of its events, like "Period". They and the daily notes' property follow each other (periodCalendar.ts). */
  period?: string;
  /** The workouts' calendar (one at most): what their events' titles start with, like "Workout:" (workoutCalendar.ts). */
  workouts?: string;
  /** What the phone records goes there from these minutes on (left out: 30). */
  workoutsFrom?: number;
}

export interface AccountConfig {
  /** Short name used in commands and messages, e.g. "personal". */
  key: string;
  /** Optional: preselects the Google account when signing in. */
  email?: string;
  /**
   * The account's "Tasks" switch. Off: its task lists aren't in the daily agenda and can't be synced (for
   * example, a work account). Accounts added on the settings page start off; missing in the file: on.
   */
  taskSync: boolean;
  /**
   * New Google Tasks lists of the account are synced as they appear: the service adds each to `taskLists`, with a tag
   * and a mirror note from its title. Lists that were already there when it was turned on are left as chosen.
   * Always set by validateConfig.
   */
  syncNewLists?: boolean;
  /** The account's calendars used by the service. Calendars not listed are never read. */
  calendars: CalendarConfig[];
}

/**
 * A note of the month for the Home's today section: its path in the vault, where YYYY-MM is the month and a * in the
 * name stands for any text ("Club/Newsletter/YYYY-MM - *.md"), and the link's text (left out: the note's name).
 */
export interface HomeLink {
  note: string;
  label?: string;
}

export interface Config {
  vaultPath: string;
  /** Where state and the log are kept. Default: %LOCALAPPDATA%\notesbook-os. */
  stateDir: string;
  oauth: { clientId: string; clientSecret: string };
  accounts: AccountConfig[];
  /** Minutes between refreshes. */
  refreshMinutes: number;
  /** How many past days' notes are read for ticks to send to Google. */
  tickLookbackDays: number;
  /** How many past days get the derived habits (treino, passos, nivel_atividade) updated. */
  treinoLookbackDays: number;
  /** Where everything is in the vault (the settings' `vault` block). */
  vault: VaultRoles;
  /** The habits (the settings' `habits` list). Without one: a new user's habits. */
  habits: HabitDef[];
  /** The user's accounts on media apps, written into the media hub (the Apps screen). */
  apps: AppLink[];
  /** More notes of the month linked in the Home's today section (home.ts, monthLinks). */
  homeLinks?: HomeLink[];
  /** The titles of the tasks the health page follows, without a habit. */
  healthTasks?: string[];
  /** The areas in the Home's areas section: each area's note, whose folder is the area (home.ts, areaActivity). */
  homeAreas?: HomeLink[];
  /** The TMDB key (a v3 API key or a v4 read access token) that films' and series' details come with; '' for none. */
  tmdbKey: string;
  /** IGDB, for games' cards: a Twitch app's "client-id:client-secret" (mediaDetails.ts). Write-only, like tmdbKey. */
  igdbKey: string;
  /** Calendar events starting within this many days get notes. */
  eventWindowDays: number;
  /** Series notes list the dates of this many days ahead ("Próximas datas"). */
  seriesListDays: number;
  /** Show the tray icon while the service runs. Turning it off doesn't affect the service. */
  tray: boolean;
  /** Feature 3: the Google Tasks lists synced with the vault. Empty: no task sync. */
  taskLists: TaskListConfig[];
  /** What needs attention, and how the tray shows it (the Notifications screen). */
  notifications: NotificationSettings;
  /** The settings page warns when the phone app's last sync is older than this. */
  phoneStaleHours: number;
  /** The settings page warns when none of the phone app's files in the vault has changed for longer than this (with background sync on). */
  phoneFilesStaleHours: number;
  /** Where the settings page copies the phone app's APK (outside the vault). */
  apkFolder: string;
  /** Where a copy of the vault is made each day (backup.ts), outside it; left out: none is made. */
  backupFolder?: string;
  /** How many of those copies are kept. Always set by validateConfig. */
  backupKeep?: number;
  /** How the vault travels between this PC and the phone (see vaultSync.ts). Left out: Syncthing. */
  vaultSync: VaultSyncMethod;
  /** The command the phone app runs to send its files to the PC ("plugin:command"); empty: the method's own. */
  syncCommand: string;
  /** The settings page's colours: "system" follows Windows. */
  theme: Theme;
  /** The notebook (notebook.ts): the vault read and written in NotesBook's own window. Left out: off, while it's being tried out. */
  notebook: boolean;
  /** Where the notes are read and written: "obsidian" leaves NotesBook as the service behind it, with only its Settings. */
  notesIn: NotesIn;
  /** What NotesBook's pages open in: a window of its own, or the browser. */
  openIn: OpenIn;
  /** The language of the text the service writes (see LANGUAGES). */
  language: Language;
}

/**
 * The language of what the service writes in the vault and in its warnings: "en" or "pt". Left out of a settings file it's
 * "pt", the language every vault had before it could be chosen (new settings files say "en").
 */
export const LANGUAGES = ['en', 'pt'] as const;
export type Language = (typeof LANGUAGES)[number];

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const NOTES_IN = ['notesbook', 'obsidian'] as const;
export type NotesIn = (typeof NOTES_IN)[number];
export const OPEN_IN = ['window', 'browser'] as const;
export type OpenIn = (typeof OPEN_IN)[number];

export interface TaskListConfig {
  /** The #gtask/<key> tag. */
  key: string;
  account: string;
  /** Matched by ID, not title. */
  listId: string;
  /** The mirror note's name in the tasks folder (without .md). */
  note: string;
  /** Treat every task in the list as recurring: only ticks are synced from the vault. */
  recurring: boolean;
}

/** A problem with one setting: `field` is its path, e.g. "accounts[0].calendars[2].name". */
export interface FieldError {
  field: string;
  message: string;
}

/** The default folder for the phone app's APK copies: NotesBook-os next to the vault (outside it, in the same synced folder). */
export function defaultApkFolder(vaultPath: string): string {
  return vaultPath ? path.join(path.dirname(path.resolve(vaultPath)), 'NotesBook-os') : '';
}

/** Methods earlier versions offered (a cloud service's sync), now read as "other". */
const FORMER_SYNC_METHODS = ['onedrive', 'google-drive'];

const isInside = (child: string, parent: string) => {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

/**
 * Checks settings (the parsed config.json) and collects every problem with the field it belongs to.
 * Returns the settings with defaults filled in when there are no errors.
 */
export function validateConfig(raw: any): { config: Config | null; errors: FieldError[] } {
  const errors: FieldError[] = [];
  const err = (field: string, message: string) => errors.push({ field, message });
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { config: null, errors: [{ field: '', message: 'The settings must be a JSON object.' }] };
  }
  const str = (v: unknown, field: string): string => {
    if (typeof v === 'string' && v.trim()) return v;
    err(field, `"${field}" is required.`);
    return '';
  };
  const num = (v: unknown, field: string, def: number, min = 0): number => {
    if (v === undefined) return def;
    if (Number.isInteger(v) && (v as number) >= min) return v as number;
    err(field, `"${field}" must be a whole number${min > 0 ? ` of at least ${min}` : ''}.`);
    return def;
  };
  const bool = (v: unknown, field: string, def: boolean): boolean => {
    if (v === undefined) return def;
    if (typeof v === 'boolean') return v;
    err(field, `"${field}" must be true or false.`);
    return def;
  };
  /** A path inside the vault: relative, without "..". */
  const inVault = (v: unknown, field: string, example: string, note: boolean): string => {
    const p = str(v, field).normalize('NFC').replace(/[\\/]+$/, '');
    // (Never a hidden folder such as .obsidian: the service never writes there.)
    if (p && (/^([a-z]:|[\\/])/i.test(p) || p.split(/[\\/]/).some((x) => x === '..' || x.startsWith('.')) || (note && !p.toLowerCase().endsWith('.md')))) {
      err(field, `"${field}" must be ${note ? 'a .md note' : 'a folder'} inside the vault, like "${example}" (got "${p}").`);
    }
    return p;
  };
  const language: Language = raw.language === undefined ? 'en' : LANGUAGES.includes(raw.language) ? raw.language : (err('language', '"language" must be "en" (English) or "pt" (Portuguese).'), 'en');
  const roles = parseRoles(raw, inVault, err, language);
  const inboxRule: NotesRule = { kind: 'folder', folder: roles.inboxFolder, perSeries: true, inbox: true };
  const notesRule = (v: any, field: string): NotesRule => {
    if (v === undefined || v === 'inbox') return inboxRule;
    if (v === 'ignore') return { kind: 'ignore' };
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      const folder = inVault(v.folder, `${field}.folder`, roles.inboxFolder, false);
      if (v.recurring !== 'series' && v.recurring !== 'occurrence') err(`${field}.recurring`, `"${field}.recurring" must be "series" or "occurrence".`);
      return { kind: 'folder', folder, perSeries: v.recurring === 'series' };
    }
    err(field, `"${field}" must be "inbox", "ignore" or { "folder": ..., "recurring": "series" | "occurrence" }.`);
    return inboxRule;
  };
  const titleRules = (v: any, field: string): TitleRule[] => {
    if (v === undefined) return [];
    if (!Array.isArray(v)) {
      err(field, `"${field}" must be a list.`);
      return [];
    }
    return v.map((r: any, k: number) => {
      const f = `${field}[${k}]`;
      if (typeof r !== 'object' || r === null) {
        err(f, `"${f}" must be { "match", "text", "folder", "template", "recurring" }.`);
        return { match: 'contains' as const, text: '', folder: '', template: '', perSeries: true };
      }
      const match = r.match === undefined ? 'contains' : r.match;
      if (match !== 'contains' && match !== 'startsWith') err(`${f}.match`, 'Choose "contains" or "starts with".');
      const text = typeof r.text === 'string' ? r.text.trim() : '';
      if (!text) err(`${f}.text`, 'Type the words the titles have, like "RPG".');
      const folder = inVault(r.folder, `${f}.folder`, roles.inboxFolder, false);
      const template = r.template === undefined || r.template === '' ? '' : inVault(r.template, `${f}.template`, roles.eventTemplate, true);
      if (r.recurring !== undefined && r.recurring !== 'series' && r.recurring !== 'occurrence') err(`${f}.recurring`, `"${f}.recurring" must be "series" or "occurrence".`);
      return { match: match === 'startsWith' ? 'startsWith' : 'contains', text, folder, template, perSeries: r.recurring !== 'occurrence' };
    });
  };

  // None yet: Google can be connected later (setup.ts). Its client is only needed with an account.
  if (!Array.isArray(raw.accounts)) err('accounts', '"accounts" must be a list.');
  const minutes = (n: unknown, field: string): number => {
    if (Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 600) return n as number;
    err(field, 'The minutes must be a whole number, from 0 to 600.');
    return 0;
  };
  const accounts: AccountConfig[] = (Array.isArray(raw.accounts) ? raw.accounts : []).map((a: any, i: number) => {
    const key = str(a?.key, `accounts[${i}].key`);
    if (key && !/^[a-z0-9_-]+$/i.test(key)) err(`accounts[${i}].key`, `Account key "${key}" may only use letters, digits, - and _.`);
    const calendars = Array.isArray(a?.calendars) ? a.calendars : [];
    return {
      key,
      email: typeof a?.email === 'string' ? a.email : undefined,
      taskSync: bool(a?.taskSync, `accounts[${i}].taskSync`, true),
      syncNewLists: bool(a?.syncNewLists, `accounts[${i}].syncNewLists`, false),
      calendars: calendars.map((c: any, j: number) => ({
        id: str(c?.id, `accounts[${i}].calendars[${j}].id`),
        name: str(c?.name, `accounts[${i}].calendars[${j}].name`),
        agenda: bool(c?.agenda, `accounts[${i}].calendars[${j}].agenda`, true),
        notes: notesRule(c?.notes, `accounts[${i}].calendars[${j}].notes`),
        titleRules: titleRules(c?.titleRules, `accounts[${i}].calendars[${j}].titleRules`),
        ...(c?.appointments === undefined ? {} : { appointments: str(c.appointments, `accounts[${i}].calendars[${j}].appointments`).replace(/\s+/g, ' ') }),
        ...(c?.period === undefined ? {} : { period: str(c.period, `accounts[${i}].calendars[${j}].period`).replace(/\s+/g, ' ') }),
        ...(c?.workouts === undefined ? {} : { workouts: str(c.workouts, `accounts[${i}].calendars[${j}].workouts`).replace(/\s+/g, ' ') }),
        ...(c?.workoutsFrom === undefined ? {} : { workoutsFrom: minutes(c.workoutsFrom, `accounts[${i}].calendars[${j}].workoutsFrom`) }),
      })),
    };
  });
  accounts.forEach((a, i) => {
    if (a.key && accounts.findIndex((b) => b.key === a.key) !== i) err(`accounts[${i}].key`, `Account keys must be different ("${a.key}").`);
  });

  for (const [key, message] of [['appointments', 'Only one calendar can have the appointments.'], ['period', 'Only one calendar can have the period.'], ['workouts', 'Only one calendar can have the workouts.']] as const) {
    accounts.flatMap((a, i) => a.calendars.map((cal, j) => ({ cal, field: `accounts[${i}].calendars[${j}].${key}` }))).filter(({ cal }) => cal[key] !== undefined)
      .slice(1).forEach(({ field }) => err(field, message));
  }

  if (raw.taskLists !== undefined && !Array.isArray(raw.taskLists)) err('taskLists', '"taskLists" must be a list.');
  const taskLists: TaskListConfig[] = (Array.isArray(raw.taskLists) ? raw.taskLists : []).map((l: any, i: number) => {
    const f = `taskLists[${i}]`;
    const key = str(l?.key, `${f}.key`);
    if (key && (!/^[A-Za-z0-9_-]+$/.test(key) || /^[0-9]+$/.test(key))) {
      err(`${f}.key`, `The tag "${key}" may only use letters, digits, - and _, and can't be only digits (it's the #gtask/ tag).`);
    }
    const account = str(l?.account, `${f}.account`);
    const acc = accounts.find((a) => a.key === account);
    if (account && !acc) err(`${f}.account`, `"${f}.account" is not one of the accounts: "${account}".`);
    else if (acc && !acc.taskSync) err(`${f}.account`, `Tasks are off for the account "${account}": turn them on to sync its lists.`);
    const note = str(l?.note, `${f}.note`).normalize('NFC');
    if (note && /[\\/:*?"<>|#^[\]]/.test(note)) err(`${f}.note`, `The mirror note name can't contain \\ / : * ? " < > | # ^ [ ] (got "${note}").`);
    return { key, account, listId: str(l?.listId, `${f}.listId`), note, recurring: bool(l?.recurring, `${f}.recurring`, false) };
  });
  for (const field of ['key', 'listId', 'note'] as const) {
    taskLists.forEach((l, i) => {
      const v = l[field].toLowerCase();
      // Marked on every list that has it, so the page shows it on each row involved.
      if (v && taskLists.filter((m) => m[field].toLowerCase() === v).length > 1) {
        const what = field === 'key' ? 'tag' : field === 'note' ? 'mirror note' : 'list';
        err(`taskLists[${i}].${field}`, `Each task list must have a different ${what} ("${l[field]}").`);
      }
    });
  }

  const vaultPath = str(raw.vaultPath, 'vaultPath');
  const apkFolder = raw.apkFolder === undefined ? defaultApkFolder(vaultPath) : str(raw.apkFolder, 'apkFolder');
  if (raw.apkFolder !== undefined && apkFolder) {
    if (!path.isAbsolute(apkFolder)) err('apkFolder', 'The APK folder must be a full path, like C:\\Users\\you\\Documents\\NotesBook-os.');
    else if (vaultPath && isInside(apkFolder, vaultPath)) err('apkFolder', 'The APK folder must be outside the vault.');
  }

  const backupFolder = typeof raw.backupFolder === 'string' ? raw.backupFolder.trim() : '';
  if (raw.backupFolder !== undefined && typeof raw.backupFolder !== 'string') err('backupFolder', '"backupFolder" must be text.');
  if (backupFolder) {
    if (!path.isAbsolute(backupFolder)) err('backupFolder', 'The backup folder must be a full path, like D:\\Backups.');
    else if (vaultPath && isInside(backupFolder, vaultPath)) err('backupFolder', 'The backup folder must be outside the vault.');
  }

  const vaultSync: VaultSyncMethod =
    raw.vaultSync === undefined ? 'syncthing'
    : FORMER_SYNC_METHODS.includes(raw.vaultSync) ? 'other'
    : VAULT_SYNC_METHODS.includes(raw.vaultSync) ? raw.vaultSync
    : (err('vaultSync', `"vaultSync" must be one of ${VAULT_SYNC_METHODS.map((m) => `"${m}"`).join(', ')}.`), 'syncthing');
  const syncCommand = typeof raw.syncCommand === 'string' ? raw.syncCommand.trim() : '';
  if (raw.syncCommand !== undefined && typeof raw.syncCommand !== 'string') err('syncCommand', '"syncCommand" must be text.');
  if (syncCommand && !COMMAND_ID.test(syncCommand)) err('syncCommand', `The sync command must be an Obsidian command id, like ${VAULT_SYNC.git.command} (got "${syncCommand}").`);

  const client = (key: 'clientId' | 'clientSecret'): string => {
    const v = raw.oauth?.[key];
    return accounts.length || (v !== undefined && v !== '') ? str(v, `oauth.${key}`) : '';
  };
  const config: Config = {
    vaultPath,
    stateDir: typeof raw.stateDir === 'string' && raw.stateDir ? raw.stateDir : localDataDir(),
    oauth: {
      clientId: client('clientId'),
      clientSecret: client('clientSecret'),
    },
    accounts,
    refreshMinutes: num(raw.refreshMinutes, 'refreshMinutes', 5, 1),
    tickLookbackDays: num(raw.tickLookbackDays, 'tickLookbackDays', 14),
    treinoLookbackDays: num(raw.treinoLookbackDays, 'treinoLookbackDays', 7),
    habits: raw.habits === undefined ? structuredClone(DEFAULT_HABITS) : validateHabits(raw.habits, err),
    apps: validateApps(raw.apps, err),
    homeLinks: validateHomeLinks(raw.homeLinks, err),
    ...healthTasks(raw.healthTasks, err),
    homeAreas: validateHomeLinks(raw.homeAreas, err, 'homeAreas', 'Book Club/Book Club.md'),
    tmdbKey: raw.tmdbKey === undefined ? '' : typeof raw.tmdbKey === 'string' ? raw.tmdbKey.trim() : (err('tmdbKey', 'The TMDB key must be text.'), ''),
    igdbKey: raw.igdbKey === undefined ? ''
      : typeof raw.igdbKey === 'string' && /^[^\s:]+:[^\s:]+$/.test(raw.igdbKey.trim()) ? raw.igdbKey.trim()
      : (err('igdbKey', "IGDB's key is the Twitch app's Client ID and Client Secret."), ''),
    vault: roles,
    eventWindowDays: num(raw.eventWindowDays, 'eventWindowDays', 14, 1),
    seriesListDays: num(raw.seriesListDays, 'seriesListDays', 56, 1),
    tray: bool(raw.tray, 'tray', true),
    taskLists,
    notifications: validateNotifications(raw.notifications, err),
    phoneStaleHours: num(raw.phoneStaleHours, 'phoneStaleHours', 12, 1),
    phoneFilesStaleHours: num(raw.phoneFilesStaleHours, 'phoneFilesStaleHours', 6, 1),
    apkFolder,
    ...(backupFolder ? { backupFolder } : {}),
    backupKeep: num(raw.backupKeep, 'backupKeep', BACKUP_KEEP, 1),
    vaultSync,
    syncCommand,
    language,
    notebook: bool(raw.notebook, 'notebook', false),
    notesIn: raw.notesIn === undefined ? 'notesbook' : NOTES_IN.includes(raw.notesIn) ? raw.notesIn : (err('notesIn', '"notesIn" must be "notesbook" or "obsidian".'), 'notesbook'),
    openIn: raw.openIn === undefined ? 'window' : OPEN_IN.includes(raw.openIn) ? raw.openIn : (err('openIn', '"openIn" must be "window" or "browser".'), 'window'),
    theme: raw.theme === undefined ? 'system' : THEMES.includes(raw.theme) ? raw.theme : (err('theme', '"theme" must be "system", "light" or "dark".'), 'system'),
  };
  return { config: errors.length ? null : config, errors };
}

/** The tasks followed on the health page, each once. Left out: none. */
function healthTasks(raw: unknown, err: (field: string, message: string) => void): { healthTasks?: string[] } {
  if (raw === undefined) return {};
  if (!Array.isArray(raw) || !raw.every((t) => typeof t === 'string' && t.trim())) {
    err('healthTasks', '"healthTasks" must be a list of titles of tasks.');
    return {};
  }
  const all = [...new Set(raw.map((t: string) => t.trim()))];
  return all.length ? { healthTasks: all } : {};
}

/** The Home's links to notes of the month, or its areas' notes (HomeLink). Left out: none. */
function validateHomeLinks(
  raw: unknown, err: (field: string, message: string) => void, field = 'homeLinks', example = 'Club/Newsletter/YYYY-MM - *.md',
): HomeLink[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return (err(field, `"${field}" must be a list.`), []);
  const out: HomeLink[] = [];
  raw.forEach((l, i) => {
    const note = typeof l?.note === 'string' ? l.note.trim().replace(/\\/g, '/') : '';
    if (!note || note.startsWith('/') || /(^|\/)\.\.(\/|$)/.test(note) || /^[a-z]:/i.test(note)) {
      err(`${field}[${i}].note`, `Each one needs "note": a path in the vault, like "${example}".`);
      return;
    }
    if (l.label !== undefined && typeof l.label !== 'string') err(`${field}[${i}].label`, '"label" must be text.');
    const label = typeof l.label === 'string' ? l.label.trim() : '';
    out.push({ note: /\.md$/i.test(note) ? note : `${note}.md`, ...(label ? { label } : {}) });
  });
  return out;
}

/** The notifications block: the kinds turned off, and the tray's balloons. Left out: everything on. */
function validateNotifications(raw: unknown, err: (field: string, message: string) => void): NotificationSettings {
  if (raw === undefined) return structuredClone(DEFAULT_NOTIFICATIONS);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    err('notifications', '"notifications" must be an object.');
    return structuredClone(DEFAULT_NOTIFICATIONS);
  }
  const n = raw as Record<string, unknown>;
  const off: AttentionKind[] = [];
  if (n.off !== undefined) {
    if (!Array.isArray(n.off)) err('notifications.off', '"notifications.off" must be a list.');
    else n.off.forEach((k, i) => {
      if ((ATTENTION_KINDS as readonly unknown[]).includes(k)) off.push(k as AttentionKind);
      else err(`notifications.off[${i}]`, `Unknown kind "${k}": one of ${ATTENTION_KINDS.join(', ')}.`);
    });
  }
  if (n.balloons !== undefined && typeof n.balloons !== 'boolean') err('notifications.balloons', '"notifications.balloons" must be true or false.');
  if (n.updateChecks !== undefined && typeof n.updateChecks !== 'boolean') err('notifications.updateChecks', '"notifications.updateChecks" must be true or false.');
  let morning: string | undefined;
  if (n.morning !== undefined && n.morning !== '') {
    if (typeof n.morning === 'string' && minutesOf(n.morning) !== undefined) morning = n.morning;
    else err('notifications.morning', 'The morning summary\'s time is a time of day, like 08:30.');
  }
  let streakFrom: string | undefined;
  if (n.streakFrom !== undefined && n.streakFrom !== '') {
    if (typeof n.streakFrom === 'string' && minutesOf(n.streakFrom) !== undefined) streakFrom = n.streakFrom;
    else err('notifications.streakFrom', 'When a streak at risk is shown: a time of day, like 19:00.');
  }
  let streakDays: number | undefined;
  if (n.streakDays !== undefined) {
    if (typeof n.streakDays === 'number' && Number.isInteger(n.streakDays) && n.streakDays >= 1 && n.streakDays <= 365) streakDays = n.streakDays;
    else err('notifications.streakDays', 'The shortest streak shown at risk: a whole number of days, from 1 to 365.');
  }
  return {
    off, balloons: n.balloons !== false, ...(n.updateChecks === false ? { updateChecks: false } : {}), ...(morning ? { morning } : {}),
    ...(streakFrom ? { streakFrom } : {}), ...(streakDays !== undefined ? { streakDays } : {}),
  };
}

export function loadConfig(file: string): Config {
  let raw: any;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    throw new Error(`Could not read settings file ${file}: ${(e as Error).message}`);
  }
  const { config, errors } = validateConfig(raw);
  if (!config) throw new Error(`Settings file ${file}: ${errors.map((e) => e.message).join(' ')}`);
  return config;
}

/**
 * Reads the settings again before a refresh, so edits take effect without a restart.
 * If they are now invalid, the last valid settings are kept and a warning is returned.
 * The state folder never changes while running (the lock and state live there).
 */
export function reloadConfig(
  file: string,
  last: Config,
  check: (c: Config) => void = () => {},
): { config: Config; warning?: string } {
  try {
    const next = loadConfig(file);
    check(next);
    return { config: { ...next, stateDir: last.stateDir } };
  } catch (e) {
    return { config: last, warning: texts(last.language).invalidSettings((e as Error).message) };
  }
}

type InVault = (v: unknown, field: string, example: string, note: boolean) => string;

/** The settings' `vault` block (a field left out: its neutral default); without one, the defaults. */
/** The weekly review's choices: its day, its hour and the parts left out. Left out: on Sunday from 06:00, with everything. */
function reviewRole(raw: unknown, err: (field: string, message: string) => void): VaultRoles['review'] {
  const out = structuredClone(DEFAULT_ROLES.review);
  if (raw === undefined) return out;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    err('vault.review', '"vault.review" must be an object, like { "day": "sunday", "hour": 6, "leaveOut": [] }.');
    return out;
  }
  const r = raw as Record<string, any>;
  if (REVIEW_DAYS.includes(r.day)) out.day = r.day;
  else if (r.day !== undefined) err('vault.review.day', '"vault.review.day" must be friday, saturday, sunday, monday or never.');
  if (Number.isInteger(r.hour) && r.hour >= 0 && r.hour <= 23) out.hour = r.hour;
  else if (r.hour !== undefined) err('vault.review.hour', '"vault.review.hour" must be a whole hour, from 0 to 23.');
  if (Array.isArray(r.leaveOut) && r.leaveOut.every((p: any) => REVIEW_PARTS.includes(p))) out.leaveOut = REVIEW_PARTS.filter((p) => r.leaveOut.includes(p));
  else if (r.leaveOut !== undefined) err('vault.review.leaveOut', '"vault.review.leaveOut" must be a list of the review\'s parts: week, issues, clear, next, projects, habits, media.');
  return out;
}

/** The cycle block: a property name (a word, no colon) and whether the phone reads the periods. Left out: off. */
function cycleRole(raw: unknown, err: (field: string, message: string) => void): VaultRoles['cycle'] {
  if (raw === undefined) return { property: '', phone: false };
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    err('vault.cycle', '"vault.cycle" must be an object, like { "property": "period", "phone": true }.');
    return { property: '', phone: false };
  }
  const c = raw as Record<string, unknown>;
  let property = '';
  if (c.property !== undefined && c.property !== '') {
    if (typeof c.property !== 'string' || !/^[^:#\n]+$/.test(c.property.trim())) err('vault.cycle.property', '"vault.cycle.property" must be a property name, like "period".');
    else property = c.property.trim();
  }
  if (c.phone !== undefined && typeof c.phone !== 'boolean') err('vault.cycle.phone', '"vault.cycle.phone" must be true or false.');
  if (c.hidden !== undefined && typeof c.hidden !== 'boolean') err('vault.cycle.hidden', '"vault.cycle.hidden" must be true or false.');
  return { property, phone: c.phone === true, ...(c.hidden === true ? { hidden: true as const } : {}) };
}

function parseRoles(raw: any, inVault: InVault, err: (field: string, message: string) => void, language: Language): VaultRoles {
  if (raw.vault === undefined) return { ...structuredClone(DEFAULT_ROLES), propertyNames: propertiesFor(language) };
  const v = raw.vault;
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    err('vault', '"vault" must be an object.');
    return structuredClone(DEFAULT_ROLES);
  }
  const D = DEFAULT_ROLES;
  const folder = (key: 'dailyFolder' | 'templatesFolder' | 'inboxFolder' | 'tasksFolder') =>
    v[key] === undefined ? D[key] : inVault(v[key], `vault.${key}`, D[key], false);
  const note = (key: 'dailyTemplate' | 'eventTemplate' | 'habitsNote' | 'homeNote') => (v[key] === undefined ? D[key] : inVault(v[key], `vault.${key}`, D[key], true));
  // The weekly review: left out (settings from before it) or an empty folder, it's off.
  const reviewsFolder = v.reviewsFolder === undefined || v.reviewsFolder === '' ? '' : inVault(v.reviewsFolder, 'vault.reviewsFolder', D.reviewsFolder, false);
  let reviewTemplate = '';
  if (reviewsFolder) {
    if (v.reviewTemplate === undefined || v.reviewTemplate === '') err('vault.reviewTemplate', `"vault.reviewTemplate" is needed with a reviews folder: the template the review is made from, like "${D.reviewTemplate}".`);
    else reviewTemplate = inVault(v.reviewTemplate, 'vault.reviewTemplate', D.reviewTemplate, true);
  }
  // The monthly and yearly reviews: with a reviews folder, each on when it has a template.
  const periodTemplate = (key: 'monthReviewTemplate' | 'yearReviewTemplate') =>
    !reviewsFolder || v[key] === undefined || v[key] === '' ? '' : inVault(v[key], `vault.${key}`, D[key], true);
  const monthReviewTemplate = periodTemplate('monthReviewTemplate');
  const yearReviewTemplate = periodTemplate('yearReviewTemplate');
  let staleProjectDays = D.staleProjectDays;
  if (v.staleProjectDays !== undefined) {
    if (Number.isInteger(v.staleProjectDays) && v.staleProjectDays >= 1) staleProjectDays = v.staleProjectDays;
    else err('vault.staleProjectDays', '"vault.staleProjectDays" must be a whole number of days, at least 1.');
  }
  // Media, the same way: off when left out; with a folder, the hub and the template are needed.
  const optional = (key: 'mediaFolder' | 'peopleFolder' | 'linearFolder') => (v[key] === undefined || v[key] === '' ? '' : inVault(v[key], `vault.${key}`, D[key] || 'Linear', false));
  const mediaFolder = optional('mediaFolder');
  const mediaNote = (key: 'mediaHub' | 'mediaTemplate') => {
    if (!mediaFolder) return '';
    if (v[key] === undefined || v[key] === '') {
      err(`vault.${key}`, `"vault.${key}" is needed with a media folder, like "${D[key]}".`);
      return '';
    }
    return inVault(v[key], `vault.${key}`, D[key], true);
  };
  const monthly = (m: any, field: string, def: MonthlyNoteRole, optionalTemplate: boolean): MonthlyNoteRole => {
    if (typeof m !== 'object' || m === null || Array.isArray(m)) {
      err(field, `"${field}" must be { "note": ..., "template": ... }.`);
      return structuredClone(def);
    }
    const n = m.note === undefined ? def.note : inVault(m.note, `${field}.note`, def.note, true);
    if (n && !n.includes(MONTH_TOKEN)) err(`${field}.note`, `"${field}.note" must have ${MONTH_TOKEN} where the month goes, like "${def.note}".`);
    const t = m.template === undefined ? def.template : optionalTemplate && m.template === '' ? '' : inVault(m.template, `${field}.template`, def.template, true);
    return { note: n, template: t };
  };

  const dailyFormat = v.dailyFormat === undefined ? D.dailyFormat : typeof v.dailyFormat === 'string' ? v.dailyFormat.trim() : '';
  if (!dailyFormat || /^[\\/]|\.\.|[\\:*?"<>|]/.test(dailyFormat) || !/D/.test(dailyFormat.replace(/\[[^\]]*\]/g, ''))) {
    err('vault.dailyFormat', `"vault.dailyFormat" must be a date format with the day in it, like "${D.dailyFormat}" or "YYYY/MM/YYYY-MM-DD" ("/" makes subfolders).`);
  }

  if (v.monthlyNotes !== undefined && !Array.isArray(v.monthlyNotes)) err('vault.monthlyNotes', '"vault.monthlyNotes" must be a list.');
  const p = v.phone ?? {};
  if (typeof p !== 'object' || p === null || Array.isArray(p)) err('vault.phone', '"vault.phone" must be an object.');
  const fileName = (key: 'logFile' | 'statusFile' | 'dataFile') => {
    const f = p[key] === undefined ? D.phone[key] : typeof p[key] === 'string' ? p[key].trim().normalize('NFC') : '';
    // The phone app checks the same (PhoneLayout.kt), so NotesBook.json is never one it refuses.
    if (!f || /[\\/:*?"<>|\u0000-\u001f]/.test(f) || f.startsWith('.') || !f.toLowerCase().endsWith('.md')) err(`vault.phone.${key}`, `"vault.phone.${key}" must be a .md file name, without folders, like "${D.phone[key]}".`);
    else if (key === 'logFile' && !f.includes(MONTH_TOKEN)) err('vault.phone.logFile', `"vault.phone.logFile" must have ${MONTH_TOKEN} where the month goes, like "${D.phone.logFile}".`);
    else if (key === 'statusFile' && f.includes(MONTH_TOKEN)) err('vault.phone.statusFile', `"vault.phone.statusFile" is one file for all months: leave ${MONTH_TOKEN} out of it.`);
    else if (key === 'dataFile' && (!f.includes(MONTH_TOKEN) || !f.includes(TYPE_TOKEN))) err('vault.phone.dataFile', `"vault.phone.dataFile" must have ${MONTH_TOKEN} where the month goes and ${TYPE_TOKEN} where the data type goes, like "${D.phone.dataFile}".`);
    return f;
  };

  return {
    dailyFolder: folder('dailyFolder'),
    dailyFormat,
    dailyTemplate: note('dailyTemplate'),
    templatesFolder: folder('templatesFolder'),
    inboxFolder: folder('inboxFolder'),
    tasksFolder: folder('tasksFolder'),
    eventTemplate: note('eventTemplate'),
    habitsNote: note('habitsNote'),
    homeNote: note('homeNote'),
    reviewsFolder,
    reviewTemplate,
    monthReviewTemplate,
    yearReviewTemplate,
    review: reviewRole(v.review, err),
    staleProjectDays,
    mediaFolder,
    mediaHub: mediaNote('mediaHub'),
    mediaTemplate: mediaNote('mediaTemplate'),
    peopleFolder: optional('peopleFolder'),
    linearFolder: optional('linearFolder'),
    trainingLog: v.trainingLog === undefined ? structuredClone(D.trainingLog) : monthly(v.trainingLog, 'vault.trainingLog', D.trainingLog, true),
    monthlyNotes:
      v.monthlyNotes === undefined
        ? structuredClone(D.monthlyNotes)
        : (Array.isArray(v.monthlyNotes) ? v.monthlyNotes : []).map((m: any, i: number) => monthly(m, `vault.monthlyNotes[${i}]`, D.monthlyNotes[0], false)),
    // Optional: left out or empty, the health note lists no medication.
    medicationNote: v.medicationNote === undefined || v.medicationNote === '' ? '' : inVault(v.medicationNote, 'vault.medicationNote', 'Health/Medication.md', true),
    cycle: cycleRole(v.cycle, err),
    // Left out: the language's names.
    propertyNames: parsePropertyNames(v.propertyNames, err, language),
    phone: {
      folder: p.folder === undefined ? D.phone.folder : inVault(p.folder, 'vault.phone.folder', D.phone.folder, false),
      logFile: fileName('logFile'),
      statusFile: fileName('statusFile'),
      dataFile: fileName('dataFile'),
    },
  };
}
