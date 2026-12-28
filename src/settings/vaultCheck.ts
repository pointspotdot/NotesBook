// SPDX-License-Identifier: GPL-3.0-or-later
// The vault check on the settings page. Read-only: it never writes in the vault or in .obsidian,
// and never reads plugins' data.json (sync plugins keep their tokens there).
// It checks the PC's vault only.

import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.ts';
import { localDate } from '../dates.ts';
import { habitsNoteProperties, parseNumber } from '../habits.ts';
import { monthlyNotes } from '../monthlyNotes.ts';
import { readListProperty, readProperty } from '../vault/frontmatter.ts';
import { dayMediaItems } from '../dailyMedia.ts';
import { vaultFile } from '../vault/roles.ts';
import { syncCommand, VAULT_SYNC } from '../vaultSync.ts';
import { BROKEN_KEYS_FIX, brokenKeyFiles, fixId, KITS_FIX, kitFiles, MEDIA_CARD_FIX, MEDIA_FIX, MEDIA_STATUS_FIX, DAILY_MEDIA_FIX, dailyMediaFiles, mediaCardFiles, mediaFiles, mediaStatusFiles, PROJECTS_FIX, projectFiles, PROJECT_DAYS_FIX, projectDaysFiles } from './fixes.ts';
import { texts } from '../i18n.ts';
import { coreOn, pluginsUsed } from '../obsidian.ts';
import { analyse, noteRequirements, unknownMediaType } from './vaultRequirements.ts';

export interface CheckItem {
  group: 'Community plugins' | 'Core plugins' | 'Notes and folders';
  status: 'ok' | 'warn' | 'info';
  title: string;
  /** For ⚠️: one sentence on how to fix it in Obsidian. For ℹ️: what it means. */
  detail?: string;
  /** For a ⚠️ the settings page can fix safely (only adding what's missing): its fix ID. */
  fix?: string;
}

/**
 * Plugins the vault uses. An optional one that is missing is only ℹ️, with `why` it's worth having. `forCommand`: only
 * listed when the vault sync has a command for it to run (not with Syncthing, which needs none). `forNotes`: only
 * when the notes have something it shows.
 */
const PLUGINS: { id: string; name: string; optional: false | 'optional' | 'recommended'; why?: string; forCommand?: true; forNotes?: true }[] = [
  { id: 'homepage', name: 'Homepage', optional: false },
  { id: 'dataview', name: 'Dataview', optional: false, forNotes: true },
  { id: 'heatmap-tracker', name: 'Heatmap Tracker', optional: false, forNotes: true },
  {
    id: 'obsidian-advanced-uri',
    name: 'Advanced URI',
    optional: 'recommended',
    forCommand: true,
    why: 'On the phone, Open Home in the NotesBook app then also runs the sync plugin\'s command (Vault sync, on the General screen), which otherwise may not notice the files the app writes. Install it in Obsidian on the phone too: this check reads only this PC\'s settings.',
  },
  { id: 'meld-encrypt', name: 'Meld Encrypt', optional: 'optional', why: 'Only needed to encrypt private parts of notes.' },
];

/** The vault sync's line(s): its plugin, and for Git, that the vault is a repository. */
async function syncItems(config: Config, enabled: string[]): Promise<CheckItem[]> {
  const method = config.vaultSync ?? 'syncthing';
  const info = VAULT_SYNC[method];
  const obs = path.join(config.vaultPath, '.obsidian');
  const items: CheckItem[] = [];
  if (method === 'git' && !existsSync(path.join(config.vaultPath, '.git'))) {
    items.push({
      group: 'Community plugins',
      status: 'warn',
      title: 'The vault is a Git repository',
      detail: 'Vault sync is "Git", but the vault folder has no .git folder. Clone your repository there, or in the Git plugin run "Initialize a new repo", then add the remote.',
    });
  }
  if (info.plugin) {
    const installed = existsSync(path.join(obs, 'plugins', info.plugin.id, 'manifest.json'));
    const on = installed && enabled.includes(info.plugin.id);
    items.push(
      on
        ? { group: 'Community plugins', status: 'ok', title: `${info.plugin.name} plugin installed and enabled`, detail: `It syncs the vault with the phone (Vault sync: ${info.label}).` }
        : {
            group: 'Community plugins',
            status: 'info',
            title: `${info.plugin.name} plugin is not ${installed ? 'enabled' : 'installed'}`,
            detail: `Vault sync is "${info.label}", which needs it. ${installed ? `Settings → Community plugins → turn on ${info.plugin.name}` : `Settings → Community plugins → Browse → search "${info.plugin.name}" → Install, then Enable`}, here and on the phone. If the vault syncs another way, change Vault sync on the General screen.`,
          },
    );
  } else {
    items.push({ group: 'Community plugins', status: 'info', title: `Vault sync: ${info.label}`, detail: info.about });
  }
  return items;
}

