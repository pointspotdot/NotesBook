// SPDX-License-Identifier: GPL-3.0-or-later
// What has to follow when a folder of the vault gets another name or place: the links to its notes, the settings, what
// the service remembers of its notes, and Obsidian's own settings. Each step can be done again without harm, so a move
// that was cut short is finished later (notebookFolders.ts).

import { rolesOf } from './settings/save.ts';
import type { State } from './state.ts';

export interface Move {
  /** The folder's path in the vault, with "/". */
  from: string;
  to: string;
}

const plain = (p: string) => p.replace(/\\/g, '/').normalize('NFC');

/** A path in the vault after the move; any other stays exactly as it is written. */
export function movedPath(p: string, { from, to }: Move): string {
  const now = plain(p);
  const old = plain(from).toLowerCase();
  const its = now.toLowerCase();
  if (its !== old && !its.startsWith(`${old}/`)) return p;
  return to + now.slice(old.length);
}
const isMoved = (p: string, move: Move) => plain(p).toLowerCase() === plain(move.from).toLowerCase() || movedPath(p, move) !== p;

// --- Links ---------------------------------------------------------------------------------------------------

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const spaces = (s: string) => s.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
const inUrl = (s: string) => spaces(encodeURI(s));
const inQuery = (s: string) => spaces(encodeURIComponent(s));

/** Code blocks that ask for notes, where a folder is written in words. */
const QUERIES = /^([ \t>]*)(`{3,}|~{3,})[ \t]*(?:dataview|dataviewjs|tasks|base|query|heatmap-tracker|tracker|contributionGraph)\b[^\n]*\n[\s\S]*?(?:^[ \t>]*\2|(?![\s\S]))/gim;
const INLINE = /`\$?=[^`\n]+`/g;

/** `from` replaced after `before`; where the new path is already written, it stays (it can end in the old one). */
function follow(text: string, before: string, from: string, to: string, after: string): string {
  return text.replace(new RegExp(`(${before})(?:${esc(to)}|(?<old>${esc(from)}))(?=${after})`, 'gimu'), (all: string, start: string, ...rest: any[]) =>
    rest.at(-1).old === undefined ? all : start + to);
}

/** In quotes (`FROM "Folder/Sub"`), or after the Tasks plugin's `path includes`. */
const inQueries = (text: string, m: Move) =>
  follow(follow(text, `["']`, m.from, m.to, String.raw`["'\/]`), String.raw`\bincludes?[ \t]+`, m.from, m.to, String.raw`\/|[ \t]*$`);

/** A note's text with the links to the folder's notes, and the queries on it, on its new path. */
export function movedLinks(text: string, m: Move, kind: 'note' | 'canvas' | 'base' = 'note'): string {
  let t = follow(text, String.raw`\[\[`, m.from, m.to, String.raw`\/`);
  t = follow(t, String.raw`\]\(<(?:\.{1,2}\/)*`, m.from, m.to, String.raw`\/`);
  for (const as of [spaces, inUrl]) t = follow(t, String.raw`\]\((?:\.{1,2}\/)*`, as(m.from), as(m.to), String.raw`\/`);
  for (const as of [inQuery, inUrl]) t = follow(t, String.raw`obsidian:\/\/[^\s)>"]*?[?&](?:file|path)=`, as(m.from), as(m.to), String.raw`\/|%2F`);
  // A search in Obsidian: path:"Folder/", as an address has it.
  for (const as of [inQuery, inUrl]) t = follow(t, String.raw`obsidian:\/\/search[^\s)>]*?path(?::|%3A)(?:"|%22)?`, as(m.from), as(m.to), String.raw`\/|%2F|"|%22`);
  if (kind === 'canvas') t = follow(t, String.raw`"file"\s*:\s*"`, m.from, m.to, String.raw`\/`);
  if (kind === 'base') return inQueries(t, m);
  return t.replace(QUERIES, (q) => inQueries(q, m)).replace(INLINE, (q) => inQueries(q, m));
}

// --- Settings and state ----------------------------------------------------------------------------------------

/** What isn't a path in the vault, in the settings' `vault` block. */
const NOT_PATHS = new Set(['propertyNames', 'dailyFormat', 'cycle', 'logFile', 'statusFile', 'dataFile', 'label']);

function everyPath(x: unknown, change: (p: string) => string, key = ''): unknown {
  if (NOT_PATHS.has(key)) return x;
  if (typeof x === 'string') return change(x);
  if (Array.isArray(x)) return x.map((y) => everyPath(y, change));
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, everyPath(v, change, k)]));
  return x;
}

