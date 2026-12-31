// SPDX-License-Identifier: GPL-3.0-or-later
// What a divider starts with: the template of its new notes, and the folders its page counts on. The template is a
// choice of the window's (notebook.json); the notes there already stay as they are.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { localDate } from './dates.ts';
import { texts } from './i18n.ts';
import { type PageKind, type Where, byName, folderLabel, mustBeDivider, saveTemplate, templatesChosen } from './notebook.ts';
import { inside, under } from './notebookArea.ts';
import { partOf } from './notebookCrafts.ts';
import { spiritPart } from './notebookSpirit.ts';
import { NoteError } from './noteEditor.ts';
import { recipeTemplate } from './recipeTemplate.ts';
import { projectTemplate } from './settings/vaultRequirements.ts';
import { yaml } from './mediaDetails.ts';
import { projectTypes, typeNamed } from './projectTypes.ts';
import { setOrAddProperties } from './vault/frontmatter.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

type C = Where & Pick<Config, 'stateDir' | 'language'>;

/** The project note NotesBook knows by itself, for a vault with no template for one. */
export const OWN_PROJECT = 'project';
/** And the recipe, which a page of recipes starts from when it has no other. */
export const OWN_RECIPE = 'recipe';
/** The text of one of them; null for a template of the vault. */
export const ownTemplate = (template: string, c: Pick<Config, 'language' | 'vault'>): string | null =>
  template === OWN_PROJECT ? projectTemplate(texts(c.language), c.vault.dailyFolder) : template === OWN_RECIPE ? recipeTemplate(c.language, c.vault.dailyFolder) : null;
/** The pages whose "New note" makes a plain one. The others make each kind of note from its own template. */
export const WITH_TEMPLATE: readonly PageKind[] = ['list', 'calendar', 'shelf', 'projects', 'sheets', 'health', 'spirit', 'misc', 'recipes'];
/** The pages a new divider can have. Tasks, health and people show what the settings say, whatever the folder; the tabletop's begins with a game system's note. */
export const NEW_KINDS: readonly PageKind[] = ['list', 'sheets', 'misc', 'projects', 'shelf', 'calendar', 'area', 'crafts', 'recipes', 'spirit'];

/** The folders each page counts on, by the names it knows (notebook.ts, notebookCrafts.ts, notebookSpirit.ts, notebookDecks.ts). */
const FOLDERS: Partial<Record<PageKind, Record<Config['language'], string[]>>> = {
  area: { en: ['Inbox', 'Projects', 'Events', 'Meetings', 'Roles', 'Writing', 'Ideas'], pt: ['Inbox', 'Projetos', 'Eventos', 'Reuniões', 'Papéis', 'Escrita', 'Ideias'] },
  crafts: { en: ['Projects', 'Patterns', 'Ideas', 'Materials'], pt: ['Projetos', 'Receitas', 'Ideias', 'Materiais'] },
  spirit: { en: ['Runes', 'Tarot', 'Oracle cards', 'Wheel of the year', 'Practices', 'Study'], pt: ['Runas', 'Tarot', 'Oráculos', 'Roda do ano', 'Práticas', 'Estudo'] },
};
/** Spirituality's first folders are for what each person uses, or doesn't: they are asked about, and none is chosen beforehand. */
export const SPIRIT_USES = ['runes', 'tarot', 'oracle', 'wheel'] as const;
export const foldersFor = (kind: PageKind, language: Config['language']): string[] => FOLDERS[kind]?.[language === 'pt' ? 'pt' : 'en'] ?? [];
/** Those of a page's folders that are made only when asked for. */
export const askedFor = (kind: PageKind, language: Config['language']): string[] => (kind === 'spirit' ? foldersFor(kind, language).slice(0, SPIRIT_USES.length) : []);

const key = (p: string) => p.split(/[\\/]/).filter(Boolean).join('/').normalize('NFC');

/** The templates to choose from: the ones in the templates folder, without those NotesBook makes its own notes from. */
export async function templateChoices(c: Where): Promise<{ template: string; name: string }[]> {
  const folder = key(c.vault.templatesFolder);
  if (!folder) return [];
  const v = c.vault;
  const own = new Set([v.dailyTemplate, v.reviewTemplate, v.monthReviewTemplate, v.yearReviewTemplate, v.trainingLog.template, ...v.monthlyNotes.map((m) => m.template)].filter(Boolean).map((t) => key(t).toLowerCase()));
  return (await under(c.vaultPath, folder)).notes.filter((n) => !own.has(key(n).toLowerCase()))
    .map((n) => ({ template: n, name: folderLabel(path.posix.basename(n).replace(/\.md$/i, '')).name })).sort((a, b) => byName(a.name, b.name));
}

