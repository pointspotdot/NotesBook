// SPDX-License-Identifier: GPL-3.0-or-later
// What a section's notes can be found by, what was chosen there last, and the same lists for Obsidian: a Base in the
// section's folder, made only when it's asked for. For projects it is a board, with a column for each status.

import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { chapters, dividerPages, filtersLeft, folderLabel, nowWord, type ProjectState, projectState } from './notebook.ts';
import { knownFields } from './notebookFields.ts';
import { shelfPage } from './notebookPlays.ts';
import { NoteError } from './noteEditor.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { asksOf, factsOf } from './settings/static/page/notefilters.js';
import { mediaKeys } from './settings/vaultRequirements.ts';
import { readProperty } from './vault/frontmatter.ts';
import { VaultIO } from './vault/io.ts';

export interface FilterField {
  name: string;
  kind: 'choice' | 'check' | 'stars' | 'date';
  options?: string[];
}
interface Facts {
  fields: FilterField[];
  values: Record<string, Record<string, string>>;
}
export interface Filters extends Facts {
  chosen: { by: Record<string, string>; sort: string };
  /** The section's Base, when it's there. */
  base: string | null;
  /** Whether it can have one: the shelf has its own, with the covers. */
  takesBase: boolean;
}

const baseOf = (folder: string) => `${folder}/${folderLabel(folder).name}.base`;

async function factsIn(c: Config, folder: string): Promise<Facts & { list: boolean }> {
  const page = (await dividerPages(c)).find((d) => d.folder === folder);
  if (page?.kind === 'shelf') {
    const { rating } = mediaKeys(texts(c.language));
    const rated = (await shelfPage(c, folder)).shelves.flatMap((s) => s.items).filter((i) => i.rating);
    return { list: false, fields: rated.length > 1 ? [{ name: rating, kind: 'stars' }] : [], values: Object.fromEntries(rated.map((i) => [i.note, { [rating]: String(i.rating) }])) };
  }
  if (!page?.folder || page.archive || !['list', 'sheets', 'recipes'].includes(page.kind)) return { list: false, fields: [], values: {} };
  const notes = (await chapters(c, folder)).flatMap((ch) => ch.notes);
  const read = await Promise.all(notes.map(async ({ note }) => ({ note, text: await fs.readFile(path.join(c.vaultPath, note), 'utf8').catch(() => '') })));
  const { template } = await knownFields(c, `${folder}/.md`, '');
  return { list: true, ...(factsOf(read, template) as Facts) };
}

export async function readFilters(c: Config, folder: string): Promise<Filters> {
  const { list, ...facts } = await factsIn(c, folder);
  const base = baseOf(folder);
  return { ...facts, chosen: await filtersLeft(c.stateDir, folder), base: list && existsSync(path.join(c.vaultPath, base)) ? base : null, takesBase: list && facts.fields.length > 0 };
}

const q = (s: string) => JSON.stringify(s);
/** One line of YAML, whatever is in the name. */
const y = (s: string) => `'${s.replaceAll("'", "''")}'`;
const notesOf = (folder: string) => ['filters:', '  and:', `    - ${y(`file.inFolder(${q(folder)})`)}`, `    - ${y('file.ext == "md"')}`];

/** All the notes, and one view for each answer of the first choice (mediaBase says how a Base is written). */
export function baseText(folder: string, fields: FilterField[], all: string): string {
  const by = fields.find((f) => f.kind === 'stars') ?? fields.find((f) => f.kind === 'date');
  const sort = [...(by ? [[`note.${by.name}`, 'DESC']] : []), ['file.name', 'ASC']];
  const view = (name: string, filter?: string) => [
    '  - type: table',
    `    name: ${q(name)}`,
    ...(filter ? ['    filters:', '      and:', `        - ${y(filter)}`] : []),
    '    order:', ...['file.name', ...fields.map((f) => `note.${f.name}`)].map((p) => `      - ${y(p)}`),
    '    sort:', ...sort.flatMap(([p, d]) => [`      - property: ${y(p)}`, `        direction: ${d}`]),
  ];
  const first = fields.find((f) => f.kind === 'choice');
  return [
    ...notesOf(folder),
    'views:', ...view(all), ...(first ? (asksOf(first) as string[]).flatMap((o) => view(o, `note[${q(first.name)}] == ${q(o)}`)) : []),
  ].join('\n') + '\n';
}

