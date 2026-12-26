// SPDX-License-Identifier: GPL-3.0-or-later
// A new game in a system's folder, from the Kit template; and the oracle of one played alone: a note or a PDF that
// answers in the game master's place, said in the game's `oracle` property.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import type { Config } from './config.ts';
import { localDate } from './dates.ts';
import { texts } from './i18n.ts';
import { yaml } from './mediaDetails.ts';
import { type Where, byName, createIn, entries, isSystem, linkedNotes, mustBeDivider, said } from './notebook.ts';
import { inside, under } from './notebookArea.ts';
import { linkName } from './notebookReading.ts';
import { type Game, CHARACTERS, RULES, SESSIONS, gone, isKept, knownSystem, label, last, layout, makesOfNew, nameOf, oracleOf, read, templatesOf } from './notebookSystems.ts';
import { NoteError } from './noteEditor.ts';
import type { Make } from './notebookMakes.ts';
import { oracleNote } from './oracle.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

type C = Where & Pick<Config, 'language'>;
const TOOLS = /^(tools|ferramentas)$/i;

export interface OracleChoice {
  /** Its path in the vault, a note's or a PDF's. */
  at: string;
  name: string;
  folder: string;
}

const oracleName = (system: string, pt: boolean) => (pt ? `Oráculo de ${last(system)}` : `${last(system)} oracle`);

/** What can be a game's oracle: the notes that are one or that are in a system's Tools folder, and the PDFs. */
export async function oracles(c: C, divider: unknown, system: unknown): Promise<{ notes: OracleChoice[]; pdfs: OracleChoice[]; simple: string | null }> {
  const own = await knownSystem(c, divider, system);
  const top = await mustBeDivider(c, divider);
  const all = await under(c.vaultPath, top);
  const as = (at: string): OracleChoice => ({ at, name: last(at).replace(/\.(md|pdf)$/i, ''), folder: at.split('/').slice(1, -1).filter((f) => f !== '_files').join(' / ') });
  // This system's own first.
  const nearest = (a: OracleChoice, b: OracleChoice) => Number(b.at.startsWith(`${own}/`)) - Number(a.at.startsWith(`${own}/`)) || byName(a.name, b.name);
  const notes: string[] = [];
  for (const n of all.notes) {
    const tool = n.split('/').slice(0, -1).some((f) => TOOLS.test(label(f)));
    if (tool || /^(oracle|or[áa]culo)$/i.test(said(await read(c, n), 'type'))) notes.push(n);
  }
  const pdfs = (await Promise.all([top, ...all.folders].map(async (f) => (await entries(path.join(c.vaultPath, f))).filter((e) => e.isFile() && /\.pdf$/i.test(e.name)).map((e) => `${f}/${e.name}`)))).flat();
  const simple = oracleName(own, c.language === 'pt');
  return { notes: notes.map(as).sort(nearest), pdfs: pdfs.map(as).sort(nearest), simple: notes.some((n) => nameOf(n) === simple) ? null : simple };
}

/** The `oracle` property's value for a choice: `new` makes the simple one, `none` says that the game needs none. */
async function oracleSaid(c: C, divider: unknown, system: string, choice: unknown): Promise<string> {
  const pt = c.language === 'pt';
  if (choice === 'none') return pt ? 'nenhum' : 'none';
  const all = await oracles(c, divider, system);
  if (choice === 'new') {
    const name = oracleName(system, pt);
    if (all.simple) {
      return `"[[${nameOf(await createIn(c, await toolsOf(c, system), name, (n) => oracleNote(n, c.language)))}]]"`;
    }
    return `"[[${name}]]"`;
  }
  if (all.pdfs.some((p) => p.at === choice)) return `"[[${await linkName(c, choice)}]]"`;
  const note = all.notes.find((n) => n.at === choice);
  if (!note) throw new NoteError('This oracle is not in the vault any more.');
  // With its folders when another note has its name.
  const [found] = await linkedNotes(c, '', `[[${note.name}]]`);
  return `"[[${found?.note === note.at ? note.name : note.at.replace(/\.md$/i, '')}]]"`;
}

const put = (text: string, values: Record<string, string>) =>
  setOrAddProperties(text, values) ?? (/^---\r?\n/.test(text) ? text : `---\n${Object.entries(values).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${text}`);

const kitOf = async (c: C) => (await templatesOf(c)).find((t) => /^kit$/i.test(t.name));
/** What a new game's folders are called: as in the system's other games ("Investigators"), when they have one. */
async function foldersLike(c: C, games: { folder: string }[]): Promise<string[]> {
  const pt = c.language === 'pt';
  const others = (await Promise.all(games.map((g) => inside(c.vaultPath, g.folder)))).flatMap((g) => g.folders).map(last);
  const like = (is: RegExp, otherwise: string) => others.find((f) => is.test(label(f))) ?? otherwise;
  return [like(SESSIONS, pt ? 'Sessões' : 'Sessions'), like(CHARACTERS, pt ? 'Personagens' : 'Characters')];
}
/** Where a system's simple oracle goes. */
async function toolsOf(c: C, system: string): Promise<string> {
  const pt = c.language === 'pt';
  const rules = (await inside(c.vaultPath, system)).folders.find((f) => RULES.test(label(f))) ?? `${system}/${pt ? 'Regras' : 'Rules'}`;
  return (await inside(c.vaultPath, rules)).folders.find((f) => TOOLS.test(label(f))) ?? `${rules}/${pt ? 'Ferramentas' : 'Tools'}`;
}

