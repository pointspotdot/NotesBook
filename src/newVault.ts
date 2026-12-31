// SPDX-License-Identifier: GPL-3.0-or-later
// A vault from nothing, for the first run (setup.ts): the folders of the dividers chosen, the templates NotesBook makes
// its notes from, and the habits, all in one language. Obsidian isn't needed: it can open the folder later. Nothing
// that is already there is written over.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import type { Config, Language } from './config.ts';
import { DEFAULT_HABITS, type HabitDef } from './habits.ts';
import { HEALTH } from './healthMonth.ts';
import { texts } from './i18n.ts';
import { type PageKind, setPageKind, saveTemplate, setWindowLanguage } from './notebook.ts';
import { SPIRIT_USES, askedFor, foldersFor } from './notebookTemplates.ts';
import { yaml } from './mediaDetails.ts';
import { noteRequirements, projectTemplate } from './settings/vaultRequirements.ts';
import { TRAINING } from './trainingMonth.ts';
import { EN_PROPERTIES, PT_PROPERTIES } from './vault/propertyNames.ts';
import { DEFAULT_ROLES, type VaultRoles, vaultFile } from './vault/roles.ts';

interface Part {
  id: string;
  icon: string;
  name: Record<Language, string>;
  kind: PageKind;
}
/** The dividers to choose from, in the order they are offered; none is chosen beforehand. The journal is always there. */
export const PARTS: readonly Part[] = [
  { id: 'projects', icon: '🔨', name: { en: 'Projects', pt: 'Projetos' }, kind: 'projects' },
  { id: 'ideas', icon: '💡', name: { en: 'Ideas', pt: 'Ideias' }, kind: 'sheets' },
  { id: 'media', icon: '📚', name: { en: 'Media', pt: 'Media' }, kind: 'shelf' },
  { id: 'people', icon: '👋', name: { en: 'People', pt: 'Pessoas' }, kind: 'people' },
  { id: 'health', icon: '💚', name: { en: 'Health', pt: 'Saúde' }, kind: 'health' },
  { id: 'crafts', icon: '🧶', name: { en: 'Crafts', pt: 'Trabalhos manuais' }, kind: 'crafts' },
  { id: 'recipes', icon: '🍲', name: { en: 'Recipes', pt: 'Receitas' }, kind: 'recipes' },
  { id: 'area', icon: '🤝', name: { en: 'Community', pt: 'Comunidade' }, kind: 'area' },
  { id: 'tabletop', icon: '🎲', name: { en: 'Tabletop', pt: 'RPG' }, kind: 'systems' },
  { id: 'spirit', icon: '🌙', name: { en: 'Spirituality', pt: 'Espiritualidade' }, kind: 'spirit' },
  { id: 'misc', icon: '📌', name: { en: 'Misc', pt: 'Diversos' }, kind: 'misc' },
];
const JOURNAL = { icon: '📅', name: { en: 'Journal', pt: 'Diário' } };

/** The usual habits' words in Portuguese: names and properties. */
const PT_WORDS: Record<string, string> = {
  Read: 'Ler', Water: 'Água', Steps: 'Passos', Exercise: 'Exercício', active: 'ativo', power: 'power',
  read: 'ler', water: 'agua', steps: 'passos', exercise: 'exercicio',
  water_goal: 'objetivo_agua', steps_active: 'passos_ativo', steps_power: 'passos_power', steps_level: 'passos_nivel',
};
/** The habits to choose from: NotesBook's usual ones. */
export const HABITS = DEFAULT_HABITS.map((h) => ({ id: h.property, name: { en: h.name, pt: PT_WORDS[h.name] ?? h.name } }));

/** What spirituality's folders can be for, besides practices and study. */
export const SPIRIT = SPIRIT_USES.map((id, i) => ({ id, name: { en: askedFor('spirit', 'en')[i], pt: askedFor('spirit', 'pt')[i] } }));

/** One of them, in the language. Each can be filled in by hand, so none needs the phone. */
function usualHabit(id: string, language: Language): HabitDef {
  const say = (s: string) => (language === 'pt' ? PT_WORDS[s] ?? s : s);
  const h = structuredClone(DEFAULT_HABITS.find((x) => x.property === id)!);
  h.name = say(h.name);
  h.property = say(h.property);
  if (!h.sources.some((s) => s.kind === 'manual')) h.sources.unshift({ kind: 'manual' });
  if (h.done.when === 'atLeast' && h.done.target) h.done.target.property = say(h.done.target.property);
  for (const l of h.levels ?? []) {
    l.name = say(l.name);
    if (l.min) l.min.property = say(l.min.property);
  }
  if (h.levelProperty) h.levelProperty = say(h.levelProperty);
  return h;
}

