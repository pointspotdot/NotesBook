// SPDX-License-Identifier: GPL-3.0-or-later
// Vault roles: every folder, note and template the service uses, by what it's for. The settings' `vault`
// block gives each one a path; nothing else in the code knows a folder or note name.
//
// DEFAULT_ROLES: neutral names, for new installs, a settings file without a `vault` block, and fields left out
// of one.

import path from 'node:path';
import { EN_PROPERTIES, PT_PROPERTIES, type PropertyNames } from './propertyNames.ts';
import { formatMoment } from './templates.ts';

/** A note made each month from a template: `note` has YYYY-MM where the month goes. */
export interface MonthlyNoteRole {
  note: string;
  /** Empty: the note isn't created (for the training log, it's still read). */
  template: string;
}

export interface PhoneRoles {
  /** The folder where the phone app writes its files. */
  folder: string;
  /** The app's monthly file, YYYY-MM for the month. */
  logFile: string;
  /** The app's status file. */
  statusFile: string;
  /** The app's monthly file for each other data type (sleep, hydration…): YYYY-MM for the month, {type} for the type. */
  dataFile: string;
}

/** The weekly review's parts, in the order they are in the note. */
export const REVIEW_PARTS = ['week', 'issues', 'clear', 'next', 'projects', 'habits', 'media'] as const;
export const REVIEW_DAYS = ['friday', 'saturday', 'sunday', 'monday', 'never'] as const;
export interface ReviewChoices {
  day: (typeof REVIEW_DAYS)[number];
  hour: number;
  leaveOut: (typeof REVIEW_PARTS)[number][];
}

export interface VaultRoles {
  /** Daily notes: their folder, their name as a moment.js format ("/" makes subfolders), their template. */
  dailyFolder: string;
  dailyFormat: string;
  dailyTemplate: string;
  /** The folder of Obsidian's Templates plugin (also skipped when looking for tagged tasks). */
  templatesFolder: string;
  /** Where Obsidian puts new notes; calendars with the "inbox" rule put their event notes here. */
  inboxFolder: string;
  /** The task lists' mirror notes. */
  tasksFolder: string;
  /** The template of calendar event notes. */
  eventTemplate: string;
  /** The note whose properties hold the step goals. */
  habitsNote: string;
  /** The vault's start page: "Open Home" in the tray menu and the phone app opens it. */
  homeNote: string;
  /**
   * The weekly review: made on Sunday in this folder, from this template. Empty folder: no review. A `vault` block
   * from before the review existed leaves both out, and has it off (nothing new appears in the vault unasked).
   */
  reviewsFolder: string;
  reviewTemplate: string;
  /**
   * The monthly and yearly reviews, in the reviews folder (periodReview.ts): made from these templates. Empty: no review
   * of that kind. Left out of a `vault` block, off.
   */
  monthReviewTemplate: string;
  yearReviewTemplate: string;
  /** The weekly review: when it's made (from that hour of that day; `never`, none is) and the parts left out of it. */
  review: ReviewChoices;
  /** The review lists the projects in progress whose note hasn't changed for more than this many days. */
  staleProjectDays: number;
  /**
   * Media (films, books, series, games): their notes' folder, the hub note, and the template of a title's note. The
   * daily notes' `media` property lists the titles of the day. Empty folder: none of it. Like the review, left out of
   * a `vault` block it's off.
   */
  mediaFolder: string;
  mediaHub: string;
  mediaTemplate: string;
  /** People's notes (optional): a media note lists the people linked on the days it appears. */
  peopleFolder: string;
  /** The notes of Linear's issues, one each (linearNotes.ts). Empty: none are made. */
  linearFolder: string;
  /** The training log: one note per month, where the habits read the workouts. */
  trainingLog: MonthlyNoteRole;
  /** Other notes made each month. */
  monthlyNotes: MonthlyNoteRole[];
  /**
   * The medication note (optional): its `### YYYY-MM-DD · …` lines are the changes the monthly health note lists
   * (healthMonth.ts). Empty: none.
   */
  medicationNote: string;
  /**
   * The menstrual cycle (cycle.ts): the daily notes' property that marks a day of the period (any value but empty, `false`
   * or `0`), and whether the phone app also reads the periods from Health Connect. Neither: no cycle anywhere.
   * Hidden, nothing reads them (cycleOn), and the settings keep both for when it is shown again.
   */
  cycle: { property: string; phone: boolean; hidden?: true };
  phone: PhoneRoles;
  /** The event notes' property names and status values (see propertyNames.ts). */
  propertyNames: PropertyNames;
}

