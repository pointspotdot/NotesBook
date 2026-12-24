// SPDX-License-Identifier: GPL-3.0-or-later
// A note read with a PDF beside it: the note's `source` property names the PDF, as a kit's does, and `page` is where
// the reading is. A note about a book on paper can keep its page too.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { detailKeys } from './mediaDetails.ts';
import { type Where, byName, entries, fold } from './notebook.ts';
import { findBook } from './notebookSystems.ts';
import { NoteError } from './noteEditor.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import { safeName } from './capture.ts';
import { readListProperty, readProperty, setOrAddProperties } from './vault/frontmatter.ts';

/** The biggest PDF that can be brought in from the computer. */
export const MAX_PDF = 300_000_000;
/** Where a note's PDF is said. The second one is for a note whose `source` is something else (a web address, say). */
const KEYS = ['source', 'pdf'] as const;
const PDF = /^!?\[{0,2}([^[\]|#:]+\.pdf)(?:#[^\]|]*)?(?:\|[^\]]*)?\]{0,2}$/i;

const pageKey = (language: Config['language']) => (language === 'pt' ? 'pagina' : 'page');
const pdfIn = (text: string, key: string) => readListProperty(text, key).map((v) => PDF.exec(v.trim())?.[1].trim()).find((v) => v !== undefined);
const number = (v: string | undefined) => (/^\d{1,5}$/.test(v?.trim() ?? '') && Number(v) > 0 ? Number(v) : null);

export interface Reading {
  /** The PDF, by its path in the vault; null when the note has none. */
  book: string | null;
  /** What the note names, when it isn't in the vault. */
  lost: string | null;
  page: number | null;
  /** How many the book has, when the note says so. */
  pages: number | null;
  /** The page can be written down: there is a PDF, or the note is about a book. */
  reads: boolean;
}

export async function readingOf(c: Where & Pick<Config, 'language'>, text: string): Promise<Reading> {
  const t = texts(c.language);
  const said = KEYS.map((k) => pdfIn(text, k)).find((v) => v !== undefined);
  const book = said === undefined ? null : await findBook(c, said);
  const page = number(readProperty(text, pageKey(c.language)));
  const type = mediaType(readProperty(text, mediaKeys(t).type) ?? '', t);
  return {
    book, lost: said !== undefined && !book ? said : null, page, pages: number(readProperty(text, detailKeys(t).pages)),
    reads: book !== null || page !== null || (type !== null && type === t.mediaTypes[0]),
  };
}

/** Every PDF of the vault: those nearest to the note first. */
export async function vaultPdfs(c: Where, note: string): Promise<{ book: string; name: string; folder: string }[]> {
  const found: string[] = [];
  const look = async (dir: string): Promise<void> => {
    for (const e of await entries(path.join(c.vaultPath, dir))) {
      const at = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) await look(at);
      else if (e.isFile() && /\.pdf$/i.test(e.name)) found.push(at);
    }
  };
  await look('');
  const near = (book: string) => {
    const [a, b] = [path.posix.dirname(note).split('/'), path.posix.dirname(book).split('/')];
    const same = a.findIndex((part, i) => part !== b[i]);
    return same < 0 ? a.length : same;
  };
  return found
    .map((book) => ({ book, name: path.posix.basename(book).replace(/\.pdf$/i, ''), folder: path.posix.dirname(book).replace(/^\.$|(?:^|\/)_files$/g, '') }))
    .sort((a, b) => near(b.book) - near(a.book) || byName(a.name, b.name));
}

const put = (text: string, values: Record<string, string>) =>
  setOrAddProperties(text, values) ?? (/^---\r?\n/.test(text) ? text : `---\n${Object.entries(values).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${text}`);

/** Says in the note which PDF is its own; with null, that it has none. `name` is what the link says. */
export function withBook(text: string, name: string | null): string {
  const has = KEYS.find((k) => pdfIn(text, k) !== undefined);
  if (has && !readProperty(text, has)) throw new NoteError('This note has a list of sources: change it in its properties.');
  if (name === null) return has ? put(text, { [has]: '' }) : text;
  const key = has ?? KEYS.find((k) => !readListProperty(text, k).some(Boolean));
  if (!key) throw new NoteError('This note has other sources: add the PDF in its properties.');
  return put(text, { [key]: `"[[${name}]]"` });
}

/** The link's name for a PDF: its own, or with its folders when another one has the same. */
export async function linkName(c: Where, book: unknown): Promise<string> {
  const all = await vaultPdfs(c, '');
  const one = all.find((b) => b.book === book);
  if (!one) throw new NoteError('That is not a book in this vault.');
  if (/[[\]|#^"\\]/.test(one.book)) throw new NoteError('This PDF has signs in its name that a link cannot have: rename it first.');
  const own = (b: string) => fold(path.posix.basename(b));
  return all.filter((b) => own(b.book) === own(one.book)).length > 1 ? one.book : path.posix.basename(one.book);
}

/** Writes down the page the reading is on; with an empty one, none. */
export function onPage(text: string, page: unknown, language: Config['language']): string {
  const key = pageKey(language);
  if (page === null || page === '') return readProperty(text, key) ? put(text, { [key]: '' }) : text;
  const n = number(String(page));
  if (n === null) throw new NoteError('Write the page as a number.');
  return put(text, { [key]: String(n) });
}

/** A file's name without the signs a link cannot have; empty when nothing is left. */
export const plainName = (name: string) => safeName(name.replace(/[[\]#^|"\\]/g, ' ')).replace(/\s+/g, ' ').replace(/^[\s.]+/, '').trim();

/** Keeps a file in the _files folder next to a note, never over another one; the same one again is not kept twice. */
export async function keepBeside(c: Where, note: string, name: string, ext: string, bytes: Buffer): Promise<{ file: string; made: boolean }> {
  const own = path.posix.dirname(note).replace(/^\.$/, '');
  const dir = `${own ? `${own}/` : ''}_files`;
  await fs.mkdir(path.join(c.vaultPath, dir), { recursive: true });
  for (let n = 1; n < 100; n++) {
    const file = `${dir}/${name}${n > 1 ? ` ${n}` : ''}${ext}`;
    const at = path.join(c.vaultPath, file);
    try {
      await fs.writeFile(at, bytes, { flag: 'wx' });
      return { file, made: true };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      const there = await fs.stat(at);
      if (there.size === bytes.length && (await fs.readFile(at)).equals(bytes)) return { file, made: false };
    }
  }
  throw new NoteError('There are too many files with this name.');
}

/** Copies a PDF into the _files folder next to a note. */
export async function addPdf(c: Where, note: string, name: string, bytes: Buffer): Promise<{ book: string; made: boolean }> {
  // Readers accept a few bytes before the mark.
  if (!bytes.subarray(0, 1024).includes('%PDF-')) throw new NoteError('This file is not a PDF.');
  const { file, made } = await keepBeside(c, note, plainName(name.replace(/\.pdf$/i, '')) || 'PDF', '.pdf', bytes);
  return { book: file, made };
}
