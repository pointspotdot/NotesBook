// SPDX-License-Identifier: GPL-3.0-or-later
// What is known of the fields at the top of a note besides what it says itself: the template its kind of note starts
// from, a title's statuses and stars, and the ones NotesBook writes. The page reads and changes them (notefields.js);
// the phone app does the same by itself (NoteFields.kt).

import { promises as fs } from 'node:fs';
import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { dividerPages, PLAY_KEYS } from './notebook.ts';
import { makesOf } from './notebookMakes.ts';
import { OWN_PROJECT, OWN_RECIPE, ownTemplate } from './notebookTemplates.ts';
import { kindIn, projectTypes, typeNamed } from './projectTypes.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import { readProperty } from './vault/frontmatter.ts';
import { NAME_KEYS } from './vault/propertyNames.ts';
import { vaultFile } from './vault/roles.ts';

export interface KnownFields {
  /** The text its kind of note starts from: its fields can be added to one that hasn't them. */
  template: string;
  /** By property, what it takes. */
  about: Record<string, { kind: 'stars' | 'date' | 'choice'; options?: string[] }>;
  /** The ones NotesBook writes. */
  own: string[];
  /** The one for stars. */
  rating: string;
  /** Of a project: the kinds it can be, each with the text its notes start from when it has one. */
  types?: { name: string; text?: string }[];
}

/** By type (book, film, series, game, ttrpg, music, podcast, artist, other): which of the statuses' words it takes. */
const WORD = [0, 1, 1, 2, 2, 3, 3, 3, -1];

/** `text`: the note as it is now. */
export async function knownFields(c: Config, note: string, text: string): Promise<KnownFields> {
  const t = texts(c.language);
  const keys = mediaKeys(t);
  const names = c.vault.propertyNames;
  const has = (key: string) => readProperty(text, key) !== undefined;
  const out: KnownFields = { template: '', about: {}, own: has(names.eventId) || has(names.eventStatus) ? NAME_KEYS.map((k) => names[k]) : [], rating: keys.rating };
  const read = (rel: string) => fs.readFile(vaultFile(c.vaultPath, rel.replace(/(\.md)?$/i, '.md')), 'utf8').catch(() => '');
  const folder = note.includes('/') ? note.split('/')[0] : '';
  const page = (await dividerPages(c)).find((d) => d.folder === folder);
  const play = /^["']?liveplay["']?$/i.test((readProperty(text, 'type') ?? '').trim());
  if (play || page?.kind === 'shelf') {
    const k = play ? PLAY_KEYS : keys;
    const type = mediaType(readProperty(text, keys.type) ?? '', t);
    const word = play ? 1 : type === null ? -1 : WORD[t.mediaTypes.indexOf(type)] ?? -1;
    const s = t.mediaStatus;
    const of = (all: string[]) => (word < 0 ? all : [all[word]]);
    out.about = { [k.rating]: { kind: 'stars' }, [k.start]: { kind: 'date' }, [k.end]: { kind: 'date' }, [k.status]: { kind: 'choice', options: [s.want, ...of(s.now), ...of(s.done), s.dropped] } };
    out.rating = k.rating;
    out.template = play ? t.liveplayTemplate.join('\n')
      : (c.vault.mediaTemplate.trim() && (await read(c.vault.mediaTemplate.trim()))) || `---\n${t.mediaProperties.map(([key, v]) => `${key}: ${v}`).join('\n')}\n---\n`;
  } else if (page && (page.template || page.kind === 'recipes')) {
    const its = page.template || OWN_RECIPE;
    out.template = ownTemplate(its, c) ?? await read(its);
  } else if (page) {
    const make = (await makesOf(c, folder, page.kind)).filter((m) => note.startsWith(`${m.folder}/`)).sort((a, b) => b.folder.length - a.folder.length)[0];
    out.template = make?.templateText ?? (make?.template ? await read(make.template) : '');
  }
  if (page?.kind === 'projects' && has('status')) {
    const types = await projectTypes(c, folder);
    out.types = await Promise.all(types.map(async (x) => ({ name: x.name, ...(x.template ? { text: (await read(x.template)).replace(/\r\n/g, '\n') } : {}) })));
    const its = typeNamed(types, kindIn(text))?.name;
    out.template = out.types.find((x) => x.name === its)?.text ?? (out.template || ownTemplate(OWN_PROJECT, c)!);
    out.about.category = { kind: 'choice', options: ['', ...types.map((x) => x.name)] };
  }
  out.template = out.template.replace(/\r\n/g, '\n');
  return out;
}
