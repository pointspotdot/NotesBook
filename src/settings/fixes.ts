// SPDX-License-Identifier: GPL-3.0-or-later
// Fixing what the vault check finds: preview first, then apply only what was previewed.
//
// A fix ID names one note requirement and one part of it: "daily-template|properties",
// "event-template|section:evento", "habits-note|blocks", "habits-note|create"; and "broken-keys|rename", which renames
// property names broken by a colon in the daily template and the daily notes; and "kits|update", which brings kits made
// before "Where I left off" up to date; and "media|update", which brings media notes to the Media template's values;
// and "projects|updates", which adds an Updates section to the projects in progress and the Project template; and
// "projects|days", which adds their days (the daily notes whose making list links them); and
// "media|card", which adds the card (mediaDetails.ts) to book, film and series notes; and "media-status|update", which
// sets the status media notes' dates call for (mediaStatus.ts).
// Applying re-plans the fixes and refuses if any
// file is not exactly as it was in the preview. Each file is copied to the backups folder (outside the
// vault) before it's changed. Nothing in .obsidian (or any hidden folder) is ever touched.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.ts';
import { texts } from '../i18n.ts';
import { type FixParts, type Insertion, type NoteReq, applyInsertions, brokenKeyEdits, describeInsertions, frontmatter, isKitNote, kitEdits, mediaEdits, mediaKeys, mediaType, noteRequirements, plannedInsertions, projectDaysEdits, projectUpdatesEdits } from './vaultRequirements.ts';
import { inProgress } from '../projects.ts';
import { CARD, cardMarkers, mediaKind } from '../mediaDetails.ts';
import { findSection } from '../vault/sections.ts';
import { readProperty } from '../vault/frontmatter.ts';
import { DISCOGRAPHY, discographyMarkers } from '../discography.ts';
import { statusEdits } from '../mediaStatus.ts';
import { convertDailyMedia, mediaTypeIndex, updateMediaQueries } from '../dailyMedia.ts';

export const fixId = (req: NoteReq, part: 'create' | 'properties' | 'blocks' | `section:${string}`) => `${req.id}|${part}`;

/** The fix that renames property names broken by a colon ("objetivo_power:"). */
export const BROKEN_KEYS_FIX = 'broken-keys|rename';

/** The daily template and the daily notes (the notes made from it) whose properties have a name broken by a colon. */
export async function brokenKeyFiles(config: Config): Promise<{ path: string; text: string; edits: Insertion[] }[]> {
  const rels = [config.vault.dailyTemplate.replace(/\\/g, '/')];
  const walk = async (rel: string) => {
    const entries = await fs.readdir(path.join(config.vaultPath, ...rel.split('/')), { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const child = `${rel}/${e.name}`;
      if (e.isDirectory()) await walk(child);
      else if (e.name.toLowerCase().endsWith('.md')) rels.push(child);
    }
  };
  await walk(config.vault.dailyFolder.replace(/\\/g, '/').replace(/\/$/, ''));
  const out = [];
  for (const rel of new Set(rels)) {
    const text = await fs.readFile(safePath(config.vaultPath, rel), 'utf8').catch(() => null);
    const edits = text === null ? [] : brokenKeyEdits(text);
    if (edits.length) out.push({ path: rel, text: text!, edits });
  }
  return out;
}

/** The fix that renames kits' old "Where I stopped" heading, and adds the Kit template's status. */
export const KITS_FIX = 'kits|update';

/** The vault's notes (paths with "/"), skipping hidden folders. */
async function vaultNotes(vault: string, rel = '', out: string[] = []): Promise<string[]> {
  const entries = await fs.readdir(rel ? path.join(vault, ...rel.split('/')) : vault, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const child = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) await vaultNotes(vault, child, out);
    else if (e.name.toLowerCase().endsWith('.md')) out.push(child);
  }
  return out;
}

