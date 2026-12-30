// SPDX-License-Identifier: GPL-3.0-or-later
// A divider with things made by hand, in folders for projects, patterns, ideas and materials: what is on the go, with
// its photo and the row it's on, what is finished, and the patterns to start from. The row and what to remember are
// lines of the note's "Where I left off".

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import type { Config } from './config.ts';
import { addDays, localDate } from './dates.ts';
import { linkTarget } from './dailyMedia.ts';
import { texts } from './i18n.ts';
import { madeIn, namesProject } from './making.ts';
import { yaml } from './mediaDetails.ts';
import {
  type Chapter, type Cover, type NoteItem, type ProjectItem, type ProjectState, type Where, byName, createIn, entries, fold, folderLabel, isDate,
  linkedNotes, linkTo, mustBeDivider, newestFirst, pictures, projectItem, said, sheetLines,
} from './notebook.ts';
import { inside, itemsOf, under, templateNamed } from './notebookArea.ts';
import { linkName } from './notebookReading.ts';
import { findBook } from './notebookSystems.ts';
import { NoteError } from './noteEditor.ts';
import { LEFT_OFF_HEADING } from './projects.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { dailyNote } from './vault/roles.ts';
import type { Make } from './notebookMakes.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

type C = Where & Pick<Config, 'language'>;

/** The folders, by their names in either language. */
const FOLDERS = {
  projects: /^(projects|projec?tos)$/i,
  patterns: /^(patterns|receitas|moldes|padr[õo]es|esquemas)$/i,
  ideas: /^(ideas|ideias)$/i,
  materials: /^(materials|supplies|materiais)$/i,
};
type Part = keyof typeof FOLDERS;
const last = (rel: string) => path.posix.basename(rel);
const nameOf = (rel: string) => last(rel).replace(/\.(md|pdf)$/i, '');
const label = (rel: string) => folderLabel(last(rel).normalize('NFC')).name;
export const partOf = (folder: string) => (Object.keys(FOLDERS) as Part[]).find((p) => FOLDERS[p].test(label(folder)));
/** How far back the days are read to see when a project was worked on. */
const DAYS = 180;
/** What is made in rows or rounds. */
const IN_ROWS = /croch|knit|tric|malha|tunisian|weav|tecel|loom/i;

/** Whether folders like these are kept for crafts: the projects, with their patterns or materials. */
export const keptAsCrafts = (folders: string[]): boolean => {
  const has = new Set(folders.map(partOf));
  return has.has('projects') && (has.has('patterns') || has.has('materials'));
};

// --- Where I left off ----------------------------------------------------------------------------------------

const ROW = /^(\s*(?:[-*+]\s+)?(?:rows?|rounds?|rows?\s*\/\s*rounds?|carreiras?|voltas?|carreiras?\s*\/\s*voltas?)\s*:)(.*)$/i;
const REMEMBER = /^(\s*(?:[-*+]\s+)?(?:remember|to remember|lembrar|a lembrar|lembra-te|n[ãa]o esquecer)\s*:)(.*)$/i;

export interface LeftOff {
  /** What the row's line says: "12", "12 of 40", or nothing yet. Null when it isn't made in rows. */
  row: string | null;
  remember: string;
}