async function readJson(file: string): Promise<any> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return undefined;
  }
}
const readText = (file: string) => fs.readFile(file, 'utf8').catch(() => null);
const nfc = (s: unknown) => (typeof s === 'string' ? s.normalize('NFC').replace(/\.md$/i, '').replace(/[\\/]+$/, '') : '');
/** Whether a folder or note setting of Obsidian's is `want` (missing counts as the vault's top). */
const folderIs = (got: unknown, want: string) => nfc(got).replace(/^[\\/]+/, '') === nfc(want);

type Add = (items: CheckItem[], group: CheckItem['group'], ok: boolean, title: string, fix: string) => void;
/** What Obsidian needs to show the same vault: its plugins and its own settings. */
async function obsidianItems(config: Config, obs: string, add: Add): Promise<CheckItem[]> {
  const items: CheckItem[] = [];
  // Community plugins: installed (has a manifest) and enabled (in community-plugins.json).
  const enabled: string[] = (await readJson(path.join(obs, 'community-plugins.json'))) ?? [];
  const command = syncCommand(config.vaultSync ?? 'syncthing', config.syncCommand);
  const used = await pluginsUsed(config);
  for (const p of PLUGINS) {
    if (p.forCommand && !command) continue;
    if (p.forNotes && !used.has(p.id)) continue;
    const installed = existsSync(path.join(obs, 'plugins', p.id, 'manifest.json'));
    const on = installed && enabled.includes(p.id);
    if (p.optional && !on) {
      items.push({ group: 'Community plugins', status: 'info', title: `${p.name} (${p.optional}) is not ${installed ? 'enabled' : 'installed'}`, detail: p.why });
      continue;
    }
    add(items, 'Community plugins', on, `${p.name} installed and enabled`,
      installed ? `Settings → Community plugins → turn on ${p.name}.` : `Settings → Community plugins → Browse → search "${p.name}" → Install, then Enable.`);
  }
  items.push(...(await syncItems(config, enabled)));

  // Core plugins. core-plugins.json is an object { id: true } in recent versions, a list of ids in older ones.
  const core = await readJson(path.join(obs, 'core-plugins.json'));
  // Obsidian's own settings must agree with the vault roles (Folders and notes on the settings page).
  const roles = config.vault;
  const dailyTemplate = roles.dailyTemplate.replace(/\.md$/i, '');
  const templates = (await readJson(path.join(obs, 'templates.json'))) ?? {};
  add(items, 'Core plugins', coreOn(core, 'templates') && folderIs(templates.folder, roles.templatesFolder), `Templates: template folder is "${roles.templatesFolder}"`,
    `Settings → Core plugins → turn on Templates; then Settings → Templates → Template folder location: ${roles.templatesFolder}.`);
  const daily = (await readJson(path.join(obs, 'daily-notes.json'))) ?? {};
  add(items, 'Core plugins', coreOn(core, 'daily-notes'), 'Daily notes is turned on', 'Settings → Core plugins → turn on Daily notes.');
  add(items, 'Core plugins', folderIs(daily.folder, roles.dailyFolder), `Daily notes: new file location is "${roles.dailyFolder}"`,
    `Settings → Daily notes → New file location: ${roles.dailyFolder}.`);
  // (Obsidian's default format, when none is set, is YYYY-MM-DD.)
  add(items, 'Core plugins', (daily.format || 'YYYY-MM-DD') === roles.dailyFormat, `Daily notes: date format is ${roles.dailyFormat}`,
    `Settings → Daily notes → Date format: ${roles.dailyFormat}.`);
  add(items, 'Core plugins', folderIs(daily.template, dailyTemplate), `Daily notes: template is "${dailyTemplate}"`,
    `Settings → Daily notes → Template file location: ${dailyTemplate}.`);
  add(items, 'Core plugins', daily.autorun !== true, '"Open daily note on startup" is off',
    'Settings → Daily notes → turn off "Open daily note on startup" (NotesBook creates the daily notes).');
  const app = (await readJson(path.join(obs, 'app.json'))) ?? {};
  add(items, 'Core plugins', app.newFileLocation === 'folder' && folderIs(app.newFileFolderPath, roles.inboxFolder), `New notes go to "${roles.inboxFolder}"`,
    `Settings → Files and links → Default location for new notes: In the folder specified below → ${roles.inboxFolder}.`);
  // An Obsidian setting, so no Fix: the agenda links events to their notes, and NotesBook only refreshes
  // today's agenda; Obsidian keeps the links in past days' notes right when a note is moved or renamed.
  add(items, 'Core plugins', app.alwaysUpdateLinks === true, '"Automatically update internal links" is on',
    "Settings → Files and links → turn on \"Automatically update internal links\": the agenda links each event to its note, and only today's agenda is refreshed, so Obsidian has to update the links in past days' notes when you move or rename an event note.");

  // Kits keep their PDF next to their index note: attachments in a subfolder of the note's folder (information only).
  const attachments = typeof app.attachmentFolderPath === 'string' ? app.attachmentFolderPath : '';
  items.push(
    attachments.startsWith('./') && attachments.length > 2
      ? { group: 'Core plugins', status: 'ok', title: `Attachments go next to their note, in "${attachments}"` }
      : { group: 'Core plugins', status: 'info', title: 'Attachments go next to their note', detail: "Only for kits (Help → Kits), which keep their PDF with them: Settings → Files and links → Default location for new attachments → In subfolder under current folder → _files." },
  );
  return items;
}