/** The Kit and Entry templates, and the kits' notes and entries anywhere in the vault, that are as they used to be. */
export async function kitFiles(config: Config): Promise<{ path: string; text: string; edits: Insertion[] }[]> {
  const templates = config.vault.templatesFolder.replace(/\\/g, '/').replace(/\/$/, '');
  const kit = `${templates}/Kit.md`.toLowerCase();
  const entry = `${templates}/Entry.md`.toLowerCase();
  const t = texts(config.language);
  const out = [];
  for (const rel of await vaultNotes(config.vaultPath)) {
    const name = rel.normalize('NFC').toLowerCase();
    const isKitTemplate = name === kit;
    const text = await fs.readFile(safePath(config.vaultPath, rel), 'utf8').catch(() => null);
    if (text === null || !(isKitTemplate || name === entry || isKitNote(text))) continue;
    const edits = kitEdits(text, isKitTemplate, t);
    if (edits.length) out.push({ path: rel, text, edits });
  }
  return out;
}

/** The fix that adds an Updates section to the projects in progress, and to the Project template. */
export const PROJECTS_FIX = 'projects|updates';

/** The Project template, and the projects in progress outside the templates folder, without an Updates section. */
export async function projectFiles(config: Config): Promise<{ path: string; text: string; edits: Insertion[] }[]> {
  return projectNotes(config, (text, t) => projectUpdatesEdits(text, t));
}

/** The fix that adds the days block (the daily notes whose making list links it) to the projects and the template. */
export const PROJECT_DAYS_FIX = 'projects|days';

/** The Project template, and the projects in progress outside the templates folder, without their days. */
export async function projectDaysFiles(config: Config): Promise<{ path: string; text: string; edits: Insertion[] }[]> {
  return projectNotes(config, (text, t) => projectDaysEdits(text, config.vault.dailyFolder, t));
}

/** The Project template and the projects in progress outside the templates folder, with the edits each needs. */
async function projectNotes(config: Config, edit: (text: string, t: ReturnType<typeof texts>) => Insertion[]): Promise<{ path: string; text: string; edits: Insertion[] }[]> {
  const templates = config.vault.templatesFolder.replace(/\\/g, '/').replace(/\/$/, '');
  const template = `${templates}/Project.md`.normalize('NFC').toLowerCase();
  const t = texts(config.language);
  const out = [];
  for (const rel of await vaultNotes(config.vaultPath)) {
    const name = rel.normalize('NFC').toLowerCase();
    const isTemplate = name === template;
    if (!isTemplate && templates && name.startsWith(templates.normalize('NFC').toLowerCase() + '/')) continue;
    const text = await fs.readFile(safePath(config.vaultPath, rel), 'utf8').catch(() => null);
    if (text === null || !(isTemplate || inProgress(text))) continue;
    const edits = edit(text, t);
    if (edits.length) out.push({ path: rel, text, edits });
  }
  return out;
}

/** The fix that adds the card to the book, film and series notes that don't have it. */
export const MEDIA_CARD_FIX = 'media|card';

/** A media note's card markers, under its "# " title (or after its frontmatter, or at the top); none if it has them. */
export function cardEdits(text: string): Insertion[] {
  const fm = frontmatter(text);
  if (fm === 'unclosed' || findSection(text, CARD)) return [];
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const from = fm ? fm.closeEnd : 0;
  const title = /^# .*$/m.exec(text.slice(from));
  const at = title ? from + title.index + title[0].length + (text.slice(from + title.index + title[0].length).startsWith(eol) ? eol.length : 0) : from;
  const lineEnded = at === 0 || text[at - 1] === '\n';
  return [{ at, text: (lineEnded ? '' : eol) + cardMarkers.join(eol) + eol }];
}

/** For an artist's note: the discography's markers, under its card (or with the card, when it gets both). */
export function discographyEdits(text: string): Insertion[] {
  const fm = frontmatter(text);
  if (fm === 'unclosed' || findSection(text, DISCOGRAPHY)) return [];
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const card = cardEdits(text);
  if (card.length) return [{ ...card[0], text: card[0].text + eol + discographyMarkers.join(eol) + eol }];
  const end = text.indexOf(cardMarkers[1]);
  if (end < 0) return [];
  return [{ at: end + cardMarkers[1].length, text: eol + eol + discographyMarkers.join(eol) }];
}

