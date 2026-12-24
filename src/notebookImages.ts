// SPDX-License-Identifier: GPL-3.0-or-later
// The images in a note's text: found as Obsidian finds them, and new ones kept in the _files folder next to the note.

import path from 'node:path';
import { type Where, imagesOf } from './notebook.ts';
import { keepBeside, plainName } from './notebookReading.ts';
import { NoteError } from './noteEditor.ts';

/** The biggest image that can be put in a note. */
export const MAX_IMAGE = 50_000_000;

/** What an image is, by its first bytes and not by its name. */
export function imageKind(bytes: Buffer): string | null {
  const says = (at: number, text: string) => bytes.toString('latin1', at, at + text.length) === text;
  if (says(0, '\x89PNG\r\n\x1a\n')) return '.png';
  if (says(0, '\xff\xd8\xff')) return '.jpg';
  if (says(0, 'GIF87a') || says(0, 'GIF89a')) return '.gif';
  if (says(0, 'RIFF') && says(8, 'WEBP')) return '.webp';
  if (says(4, 'ftypavif')) return '.avif';
  return null;
}

/** Keeps an image next to a note, and returns what its link says: its name, or with its folders when another one has the same. */
export async function addImage(c: Where, note: string, name: string, bytes: Buffer, now: Date): Promise<string> {
  const kind = imageKind(bytes);
  if (!kind) throw new NoteError('This image cannot be shown here: use a PNG, JPEG, GIF, WebP or AVIF.');
  const two = (n: number) => String(n).padStart(2, '0');
  // What is pasted is always "image.png": it gets the name Obsidian would give it.
  const pasted = `Pasted image ${now.getFullYear()}${[now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('')}`;
  const { file } = await keepBeside(c, note, plainName(name.replace(/\.[a-z\d]{1,5}$/i, '')) || pasted, kind, bytes);
  const short = path.posix.basename(file);
  return (await imagesOf(c)(short)) === file ? short : file;
}

/** The image a note's text names, by its path in the vault. */
export async function imageIn(c: Where, note: string, name: string): Promise<string> {
  const found = await imagesOf(c)(name, path.posix.dirname(note).replace(/^\.$/, ''));
  if (!found) throw new NoteError('That is not an image in this vault.');
  return found;
}
