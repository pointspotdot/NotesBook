// SPDX-License-Identifier: GPL-3.0-or-later
// The Home note (a vault role): the vault's start page, opened by "Open Home" in the tray and the phone app.
//
// A Home made by the vault check's Fix has links to today's note, the inbox and the habits note, and the media
// you're on (the media hub's Now list). A note
// can't link to "today" by itself, so that link is in a service-owned section (%% vault-sync:start home %%),
// which each refresh keeps pointing at today's note. A Home without those markers is never written to.
// A Home (made by the Fix or by hand) may also have a media section (%% vault-sync:start media %% … end media %%)
// and a projects section (… projects …): each refresh fills them with what you're reading, watching and playing, and
// the projects in progress, as the agenda shows them.

import type { Language } from './config.ts';
import { texts } from './i18n.ts';
import path from 'node:path';
import type { Config } from './config.ts';
import { linkAlias, type MediaNow, mediaLines, projectLines } from './agenda.ts';
import type { Project } from './projects.ts';
import type { RefreshContext } from './sync.ts';
import { dailyNote, noteName, vaultFile } from './vault/roles.ts';
import { replaceSection } from './vault/sections.ts';

const withoutMd = (rel: string) => rel.replace(/\\/g, '/').replace(/\.md$/i, '');

/** The lines of the Home's "home" section: a link to today's note. */
export function homeTodayLines(config: Pick<Config, 'vault'> & { language?: Language }, today: string): string[] {
  return [`- [[${withoutMd(dailyNote(config.vault, today))}|${texts(config.language ?? 'en').todayNote}]]`];
}

/** An Obsidian search for the notes in a folder (Obsidian can't link to a folder itself). */
export function folderSearch(vaultPath: string, folder: string): string {
  const enc = (s: string) => encodeURIComponent(s).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `obsidian://search?vault=${enc(path.basename(vaultPath))}&query=${enc(`path:"${folder}"`)}`;
}

/** The Home note the vault check's Fix creates. */
export function homeNoteText(config: Pick<Config, 'vault' | 'vaultPath'> & { language?: Language }, today: string): string {
  const r = config.vault;
  const t = texts(config.language ?? 'en');
  const inbox = r.inboxFolder.split('/').at(-1) || r.inboxFolder;
  return [
    `# ${noteName(r.homeNote)}`,
    '',
    '%% vault-sync:start home %%',
    ...homeTodayLines(config, today),
    '%% vault-sync:end home %%',
    `- [${linkAlias(inbox)}](${folderSearch(config.vaultPath, r.inboxFolder)})`,
    `- [[${withoutMd(r.habitsNote)}|${linkAlias(noteName(r.habitsNote))}]]`,
    ...(r.reviewsFolder ? [`- [${t.reviewsLink}](${folderSearch(config.vaultPath, r.reviewsFolder)})`] : []),
    // The media you're on (the hub's list, with its heading), and your accounts on media apps.
    ...(r.mediaFolder && r.mediaHub
      ? [`- [[${withoutMd(r.mediaHub)}|${linkAlias(noteName(r.mediaHub))}]]`, '', `![[${noteName(r.mediaHub)}#${t.mediaNow.replace(/^#+ /, '')}]]`, '', `## ${t.accountsHeading}`, `![[${noteName(r.mediaHub)}#${t.accountsHeading}]]`]
      : []),
    '',
    `## ${t.onThisDay}`,
    '```dataview',
    `LIST FROM "${r.dailyFolder.replace(/\\/g, '/')}"`,
    'WHERE file.day AND file.day.month = date(today).month AND file.day.day = date(today).day AND file.day.year < date(today).year',
    'SORT file.day DESC',
    '```',
  ].join('\n') + '\n';
}

/** The Home's media section: the agenda's "Reading, watching, playing" callout; nothing when you're on nothing. */
export function homeMediaLines(media: MediaNow | undefined, today: string, language?: Language): string[] {
  return mediaLines(media, today, texts(language ?? 'en')).slice(1);
}

/** The Home's projects section: the agenda's projects in progress callout; nothing when none is. */
export function homeProjectLines(projects: Project[], language?: Language): string[] {
  return projectLines(projects, texts(language ?? 'en')).slice(1);
}

/**
 * Keeps the Home's link to today's note current, and its media and projects sections filled, for the sections it has
 * markers for. `media` and `projects` are asked for only when the Home has their section.
 */
export async function updateHome(
  ctx: Pick<RefreshContext, 'config' | 'io' | 'log'>, today: string, media?: () => Promise<MediaNow | undefined>,
  projects?: () => Promise<Project[]>,
): Promise<void> {
  const { config, io, log } = ctx;
  const file = vaultFile(config.vaultPath, config.vault.homeNote);
  const text = await io.read(file);
  if (text === null) return;
  let next = replaceSection(text, 'home', homeTodayLines(config, today)) ?? text;
  if (media && /%% vault-sync:start media %%/.test(next)) {
    next = replaceSection(next, 'media', homeMediaLines(await media(), today, config.language)) ?? next;
  }
  if (projects && /%% vault-sync:start projects %%/.test(next)) {
    next = replaceSection(next, 'projects', homeProjectLines(await projects(), config.language)) ?? next;
  }
  if (next === text) return;
  if (await io.update(file, text, next, 'home')) log.info(`Updated ${config.vault.homeNote}`);
}
