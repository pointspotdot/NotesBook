// SPDX-License-Identifier: GPL-3.0-or-later
// The kinds a project can be (its `category`): each is a template of the vault with a status and that category written
// in it, so Obsidian's Templates plugin makes the same note. The ones only written in projects count too. A new kind
// starts from a shape: what a piece of writing, a course or a thing made in rows needs to keep.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { yaml } from './mediaDetails.ts';
import { byName, createIn, fold, folderLabel, mustBeDivider, plain, type Where } from './notebook.ts';
import { under } from './notebookArea.ts';
import { NoteError } from './noteEditor.ts';
import { templateChoices } from './notebookTemplates.ts';
import { UPDATES_HEADING } from './projects.ts';
import { projectTemplate } from './settings/vaultRequirements.ts';
import { readProperty } from './vault/frontmatter.ts';

type C = Where & Pick<Config, 'language'>;

export interface ProjectType {
  name: string;
  /** What its projects start from; none for a kind that is only written in some of them. */
  template?: string;
}

/** The fields (with ": day" for a date), the lines of "Where I left off" and the parts (after a colon, a part's first line). */
type Shape = [name: string, fields: string[], leftOff: string[], parts: string[]];
const UPDATES = '*updates';
const SHAPES: Record<string, { en: Shape; pt: Shape }> = {
  writing: {
    en: ['Writing', ['format', 'word_goal', 'deadline: day'], ['Chapter or scene', 'Remember'], ['Idea', 'Outline', 'Draft', 'Notes']],
    pt: ['Escrita', ['formato', 'meta_de_palavras', 'prazo: day'], ['Capítulo ou cena', 'Lembrar'], ['Ideia', 'Estrutura', 'Rascunho', 'Notas']],
  },
  course: {
    en: ['Course', ['teacher', 'link', 'deadline: day'], ['Lesson', 'Remember'], ['Lessons:- [ ] Lesson 1', 'Notes', 'To practise']],
    pt: ['Curso', ['quem_dá', 'ligação', 'prazo: day'], ['Aula', 'Lembrar'], ['Aulas:- [ ] Aula 1', 'Apontamentos', 'Para praticar']],
  },
  yarn: {
    en: ['Crochet and knitting', ['pattern', 'yarn', 'needle', 'for'], ['Row', 'Remember'], ['Materials', UPDATES, 'Photos']],
    pt: ['Croché e tricô', ['receita', 'fio', 'agulha', 'para_quem'], ['Carreira', 'Lembrar'], ['Materiais', UPDATES, 'Fotos']],
  },
  painting: {
    en: ['Painting', ['technique', 'surface', 'size'], ['Step', 'Remember'], ['References', 'Colours used', UPDATES, 'Photos']],
    pt: ['Pintura', ['técnica', 'suporte', 'tamanho'], ['Passo', 'Lembrar'], ['Referências', 'Cores usadas', UPDATES, 'Fotos']],
  },
  woodwork: {
    en: ['Woodwork', ['wood', 'measures', 'place'], ['Step', 'Remember'], ['Materials', 'Cut list', UPDATES, 'Photos']],
    pt: ['Marcenaria', ['madeira', 'medidas', 'para_onde'], ['Passo', 'Lembrar'], ['Materiais', 'Lista de cortes', UPDATES, 'Fotos']],
  },
  simple: {
    en: ['Simple', [], ['Step', 'Remember'], [UPDATES, 'Notes', 'Photos']],
    pt: ['Simples', [], ['Passo', 'Lembrar'], [UPDATES, 'Notas', 'Fotos']],
  },
};
const shapeIn = (id: string, language: Config['language']): Shape => SHAPES[id][language === 'pt' ? 'pt' : 'en'];

