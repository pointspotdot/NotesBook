// SPDX-License-Identifier: GPL-3.0-or-later
// The Log screen: the end of the service's log (notesbook-os.log in the state folder), read without the rest.

import { promises as fs } from 'node:fs';

export interface LogLine {
  /** ISO time, or null for a line that continues the one before (a stack trace, say). */
  time: string | null;
  /** INFO, WARN or ERROR; a continued line has its first line's level. */
  level: string;
  text: string;
}

export interface LogTail {
  path: string;
  exists: boolean;
  /** Oldest first. */
  lines: LogLine[];
  /** Whether the file has older lines than these. */
  more: boolean;
}

/** At most this much of the end of the file is read (the log is kept under ~1 MB). */
const MAX_BYTES = 256 * 1024;
const LINE = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z) ([A-Z]+) (.*)$/;

/** The last `max` lines of the log at `file`; a missing file is no lines, not an error. */
export async function readLogTail(file: string, max = 500): Promise<LogTail> {
  let handle: fs.FileHandle;
  try {
    handle = await fs.open(file, 'r');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { path: file, exists: false, lines: [], more: false };
    throw e;
  }
  try {
    const { size } = await handle.stat();
    const start = Math.max(0, size - MAX_BYTES);
    const buf = Buffer.alloc(size - start);
    await handle.read(buf, 0, buf.length, start);
    let raw = buf.toString('utf8').split(/\r?\n/);
    if (start > 0) raw = raw.slice(1); // the first line may start mid-way
    if (raw.at(-1) === '') raw.pop();
    const lines: LogLine[] = [];
    let level = 'INFO';
    for (const r of raw) {
      const m = LINE.exec(r);
      if (m) level = m[2];
      lines.push(m ? { time: m[1], level, text: m[3] } : { time: null, level, text: r });
    }
    return { path: file, exists: true, lines: lines.slice(-max), more: start > 0 || lines.length > max };
  } finally {
    await handle.close();
  }
}