export async function checkVault(config: Config): Promise<CheckItem[]> {
  const vault = config.vaultPath;
  const roles = config.vault;
  const obs = path.join(vault, '.obsidian');
  const items: CheckItem[] = [];
  const add: Add = (items, group, ok, title, fix) =>
    void items.push({ group, status: ok ? 'ok' : 'warn', title, ...(ok ? {} : { detail: fix }) });

  // Obsidian is one way to open the vault, not a need: without it, only the notes are checked.
  if (!existsSync(obs)) {
    items.push({ group: 'Core plugins', status: 'info', title: "Obsidian isn't used with this folder", detail: 'NotesBook works without it. To read the same notes there, open this folder in Obsidian (Open folder as vault): the plugins and settings that go with NotesBook are then listed here.' });
  } else items.push(...(await obsidianItems(config, obs, add)));

  // Notes the service needs: from the one list of requirements (vaultRequirements.ts). What's missing
  // and can be added safely gets a fix ID: the page's "Fix" button.
  const tasksFolder = existsSync(vaultFile(vault, roles.tasksFolder));
  if (config.taskLists.length) {
    add(items, 'Notes and folders', tasksFolder, `Folder "${roles.tasksFolder}" (for the task lists' mirror notes)`,
      `Create the folder ${roles.tasksFolder} in the vault, or change the tasks folder under Folders and notes.`);
  }
  for (const req of noteRequirements(config)) {
    if (req.id.startsWith('mirror:') && !tasksFolder) continue;
    const text = await readText(path.join(vault, ...req.path.split('/')));
    const a = analyse(req, text);
    const where = `"${req.path}"`;
    if (!a.exists) {
      if (req.optional) items.push({ group: 'Notes and folders', status: 'info', title: `${req.label} ${where} doesn't exist`, detail: req.optional, ...(req.create ? { fix: fixId(req, 'create') } : {}) });
      else if (req.missingInfo) items.push({ group: 'Notes and folders', status: 'info', title: `${req.label} ${where} doesn't exist yet`, detail: req.missingInfo });
      else items.push({ group: 'Notes and folders', status: 'warn', title: `${req.label} ${where} exists`, detail: 'Fix creates it, as the vault setup script would.', ...(req.create ? { fix: fixId(req, 'create') } : {}) });
      continue;
    }
    items.push({ group: 'Notes and folders', status: 'ok', title: `${req.label} ${where}` });
    if (a.frontmatterUnclosed) {
      items.push({ group: 'Notes and folders', status: 'warn', title: `${req.label}: its properties are readable`, detail: "Its properties block (between the --- lines at the top) isn't closed: add a --- line after the last property." });
      continue;
    }
    if (req.properties.length) {
      const names = req.properties.map((p) => p.key).join(', ');
      const missing = a.missingProperties.map((p) => (p.value ? `${p.key} (${p.value})` : p.key));
      items.push(
        a.missingProperties.length
          ? {
              group: 'Notes and folders',
              status: 'warn',
              title: `${req.label} has the properties ${names}`,
              detail: `Missing: ${missing.join(', ')}. NotesBook only fills properties that exist. Fix adds them at the end of the properties.`,
              fix: fixId(req, 'properties'),
            }
          : { group: 'Notes and folders', status: 'ok', title: `${req.label} has the properties ${names}` },
      );
    }
    if (req.blocks?.length) {
      const title = req.blocksTitle ?? `${req.label} has a heatmap for each habit`;
      items.push(
        a.missingBlocks.length
          ? {
              group: 'Notes and folders',
              status: req.blocksOptional ? 'info' : 'warn',
              title,
              detail: req.blocksOptional ? `Missing: ${a.missingBlocks.map((b) => b.property).join(', ')}. Fix adds each at the end of the file. The views it has stay as they are.` : req.blocksTitle
                ? `Missing: ${a.missingBlocks.map((b) => b.property).join(', ')}. Fix adds a heading and a Dataview block for each, at the end.`
                : `Missing: ${a.missingBlocks.map((b) => b.property).join(', ')}. Fix adds a heading and a Heatmap Tracker block for each, at the end.`,
              fix: fixId(req, 'blocks'),
            }
          : { group: 'Notes and folders', status: 'ok', title },
      );
    }
    for (const s of req.sections) {
      const title = `${req.label} has the ${s.name} markers`;
      if (a.brokenSections.includes(s.name)) {
        items.push({ group: 'Notes and folders', status: 'warn', title, detail: `The %% vault-sync:start ${s.name} %% and %% vault-sync:end ${s.name} %% lines must each appear once, start first: correct them by hand.` });
      } else if (a.missingSections.some((m) => m.name === s.name)) {
        items.push({ group: 'Notes and folders', status: 'warn', title, detail: `Fix adds the two marker lines ${s.place === 'end' ? 'at the end' : s.place === 'afterTitle' ? 'under the title' : s.place === 'underHeading' ? `under the heading "${s.heading}" (with the heading, at the end, if the note doesn't have it)` : 'after the properties'}.`, fix: fixId(req, `section:${s.name}`) });
      } else {
        items.push({ group: 'Notes and folders', status: 'ok', title });
      }
    }
  }
  // Targets and thresholds that are there but aren't numbers: only you know the right value.
  const habits = await readText(vaultFile(vault, config.vault.habitsNote));
  for (const [k, d] of habitsNoteProperties(config.habits)) {
    const v = habits === null ? undefined : readProperty(habits, k);
    if (v !== undefined && !(parseNumber(v.replace(/^"(.*)"$/, "$1")) > 0)) {
      items.push({ group: 'Notes and folders', status: 'warn', title: `Habits note: ${k} is a number`, detail: `It's "${v}": set it to a number above 0, like ${d}.` });
    }
  }
  // Property names broken by a colon ("objetivo_power:"): their values can't be read.
  const broken = await brokenKeyFiles(config);
  if (broken.length) {
    const names = [...new Set(broken.flatMap((b) => b.edits.map((e) => `"${e.text}:"`)))].join(', ');
    const where = broken.slice(0, 3).map((b) => b.path).join(', ') + (broken.length > 3 ? ` and ${broken.length - 3} more` : '');
    items.push({
      group: 'Notes and folders',
      status: 'warn',
      title: 'Property names have no colon in them',
      detail: `${names} in ${where}: a colon typed into the name keeps NotesBook and Dataview from reading the value. Fix renames it (only the name; the value stays).`,
      fix: BROKEN_KEYS_FIX,
    });
  }

  // Kits made from the old Kit and Entry templates: "Where I stopped", which today's projects don't read.
  const kits = await kitFiles(config);
  if (kits.length) {
    const where = kits.slice(0, 3).map((k) => k.path).join(', ') + (kits.length > 3 ? ` and ${kits.length - 3} more` : '');
    items.push({
      group: 'Notes and folders',
      status: 'warn',
      title: 'Kits use "Where I left off"',
      detail: `${where}: "Where I stopped" isn't read by today's projects in progress. Fix renames the heading (and adds status: in progress to the Kit template). For a kit you're using now, set its own status to in progress.`,
      fix: KITS_FIX,
    });
  }

  // Projects from before the updates log: optional, but it's what the weekly review's Update field writes to.
  const projects = await projectFiles(config);
  if (projects.length) {
    const where = projects.slice(0, 3).map((p) => p.path).join(', ') + (projects.length > 3 ? ` and ${projects.length - 3} more` : '');
    items.push({
      group: 'Notes and folders',
      status: 'info',
      title: 'Projects have an Updates section',
      detail: `${where}: a dated log of what you did, which the agenda and the weekly review show, and where the review's Update field writes. Fix adds the empty section after "Where I left off" (or at the end). Nothing else changes.`,
      fix: PROJECTS_FIX,
    });
  }
  // Projects from before the daily notes' making list: optional, the days you worked on each.
  const dayless = await projectDaysFiles(config);
  if (dayless.length) {
    const where = dayless.slice(0, 3).map((p) => p.path).join(', ') + (dayless.length > 3 ? ` and ${dayless.length - 3} more` : '');
    items.push({
      group: 'Notes and folders',
      status: 'info',
      title: 'Projects list the days you worked on them',
      detail: `${where}: Fix adds a Days block at the end (Dataview), which lists the daily notes whose making list links the project. Nothing else changes.`,
      fix: PROJECT_DAYS_FIX,
    });
  }

  if (config.vault.mediaFolder) {
    items.push(await mediaWithoutNotes(config));
    // Media notes from before the template's fixed values: a type the hub can't group, dates Dataview can't read.
    const media = await mediaFiles(config);
    if (media.length) {
      const where = media.slice(0, 3).map((m) => m.path).join(', ') + (media.length > 3 ? ` and ${media.length - 3} more` : '');
      items.push({
        group: 'Notes and folders',
        status: 'warn',
        title: "Media notes use the Media template's values",
        detail: `${where}: Fix sets known types to the fixed ones (Movie becomes film, TV Show series…), writes dd/mm/yyyy dates as YYYY-MM-DD so the media hub can read them, and adds to the template the line that lists the values, or brings an older one up to date. Nothing else changes.`,
        fix: MEDIA_FIX,
      });
    }
    // Books, films and series without the card: optional; with it, each is looked up and shown at a glance.
    const cardless = await mediaCardFiles(config);
    if (cardless.length) {
      const where = cardless.slice(0, 3).map((m) => m.path).join(', ') + (cardless.length > 3 ? ` and ${cardless.length - 3} more` : '');
      items.push({
        group: 'Notes and folders',
        status: 'info',
        title: 'Books, films, series, games, TTRPGs, music, podcasts and artists have a card',
        detail: `${where}: Fix adds the card under the title. Then each refresh looks a few of them up (books on Open Library; films and series on TMDB, with a key on the Apps screen; albums on MusicBrainz; podcasts on gpodder.net; artists on Deezer), fills their empty properties (cover, author, year…, never one you wrote), and shows them in the card. A TTRPG's card shows its sessions: the dated notes that link to it. An artist's note also gets their albums, from MusicBrainz.`,
        fix: MEDIA_CARD_FIX,
      });
    }
    // Daily notes with the older `media` list, and media queries that read only it: the lists by what you did.
    const older = await dailyMediaFiles(config);
    if (older.length) {
      const where = older.slice(0, 3).map((m) => m.path).join(', ') + (older.length > 3 ? ` and ${older.length - 3} more` : '');
      items.push({
        group: 'Notes and folders',
        status: 'info',
        title: "The day's media are in reading, watching, playing and listening",
        detail: `${where}: Fix moves each link in a daily note's media to the list its note's type goes in (a book to reading, a film or a series to watching, a game or a TTRPG to playing, music, a podcast or an artist to listening), and keeps in media what has no note; an empty media is removed. The media notes' and the hub's days, week and month read every list, and the hub's tables say an album's name without its artist. Nothing else changes.`,
        fix: DAILY_MEDIA_FIX,
      });
    }
    // Older notes whose status doesn't follow their dates (new dates are followed at each refresh).
    const behind = await mediaStatusFiles(config);
    if (behind.length) {
      const where = behind.slice(0, 3).map((m) => m.path).join(', ') + (behind.length > 3 ? ` and ${behind.length - 3} more` : '');
      items.push({
        group: 'Notes and folders',
        status: 'info',
        title: 'Media notes have the status their dates call for',
        detail: `${where}: Fix sets the status of a note with an end to its type's finished one (read, watched, played, listened), unless it's dropped, and of a "want" note with a start to its in-progress one (reading, watching…). Each refresh does this for dates written from now on. Nothing else changes.`,
        fix: MEDIA_STATUS_FIX,
      });
    }
    const t = texts(config.language);
    const unknown: string[] = [];
    for (const note of await allNotes(config.vaultPath, config.vault.mediaFolder.replace(/\\/g, '/').replace(/\/$/, ''))) {
      const v = unknownMediaType((await readText(vaultFile(config.vaultPath, note + '.md'))) ?? '', t);
      if (v && !unknown.includes(v)) unknown.push(v);
    }
    if (unknown.length) {
      items.push({ group: 'Notes and folders', status: 'info', title: 'Media notes have a type the hub knows', detail: `${unknown.map((u) => `"${u}"`).join(', ')}: set it to one of ${t.mediaTypes.join(', ')} by hand.` });
    }
  }

  const folders = new Set<string>();
  for (const a of config.accounts) for (const c of a.calendars) if (c.notes.kind === 'folder') folders.add(c.notes.folder);
  for (const f of folders) {
    add(items, 'Notes and folders', existsSync(path.join(vault, ...f.split(/[\\/]/))), `Folder "${f}" (for calendar notes)`, `Create the folder ${f} in the vault.`);
  }
  // The other Folders and notes folders (the tasks folder is checked above).
  const structure: [string, string][] = [[roles.dailyFolder, 'for the daily notes'], [roles.templatesFolder, 'for templates'], [roles.inboxFolder, 'the inbox']];
  for (const [f, what] of structure) {
    if (!f || folders.has(f)) continue;
    add(items, 'Notes and folders', existsSync(vaultFile(vault, f)), `Folder "${f}" (${what})`, `Create the folder ${f} in the vault, or change it under Folders and notes.`);
  }

  // Monthly notes (Folders and notes): made from their template, in a folder that must already exist.
  for (const m of monthlyNotes(config, localDate(new Date()).slice(0, 7))) {
    const folder = m.note.split('/').slice(0, -1).join('/');
    if (folder) {
      add(items, 'Notes and folders', existsSync(path.join(vault, ...folder.split('/'))), `Folder "${folder}" (for ${m.label})`,
        `Create the folder ${folder} in the vault, or change the path under Folders and notes.`);
    }
    add(items, 'Notes and folders', existsSync(path.join(vault, ...m.template.split('/'))), `Template "${m.template}" (for ${m.label})`,
      `Create the template ${m.template} in the vault, or change the template under Folders and notes.`);
  }

  // The phone app's folder (Folders and notes): only needed with the phone app, so missing is not a warning.
  const phone = roles.phone.folder;
  if (existsSync(vaultFile(vault, phone))) {
    items.push({ group: 'Notes and folders', status: 'ok', title: `Folder "${phone}" (for the phone app's files)` });
    // A file the app writes is never empty: an empty one didn't arrive whole (a sync cut short, for example). Only the
    // app's own files, by their names: other notes can share the folder (the training log, say).
    const appFile = phoneFileNames(roles.phone);
    for (const e of await fs.readdir(vaultFile(vault, phone), { withFileTypes: true }).catch(() => [])) {
      if (!e.isFile() || !e.name.toLowerCase().endsWith('.md') || !appFile.test(e.name.normalize('NFC'))) continue;
      const size = (await fs.stat(path.join(vaultFile(vault, phone), e.name)).catch(() => null))?.size;
      if (size !== 0) continue;
      items.push({
        group: 'Notes and folders',
        status: 'warn',
        title: `Phone app file "${phone}/${e.name}" is empty`,
        detail: "It didn't arrive whole. The app rewrites the last 7 days at each sync, so a recent month fills again; for an older one, delete the file (its days are lost from the habits) or copy it from the phone.",
      });
    }
  } else items.push({ group: 'Notes and folders', status: 'info', title: `Folder "${phone}" (for the phone app's files) doesn't exist yet`, detail: `Create it if you use the NotesBook phone app, or change the phone folder under Folders and notes.` });
  return items;
}

/** The names of the files the phone app writes (its data, log and status files), as one pattern. */
export function phoneFileNames(p: Config['vault']['phone']): RegExp {
  const pattern = (name: string) =>
    name.normalize('NFC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('YYYY-MM', '\\d{4}-\\d{2}').replace('\\{type\\}', '.+');
  return new RegExp(`^(${[p.dataFile, p.logFile, p.statusFile].filter(Boolean).map(pattern).join('|')})$`, 'i');
}

/** The vault's notes (paths with "/", without .md), skipping hidden folders such as .obsidian. */
async function allNotes(vault: string, rel = '', out: string[] = []): Promise<string[]> {
  const entries = await fs.readdir(path.join(vault, rel), { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) await allNotes(vault, p, out);
    else if (e.name.toLowerCase().endsWith('.md')) out.push(p.slice(0, -3).normalize('NFC'));
  }
  return out;
}

/** Media links in the daily notes' media lists whose note doesn't exist: an ℹ️ (a note per title is optional). */
async function mediaWithoutNotes(config: Config): Promise<CheckItem> {
  const notes = await allNotes(config.vaultPath);
  const names = new Set(notes.map((n) => n.split('/').at(-1)!.toLowerCase()));
  const paths = new Set(notes.map((n) => n.toLowerCase()));
  const daily = config.vault.dailyFolder.replace(/\\/g, '/').replace(/\/$/, '').normalize('NFC');
  const missing: string[] = [];
  for (const n of notes.filter((x) => !daily || x.startsWith(daily + '/'))) {
    const text = await readText(vaultFile(config.vaultPath, n + '.md'));
    for (const item of text ? dayMediaItems(text) : []) {
      const m = /^\[\[([^\]|#]+)/.exec(item);
      if (!m) continue;
      const target = m[1].trim().normalize('NFC').replace(/\.md$/i, '');
      const found = target.includes('/') ? paths.has(target.toLowerCase()) : names.has(target.toLowerCase());
      if (!found && !missing.includes(target)) missing.push(target);
    }
  }
  const title = 'Media in the daily notes have their notes';
  if (!missing.length) return { group: 'Notes and folders', status: 'ok', title };
  const shown = missing.slice(0, 5).join(', ') + (missing.length > 5 ? ` and ${missing.length - 5} more` : '');
  return {
    group: 'Notes and folders',
    status: 'info',
    title: `${missing.length} ${missing.length === 1 ? 'title' : 'titles'} in the daily notes' media have no note yet`,
    detail: `${shown}. A note is optional: create one in "${config.vault.mediaFolder}" from the Media template (click the link in Obsidian) to see the days it appears and who you were with.`,
  };
}