/** What the window shows of each shape. */
export function shapes(language: Config['language']) {
  const updates = texts(language).projectTemplate.find((l) => UPDATES_HEADING.test(l))!.replace(/^#+\s*/, '');
  return Object.keys(SHAPES).map((id) => {
    const [name, fields, leftOff, parts] = shapeIn(id, language);
    return { id, name, fields: fields.map((f) => f.split(':')[0].replaceAll('_', ' ')), leftOff, parts: parts.map((p) => (p === UPDATES ? updates : p.split(':')[0])) };
  });
}

/** The template of a kind with this shape: the simple project's properties, headings and days, with what is its own. */
export function shapeText(c: Pick<C, 'language' | 'vault'>, id: string, name: string): string {
  const [, fields, leftOff, parts] = shapeIn(id, c.language);
  const base = projectTemplate(texts(c.language), c.vault.dailyFolder).split('\n');
  const close = base.indexOf('---', 1);
  const props = base.slice(1, close);
  const heading = (from: number) => base.findIndex((l, i) => i > from && l.startsWith('## '));
  const updatesAt = base.findIndex((l) => UPDATES_HEADING.test(l));
  const daysAt = c.vault.dailyFolder ? base.findLastIndex((l) => l.startsWith('## ')) : base.length;
  const about = /^%% (.*) %%$/.exec(base.find((l) => l.startsWith('%% '))!)![1].split(' · ').slice(1);
  const day = c.language === 'pt' ? 'AAAA-MM-DD' : 'YYYY-MM-DD';
  const dates = fields.filter((f) => f.endsWith(': day')).map((f) => `${f.split(':')[0]}: ${day}`);
  const at = props.findIndex((l) => l.startsWith('started:'));
  return [
    '---', ...props.slice(0, at).map((l) => (l.startsWith('category:') ? `category: ${yaml(name)}` : l)), ...fields.map((f) => `${f.split(':')[0]}: `), ...props.slice(at), '---',
    '# {{title}}', '', `%% ${[...about, ...dates].join(' · ')} %%`, '',
    base[heading(close)], ...leftOff.map((l) => `${l}: `), '',
    ...parts.flatMap((p) => {
      if (p === UPDATES) return base.slice(updatesAt, heading(updatesAt));
      const [title, line] = p.split(/:(.*)/);
      return [`## ${title}`, ...(line ? [line] : []), ''];
    }),
    ...base.slice(daysAt),
  ].join('\n');
}

/** A project's kind, as it is said; '' without one, or in a note that isn't a project. */
export const kindIn = (text: string): string => {
  const kind = readProperty(text, 'status') === undefined ? '' : plain((readProperty(text, 'category') ?? '').trim().replace(/^(["'])(.*)\1$/, '$2'));
  return kind.includes('{{') ? '' : kind;
};

/** The kinds a section's projects can be: the ones with a template, and those its projects say. */
export async function projectTypes(c: Where, folder: string): Promise<ProjectType[]> {
  const read = (note: string) => fs.readFile(path.join(c.vaultPath, note), 'utf8').catch(() => '');
  const found = new Map<string, ProjectType>();
  for (const t of await Promise.all((await templateChoices(c)).map(async ({ template }) => ({ name: kindIn(await read(template)), template })))) {
    if (t.name && !found.has(fold(t.name))) found.set(fold(t.name), t);
  }
  if (folder) {
    for (const name of await Promise.all((await under(c.vaultPath, folder)).notes.map(async (n) => kindIn(await read(n))))) {
      if (name && !found.has(fold(name))) found.set(fold(name), { name });
    }
  }
  return [...found.values()].sort((a, b) => byName(a.name, b.name));
}

/** The one with this name, whatever its capitals. */
export const typeNamed = (types: ProjectType[], name: string): ProjectType | undefined => types.find((t) => fold(t.name) === fold(name));

/** Adds a kind, with a template of its own. */
export async function addProjectType(c: C, body: any): Promise<ProjectType> {
  await mustBeDivider(c, body?.folder);
  const name = typeof body?.name === 'string' ? body.name.replace(/\s+/g, ' ').trim().slice(0, 40).trim() : '';
  if (!/^[\p{L}\p{N}][^[\]{}|#%<>"\\:]*$/u.test(name)) throw new NoteError('Give the kind of project a name, with letters and numbers.');
  if (typeof body.shape !== 'string' || !Object.hasOwn(SHAPES, body.shape)) throw new NoteError('Choose what its notes are like.');
  const same = typeNamed(await projectTypes(c, body.folder), name);
  if (same?.template) throw new NoteError('There is already a kind of project with this name.');
  const folder = c.vault.templatesFolder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!folder) throw new NoteError('Choose the folder of your templates first, in Settings → Advanced → Folders and notes.');
  // One that was only written in projects stays as it is written there.
  const says = same?.name ?? name;
  const template = await createIn(c, folder, `${c.language === 'pt' ? 'Projeto' : 'Project'} - ${safeName(folderLabel(says).name)}`, () => shapeText(c, body.shape, says));
  return { name: says, template };
}