export async function mustBeTemplate(c: Where, template: unknown): Promise<string> {
  if (template === undefined || template === '') return '';
  if (template === OWN_PROJECT || template === OWN_RECIPE || (await templateChoices(c)).some((t) => t.template === template)) return template as string;
  throw new NoteError('This template is not in the vault any more. Choose another one.');
}

/** The template of a divider's new notes; '' for none. */
export async function chooseTemplate(c: C, folder: unknown, template: unknown): Promise<void> {
  const known = await mustBeDivider(c, folder);
  await saveTemplate(c.stateDir, known, await mustBeTemplate(c, template));
}

/** Makes these of a page's folders in a divider, if they aren't there. */
export async function addFolders(c: C, folder: unknown, kind: unknown, names: unknown): Promise<void> {
  const known = await mustBeDivider(c, folder);
  for (const name of mustBeFolders(c, kind, names)) await fs.mkdir(path.join(c.vaultPath, known, name), { recursive: true });
}
export function mustBeFolders(c: Pick<Config, 'language'>, kind: unknown, names: unknown): string[] {
  const all = foldersFor(kind as PageKind, c.language);
  if (names === undefined) return [];
  if (!Array.isArray(names) || names.some((n) => !all.includes(n))) throw new NoteError('This page has no folder with that name.');
  return names;
}

/** What a folder is on the pages that know theirs by name, whatever the language. An area's can each be an area of its own: they aren't here. */
const PARTS: Partial<Record<PageKind, (folder: string) => string | undefined>> = { crafts: partOf, spirit: spiritPart };
/** The folders each page counts on that these don't have yet. */
const missingFrom = (folders: string[], language: Config['language']): Record<string, string[]> => Object.fromEntries(Object.entries(PARTS).map(([kind, part]) => {
  const has = new Set(folders.map(part));
  return [kind, foldersFor(kind as PageKind, language).filter((name) => !has.has(part(name)))];
}));

/** What Appearance offers for new dividers, for those with no folders yet (`bare`), and for the others (`missing`). */
export async function dividerChoices(c: C, folders: string[]) {
  const own = await Promise.all(folders.filter(Boolean).map(async (f) => [f, (await inside(c.vaultPath, f)).folders] as const));
  return {
    kinds: NEW_KINDS, withTemplate: WITH_TEMPLATE, templates: await templateChoices(c),
    folders: Object.fromEntries((Object.keys(FOLDERS) as PageKind[]).map((k) => [k, foldersFor(k, c.language)])),
    asked: Object.fromEntries((Object.keys(FOLDERS) as PageKind[]).map((k) => [k, askedFor(k, c.language)])), bare: own.filter(([, its]) => !its.length).map(([f]) => f),
    missing: Object.fromEntries(own.filter(([, its]) => its.length).map(([f, its]) => [f, missingFrom(its, c.language)])),
  };
}

/** A new project's text: its kind's own template, or the section's with the kind written in it. */
export async function projectTextFor(c: C, folder: unknown, now: Date, type: unknown): Promise<(name: string) => string> {
  if (!type) return textFor(c, folder, now);
  const its = typeNamed(await projectTypes(c, await mustBeDivider(c, folder)), String(type));
  if (!its) throw new NoteError('This kind of project is not there any more. Choose another one.');
  if (its.template) return textFor(c, null, now, await fs.readFile(path.join(c.vaultPath, its.template), 'utf8'));
  const text = await textFor(c, folder, now, ownTemplate(OWN_PROJECT, c)!);
  return (name) => setOrAddProperties(text(name), { category: yaml(its.name) }) ?? `---\ncategory: ${yaml(its.name)}\n---\n${text(name)}`;
}

/** A new note's text, from the divider's template, or from `none` when it has none. A template that is gone is said, and not taken for none. */
export async function textFor(c: C, folder: unknown, now: Date, none = ''): Promise<(name: string) => string> {
  const chosen = typeof folder === 'string' ? (await templatesChosen(c.stateDir))[folder] : undefined;
  if (!chosen && !none) return () => '';
  let template = chosen ? ownTemplate(chosen, c) : none;
  if (chosen && template === null) {
    const file = await mustBeTemplate(c, chosen).catch(() => {
      throw new NoteError('The template of this section is not in the vault any more. Choose another one in Settings → Appearance.');
    });
    template = await fs.readFile(path.join(c.vaultPath, file), 'utf8');
  }
  const formats = templateFormats(await fs.readFile(templatesJsonPath(c.vaultPath), 'utf8').catch(() => null));
  return (name) => fillTemplate(template!, { title: name, date: localDate(now), now, ...formats });
}
