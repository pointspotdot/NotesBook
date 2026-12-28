// SPDX-License-Identifier: GPL-3.0-or-later
// What each divider's page makes, and from which template, for the phone app to make the same notes with the PC off
// (NotesBook.json's `makes`). Each page's own is beside what makes it here; test/newNotes.test.ts holds them together.

import type { Config } from './config.ts';
import { mediaNotes } from './mediaDetails.ts';
import { ARTIST, folderFor } from './mediaLink.ts';
import type { PageKind } from './notebook.ts';
import { areaMakes } from './notebookArea.ts';
import { craftMakes } from './notebookCrafts.ts';
import { healthMakes } from './notebookHealth.ts';
import { peopleMakes } from './notebookPeople.ts';
import { spiritMakes } from './notebookSpirit.ts';
import { systemMakes } from './notebookSystems.ts';
import { TEXTS, texts } from './i18n.ts';
import { mediaKeys } from './settings/vaultRequirements.ts';
import { VaultIO } from './vault/io.ts';
import { vaultFile } from './vault/roles.ts';

/** A kind of note, and how it's made. The properties are set after the template is filled in, in this order. */
export interface Make {
  /** Its name is the app's: "project", "session", "book"… */
  kind: string;
  /** What it's of, when a divider has more than one of them: an area, a game. */
  group?: string;
  /** Where it goes; made when it isn't there. */
  folder: string;
  /** A note of the vault, or a text of NotesBook's own; neither: an empty note. */
  template?: string;
  templateText?: string;
  /** Its day goes before its name, and is asked for. */
  dated?: boolean;
  /** The name to begin with. */
  title?: string;
  /** Never a second one with the same name. */
  once?: boolean;
  /** Properties with a value, whatever the template says; the value is filled in like a template. */
  set?: Record<string, string>;
  /** The ones that say its day, set when the template hasn't. */
  day?: string[];
  /** The ones it can't be without: added, or filled in when empty. */
  need?: Record<string, string>;
  /** The ones filled in only when the template has them empty. */
  fill?: Record<string, string>;
  /** The one for its day's moon, and the names of the phases, from the new moon. */
  moon?: { key: string; names: string[] };
  /** An appointment: the properties of its hour and its place, and what keeps it out of the calendar they go to. */
  visit?: { time: string; place: string; calendar?: { name: string; key: string; no: string } };
}

/** A title of each type, where most of that type are. An artist has a folder of their own, which is the PC's to make. */
async function mediaMakes(c: Config): Promise<Make[]> {
  if (!c.vault.mediaFolder) return [];
  const t = texts(c.language);
  // Each note is read once, for all the types.
  const files = new Map<string, Promise<string | null>>();
  const own = new VaultIO(true, () => {});
  const io = Object.assign(Object.create(own) as VaultIO, { read: (f: string) => files.get(f) ?? files.set(f, own.read(f)).get(f)! });
  const notes = await mediaNotes(c);
  const file = c.vault.mediaTemplate.trim().replace(/\\/g, '/').replace(/(\.md)?$/i, '.md');
  const from = file !== '.md' && (await io.read(vaultFile(c.vaultPath, file))) !== null ? { template: file }
    : { templateText: `---\n${t.mediaProperties.map(([key, v]) => `${key}: ${v}`).join('\n')}\n---\n# {{title}}\n` };
  const out: Make[] = [];
  for (const [i, kind] of TEXTS.en.mediaTypes.entries()) {
    if (i !== ARTIST) out.push({ kind, folder: await folderFor(c, io, i, notes), ...from, once: true, set: { [mediaKeys(t).type]: t.mediaTypes[i] } });
  }
  return out;
}

/** What a divider's page makes besides a plain note; nothing for the pages without kinds of their own. */
export async function makesOf(c: Config, divider: string, page: PageKind): Promise<Make[]> {
  if (!divider) return [];
  switch (page) {
    case 'area': return areaMakes(c, divider);
    case 'crafts': return craftMakes(c, divider);
    case 'health': return healthMakes(c, divider);
    case 'people': return peopleMakes(c);
    case 'spirit': return spiritMakes(c, divider);
    case 'systems': return systemMakes(c, divider);
    case 'shelf': return mediaMakes(c);
    default: return [];
  }
}