/** A habit of one's own, done or not each day: its property is its name in plain letters. */
function ownHabit(name: string, taken: Set<string>): HabitDef | null {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^[_\d]+|_+$/g, '');
  if (!plain) return null;
  let property = plain;
  for (let n = 2; taken.has(property); n++) property = `${plain}_${n}`;
  return { name, property, type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' } };
}

export interface Chosen {
  parts: string[];
  /** The tabletop game to begin with: that divider is by game. */
  game: string;
  /** What is used of SPIRIT: only those folders are made. */
  spirit: string[];
  habits: HabitDef[];
}
type Problem = { field: string; message: string };

/** What was chosen in the setup's steps, checked. */
export function chosenIn(input: any, language: Language): { chosen?: Chosen; errors: Problem[] } {
  const errors: Problem[] = [];
  const list = (v: unknown, most: number): string[] => (Array.isArray(v) && v.length <= most && v.every((x) => typeof x === 'string') ? [...new Set(v as string[])] : []);
  const parts = list(input?.parts, 30).filter((id) => PARTS.some((p) => p.id === id));
  const typed = typeof input?.game === 'string' ? input.game.trim() : '';
  const game = safeName(typed).replace(/^[\s.]+/, '').slice(0, 60).trim();
  if (parts.includes('tabletop') && !game) errors.push({ field: 'game', message: 'Write the name of a game you play, or leave the tabletop games out.' });
  const spirit = list(input?.spirit, 10).filter((id) => SPIRIT.some((s) => s.id === id));
  const habits = list(input?.habits, 30).filter((id) => HABITS.some((h) => h.id === id)).map((id) => usualHabit(id, language));
  // What the day's note has already: its own lists, and the habits' other properties.
  const taken = new Set(['reading', 'watching', 'playing', 'listening', 'making', 'cooking', 'media', ...habits.flatMap((h) => [h.property, `${h.property}_manual`, h.levelProperty ?? ''])]);
  for (const name of list(input?.ownHabits, 20).map((n) => n.replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean)) {
    if (habits.some((h) => h.name.toLowerCase() === name.toLowerCase())) continue;
    const h = ownHabit(name, taken);
    if (!h) {
      errors.push({ field: 'ownHabits', message: 'Give each habit a name with letters.' });
      continue;
    }
    taken.add(h.property);
    habits.push(h);
  }
  return errors.length ? { errors } : { chosen: { parts, game, spirit, habits }, errors };
}

export const folderOf = (p: { icon: string; name: Record<Language, string> }, language: Language) => `${p.icon} ${p.name[language]}`;
const partFolder = (id: string, language: Language) => folderOf(PARTS.find((p) => p.id === id)!, language);

/** Where everything goes in a vault made here. What wasn't chosen is off, so nothing is missing and nothing warns. */
export function rolesFor(chosen: Chosen, language: Language): VaultRoles {
  const pt = language === 'pt';
  const has = (id: string) => chosen.parts.includes(id);
  const t = pt ? 'Modelos' : 'Templates';
  const media = partFolder('media', language);
  const health = partFolder('health', language);
  const training = pt ? 'Treino' : 'Training';
  return {
    ...structuredClone(DEFAULT_ROLES),
    dailyFolder: folderOf(JOURNAL, language),
    dailyTemplate: `${t}/${pt ? 'Dia' : 'Day'}.md`,
    templatesFolder: t,
    inboxFolder: 'Inbox',
    tasksFolder: pt ? '✅ Tarefas' : '✅ Tasks',
    eventTemplate: `${t}/${pt ? 'Evento do calendário' : 'Calendar event'}.md`,
    habitsNote: pt ? 'Hábitos.md' : 'Habits.md',
    homeNote: pt ? 'Início.md' : 'Home.md',
    reviewsFolder: pt ? '📝 Revisões' : '📝 Reviews',
    reviewTemplate: `${t}/${pt ? 'Revisão da semana' : 'Weekly review'}.md`,
    monthReviewTemplate: `${t}/${pt ? 'Revisão do mês' : 'Monthly review'}.md`,
    yearReviewTemplate: `${t}/${pt ? 'Revisão do ano' : 'Yearly review'}.md`,
    mediaFolder: has('media') ? media : '',
    mediaHub: has('media') ? `${media}/Media.md` : '',
    mediaTemplate: has('media') ? `${t}/Media.md` : '',
    peopleFolder: has('people') ? partFolder('people', language) : '',
    trainingLog: { note: `${health}/${training}/YYYY-MM ${training}.md`, template: has('health') ? `${t}/${pt ? 'Mês de treino' : 'Training month'}.md` : '' },
    monthlyNotes: has('health') ? [{ note: `${health}/YYYY-MM ${pt ? 'Saúde' : 'Health'}.md`, template: `${t}/${pt ? 'Mês de saúde' : 'Health month'}.md` }] : [],
    phone: { ...DEFAULT_ROLES.phone, folder: `${health}/${pt ? 'Telemóvel' : 'Phone'}` },
    propertyNames: { ...(pt ? PT_PROPERTIES : EN_PROPERTIES) },
  };
}