/** The book, film and series notes in the media folder (not its hub or template) without a card; the artists' without their albums. */
export async function mediaCardFiles(config: Config): Promise<{ path: string; text: string; edits: Insertion[] }[]> {
  const folder = config.vault.mediaFolder.replace(/\\/g, '/').replace(/\/$/, '');
  if (!folder) return [];
  const key = (p: string) => p.replace(/\\/g, '/').normalize('NFC').toLowerCase();
  const skip = new Set([key(config.vault.mediaTemplate), key(config.vault.mediaHub)]);
  const t = texts(config.language);
  const out = [];
  for (const rel of await vaultNotes(config.vaultPath, folder)) {
    if (skip.has(key(rel))) continue;
    const text = await fs.readFile(safePath(config.vaultPath, rel), 'utf8').catch(() => null);
    // A TTRPG's card shows its sessions (ttrpg.ts).
    const ttrpg = text !== null && mediaType(readProperty(text, mediaKeys(t).type) ?? '', t) === t.mediaTypes[4];
    if (text === null || (!mediaKind(text, t) && !ttrpg)) continue;
    const edits = mediaKind(text, t) === 'artist' ? discographyEdits(text) : cardEdits(text);
    if (edits.length) out.push({ path: rel, text, edits });
  }
  return out;
}

/** The fix that brings the Media template and the media notes to the template's fixed values. */
export const MEDIA_FIX = 'media|update';

/** The Media template and the notes in the media folder (not its hub) whose type or dates aren't the template's yet. */
export async function mediaFiles(config: Config): Promise<{ path: string; text: string; edits: Insertion[] }[]> {
  const folder = config.vault.mediaFolder.replace(/\\/g, '/').replace(/\/$/, '');
  if (!folder) return [];
  const key = (p: string) => p.replace(/\\/g, '/').normalize('NFC').toLowerCase();
  const template = key(config.vault.mediaTemplate);
  const hub = key(config.vault.mediaHub);
  const t = texts(config.language);
  const rels = [config.vault.mediaTemplate.replace(/\\/g, '/'), ...(await vaultNotes(config.vaultPath, folder))];
  const out = [];
  for (const rel of new Set(rels)) {
    if (key(rel) === hub) continue;
    const text = await fs.readFile(safePath(config.vaultPath, rel), 'utf8').catch(() => null);
    const edits = text === null ? [] : mediaEdits(text, t, key(rel) === template);
    if (edits.length) out.push({ path: rel, text: text!, edits });
  }
  return out;
}

/** The fix that sets media notes' status from their dates (an end: finished; a start on a "want": in progress). */
export const MEDIA_STATUS_FIX = 'media-status|update';

/** The media notes whose status doesn't follow their dates. */
export async function mediaStatusFiles(config: Config): Promise<{ path: string; text: string; edits: Insertion[] }[]> {
  const folder = config.vault.mediaFolder.replace(/\\/g, '/').replace(/\/$/, '');
  if (!folder) return [];
  const key = (p: string) => p.replace(/\\/g, '/').normalize('NFC').toLowerCase();
  const skip = new Set([key(config.vault.mediaTemplate), key(config.vault.mediaHub)]);
  const t = texts(config.language);
  const out = [];
  for (const rel of await vaultNotes(config.vaultPath, folder)) {
    if (skip.has(key(rel))) continue;
    const text = await fs.readFile(safePath(config.vaultPath, rel), 'utf8').catch(() => null);
    const edits = text === null ? [] : statusEdits(text, t);
    if (edits.length) out.push({ path: rel, text: text!, edits });
  }
  return out;
}

/** The fix that moves the daily notes' older `media` list to reading, watching, playing and listening. */
export const DAILY_MEDIA_FIX = 'daily-media|lists';

