// SPDX-License-Identifier: GPL-3.0-or-later
// New templates, put together from pieces in Settings → Appearance → Templates: fields, sections, and lists that keep
// themselves up to date. What comes out is a plain note in the templates folder, with only what Obsidian's own Templates
// fills in ({{title}}, {{date}}), and blocks both the notebook and the vault's plugins show.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import type { Config } from './config.ts';
import { yamlValue } from './events.ts';
import { texts } from './i18n.ts';
import { type Where, createIn, folderLabel } from './notebook.ts';
import { under } from './notebookArea.ts';
import { NoteError } from './noteEditor.ts';
import { templateChoices } from './notebookTemplates.ts';
import { heatmapBlocks } from './settings/vaultRequirements.ts';

type C = Where & Pick<Config, 'language' | 'habits'>;

export const FIELD_KINDS = ['text', 'date', 'today', 'number', 'check', 'choice'] as const;
export const SECTION_KINDS = ['text', 'tasks', 'leftOff', 'days', 'heat'] as const;
const MOST = 30;

const line = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/%%+/g, '%').replace(/\s+/g, ' ').trim().slice(0, most) : '');
const lines = (v: unknown) => (typeof v === 'string' ? v.slice(0, 2000).split(/\r?\n/).map((l) => line(l, 300)).filter(Boolean) : []);
const list = (v: unknown): any[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > MOST) throw new NoteError('There is too much in this template.');
  return v;
};
const slash = (p: string) => p.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

/** The query for the days whose note links this one (notebookDays.ts knows it). */
export const mentionedDays = (dailyFolder: string, column: string) =>
  ['```dataview', `TABLE WITHOUT ID file.link AS "${column}"`, `FROM "${slash(dailyFolder)}"`, 'WHERE contains(file.outlinks, this.file.link)', 'SORT file.day DESC', '```'];

/** The habits a heatmap can show, by the property it shows. */
export const heatHabits = (c: Pick<C, 'habits' | 'vault'>) =>
  heatmapBlocks(c.habits, c.vault.dailyFolder).map((b) => ({ property: b.property, name: c.habits.find((h) => (h.levelProperty === b.property && h.levels?.length) || h.property === b.property)!.name }));

/** The template's text, from its pieces. */
export function templateText(c: C, body: any): string {
  const t = texts(c.language);
  const props: string[] = [];
  const about: string[] = [];
  const seen = new Set<string>();
  for (const f of list(body?.fields)) {
    const name = line(f?.name, 40);
    if (!/^[\p{L}_][\p{L}\p{N}_ -]*$/u.test(name)) throw new NoteError('A field’s name has only letters, numbers, spaces and dashes, and starts with a letter.');
    if (seen.has(name.toLowerCase())) throw new NoteError('Two fields have the same name.');
    seen.add(name.toLowerCase());
    if (!FIELD_KINDS.includes(f.kind)) throw new NoteError('Unknown kind of field.');
    let value = '';
    // In quotes: bare, Obsidian reads the braces as YAML and breaks them when any property of the template is changed there.
    if (f.kind === 'today') value = '"{{date:YYYY-MM-DD}}"';
    if (f.kind === 'check') value = 'false';
    if (f.kind === 'date' || f.kind === 'today') about.push(`${name}: ${c.language === 'pt' ? 'AAAA-MM-DD' : 'YYYY-MM-DD'}`);
    if (f.kind === 'choice') {
      const options = [...new Set(list(f.options).map((o) => line(o, 60)).filter(Boolean))];
      if (options.length < 2) throw new NoteError('Give this field at least two choices.');
      value = yamlValue(options[0]);
      about.push(`${name}: ${options.join(', ')}`);
    }
    props.push(`${name}: ${value}`);
  }
  const out = [...(props.length ? ['---', ...props, '---'] : []), '# {{title}}', ''];
  if (about.length) out.push(`%% ${about.join(' · ')} %%`, '');
  for (const s of list(body?.sections)) {
    if (!SECTION_KINDS.includes(s?.kind)) throw new NoteError('Unknown kind of section.');
    const usual = s.kind === 'leftOff' ? t.leftOff : s.kind === 'days' ? t.mediaDays.replace(/^#+\s*/, '') : '';
    if (s.kind === 'heat') {
      const block = heatmapBlocks(c.habits, c.vault.dailyFolder).find((b) => b.property === s.habit);
      if (!block) throw new NoteError('Choose the habit of the heatmap.');
      out.push(...block.lines.slice(1), '');
      continue;
    }
    // "Where I left off" keeps its name: the projects and the notes know it by it.
    const title = s.kind === 'leftOff' ? usual : line(s.title, 80).replace(/^#+\s*/, '') || usual;
    if (!title) throw new NoteError('Give each section a title.');
    out.push(`## ${title}`);
    if (s.kind === 'text') out.push(...lines(s.text).map((l) => `%% ${l} %%`));
    if (s.kind === 'tasks') out.push(...(lines(s.text).length ? lines(s.text) : ['']).map((l) => `- [ ] ${l.replace(/^[-*+]\s+(?:\[.\]\s*)?/, '')}`));
    if (s.kind === 'leftOff') out.push(...(c.language === 'pt' ? ['Passo: ', 'Lembrar: '] : ['Step: ', 'Remember: ']));
    if (s.kind === 'days') out.push(...mentionedDays(c.vault.dailyFolder, t.columns.day));
    out.push('');
  }
  return out.join('\n');
}

const folderOf = (c: Where) => {
  const folder = slash(c.vault.templatesFolder);
  if (!folder) throw new NoteError('Choose the folder of your templates first, in Settings → Advanced → Folders and notes.');
  return folder;
};

async function freeName(c: Where, asked: unknown): Promise<string> {
  const name = safeName(line(asked, 60)).replace(/^[\s.]+/, '');
  if (!name) throw new NoteError('Give the template a name.');
  const label = (n: string) => folderLabel(n.normalize('NFC')).name.toLowerCase();
  const all = (await under(c.vaultPath, folderOf(c))).notes.map((n) => path.posix.basename(n).replace(/\.md$/i, ''));
  if (all.some((n) => label(n) === label(name))) throw new NoteError('There is already a template with this name.');
  return name;
}

/** Makes the template's note. Returns its path. */
export async function makeTemplate(c: C, body: any): Promise<string> {
  const name = await freeName(c, body?.name);
  const text = templateText(c, body);
  return createIn(c, folderOf(c), name, () => text);
}

/** The templates that are the person's own to change: not those NotesBook makes its own notes from. */
export async function ownTemplates(c: Where) {
  const v = c.vault;
  const used = [v.eventTemplate, v.mediaTemplate].map((t) => slash(t).normalize('NFC').toLowerCase());
  return (await templateChoices(c)).filter((t) => !used.includes(t.template.normalize('NFC').toLowerCase()));
}

export async function copyTemplate(c: C, body: any): Promise<string> {
  const from = (await ownTemplates(c)).find((t) => t.template === body?.template);
  if (!from) throw new NoteError('This template is not in the vault any more. Choose another one.');
  const name = await freeName(c, body?.name);
  const text = await fs.readFile(path.join(c.vaultPath, from.template), 'utf8');
  return createIn(c, folderOf(c), name, () => text);
}