/** Makes it, and never over one that's there. Returns its path. */
export async function makeBase(c: Config, folder: unknown): Promise<string> {
  if (typeof folder !== 'string') throw new NoteError('This folder is not in the vault any more.');
  if ((await dividerPages(c)).some((d) => d.folder === folder && d.kind === 'projects')) return makeBoard(c, folder);
  const { list, fields } = await factsIn(c, folder);
  if (!list || !fields.length) throw new NoteError('The notes of this section have no fields to list by.');
  await new VaultIO(false, () => {}).create(path.join(c.vaultPath, baseOf(folder)), baseText(folder, fields, texts(c.language).mediaAll));
  return baseOf(folder);
}

// --- The projects' board --------------------------------------------------------------------------------------

/** The section's board, whatever its name is now: a Base in its folder with a kanban view. */
export async function boardIn(c: Pick<Config, 'vaultPath'>, folder: string): Promise<string | null> {
  const names = await fs.readdir(path.join(c.vaultPath, folder)).catch(() => []);
  for (const name of names.filter((n) => /\.base$/i.test(n)).sort()) {
    const text = await fs.readFile(path.join(c.vaultPath, folder, name), 'utf8').catch(() => '');
    if (/^[ \t]*(?:-[ \t]+)?type:[ \t]*["']?kanban["']?[ \t]*$/m.test(text)) return `${folder}/${name}`;
  }
  return null;
}

/**
 * A column for each status, and one for the notes without any. Obsidian only shows the columns that are listed, so the
 * words NotesBook writes are always there, also with no project in them, with every other word the notes have.
 */
export function boardText(folder: string, notes: string[], language: Config['language']): string {
  const t = texts(language);
  const columns: Record<ProjectState, Set<string>> = { now: new Set([nowWord(language)]), other: new Set(), paused: new Set([t.statusPaused]), finished: new Set([t.statusFinished]) };
  for (const text of notes) {
    const status = (readProperty(text, 'status') ?? '').trim();
    if (status) columns[projectState(text)].add(status);
  }
  const shown = ['category', ...['deadline', 'prazo'].filter((k) => k === (language === 'pt' ? 'prazo' : 'deadline') || notes.some((n) => readProperty(n, k)))];
  return [
    ...notesOf(folder),
    'views:', '  - type: kanban', `    name: ${q(t.board)}`,
    '    groupBy:', '      property: note.status', '      direction: ASC',
    '    groupOrder:', ...[...columns.other, ...columns.now, ...columns.paused, ...columns.finished].map((s) => `      - ${y(s)}`), '      - null',
    '    order:', '      - file.name', ...shown.map((k) => `      - note.${k}`),
  ].join('\n') + '\n';
}

async function makeBoard(c: Config, folder: string): Promise<string> {
  const there = await boardIn(c, folder);
  if (there) return there;
  const notes = (await chapters(c, folder)).flatMap((ch) => ch.notes);
  const text = boardText(folder, await Promise.all(notes.map(({ note }) => fs.readFile(path.join(c.vaultPath, note), 'utf8').catch(() => ''))), c.language);
  const { name } = folderLabel(folder);
  // A Base of the person's own may have the first name.
  for (const file of [baseOf(folder), `${folder}/${name} - ${texts(c.language).board}.base`]) {
    if (await new VaultIO(false, () => {}).create(path.join(c.vaultPath, file), text)) return file;
  }
  throw new NoteError('This folder already has other files with the names a board would have.');
}