/** What the phone app needs to make a game as addGame() does: the systems that take one, and the simple oracle's text. */
export interface NewGames {
  /** With {{title}} for its name. */
  oracleText: string;
  /** A note of the vault, or a text of NotesBook's own. */
  template?: string;
  templateText?: string;
  systems: { folder: string; /** A new game's own. */ folders: string[]; oracle: { name: string; folder: string };
    /** What the new game makes in its turn, until the PC has seen it; its name goes where {{game}} is. */
    makes: Make[] }[];
}
export async function newGames(c: C, divider: string): Promise<NewGames | null> {
  const systems: NewGames['systems'] = [];
  for (const folder of (await inside(c.vaultPath, divider)).folders) {
    if (!(await isSystem(c, folder))) continue;
    const { games, alone } = await layout(c, folder);
    if (alone) continue;
    const folders = await foldersLike(c, games);
    systems.push({ folder, folders, makes: await makesOfNew(c, folder, folders), oracle: { name: oracleName(folder, c.language === 'pt'), folder: await toolsOf(c, folder) } });
  }
  if (!systems.length) return null;
  const kit = await kitOf(c);
  return { oracleText: oracleNote('{{title}}', c.language), ...(kit ? { template: kit.note } : { templateText: texts(c.language).kitTemplate.join('\n') }), systems };
}

/** Makes a game: its folder, its note, and the folders for its sessions and characters. Returns the note's path. */
export async function addGame(c: C, body: any, now: Date): Promise<string> {
  const system = await knownSystem(c, body?.divider, body?.system);
  const { games, alone } = await layout(c, system);
  // One more game inside a system that is a single game would make it another thing.
  if (alone) throw gone();
  const name = safeName(typeof body.title === 'string' ? body.title : '').replace(/^[\s.]+/, '');
  if (!name) throw new NoteError('Give the game a name.');
  if (body.play !== 'solo' && body.play !== 'campaign') throw new NoteError('Choose how it is played.');
  if (isKept(name)) throw new NoteError('This name is for another kind of folder: choose another one.');
  // Its sessions and characters link to it by its name.
  const folder = `${system}/${name}`;
  if ((await linkedNotes(c, '', `[[${name}]]`)).length || (await fs.stat(path.join(c.vaultPath, folder)).catch(() => null))) throw new NoteError('There is already a note or a folder with this name: choose another one.');
  const template = (await kitOf(c))?.text ?? texts(c.language).kitTemplate.join('\n');
  const formats = templateFormats(await fs.readFile(templatesJsonPath(c.vaultPath), 'utf8').catch(() => null));
  const oracle = body.play === 'solo' && body.oracle ? await oracleSaid(c, body.divider, system, body.oracle) : null;
  const folders = await foldersLike(c, games);
  const note = await createIn(c, folder, name, () => {
    const text = fillTemplate(template, { title: name, date: localDate(now), now, ...formats });
    const values: Record<string, string> = { play: body.play };
    if (!readProperty(text, 'system')?.trim()) values.system = yaml(last(system));
    if (oracle) values.oracle = oracle;
    return put(text, values);
  });
  for (const f of folders) await fs.mkdir(path.join(c.vaultPath, folder, f), { recursive: true });
  return note;
}

/** Chooses the oracle of a game there already: its note, and what its `oracle` will say. */
export async function chooseOracle(c: C, body: any): Promise<{ note: string; change: (text: string) => string }> {
  const system = await knownSystem(c, body?.divider, body?.system);
  const game = (await layout(c, system)).games.find((g) => g.folder === body.game);
  if (!game) throw gone();
  const oracle = await oracleSaid(c, body.divider, system, body.oracle);
  return { note: game.note, change: (text) => put(text, { oracle }) };
}

export interface NoteOracle {
  oracle: Game['oracle'];
  /** The game the note is of, as chooseOracle() takes it; `own`: the note is the game's own. */
  game: { divider: string; system: string; game: string; own: boolean } | null;
}

/** The oracle to have at hand in a note: its game's, whether the note is the game's own, is in its folder, or links to it. */
export async function oracleFor(c: C, note: string, text: string): Promise<NoteOracle> {
  const linked = ['kit', 'game', 'campaign'].map((k) => readProperty(text, k) ?? '').filter((v) => v.includes('[[')).join(' ');
  for (const at of [note, ...(linked ? await linkedNotes(c, note, linked) : []).map((n) => n.note)]) {
    const [divider, name, ...rest] = at.split('/');
    const system = `${divider}/${name}`;
    if (!rest.length || !(await isSystem(c, system))) continue;
    const { games, alone } = await layout(c, system);
    const game = games.find((g) => g.note === at || at.startsWith(`${g.folder}/`));
    if (!game) continue;
    const own = game.note === note;
    const oracle = await oracleOf(c, game.note, own ? text : await read(c, game.note), alone);
    // Not in the oracle itself.
    if (oracle && oracle !== 'ask' && 'note' in oracle && oracle.note === note) break;
    return { oracle, game: alone ? null : { divider, system, game: game.folder, own } };
  }
  return { oracle: null, game: null };
}