/** The lines of "Where I left off", with where each one is. */
function leftOffAt(lines: string[]): { from: number; to: number } | null {
  const at = lines.findIndex((l) => LEFT_OFF_HEADING.test(l.trim()));
  if (at < 0) return null;
  const end = lines.findIndex((l, i) => i > at && /^#{1,6}\s/.test(l));
  return { from: at + 1, to: end < 0 ? lines.length : end };
}

export function leftOffIn(text: string): LeftOff {
  const lines = text.split(/\r?\n/);
  const at = leftOffAt(lines);
  const own = at ? lines.slice(at.from, at.to) : [];
  const find = (is: RegExp) => own.map((l) => is.exec(l)?.[2].replace(/%%.*?%%/g, '').trim()).find((v) => v !== undefined);
  return { row: find(ROW) ?? (IN_ROWS.test(said(text, 'craft')) ? '' : null), remember: find(REMEMBER) ?? '' };
}

/** The project's text on another row (`by` more or fewer than it says now, or `row` as given) or with something else to remember. */
export function leftOffSet(text: string, body: { by?: unknown; row?: unknown; remember?: unknown }, language: Config['language']): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const pt = language === 'pt';
  const clean = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '');
  const put = (is: RegExp, name: string, value: (now: string) => string) => {
    let at = leftOffAt(lines);
    if (!at) {
      // Before the first part of the note, or at its end.
      const front = lines[0] === '---' ? lines.indexOf('---', 1) + 1 : 0;
      const first = lines.findIndex((l, i) => i >= front && /^##+\s/.test(l));
      const heading = [`## ${texts(language).leftOff}`, ''];
      if (first < 0) {
        while (lines.length > front && !lines.at(-1)!.trim()) lines.pop();
        lines.push('', ...heading);
      } else lines.splice(first, 0, ...heading);
      at = leftOffAt(lines)!;
    }
    const i = lines.findIndex((l, n) => n >= at.from && n < at.to && is.test(l));
    if (i >= 0) {
      const [, before, now] = is.exec(lines[i])!;
      lines[i] = `${before} ${value(now.trim())}`;
      return;
    }
    // The row goes first, and what to remember after it.
    const row = lines.findIndex((l, n) => n >= at.from && n < at.to && ROW.test(l));
    lines.splice(is === REMEMBER && row >= 0 ? row + 1 : at.from, 0, `${name}: ${value('')}`);
  };
  if (body.by !== undefined || body.row !== undefined) {
    const by = Number(body.by);
    if (body.by !== undefined && (!Number.isInteger(by) || Math.abs(by) > 1000)) throw new NoteError('Write the row as a number.');
    put(ROW, pt ? 'Carreira' : 'Row', (now) => {
      if (body.by === undefined) return clean(body.row, 60);
      const n = /\d+/.exec(now);
      const next = String(Math.max(0, Number(n?.[0] ?? 0) + by));
      // "12 of 40" goes on being of 40.
      return n ? now.slice(0, n.index) + next + now.slice(n.index + n[0].length) : `${next}${now ? ` ${now}` : ''}`;
    });
  }
  if (body.remember !== undefined) put(REMEMBER, pt ? 'Lembrar' : 'Remember', () => clean(body.remember, 300));
  return lines.join(eol);
}

/** The project's text with a photo at the end of its Photos. */
export function withPhoto(text: string, image: string, language: Config['language']): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => /^#{1,6}\s+(photos?|fotos?|fotografias?)\s*$/i.test(l.trim()));
  const link = `![[${image}]]`;
  if (at < 0) return `${text.replace(/(\r?\n)*$/, '')}${eol}${eol}## ${language === 'pt' ? 'Fotografias' : 'Photos'}${eol}${link}${eol}`;
  let end = lines.findIndex((l, i) => i > at && /^#{1,6}\s/.test(l));
  if (end < 0) end = lines.length;
  while (end > at + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, link);
  return lines.join(eol);
}

// --- The page ------------------------------------------------------------------------------------------------

/** What a project follows. */
export type PatternLink = { url: string } | { note: string; name: string } | { book: string; name: string } | { text: string };

export interface Craft extends ProjectItem, LeftOff {
  state: ProjectState;
  craft: string;
  tools: string;
  materials: string;
  forWhom: string;
  pattern: PatternLink | null;
  cover?: Cover;
  /** In how many days it was worked on, as the days say. */
  days: number;
  /** YYYY-MM-DD */
  used: string;
}

export interface Pattern {
  /** Its note or, without one, its PDF. */
  at: string;
  name: string;
  craft: string;
  difficulty: string;
  designer: string;
}