export const MONTH_TOKEN = 'YYYY-MM';
export const TYPE_TOKEN = '{type}';

export const DEFAULT_ROLES: VaultRoles = {
  dailyFolder: 'Daily',
  dailyFormat: 'YYYY-MM-DD',
  dailyTemplate: 'Templates/Daily.md',
  templatesFolder: 'Templates',
  inboxFolder: 'Inbox',
  tasksFolder: 'Tasks',
  eventTemplate: 'Templates/Calendar event.md',
  habitsNote: 'Habits.md',
  homeNote: 'Home.md',
  reviewsFolder: 'Reviews',
  reviewTemplate: 'Templates/Weekly review.md',
  monthReviewTemplate: 'Templates/Monthly review.md',
  yearReviewTemplate: 'Templates/Yearly review.md',
  review: { day: 'sunday', hour: 6, leaveOut: [] },
  staleProjectDays: 30,
  mediaFolder: 'Media',
  mediaHub: 'Media/Media.md',
  mediaTemplate: 'Templates/Media.md',
  peopleFolder: 'People',
  linearFolder: '',
  trainingLog: { note: 'Health/Training/YYYY-MM Training.md', template: 'Templates/Training month.md' },
  monthlyNotes: [{ note: 'Health/YYYY-MM Health.md', template: 'Templates/Health month.md' }],
  medicationNote: '',
  cycle: { property: '', phone: false },
  phone: { folder: 'Health/Phone', logFile: 'YYYY-MM Phone log.md', statusFile: 'Phone app status.md', dataFile: 'YYYY-MM {type} (phone).md' },
  propertyNames: EN_PROPERTIES,
};


// --- Paths -------------------------------------------------------------------------------------------------

/** A path in the vault ("/"-separated) as a full path on this PC. */
export const vaultFile = (vault: string, rel: string) => path.join(vault, ...rel.split(/[\\/]/)).normalize('NFC');
/** Joins parts of a vault path with "/", skipping empty ones. */
export const join = (...parts: string[]) => parts.filter(Boolean).map((p) => p.replace(/^[\\/]+|[\\/]+$/g, '')).join('/');
/** A note's name: its file name without .md. */
export const noteName = (rel: string) => rel.split(/[\\/]/).at(-1)!.replace(/\.md$/i, '');

/** The daily note of `date` (YYYY-MM-DD), as a path in the vault. */
export function dailyNote(roles: VaultRoles, date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return join(roles.dailyFolder, `${formatMoment(new Date(y, m - 1, d), roles.dailyFormat)}.md`);
}

/** A monthly pattern for `month` (YYYY-MM). */
export const forMonth = (pattern: string, month: string) => pattern.replaceAll(MONTH_TOKEN, month);

export const phoneLogNote = (roles: VaultRoles, month: string) => join(roles.phone.folder, forMonth(roles.phone.logFile, month));
/** The phone app's monthly file for a data type, by the type's label (e.g. "Sleep"). */
export const phoneDataNote = (roles: VaultRoles, label: string, month: string) =>
  join(roles.phone.folder, forMonth(roles.phone.dataFile, month).replaceAll(TYPE_TOKEN, label));
export const phoneStatusNote = (roles: VaultRoles) => join(roles.phone.folder, roles.phone.statusFile);
/** Where the PC keeps the covers for the phone app, which can't get them from the internet (phoneCovers.ts). */
export const phoneCoversFolder = (roles: VaultRoles) => join(roles.phone.folder, 'covers');
/** What the names of a monthly file match, whatever its month and its type. */
export const anyMonth = (pattern: string) => new RegExp(`^${pattern.replace(/\\/g, '/').normalize('NFC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(MONTH_TOKEN, '\\d{4}-\\d{2}').replaceAll('\\{type\\}', '.+')}$`, 'i');
/** The files the phone app writes, and writes over: they are only to be read. */
export const phoneFiles = (roles: VaultRoles): RegExp[] => [roles.phone.logFile, roles.phone.statusFile, roles.phone.dataFile].filter(Boolean).map((f) => anyMonth(join(roles.phone.folder, f)));
export const trainingLogNote = (roles: VaultRoles, month: string) => forMonth(roles.trainingLog.note, month);
export const mirrorNote = (roles: VaultRoles, listNote: string) => join(roles.tasksFolder, `${listNote}.md`);
