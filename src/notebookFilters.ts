// SPDX-License-Identifier: GPL-3.0-or-later
// What a section's notes can be found by, what was chosen there last, and the same lists for Obsidian: a Base in the
// section's folder, made only when it's asked for.

import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { chapters, dividerPages, filtersLeft, folderLabel } from './notebook.ts';
import { knownFields } from './notebookFields.ts';
import { shelfPage } from './notebookPlays.ts';
import { NoteError } from './noteEditor.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { asksOf, factsOf } from './settings/static/page/notefilters.js';
import { mediaKeys } from './settings/vaultRequirements.ts';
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

/** All the notes, and one view for each answer of the first choice (mediaBase says how a Base is written). */
export function baseText(folder: string, fields: FilterField[], all: string): string {
  const q = (s: string) => JSON.stringify(s);
  // One line of YAML, whatever is in the name.
  const y = (s: string) => `'${s.replaceAll("'", "''")}'`;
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
    'filters:', '  and:', `    - ${y(`file.inFolder(${q(folder)})`)}`, `    - ${y('file.ext == "md"')}`,
    'views:', ...view(all), ...(first ? (asksOf(first) as string[]).flatMap((o) => view(o, `note[${q(first.name)}] == ${q(o)}`)) : []),
  ].join('\n') + '\n';
}

/** Makes it, and never over one that's there. Returns its path. */
export async function makeBase(c: Config, folder: unknown): Promise<string> {
  if (typeof folder !== 'string') throw new NoteError('This folder is not in the vault any more.');
  const { list, fields } = await factsIn(c, folder);
  if (!list || !fields.length) throw new NoteError('The notes of this section have no fields to list by.');
  await new VaultIO(false, () => {}).create(path.join(c.vaultPath, baseOf(folder)), baseText(folder, fields, texts(c.language).mediaAll));
  return baseOf(folder);
}