export interface CraftsPage {
  projects: Craft[];
  patterns: Pattern[];
  ideas: (NoteItem & ReturnType<typeof sheetLines>)[];
  materials: NoteItem[];
  /** The divider's own notes. */
  notes: NoteItem[];
  others: Chapter[];
  /** What can be made here. */
  makes: MadeCraft[];
  /** The crafts written in the notes, for the new ones to be spelled alike. */
  crafts: string[];
}

const read = (c: Where, rel: string) => fs.readFile(path.join(c.vaultPath, rel), 'utf8').catch(() => '');
/** A property's words: a link's own ones, and nothing for a tick. */
const words = (text: string, key: string) => {
  const v = said(text, key).replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1');
  return /^(true|false)$/i.test(v) ? '' : v;
};

const about = (text: string) => ({ craft: words(text, 'craft'), tools: words(text, 'tools'), materials: words(text, 'materials'), forWhom: words(text, 'for') });

export async function patternOf(c: Where, note: string, text: string): Promise<PatternLink | null> {
  const v = said(text, 'pattern');
  if (!v) return null;
  // On its own, or as [words](address); an address may have a ")" of its own.
  const web = /^(?:\[[^\]]*\]\((https?:\/\/\S+)\)|(https?:\/\/\S+))$/i.exec(v);
  if (web) return { url: web[1] ?? web[2] };
  const target = linkTarget(v);
  if (target && /\.pdf$/i.test(target)) {
    const book = await findBook(c, target);
    if (book) return { book, name: nameOf(book) };
  } else if (target) {
    const [found] = await linkedNotes(c, note, v);
    if (found) return { note: found.note, name: found.name };
  }
  return { text: words(text, 'pattern') };
}

async function partsOf(c: Where, divider: unknown) {
  const top = await mustBeDivider(c, divider);
  const own = top ? await inside(c.vaultPath, top) : { folders: [], notes: [] };
  return { own, folder: (p: Part) => own.folders.find((f) => partOf(f) === p) };
}

