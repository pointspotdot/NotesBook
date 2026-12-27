// SPDX-License-Identifier: GPL-3.0-or-later
// The sections' colours in Obsidian's list of files, when it's asked for: a CSS snippet of NotesBook's own, kept as the
// colours are, and turned on once. Turned off in Obsidian afterwards, it stays off.

import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { coloursInObsidian, dividerPages, setColoursInObsidian } from './notebook.ts';
import { NoteError } from './noteEditor.ts';
import { openInObsidian, type World } from './obsidian.ts';

const NAME = 'notesbook-sections';
/** Grey, and the colours by their number, in the light theme and in the dark one: the same as notebook.css (a test checks it). */
export const SHADES: [string, string][] = [
  ['#b3aca6', '#4f4a47'], ['#b3c0d6', '#4c5a70'], ['#e79ab0', '#8a4159'], ['#c9a184', '#74513a'], ['#f0a870', '#8a5424'], ['#93bb94', '#47694a'],
  ['#e6bd66', '#7d6127'], ['#7fbdb8', '#2f6a66'], ['#bda3d1', '#68507d'], ['#87b0d0', '#3c6280'], ['#b5b98c', '#5b5f36'],
];

type C = Parameters<typeof dividerPages>[0];
const at = (vault: string, file: string) => path.join(vault, '.obsidian', file);
/** A name in a CSS string, whatever is in it. */
const quoted = (s: string) => `"${s.replace(/["\\\n\r\f]/g, (x) => `\\${x.charCodeAt(0).toString(16)} `)}"`;

export function colourCss(sections: { folder: string; colour: number }[]): string {
  return [
    "/* Made by NotesBook: the sections' colours, chosen in Settings → Appearance. It's written again when they change. */",
    '.nav-folder-title[data-path] { --notesbook-section: transparent; }',
    ...sections.filter((d) => d.folder).flatMap(({ folder, colour }) => {
      const its = `.nav-folder-title[data-path=${quoted(folder)}]`;
      const [light, dark] = SHADES[colour];
      return [`.theme-light ${its} { --notesbook-section: ${light}; }`, `.theme-dark ${its} { --notesbook-section: ${dark}; }`,
        `${its} { box-shadow: inset 5px 0 0 var(--notesbook-section); background-color: color-mix(in srgb, var(--notesbook-section) 30%, transparent); }`];
    }), '',
  ].join('\n');
}

/** Writes the snippet as the colours are now, and turns it on when Obsidian is closed, or it would undo that. */
export async function writeSectionColours(c: C, world: World): Promise<void> {
  const is = await coloursInObsidian(c.stateDir);
  if (!is || !existsSync(at(c.vaultPath, ''))) return;
  const file = at(c.vaultPath, `snippets/${NAME}.css`);
  const css = colourCss(await dividerPages(c));
  if ((await fs.readFile(file, 'utf8').catch(() => null)) !== css) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, css);
  }
  if (is === 'waiting' && !(await openInObsidian(c.vaultPath, world)) && (await turned(c, true))) await setColoursInObsidian(c.stateDir, 'on');
}

/** Turns the snippet on or off in Obsidian's settings, with a copy of them as they were. False when they can't be read. */
async function turned(c: C, on: boolean): Promise<boolean> {
  const file = at(c.vaultPath, 'appearance.json');
  const text = await fs.readFile(file, 'utf8').catch((e) => (e.code === 'ENOENT' ? null : undefined));
  if (text === undefined) return false;
  let its: any = {};
  try {
    if (text !== null) its = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return false;
  }
  if (!its || typeof its !== 'object' || Array.isArray(its)) return false;
  const now: unknown[] = Array.isArray(its.enabledCssSnippets) ? its.enabledCssSnippets : [];
  if (now.includes(NAME) === on) return true;
  if (text !== null) {
    const copy = path.join(c.stateDir, 'backups', new Date().toISOString().replace(/[:.]/g, '-'), '.obsidian', 'appearance.json');
    await fs.mkdir(path.dirname(copy), { recursive: true });
    await fs.writeFile(copy, text);
  }
  await fs.writeFile(file, JSON.stringify({ ...its, enabledCssSnippets: on ? [...now, NAME] : now.filter((s) => s !== NAME) }, null, 2));
  return true;
}

/** How it is, for the page; null when the vault isn't one of Obsidian's. */
export async function sectionColours(c: Pick<Config, 'vaultPath' | 'stateDir'>): Promise<'on' | 'waiting' | 'off' | null> {
  return existsSync(at(c.vaultPath, '')) ? ((await coloursInObsidian(c.stateDir)) ?? 'off') : null;
}

export async function showSectionColours(c: C, on: unknown, world: World): Promise<void> {
  if (typeof on !== 'boolean') throw new NoteError('Say whether Obsidian shows the colours.');
  if (on) {
    await setColoursInObsidian(c.stateDir, 'waiting');
    return writeSectionColours(c, world);
  }
  await setColoursInObsidian(c.stateDir, null);
  await fs.rm(at(c.vaultPath, `snippets/${NAME}.css`), { force: true });
  // Without its file it does nothing; the name goes too, when Obsidian wouldn't write it back.
  if (!(await openInObsidian(c.vaultPath, world))) await turned(c, false);
}