const monthTemplate = (section: string) => `# {{date:MMMM YYYY}}\n\n%% vault-sync:start ${section} %%\n%% vault-sync:end ${section} %%\n`;

async function writeNew(c: Pick<Config, 'vaultPath'>, rel: string, text: string): Promise<void> {
  const file = vaultFile(c.vaultPath, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text, { flag: 'wx' }).catch((e) => {
    if (e.code !== 'EEXIST') throw e;
  });
}

/** What only Google needs: the folder of the task lists' notes, and the template of the events' notes. */
export async function makeForGoogle(config: Config): Promise<void> {
  await fs.mkdir(vaultFile(config.vaultPath, config.vault.tasksFolder), { recursive: true });
  const event = noteRequirements(config).find((r) => r.id === 'event-template');
  if (event?.create) await writeNew(config, event.path, event.create);
}

/** Makes the vault's folders and notes, and the notebook's pages for them. Run again, it only adds what is missing. */
export async function makeVault(config: Config, chosen: Chosen): Promise<void> {
  const { language, vault: v } = config;
  const pt = language === 'pt';
  const at = (rel: string) => vaultFile(config.vaultPath, rel);
  const folder = (rel: string) => fs.mkdir(at(rel), { recursive: true });
  const write = (rel: string, text: string) => writeNew(config, rel, text);
  for (const f of [v.dailyFolder, v.templatesFolder, v.inboxFolder]) await folder(f);
  if (config.accounts.length) await makeForGoogle(config);
  for (const p of PARTS) {
    if (!chosen.parts.includes(p.id)) continue;
    const its = folderOf(p, language);
    await folder(its);
    const unused = askedFor(p.kind, language).filter((_, i) => !chosen.spirit.includes(SPIRIT[i].id));
    for (const f of foldersFor(p.kind, language)) if (!unused.includes(f)) await folder(`${its}/${f}`);
  }
  for (const req of noteRequirements(config)) if (req.create && !req.optional) await write(req.path, req.create);
  if (v.trainingLog.template) {
    await folder(path.posix.dirname(v.trainingLog.note));
    await write(v.trainingLog.template, monthTemplate(TRAINING));
  }
  for (const m of v.monthlyNotes) await write(m.template, monthTemplate(HEALTH));
  if (chosen.parts.includes('tabletop')) await write(`${partFolder('tabletop', language)}/${chosen.game}/${chosen.game}.md`, `---\nsystem: ${yaml(chosen.game)}\n---\n# ${chosen.game}\n`);

  await setWindowLanguage(config.stateDir, language);
  // Each page is kept, so an empty divider isn't put behind More.
  await setPageKind(config, v.dailyFolder, 'calendar');
  for (const p of PARTS) if (chosen.parts.includes(p.id)) await setPageKind(config, folderOf(p, language), p.kind);
  if (chosen.parts.includes('projects')) {
    const template = `${v.templatesFolder}/${pt ? 'Projeto' : 'Project'}.md`;
    await write(template, projectTemplate(texts(language), v.dailyFolder));
    await saveTemplate(config.stateDir, partFolder('projects', language), template);
  }
}
