// SPDX-License-Identifier: GPL-3.0-or-later
// Editing a note that something else (Obsidian, the service, a sync) may be changing at the same time.
//
// The editor sends the text it started from (`base`) and the text it has now. What is on the disk is read again each
// time, both sides' changes are joined, and a place both changed is never decided here: it goes back as a question
// and the file is left as it is. Every text about to be replaced, and every text that couldn't be saved, is kept in
// `keepDir`, outside the vault.

import { createHash } from 'node:crypto';
import { existsSync, promises as fs, realpathSync } from 'node:fs';
import path from 'node:path';
import { changes, mergedText, mergeNotes, type Piece } from './noteMerge.ts';

export type SyncResult =
  /** The note and the editor's changes are joined: `text` is what the file holds now. */
  | { state: 'ok'; text: string; wrote: boolean }
  /** Both changed the same place. Nothing was written; `theirs` is what the file holds. */
  | { state: 'conflict'; theirs: string; pieces: Piece[] }
  /** The note was renamed or deleted. Nothing was written. */
  | { state: 'gone' };

export class NoteError extends Error {}

interface OnDisk {
  bytes: Buffer;
  /** With \n line ends and no byte order mark, as an editor has it. */
  text: string;
  /** Each line with its own line end, so lines nobody touched keep theirs. */
  raw: string[];
  bom: boolean;
}

const BOM = '\uFEFF';
/** How often to try again when the file changes between reading and writing, or another program has it locked. */
const TRIES = 8;
/** Another program may read a note, and write it back up to this long after this editor wrote it, in ms. */
const OVERLAP = 1000;
/** How long new text must stay the same before it is taken as whole, in ms. */
const SETTLE = 30;
/** An empty note is nearly always one being written, and on a busy PC that takes longer. */
const SETTLE_EMPTY = 600;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const code = (e: unknown) => (e as NodeJS.ErrnoException).code;
const isLocked = (e: unknown) => ['EBUSY', 'EPERM', 'EACCES'].includes(code(e) ?? '');

function decode(bytes: Buffer): OnDisk {
  const whole = bytes.toString('utf8');
  if (!Buffer.from(whole, 'utf8').equals(bytes)) throw new NoteError('This note is not UTF-8 text, so it can only be edited where it was made.');
  const bom = whole.startsWith(BOM);
  const raw = (bom ? whole.slice(1) : whole).split('\n');
  const text = raw.map((l, i) => (i < raw.length - 1 ? l.replace(/\r$/, '') : l)).join('\n');
  if (text.includes('\r')) throw new NoteError('This note has line ends an editor would change, so it is left alone.');
  return { bytes, raw, bom, text };
}

/** The new text as it goes to the disk: untouched lines keep their line end, new ones get the note's usual one. */
function encode(now: OnDisk, text: string): Buffer {
  const usual = now.raw.filter((l) => l.endsWith('\r')).length * 2 > now.raw.length - 1 ? '\r' : '';
  // The old last line had no line end; it gets the usual one if it isn't the last any more.
  const old = now.raw.map((l, i) => (i === now.raw.length - 1 ? l + usual : l));
  const out: string[] = [];
  let at = 0;
  for (const c of changes(now.text.split('\n'), text.split('\n'))) {
    out.push(...old.slice(at, c.from), ...c.lines.map((l) => l + usual));
    at = c.to;
  }
  out.push(...old.slice(at));
  out.push(out.pop()!.replace(/\r$/, ''));
  return Buffer.from((now.bom ? BOM : '') + out.join('\n'), 'utf8');
}

export class NoteEditor {
  private readonly vault: string;
  private readonly keepDir: string;
  private readonly queues = new Map<string, Promise<unknown>>();
  /** What this editor last left in each file: replacing its own words needs no copy. */
  private readonly own = new Map<string, Buffer>();
  /** What was last read from, or written to, each file. */
  private readonly seen = new Map<string, Buffer>();
  /** This editor's last writes to each file. */
  private readonly writes = new Map<string, { at: number; before: string; after: string }[]>();
  private kept = 0;

  constructor(vault: string, keepDir: string) {
    this.vault = realpathSync(vault);
    this.keepDir = keepDir;
  }

  /** The note as it is on the disk. A write that was cut short last time is finished first. */
  open(note: string): Promise<string | null> {
    return this.oneAtATime(note, async (file) => {
      await this.finishCutWrite(file);
      const now = await this.read(file);
      return now && now.text;
    });
  }

