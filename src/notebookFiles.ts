// SPDX-License-Identifier: GPL-3.0-or-later
// Files of any kind in a note: kept in the _files folder next to it, linked in its text, and opened in their own program.

import { execFile } from 'node:child_process';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { type Where, filesIn } from './notebook.ts';
import { keepBeside, plainName } from './notebookReading.ts';
import { NoteError } from './noteEditor.ts';

/** The biggest file that can be put in a note. */
export const MAX_FILE = 300_000_000;

/**
 * What a click opens: documents, pictures, sound and video. Anything else (a program, a script, a shortcut, an Office
 * file with macros) is only shown in its folder, so that a link in a note never runs something.
 */
const OPENS = new Set((
  'pdf doc docx odt rtf txt csv tsv xls xlsx ods ppt pptx odp epub mobi azw3 cbz zip ' +
  'png jpg jpeg gif webp avif heic heif bmp tif tiff mp3 m4a wav ogg oga opus flac aac mp4 m4v mov mkv webm avi 3gp'
).split(' ').map((e) => `.${e}`));

const key = (p: string) => path.posix.normalize(p.replace(/\\/g, '/')).replace(/^\//, '').normalize('NFC').toLowerCase();

/** Finds a file as Obsidian names it: by its path, from the vault or from the note's folder, or only by its name (the note's own first). */
async function find(c: Where, note: string, name: string): Promise<string | undefined> {
  const own = key(`${path.posix.dirname(note)}/_files/${name}`);
  const [whole, near, short] = [key(name), key(`${path.posix.dirname(note)}/${name}`), key(path.posix.basename(name.replace(/\\/g, '/')))];
  let beside: string | undefined;
  let named: string | undefined;
  for await (const f of filesIn(c.vaultPath, '')) {
    const k = key(f);
    if (k === whole) return f;
    if (k === near || (k === own && !beside)) beside = f;
    // With folders in its name, it's that one or none.
    if (whole === short && path.posix.basename(k) === short) named ??= f;
  }
  return beside ?? named;
}

/** Keeps a file next to a note, and returns what its link says: its name, or with its folders when another one has the same. */
export async function addFile(c: Where, note: string, name: string, bytes: Buffer): Promise<string> {
  const ext = /\.[a-z\d]{1,12}$/i.exec(name)?.[0].toLowerCase();
  if (!ext) throw new NoteError('This file has no ending in its name (.docx, .mp3…), and a link needs one.');
  if (ext === '.md') throw new NoteError('This file is a note: copy it to one of the folders of your vault.');
  const { file } = await keepBeside(c, note, plainName(name.slice(0, -ext.length)) || 'File', ext, bytes);
  const short = path.posix.basename(file);
  for await (const f of filesIn(c.vaultPath, '')) if (f !== file && key(path.posix.basename(f)) === key(short)) return file;
  return short;
}

/** The file a note's link names, on the disk, and whether a click opens it or only shows where it is. */
export async function fileIn(c: Where, note: string, name: string): Promise<{ file: string; opens: boolean }> {
  const none = new NoteError('That file is not in this vault.');
  const found = await find(c, note, name.replace(/#.*$/, '').trim());
  if (!found || /\.md$/i.test(found)) throw none;
  const vault = realpathSync(c.vaultPath);
  const file = realpathSync(path.join(vault, found));
  if (!file.startsWith(vault + path.sep)) throw none;
  return { file, opens: OPENS.has(path.extname(file).toLowerCase()) };
}

/** Explorer's words for it: quoted here, as it reads a comma in a bare name as the start of something else. */
export const explorerSays = (file: string, opens: boolean) => (opens ? `"${file}"` : `/select,"${file}"`);

/** Opens a file in its own program, or shows it in its folder. */
export function openFile(file: string, opens: boolean): void {
  // Explorer's exit code says nothing of whether it worked.
  execFile('explorer.exe', [explorerSays(file, opens)], { windowsVerbatimArguments: true }, () => {});
}