/** One change in place of a whole new text: only the part that differs (so the preview shows just that). */
function textEdit(before: string, after: string): Insertion[] {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return [{ at: start, text: after.slice(start, after.length - end), remove: before.length - end - start }];
}

/**
 * The daily notes and the daily template with the older `media` list (dailyMedia.ts convertDailyMedia), and the media
 * notes, the hub and the Media template whose queries read only it (updateMediaQueries).
 */
export async function dailyMediaFiles(config: Config): Promise<{ path: string; text: string; edits: Insertion[] }[]> {
  const media = config.vault.mediaFolder.replace(/\\/g, '/').replace(/\/$/, '');
  if (!media) return [];
  const daily = config.vault.dailyFolder.replace(/\\/g, '/').replace(/\/$/, '');
  const read = (rel: string) => fs.readFile(safePath(config.vaultPath, rel), 'utf8').catch(() => null);
  const index = await mediaTypeIndex(config, { read: (file: string) => fs.readFile(file, 'utf8').catch(() => null) });
  const out: { path: string; text: string; edits: Insertion[] }[] = [];
  const seen = new Set<string>();
  const add = async (rel: string, change: (text: string) => string | null) => {
    if (seen.has(rel.toLowerCase())) return;
    seen.add(rel.toLowerCase());
    const text = await read(rel);
    const next = text === null ? null : change(text);
    if (text !== null && next !== null) out.push({ path: rel, text, edits: textEdit(text, next) });
  };
  for (const rel of [config.vault.dailyTemplate.replace(/\\/g, '/'), ...(daily ? await vaultNotes(config.vaultPath, daily) : [])]) {
    await add(rel, (text) => convertDailyMedia(text, index));
  }
  for (const rel of [config.vault.mediaTemplate.replace(/\\/g, '/'), config.vault.mediaHub.replace(/\\/g, '/'), ...(await vaultNotes(config.vaultPath, media))]) {
    if (rel) await add(rel, updateMediaQueries);
  }
  return out;
}

interface FilePlan {
  req: NoteReq;
  path: string;
  file: string;
  /** The file's text now (null: it doesn't exist yet). */
  text: string | null;
  insertions: Insertion[];
}

export interface FilePreview {
  path: string;
  label: string;
  action: 'create' | 'add';
  /** Identifies the file as previewed: applying is refused if it's different by then. */
  version: string;
  /** For a new note: its content. For an existing one: each insertion with a line of context. */
  content?: string;
  changes?: { line: number; before?: string; removed?: string[]; added: string[]; after?: string }[];
}

export const fileVersion = (text: string | null) => (text === null ? 'missing' : createHash('sha256').update(text).digest('hex').slice(0, 20));

/** A path inside the vault that a fix may write: no "..", no hidden folder (so never .obsidian). */
function safePath(vault: string, rel: string): string {
  const parts = rel.split('/');
  if (parts.some((p) => p === '' || p === '..' || p.startsWith('.'))) throw new Error(`Refusing to touch ${rel}`);
  return path.join(vault, ...parts).normalize('NFC');
}

