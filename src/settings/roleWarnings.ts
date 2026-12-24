// SPDX-License-Identifier: GPL-3.0-or-later
// The Folders and notes screen's warnings: a folder or template its roles name that isn't in the vault.
// They never block saving (the folder may be on its way, or made next): the screen and the vault check show them.

import { existsSync } from 'node:fs';
import { localDate } from '../dates.ts';
import type { FieldError } from '../config.ts';
import { type VaultRoles, forMonth, vaultFile } from '../vault/roles.ts';

const folderOf = (rel: string) => rel.split('/').slice(0, -1).join('/');

/** One warning per role whose folder or note is missing, with the role's field (as in the vault block). Without Google, not what only it needs. */
export function roleWarnings(vaultPath: string, roles: VaultRoles, month = localDate(new Date()).slice(0, 7), google = true): FieldError[] {
  if (!vaultPath || !existsSync(vaultPath)) return [];
  const out: FieldError[] = [];
  const has = (rel: string) => existsSync(vaultFile(vaultPath, rel));
  const folder = (field: string, rel: string, what: string) => {
    if (rel && !has(rel)) out.push({ field: `vault.${field}`, message: `The folder "${rel}" isn't in the vault yet: ${what}` });
  };
  const note = (field: string, rel: string, what: string) => {
    if (rel && !has(rel)) out.push({ field: `vault.${field}`, message: `"${rel}" isn't in the vault yet: ${what}` });
  };
  folder('dailyFolder', roles.dailyFolder, 'the daily notes are created in it.');
  note('dailyTemplate', roles.dailyTemplate, "new daily notes are made from it. The vault check's Fix can create it.");
  folder('templatesFolder', roles.templatesFolder, "Obsidian's Templates plugin uses it.");
  folder('inboxFolder', roles.inboxFolder, 'notes for calendar events go there by default.');
  if (google) {
    folder('tasksFolder', roles.tasksFolder, "the task lists' mirror notes go there.");
    note('eventTemplate', roles.eventTemplate, "notes for calendar events are made from it. The vault check's Fix can create it.");
  }
  note('habitsNote', roles.habitsNote, "the step goals are read from it. The vault check's Fix can create it.");
  note('homeNote', roles.homeNote, "Open Home in the tray menu and the phone app opens it. The vault check's Fix can create it.");
  folder('reviewsFolder', roles.reviewsFolder, 'the weekly reviews are created in it.');
  note('reviewTemplate', roles.reviewTemplate, "the weekly review is made from it. The vault check's Fix can create it.");
  note('monthReviewTemplate', roles.monthReviewTemplate, "the monthly review is made from it. The vault check's Fix can create it.");
  note('yearReviewTemplate', roles.yearReviewTemplate, "the yearly review is made from it. The vault check's Fix can create it.");
  folder('mediaFolder', roles.mediaFolder, "the media's notes go in it.");
  note('mediaHub', roles.mediaHub, "the media's start page. The vault check's Fix can create it.");
  note('mediaTemplate', roles.mediaTemplate, "a title's note is made from it. The vault check's Fix can create it.");
  folder('peopleFolder', roles.peopleFolder, "a media note lists the people linked on its days from it.");
  const monthly = (field: string, m: { note: string; template: string }, label: string) => {
    const f = folderOf(forMonth(m.note, month));
    if (f && !has(f)) out.push({ field: `vault.${field}.note`, message: `The folder "${f}" isn't in the vault yet: ${label} is created in it.` });
    if (m.template) note(`${field}.template`, m.template, `${label} is made from it.`);
  };
  roles.monthlyNotes.forEach((m, i) => monthly(`monthlyNotes[${i}]`, m, 'the monthly note'));
  monthly('trainingLog', roles.trainingLog, 'the training log');
  folder('phone.folder', roles.phone.folder, 'only needed with the NotesBook phone app, which writes its files there.');
  return out;
}
