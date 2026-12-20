// SPDX-License-Identifier: GPL-3.0-or-later
// Projects in progress: the notes anywhere in the vault whose status property says "in progress", listed in
// today's agenda with what their "Where I left off" section holds.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { readProperty, setOrAddProperties, setProperties } from './vault/frontmatter.ts';
import type { VaultIO } from './vault/io.ts';

/** The status property's values that mean in progress (case aside). */
const IN_PROGRESS = /^(in[ -]?progress|em curso)$/i;
/** The headings whose lines are shown under the project. */
export const LEFT_OFF_HEADING = /^#{1,6}\s+(where i left off|onde parei|onde fiquei)\s*$/i;
/** The headings of a project's updates log. */
export const UPDATES_HEADING = /^#{1,6}\s+(updates|atualiza[çc][õo]es)\s*$/i;
/** An update: "- 2026-12-19 · what was done" (a dash or a colon also separate them). */
const UPDATE_LINE = /^\s*[-*]\s+(\d{4}-\d{2}-\d{2})\s*(?:·|-|–|:)\s*(.*?)\s*$/;
/** The most lines shown from a project's "Where I left off". */
export const LEFT_OFF_LINES = 3;

export interface Project {
  /** The note's path in the vault, with "/" and without ".md". */
  note: string;
  /** Its name: the file name without ".md". */
  name: string;
  /** What "Where I left off" says: its lines with something in them, at most LEFT_OFF_LINES. */
  leftOff: string[];
  /** When the note last changed (its file's modification time). */
  changed: Date;
  /** The newest entry of its updates log, if it has one. */
  lastUpdate?: Update;
  /** The latest day (YYYY-MM-DD) whose daily note's making list links it (making.ts), if one is known. */
  lastMade?: string;
}

export interface Update {
  /** YYYY-MM-DD */
  date: string;
  text: string;
}

/** The newest entry under the note's Updates heading (by its date, wherever it is), up to the next heading. */
export function lastUpdate(text: string): Update | undefined {
  return updates(text).reduce<Update | undefined>((last, u) => (!last || u.date > last.date ? u : last), undefined);
}

/** Every dated entry under the note's Updates heading, up to the next heading, in the order written. */
export function updates(text: string): Update[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => UPDATES_HEADING.test(l.trim()));
  if (start < 0) return [];
  const out: Update[] = [];
  for (const raw of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(raw)) break;
    const m = UPDATE_LINE.exec(raw.replace(/%%.*?%%/g, ''));
    if (m && m[2]) out.push({ date: m[1], text: m[2] });
  }
  return out;
}

/**
 * The note with an update added at the top of its Updates section ("- 2026-12-19 · text"), or a new section at the
 * end (with `heading`, in the note's line ending) when it has none.
 */
export function addUpdate(text: string, update: Update, heading: string): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const entry = `- ${update.date} · ${update.text}`;
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => UPDATES_HEADING.test(l.trim()));
  if (at >= 0) {
    // After the heading and the comments right under it (the template's hint).
    let i = at + 1;
    while (i < lines.length && /^\s*%%.*%%\s*$/.test(lines[i])) i++;
    lines.splice(i, 0, entry);
    return lines.join(eol);
  }
  const body = text.replace(/(\r?\n)*$/, '');
  return `${body}${eol}${eol}## ${heading}${eol}${entry}${eol}`;
}

/** Whether a note's text is a project in progress (its status property). */
export function inProgress(text: string): boolean {
  const status = readProperty(text, 'status');
  return status !== undefined && IN_PROGRESS.test(status.trim());
}

/**
 * The lines under the note's "Where I left off" heading, up to the next heading: without list markers, Obsidian
 * comments, empty lines and labels with nothing after them ("Step:" left empty).
 */
export function leftOffLines(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => LEFT_OFF_HEADING.test(l.trim()));
  if (start < 0) return [];
  const out: string[] = [];
  for (const raw of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(raw)) break;
    const line = raw.replace(/%%.*?%%/g, '').replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[.\]\s+)?/, '').trim();
    if (!line || /:$/.test(line)) continue;
    out.push(line);
    if (out.length === LEFT_OFF_LINES) break;
  }
  return out;
}

/** The vault's notes (paths with "/", without .md), skipping hidden folders and the given folders. */
async function notes(vault: string, skip: Set<string>, rel = '', out: string[] = []): Promise<string[]> {
  const entries = await fs.readdir(path.join(vault, rel), { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (!skip.has(p.normalize('NFC').toLowerCase())) await notes(vault, skip, p, out);
    } else if (e.name.toLowerCase().endsWith('.md')) out.push(p.slice(0, -3));
  }
  return out;
}

/**
 * The projects that haven't moved for more than `days` days, the longest-still first. Moving is the last update in its
 * log, when it has one, otherwise any change to the note (its file's last change); or a day whose note's making list
 * links it, when that's later.
 */
