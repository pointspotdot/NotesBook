// SPDX-License-Identifier: GPL-3.0-or-later
// Owned sections: the service writes only between its own markers,
//   %% vault-sync:start <name> %%
//   ...
//   %% vault-sync:end <name> %%
// Everything outside them, including the marker lines and line endings, is left byte for byte.

const startMarker = (name: string) => `%% vault-sync:start ${name} %%`;
const endMarker = (name: string) => `%% vault-sync:end ${name} %%`;

export interface Section {
  /** Index of the first character after the start marker's line. */
  innerStart: number;
  /** Index of the end marker. */
  innerEnd: number;
  /** The section's lines, without line endings. */
  lines: string[];
  /** The line ending used after the start marker ('\n' or '\r\n'). */
  eol: string;
}

/**
 * Finds the named section. Returns null unless there is exactly one start marker
 * at the end of a line and exactly one end marker at the start of a later line:
 * when in doubt, the service doesn't write.
 */
export function findSection(text: string, name: string): Section | null {
  const start = startMarker(name);
  const end = endMarker(name);
  const si = text.indexOf(start);
  const ei = text.indexOf(end);
  if (si < 0 || ei < 0) return null;
  if (text.indexOf(start, si + 1) >= 0 || text.indexOf(end, ei + 1) >= 0) return null;

  const afterStart = si + start.length;
  const eol = text.startsWith('\r\n', afterStart) ? '\r\n' : text.startsWith('\n', afterStart) ? '\n' : null;
  if (eol === null) return null;
  const innerStart = afterStart + eol.length;
  if (ei < innerStart) return null;
  if (ei > innerStart && text[ei - 1] !== '\n') return null;

  return { innerStart, innerEnd: ei, lines: splitLines(text.slice(innerStart, ei)), eol };
}

/** Replaces the named section's lines. Returns null if the section isn't found. */
export function replaceSection(text: string, name: string, lines: string[]): string | null {
  const sec = findSection(text, name);
  if (!sec) return null;
  const inner = lines.map((l) => l + sec.eol).join('');
  return text.slice(0, sec.innerStart) + inner + text.slice(sec.innerEnd);
}

function splitLines(inner: string): string[] {
  if (inner === '') return [];
  const lines = inner.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}