async function plan(config: Config, ids: string[]): Promise<FilePlan[]> {
  const wanted = new Map<string, FixParts>();
  for (const id of ids) {
    const [reqId, part] = id.split('|');
    const parts = wanted.get(reqId) ?? {};
    if (part === 'create') parts.create = true;
    else if (part === 'properties') parts.properties = true;
    else if (part === 'blocks') parts.blocks = true;
    else if (part?.startsWith('section:')) (parts.sections ??= []).push(part.slice('section:'.length));
    else continue;
    wanted.set(reqId, parts);
  }
  const plans: FilePlan[] = [];
  for (const req of noteRequirements(config)) {
    const parts = wanted.get(req.id);
    if (!parts) continue;
    const file = safePath(config.vaultPath, req.path);
    const text = await fs.readFile(file, 'utf8').catch(() => null);
    // A note that doesn't exist yet: creating it covers its properties and sections too.
    const insertions = plannedInsertions(req, text, text === null ? { create: true } : parts);
    if (insertions) plans.push({ req, path: req.path, file, text, insertions });
  }
  if (ids.includes(BROKEN_KEYS_FIX)) {
    for (const b of await brokenKeyFiles(config)) {
      // The daily template may have other fixes: one plan per file, all its changes into the same original text.
      const same = plans.find((p) => p.path === b.path && p.text !== null);
      if (same) same.insertions.push(...b.edits);
      else plans.push({ req: { id: 'broken-keys', label: 'Property name with a colon', path: b.path, properties: [], sections: [] }, path: b.path, file: safePath(config.vaultPath, b.path), text: b.text, insertions: b.edits });
    }
  }
  const extra: [string, typeof kitFiles, string][] = [
    [KITS_FIX, kitFiles, 'Kit from the old template'],
    [MEDIA_FIX, mediaFiles, 'Media note'],
    [PROJECTS_FIX, projectFiles, 'Project without Updates'],
    [PROJECT_DAYS_FIX, projectDaysFiles, 'Project without its days'],
    [MEDIA_CARD_FIX, mediaCardFiles, 'Media note without a card'],
    [MEDIA_STATUS_FIX, mediaStatusFiles, "Media note whose status doesn't follow its dates"],
    [DAILY_MEDIA_FIX, dailyMediaFiles, "The day's media in their lists"],
  ];
  for (const [fix, files, label] of extra) {
    if (!ids.includes(fix)) continue;
    for (const k of await files(config)) {
      const same = plans.find((p) => p.path === k.path && p.text !== null);
      if (same) same.insertions.push(...k.edits);
      else plans.push({ req: { id: fix.split('|')[0], label, path: k.path, properties: [], sections: [] }, path: k.path, file: safePath(config.vaultPath, k.path), text: k.text, insertions: k.edits });
    }
  }
  return plans;
}

export async function previewFixes(config: Config, ids: string[]): Promise<FilePreview[]> {
  return (await plan(config, ids)).map((p) =>
    p.text === null
      ? { path: p.path, label: p.req.label, action: 'create', version: fileVersion(null), content: p.insertions[0].text }
      : { path: p.path, label: p.req.label, action: 'add', version: fileVersion(p.text), changes: describeInsertions(p.text, p.insertions) },
  );
}

export type ApplyResult = { ok: true; applied: string[]; backupDir: string | null } | { ok: false; changed: string[] };

/**
 * Applies the fixes, only if every file is exactly as previewed (`versions`: path → version from the
 * preview) and the set of files is the same. Backs up each existing file first.
 */
export async function applyFixes(config: Config, ids: string[], versions: Record<string, string>, backupRoot: string, now = new Date()): Promise<ApplyResult> {
  const plans = await plan(config, ids);
  const changed = plans.filter((p) => versions[p.path] !== fileVersion(p.text)).map((p) => p.path);
  for (const previewed of Object.keys(versions)) if (!plans.some((p) => p.path === previewed)) changed.push(previewed);
  if (changed.length || plans.length === 0) return { ok: false, changed };

  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const backupDir = plans.some((p) => p.text !== null) ? path.join(backupRoot, stamp) : null;
  for (const p of plans) {
    if (p.text !== null) {
      const copy = path.join(backupDir!, ...p.path.split('/'));
      await fs.mkdir(path.dirname(copy), { recursive: true });
      await fs.writeFile(copy, p.text);
    }
  }
  const applied: string[] = [];
  for (const p of plans) {
    if (p.text === null) {
      await fs.mkdir(path.dirname(p.file), { recursive: true });
      await fs.writeFile(p.file, p.insertions[0].text, { flag: 'wx' }); // never over a file that appeared meanwhile
    } else {
      // Last check, right before writing: still the previewed text.
      const current = await fs.readFile(p.file, 'utf8');
      if (current !== p.text) return { ok: false, changed: [p.path, ...applied] };
      await fs.writeFile(p.file, applyInsertions(p.text, p.insertions));
    }
    applied.push(p.path);
  }
  return { ok: true, applied, backupDir };
}