  /** Joins the editor's text with what is on the disk. With `mine` equal to `base` it only reads. */
  sync(note: string, base: string, mine: string): Promise<SyncResult> {
    return this.oneAtATime(note, async (file) => {
      for (let tries = 0; ; tries++) {
        const now = await this.read(file);
        if (!now) {
          if (mine !== base) await this.keep(file, Buffer.from(mine), 'unsaved');
          return { state: 'gone' };
        }
        const pieces = mergeNotes((await this.writtenOver(file, base, now.text)) ?? base, mine, now.text);
        const text = mergedText(pieces);
        if (text === null) {
          await this.keep(file, Buffer.from(mine), 'unsaved');
          return { state: 'conflict', theirs: now.text, pieces };
        }
        if (text === now.text) return { state: 'ok', text, wrote: false };
        const next = encode(now, text);
        if (!this.own.get(file)?.equals(now.bytes)) await this.keep(file, now.bytes, 'before');
        if (await this.replace(file, now.bytes, next)) {
          this.own.set(file, next);
          this.seen.set(file, next);
          const at = Date.now();
          const before = (this.writes.get(file) ?? []).filter((w) => at - w.at < OVERLAP);
          this.writes.set(file, [...before, { at, before: now.text, after: text }]);
          return { state: 'ok', text, wrote: true };
        }
        if (tries >= TRIES) {
          await this.keep(file, Buffer.from(mine), 'unsaved');
          throw new NoteError('Another program keeps changing this note. Your text is safe here and is tried again.');
        }
        await wait(20 * (tries + 1));
      }
    });
  }

  /** Makes a note that was deleted again, with the editor's text. False if there is one by now. */
  putBack(note: string, text: string): Promise<boolean> {
    return this.oneAtATime(note, async (file) => {
      await fs.mkdir(path.dirname(file), { recursive: true });
      try {
        await fs.writeFile(file, text, { flag: 'wx' });
        return true;
      } catch (e) {
        if (code(e) === 'EEXIST') return false;
        throw e;
      }
    });
  }

  /**
   * Another program that read the note just before a write here, and wrote just after it, puts the old text back
   * without knowing. That isn't a change of theirs: what they started from was the older text, returned here. Null
   * when what is on the disk follows from the last write, as it nearly always does.
   */
  private async writtenOver(file: string, base: string, theirs: string): Promise<string | null> {
    const writes = this.writes.get(file);
    // Only for an editor that goes on from the last write: any other text doesn't follow from what came before it.
    if (!writes?.length || base !== writes.at(-1)!.after || theirs === base) return null;
    const when = await fs.stat(file).then((s) => s.mtimeMs, () => Infinity);
    const far = (from: string) =>
      changes(from.split('\n'), theirs.split('\n')).reduce((n, c) => n + c.to - c.from + c.lines.length, 0);
    let best = { from: null as string | null, far: far(writes.at(-1)!.after) };
    for (const w of writes) {
      if (when - w.at > OVERLAP) continue;
      const d = far(w.before);
      if (d < best.far) best = { from: w.before, far: d };
    }
    return best.from;
  }

  /**
   * The file as it is. Other programs empty a file and then fill it, so text that is new here is read again until it
   * stays the same: half a write must never pass for someone's change.
   */
  private async read(file: string): Promise<OnDisk | null> {
    let before = this.seen.get(file);
    for (let tries = 0; ; tries++) {
      try {
        const bytes = await fs.readFile(file);
        if (before?.equals(bytes)) {
          this.seen.set(file, bytes);
          return decode(bytes);
        }
        if (tries >= TRIES * 4) throw new NoteError('Another program keeps changing this note. Your text is safe here and is tried again.');
        before = bytes;
        await wait(bytes.length ? SETTLE : SETTLE_EMPTY);
      } catch (e) {
        if (code(e) === 'ENOENT') return null;
        if (!isLocked(e) || tries >= TRIES) throw e;
        await wait(20 * (tries + 1));
      }
    }
  }