export function staleProjects(projects: Project[], now: Date, days: number): (Project & { days: number })[] {
  const day = (date: string) => {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const moved = (p: Project) => {
    const logged = p.lastUpdate ? day(p.lastUpdate.date) : p.changed;
    const made = p.lastMade ? day(p.lastMade) : undefined;
    return made && made > logged ? made : logged;
  };
  return projects
    .map((p) => ({ ...p, days: Math.floor((now.getTime() - moved(p).getTime()) / 86_400_000) }))
    .filter((p) => p.days > days)
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
}

// --- Update, pause or finish, from the weekly review ----------------------------------------------------------------------

/**
 * The boxes under a stalled project in the review, in either language (the language may have changed since):
 * ticking one pauses or finishes the project. Once done, the line says so ("Paused · 19/12") and no longer matches.
 */
const PROJECT_ACTIONS: Record<string, 'pause' | 'finish'> = { pause: 'pause', pausar: 'pause', finish: 'finish', terminar: 'finish' };
const ACTION_LINE = /^(\s+)[-*] \[[xX]\] (\S+)\s*$/;
/** The review's field for an update, in either language: "  - Update: what was done". */
const UPDATE_FIELD = /^\s+[-*] (?:update|atualiza[çc][ãa]o):[ \t]*(.*?)\s*$/i;
const PROJECT_LINE = /^[-*] \[\[([^\]|]+)(?:\|[^\]]*)?\]\]/;

export interface ProjectAction {
  /** The ticked box's line (0-based) in the note. */
  line: number;
  /** The project's note (path in the vault, without .md). */
  note: string;
  action: 'pause' | 'finish' | 'update';
  /** An update's text. */
  text?: string;
}

/**
 * The ticked Pause and Finish boxes and the filled-in Update fields in a review's text, each with the project it's
 * under (the line above it that links one).
 */
export function projectActions(text: string): ProjectAction[] {
  const lines = text.split(/\r?\n/);
  const out: ProjectAction[] = [];
  let project: string | undefined;
  lines.forEach((l, i) => {
    const p = PROJECT_LINE.exec(l);
    if (p) project = p[1];
    else if (!/^\s/.test(l)) project = undefined;
    const a = ACTION_LINE.exec(l);
    const action = a && PROJECT_ACTIONS[a[2].toLowerCase()];
    if (action && project) out.push({ line: i, note: project, action });
    const u = UPDATE_FIELD.exec(l);
    if (u && u[1] && project) out.push({ line: i, note: project, action: 'update', text: u[1] });
  });
  return out;
}

/**
 * A project note's new text for the action: status "paused", or "finished" with the day it finished (the property the
 * monthly review reads). Null when the note isn't in progress any more (changed by hand since), or has no frontmatter.
 */
export function projectAfter(text: string, action: 'pause' | 'finish', today: string, status = { paused: 'paused', finished: 'finished' }): string | null {
  if (!inProgress(text)) return null;
  return action === 'pause' ? setProperties(text, { status: status.paused }) : setOrAddProperties(text, { status: status.finished, finished: today });
}

/** The vault's notes (paths with "/", without .md), or those under `under`; hidden folders and the templates folder skipped. */
export async function vaultNotes(config: Pick<Config, 'vaultPath' | 'vault'>, under = ''): Promise<string[]> {
  const folder = (f: string) => f.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').normalize('NFC').toLowerCase();
  const skip = new Set([folder(config.vault.templatesFolder)].filter(Boolean));
  return (await notes(config.vaultPath, skip, under.replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))).map((n) => n.normalize('NFC'));
}

/** The projects in progress, by name. The templates folder is skipped: a project template says "in progress" too. */
export async function projectsInProgress(config: Pick<Config, 'vaultPath' | 'vault'>, io: Pick<VaultIO, 'read'>): Promise<Project[]> {
  const folder = (f: string) => f.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').normalize('NFC').toLowerCase();
  const skip = new Set([folder(config.vault.templatesFolder)].filter(Boolean));
  const projects: Project[] = [];
  for (const note of await notes(config.vaultPath, skip)) {
    const file = path.join(config.vaultPath, ...note.split('/')) + '.md';
    const text = await io.read(file);
    if (text === null || !inProgress(text)) continue;
    const changed = (await fs.stat(file).catch(() => null))?.mtime ?? new Date();
    const update = lastUpdate(text);
    projects.push({ note: note.normalize('NFC'), name: note.split('/').at(-1)!.normalize('NFC'), leftOff: leftOffLines(text), changed, ...(update ? { lastUpdate: update } : {}) });
  }
  return projects.sort((a, b) => a.name.localeCompare(b.name) || a.note.localeCompare(b.note));
}