/** Only the named fields, wherever they are. */
function fields(x: any, names: Set<string>, change: (p: string) => string): void {
  if (!x || typeof x !== 'object') return;
  for (const [k, v] of Object.entries(x)) {
    if (names.has(k) && typeof v === 'string') x[k] = change(v);
    else if (names.has(k) && Array.isArray(v)) x[k] = v.map((y) => (typeof y === 'string' ? change(y) : y));
    else fields(v, names, change);
  }
}
const CALENDAR_PATHS = new Set(['folder', 'template']);

/** The settings (as in config.json) after the move, changed in place. */
export function moveInSettings(raw: any, move: Move): void {
  const change = (p: string) => movedPath(p, move);
  // With the defaults: a folder the file leaves out has a name too, and it would be made again.
  const roles = rolesOf(raw);
  const next = everyPath(roles, change);
  if (JSON.stringify(next) !== JSON.stringify(roles)) raw.vault = next;
  for (const a of Array.isArray(raw.accounts) ? raw.accounts : []) fields(a?.calendars, CALENDAR_PATHS, change);
  for (const h of Array.isArray(raw.habits) ? raw.habits : []) if (typeof h?.parts?.note === 'string') h.parts.note = change(h.parts.note);
  for (const k of ['homeLinks', 'homeAreas']) if (raw[k]) raw[k] = everyPath(raw[k], change);
}

/** Whether NotesBook itself keeps something in the folder: its own notes and templates, a calendar's, or a habit's note. */
export function usedBySettings(c: { vault: unknown; accounts?: unknown; habits?: { parts?: { note: string } }[] }, folder: string): boolean {
  let used = false;
  const look = (p: string) => {
    if (p && isMoved(p, { from: folder, to: `${folder}\n` })) used = true;
    return p;
  };
  everyPath(c.vault, look);
  for (const a of Array.isArray(c.accounts) ? c.accounts : []) fields(structuredClone(a?.calendars), CALENDAR_PATHS, look);
  for (const h of c.habits ?? []) if (h.parts) look(h.parts.note);
  return used;
}

const keys = <T>(x: Record<string, T> | undefined, move: Move) => x && Object.fromEntries(Object.entries(x).map(([k, v]) => [movedPath(k, move), v]));

/** What the service remembers of the folder's notes: without it, it would take them for new ones. */
/** A link to a person, when their note was moved or has another name. */
function movedPerson(link: string, move: Move): string {
  const [, target, alias] = /^\[\[([^|\]]+)(\|[^\]]*)?\]\]$/.exec(link) ?? [];
  if (!target) return link;
  const base = (p: string) => p.split('/').at(-1)!.replace(/\.md$/i, '');
  if (target.includes('/')) {
    const to = movedPath(`${target}.md`, move).replace(/\.md$/i, '');
    return `[[${to}${alias === `|${base(target)}` ? `|${base(to)}` : (alias ?? '')}]]`;
  }
  return /\.md$/i.test(move.from) && base(move.from) === target ? `[[${base(move.to)}${alias ?? ''}]]` : link;
}

export function moveInState(state: State, move: Move): State {
  const next = structuredClone(state);
  for (const e of Object.values(next.eventNotes)) e.path = movedPath(e.path, move);
  for (const t of Object.values(next.taskSync?.tasks ?? {})) t.home = t.home === 'mirror' ? t.home : movedPath(t.home, move);
  for (const k of ['mediaDates', 'projectStates', 'linearProjects', 'discographies', 'tracklists', 'mediaLookups', 'coverChecks'] as const) if (next[k]) (next as any)[k] = keys(next[k] as Record<string, unknown>, move);
  for (const w of Object.values(next.who ?? {})) w.who = w.who.map((l) => movedPerson(l, move));
  for (const e of next.whoAhead?.events ?? []) e.who = e.who.map((l) => movedPerson(l, move));
  if (next.linear) next.linear.folder = movedPath(next.linear.folder, move);
  return next;
}

/** Obsidian's own settings that name folders, and the fields where they do. */
export const OBSIDIAN_FILES: Record<string, Set<string>> = {
  'app.json': new Set(['newFileFolderPath', 'attachmentFolderPath', 'userIgnoreFilters']),
  'daily-notes.json': new Set(['folder', 'template']),
  'templates.json': new Set(['folder']),
  'bookmarks.json': new Set(['path']),
};
export function moveInObsidian(text: string, file: string, move: Move): string {
  const before = JSON.parse(text);
  const now = structuredClone(before);
  fields(now, OBSIDIAN_FILES[file], (p) => movedPath(p, move));
  return JSON.stringify(now) === JSON.stringify(before) ? text : JSON.stringify(now, null, 2);
}
