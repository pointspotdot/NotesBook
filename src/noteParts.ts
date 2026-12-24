// SPDX-License-Identifier: GPL-3.0-or-later
// A note's parts: what is under one of its headings, to read it or to write in it with everything else left as it is.

import { folderLabel } from './notebook.ts';
import { setOrAddProperties } from './vault/frontmatter.ts';

/** The text with its asides blank, sign by sign: an example in one isn't an entry, and the places stay the same. */
export const withoutAsides = (text: string) => text.replace(/%%[^]*?%%/g, (m) => m.replace(/[^\r\n]/g, ' '));

/** The lines under the heading `is`, up to the next one as high. */
export function partOf(text: string, is: RegExp): { lines: string[]; from: number; to: number } | null {
  const lines = text.split(/\r?\n/);
  const seen = withoutAsides(text).split(/\r?\n/);
  const heading = (l: string) => /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
  const at = seen.findIndex((l) => is.test(folderLabel(heading(l)?.[2] ?? '').name));
  if (at < 0) return null;
  const high = heading(seen[at])![1].length;
  const end = seen.findIndex((l, i) => i > at && (heading(l)?.[1].length ?? 9) <= high);
  return { lines, from: at + 1, to: end < 0 ? lines.length : end };
}
export const inPart = (text: string, is: RegExp) => {
  const p = partOf(withoutAsides(text), is);
  return p ? p.lines.slice(p.from, p.to) : [];
};
export const eolOf = (text: string) => (text.includes('\r\n') ? '\r\n' : '\n');
/** What was typed, on one line. */
export const oneLine = (v: unknown, most = 200) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '');
/** What was typed, as lines of a part: a line that would start another part is only words. */
export const typed = (v: unknown) => (typeof v === 'string' ? v.slice(0, 5000).replace(/\r\n?/g, '\n').trim().split('\n').map((l) => l.trimEnd().replace(/^(\s*)#/, '$1\\#').replaceAll('%%', '%')) : ['']);
/** The note with these properties set, each value as YAML; given its block when it has none. */
export const withProperties = (text: string, values: Record<string, string>): string =>
  setOrAddProperties(text, values) ?? (/^---\r?\n/.test(text) ? text : `---\n${Object.entries(values).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n${text}`);