export async function readCrafts(c: C, divider: string, now: Date): Promise<CraftsPage> {
  const today = localDate(now);
  const { own, folder } = await partsOf(c, divider);
  const notesIn = async (p: Part) => (folder(p) ? itemsOf(c.vaultPath, (await under(c.vaultPath, folder(p)!)).notes) : []);
  const dates = Array.from({ length: DAYS }, (_, i) => addDays(today, -i));
  const made = madeIn(dates, await Promise.all(dates.map((d) => read(c, dailyNote(c.vault, d)))));

  const inProjects = await Promise.all((await notesIn('projects')).map(async (n) => ({ ...n, text: await read(c, n.note) })));
  const covers = await pictures(c, inProjects);
  const others: Chapter[] = [];
  const loose = inProjects.filter((n) => !said(n.text, 'status')).map(({ text: _, ...n }) => n);
  if (loose.length) others.push({ name: label(folder('projects')!), notes: loose.sort(newestFirst) });
  const projects = await Promise.all(inProjects.filter((n) => said(n.text, 'status')).map(async (n): Promise<Craft & { at: string }> => {
    const { state, item: { moved, ...shown } } = projectItem(c, n, n.text, made, today);
    const left = leftOffIn(n.text);
    const changed = localDate(new Date(n.changed));
    const mine = made.filter((m) => namesProject(m.item, { note: n.note.replace(/\.md$/i, ''), name: n.name }));
    return {
      ...shown, ...left, state,
      // The row and what to remember have places of their own.
      leftOff: shown.leftOff.filter((l) => !ROW.test(l) && !REMEMBER.test(l)),
      ...about(n.text),
      pattern: await patternOf(c, n.note, n.text),
      ...(covers[n.note] ? { cover: covers[n.note] } : {}),
      days: mine.reduce((all, m) => all + m.days, 0),
      used: moved > changed ? moved : changed, at: n.changed,
    };
  }));
  const newest = (a: Craft & { at: string }, b: Craft & { at: string }) => {
    const day = (p: Craft) => (p.state === 'finished' ? p.finished : undefined) ?? p.used;
    return day(b).localeCompare(day(a)) || b.at.localeCompare(a.at) || byName(a.name, b.name);
  };

  const patternNotes = await Promise.all((await notesIn('patterns')).map(async (n) => ({ n, text: await read(c, n.note) })));
  const pdfs = folder('patterns') ? (await Promise.all([folder('patterns')!, ...(await under(c.vaultPath, folder('patterns')!)).folders].map(async (f) => (await entries(path.join(c.vaultPath, f))).filter((e) => e.isFile() && /\.pdf$/i.test(e.name)).map((e) => `${f}/${e.name}`)))).flat() : [];
  // A PDF with a note of its own is there already.
  const told = fold(patternNotes.map((p) => p.text).join('\n'));
  const patterns: Pattern[] = [
    ...patternNotes.map(({ n, text }) => ({ at: n.note, name: n.name, craft: words(text, 'craft'), difficulty: words(text, 'difficulty'), designer: words(text, 'designer') })),
    ...pdfs.filter((b) => !told.includes(fold(last(b)))).map((b) => ({ at: b, name: nameOf(b), craft: '', difficulty: '', designer: '' })),
  ].sort((a, b) => byName(a.name, b.name));

  for (const f of own.folders.filter((x) => !partOf(x))) {
    const notes = await itemsOf(c.vaultPath, (await under(c.vaultPath, f)).notes);
    if (notes.length) others.push({ name: label(f), notes: notes.sort(newestFirst) });
  }
  const isOwn = (n: NoteItem) => fold(folderLabel(n.name.normalize('NFC')).name) === fold(label(divider));
  return {
    projects: projects.sort(newest).map(({ at: _, ...p }) => p),
    patterns,
    ideas: (await Promise.all((await notesIn('ideas')).map(async (n) => ({ ...n, ...sheetLines(await read(c, n.note), n.name) })))).sort(newestFirst),
    materials: (await notesIn('materials')).sort((a, b) => byName(a.name, b.name)),
    notes: (await itemsOf(c.vaultPath, own.notes)).sort((a, b) => Number(isOwn(b)) - Number(isOwn(a)) || byName(a.name, b.name)),
    others,
    makes: (Object.keys(KINDS) as MadeCraft[]).filter((k) => folder(KINDS[k].part)),
    crafts: [...new Map([...projects.map((p) => p.craft), ...patterns.map((p) => p.craft)].filter(Boolean).map((x) => [fold(x), x])).values()].sort(byName),
  };
}

export interface CraftNote extends LeftOff, Pick<Craft, 'note' | 'name' | 'state' | 'status' | 'started' | 'finished' | 'cover' | 'pattern' | keyof ReturnType<typeof about>> {}

/** What a note that is a craft project shows at its top; null for any other note (a day's `craft` is only a tick). */
export async function craftOf(c: C, note: string, text: string, now: Date): Promise<CraftNote | null> {
  if (!words(text, 'craft') || !said(text, 'status')) return null;
  const name = nameOf(note);
  const { state, item: { status, started, finished } } = projectItem(c, { note, name, changed: now.toISOString() }, text, [], localDate(now));
  const cover = (await pictures(c, [{ note, text }]))[note];
  return {
    note, name, state, status, ...(started ? { started } : {}), ...(finished ? { finished } : {}), ...(cover ? { cover } : {}),
    ...about(text), ...leftOffIn(text), pattern: await patternOf(c, note, text),
  };
}

// --- New ones ------------------------------------------------------------------------------------------------

const KINDS = {
  project: { part: 'projects', template: /^(craft project|projec?to (de )?(craft|manual|artesanato|trabalhos manuais))$/i },
  pattern: { part: 'patterns', template: /^(pattern|receita|molde|padr[ãa]o|esquema)$/i },
  idea: { part: 'ideas', template: /^(craft idea|ideia (de )?(craft|manual))$/i },
} as const;
export type MadeCraft = keyof typeof KINDS;