  /**
   * Writes over the file only if it still holds `expected`, comparing and writing through the same open file. It is
   * written in place, not swapped for a new file: the note keeps its creation date, which Obsidian sorts by. What is
   * about to be written is noted down first, so a write cut short can be finished.
   */
  private async replace(file: string, expected: Buffer, next: Buffer): Promise<boolean> {
    let handle: fs.FileHandle;
    try {
      handle = await fs.open(file, 'r+');
    } catch (e) {
      if (isLocked(e) || code(e) === 'ENOENT') return false;
      throw e;
    }
    const pending = this.pendingFile(file);
    try {
      await fs.mkdir(path.dirname(pending), { recursive: true });
      await fs.writeFile(pending, JSON.stringify({ before: expected.toString('base64'), after: next.toString('base64') }));
      if (!(await handle.readFile()).equals(expected)) {
        await fs.rm(pending, { force: true });
        return false;
      }
      for (let at = 0; at < next.length; ) at += (await handle.write(next, at, next.length - at, at)).bytesWritten;
      if (next.length < expected.length) await handle.truncate(next.length);
      // Node's permission model (scripts/read-only.ts) doesn't allow it: the text is written all the same, and Windows
      // sends it to the disk a moment later.
      await handle.sync().catch((e) => {
        if (code(e) !== 'ERR_ACCESS_DENIED') throw e;
      });
      // Only now: after a failed write, the note is finished the next time it is opened.
      await fs.rm(pending, { force: true });
      return true;
    } finally {
      await handle.close();
    }
  }

  /** After a crash in the middle of a write, the file holds the start of the new text and the rest of the old. */
  private async finishCutWrite(file: string): Promise<void> {
    const pending = this.pendingFile(file);
    if (!existsSync(pending)) return;
    try {
      const { before, after } = JSON.parse(await fs.readFile(pending, 'utf8'));
      const old = Buffer.from(before, 'base64');
      const next = Buffer.from(after, 'base64');
      const now = await fs.readFile(file);
      let same = 0;
      while (same < now.length && same < next.length && now[same] === next[same]) same++;
      if (!now.equals(next) && (now.equals(old) || now.subarray(same).equals(old.subarray(same)))) {
        await this.keep(file, now, 'before');
        await fs.writeFile(file, next);
      }
    } catch (e) {
      // The note is gone, or the crash came before anything was noted down: nothing to finish.
      if (code(e) !== 'ENOENT' && !(e instanceof SyntaxError)) throw e;
    }
    await fs.rm(pending, { force: true });
  }

  /** Keeps a copy outside the vault. The same text twice in a row is kept once. */
  private async keep(file: string, bytes: Buffer, why: 'before' | 'unsaved'): Promise<void> {
    const dir = this.copiesDir(file);
    await fs.mkdir(dir, { recursive: true });
    // Whose copies these are, for someone looking for one: the folder's name doesn't say.
    await fs.writeFile(path.join(dir, 'note.txt'), `${path.relative(this.vault, file)}\n`);
    const last = (await fs.readdir(dir)).filter((f) => f.endsWith(`${why}.md`)).sort().at(-1);
    if (last && (await fs.readFile(path.join(dir, last))).equals(bytes)) return;
    const order = String(this.kept++).padStart(5, '0');
    await fs.writeFile(path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')} ${order} ${why}.md`), bytes);
  }

  /** Where a note's copies are. */
  copiesDir(file: string): string {
    const rel = path.relative(this.vault, path.resolve(this.vault, file)).toLowerCase();
    return path.join(this.keepDir, createHash('sha256').update(rel).digest('hex').slice(0, 16));
  }

  private pendingFile(file: string): string {
    return path.join(this.copiesDir(file), 'pending.json');
  }

  /** The note's file: a .md inside the vault, also after following links, and not in a hidden folder. */
  private resolve(note: string): string {
    const file = path.resolve(this.vault, note);
    let real = path.dirname(file);
    while (!existsSync(real)) real = path.dirname(real);
    for (const p of [file, existsSync(file) ? realpathSync(file) : realpathSync(real)]) {
      const rel = path.relative(this.vault, p);
      if (rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep).some((s) => s.startsWith('.'))) {
        throw new NoteError('That is not a note in this vault.');
      }
    }
    if (!/\.md$/i.test(file) || path.basename(file).includes(':')) throw new NoteError('Only .md notes can be edited.');
    return file;
  }

  private async oneAtATime<T>(note: string, job: (file: string) => Promise<T>): Promise<T> {
    const file = this.resolve(note);
    const key = file.toLowerCase();
    const run = (this.queues.get(key) ?? Promise.resolve()).catch(() => {}).then(() => job(file));
    this.queues.set(key, run);
    return run;
  }
}