const own = (language: Config['language']) => {
  const pt = language === 'pt';
  return {
    project: ['---', 'craft: ', `status: ${pt ? 'em curso' : 'in progress'}`, 'pattern: ', 'materials: ', 'tools: ', 'started: "{{date}}"', 'finished: ', 'for: ', '---', '# {{title}}', '', `## ${texts(language).leftOff}`, `${pt ? 'Carreira' : 'Row'}: `, `${pt ? 'Lembrar' : 'Remember'}: `, '', `## ${pt ? 'Notas' : 'Notes'}`, '', `## ${pt ? 'Fotografias' : 'Photos'}`, ''].join('\n'),
    pattern: ['---', 'craft: ', 'designer: ', 'source: ', 'difficulty: ', '---', '# {{title}}', '', `## ${pt ? 'Notas e mudanças' : 'Notes and changes'}`, ''].join('\n'),
    idea: '',
  };
};

const going = (language: Config['language']) => (language === 'pt' ? 'em curso' : 'in progress');

/** What addCraft makes, for the phone app. */
export async function craftMakes(c: C, divider: string): Promise<Make[]> {
  const { folder } = await partsOf(c, divider);
  const out: Make[] = [];
  for (const kind of Object.keys(KINDS) as MadeCraft[]) {
    const dir = folder(KINDS[kind].part);
    if (!dir) continue;
    const template = await templateNamed(c, KINDS[kind].template);
    out.push({ kind, folder: dir, ...(template ? { template } : own(c.language)[kind] ? { templateText: own(c.language)[kind] } : {}), ...(kind === 'project' ? { day: ['started'], need: { status: going(c.language) } } : {}) });
  }
  return out;
}

/** Makes a project, a pattern or an idea in its folder, from its template if there is one. Returns its path. */
export async function addCraft(c: C, body: any, now: Date): Promise<string> {
  const kind = Object.hasOwn(KINDS, String(body?.kind)) ? (body.kind as MadeCraft) : undefined;
  const dir = kind && (await partsOf(c, body.divider)).folder(KINDS[kind].part);
  if (!dir) throw new NoteError('This folder is not in the vault any more.');
  const line = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 300) : '');
  const title = safeName(line(body.title)).replace(/^[\s.]+/, '');
  if (!title) throw new NoteError('Give the note a name.');

  // The pattern: a web address, or one of the vault by its path. A pattern's own address is its source.
  let pattern = '';
  const url = line(body.url);
  if (url) {
    if (!/^https?:\/\/[^\s"<>]+$/i.test(url)) throw new NoteError('Write the whole web address, with https://.');
    pattern = yaml(url);
  } else if (kind === 'project' && line(body.pattern)) {
    const at = String(body.pattern);
    if (/\.pdf$/i.test(at)) pattern = `"[[${await linkName(c, at)}]]"`;
    else {
      const link = /[[\]|#^"\\]/.test(at) ? null : await linkTo(c, at, title);
      if (!link) throw new NoteError('This pattern is not in the vault any more.');
      pattern = `"[[${link}]]"`;
    }
  }
  const file = await templateNamed(c, KINDS[kind].template);
  const template = file ? await read(c, file) : own(c.language)[kind];
  const formats = templateFormats(await fs.readFile(templatesJsonPath(c.vaultPath), 'utf8').catch(() => null));
  const today = localDate(now);
  return createIn(c, dir, title, (name) => {
    const text = fillTemplate(template, { title: name, date: today, now, ...formats });
    if (kind === 'idea') return text;
    const values: Record<string, string> = {};
    if (line(body.craft)) values.craft = yaml(line(body.craft));
    if (pattern) values[kind === 'project' ? 'pattern' : 'source'] = pattern;
    if (kind === 'project') {
      if (line(body.for)) values.for = yaml(line(body.for));
      if (!isDate((readProperty(text, 'started') ?? '').trim())) values.started = today;
      // Without a status it wouldn't be a project.
      if (!readProperty(text, 'status')?.trim()) values.status = going(c.language);
    }
    if (!Object.keys(values).length) return text;
    return setOrAddProperties(text, values) ?? `---\n${Object.entries(values).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${text}`;
  });
}
