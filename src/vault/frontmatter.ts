// SPDX-License-Identifier: GPL-3.0-or-later
// Reading and changing single properties in a note's frontmatter, one line at a time.

interface Line {
  key: string;
  value: string;
  /** Where the line starts and ends (without its line ending). */
  start: number;
  end: number;
}

/** The frontmatter's `key: value` lines, or null if the note has no (closed) frontmatter. */
function frontmatterLines(text: string): Line[] | null {
  const open = /^---\r?\n/.exec(text);
  if (!open) return null;
  const lines: Line[] = [];
  let pos = open[0].length;
  while (pos < text.length) {
    const nl = text.indexOf('\n', pos);
    const lineEnd = nl < 0 ? text.length : nl;
    const raw = text.slice(pos, lineEnd);
    const line = raw.replace(/\r$/, '');
    if (line === '---') return lines;
    const m = /^([^\s:#][^:]*):(.*)$/.exec(line);
    if (m) lines.push({ key: m[1], value: m[2].trim(), start: pos, end: pos + line.length });
    if (nl < 0) break;
    pos = nl + 1;
  }
  return null; // never closed: not frontmatter we can trust
}

/** A property's value as written (trimmed, without surrounding quotes), or undefined if absent. */
export function readProperty(text: string, key: string): string | undefined {
  const line = frontmatterLines(text)?.find((l) => l.key === key);
  return line?.value.replace(/^(["'])(.*)\1$/, '$2');
}

/**
 * Sets properties to new values, changing only lines that already exist and only when
 * the value differs. Properties that aren't in the note are never added.
 * Returns the new text, or null when nothing changes.
 */
export function setProperties(text: string, values: Record<string, string>): string | null {
  const lines = frontmatterLines(text);
  if (!lines) return null;
  let out = text;
  // From the end, so earlier positions stay valid.
  for (const line of [...lines].reverse()) {
    const value = values[line.key];
    if (value === undefined || line.value === value) continue;
    out = out.slice(0, line.start) + `${line.key}: ${value}` + out.slice(line.end);
  }
  return out === text ? null : out;
}

/**
 * Like setProperties, but properties that aren't in the frontmatter yet are added at its end (in the note's
 * line ending). A note without (closed) frontmatter is left alone. Returns null when nothing changes.
 */
export function setOrAddProperties(text: string, values: Record<string, string>): string | null {
  const lines = frontmatterLines(text);
  if (!lines) return null;
  const present = new Set(lines.map((l) => l.key));
  const missing = Object.entries(values).filter(([k]) => !present.has(k));
  let out = setProperties(text, values) ?? text;
  if (missing.length) {
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const close = /^---\r?$/m;
    // The closing line: the first "---" after the opening one.
    const open = /^---\r?\n/.exec(out)![0].length;
    const m = close.exec(out.slice(open));
    if (!m) return out === text ? null : out;
    const at = open + m.index;
    out = out.slice(0, at) + missing.map(([k, v]) => `${k}: ${v}${eol}`).join('') + out.slice(at);
  }
  return out === text ? null : out;
}

/**
 * A list property's items (trimmed, without surrounding quotes): a YAML block list (`key:` then `  - item` lines), an
 * inline list (`key: [a, "b"]`) or a single value. Empty or absent: [].
 */
export function readListProperty(text: string, key: string): string[] {
  const open = /^---\r?\n/.exec(text);
  if (!open) return [];
  const lines = text.slice(open[0].length).split(/\r?\n/);
  const close = lines.indexOf('---');
  if (close < 0) return [];
  const unquote = (s: string) => s.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  const i = lines.slice(0, close).findIndex((l) => l.startsWith(`${key}:`));
  if (i < 0) return [];
  const rest = lines[i].slice(key.length + 1).trim();
  if (rest.startsWith('[') && rest.endsWith(']')) {
    // Split on commas outside quotes and [[links]].
    const items: string[] = [];
    let cur = '';
    let depth = 0;
    let quote = '';
    for (const c of rest.slice(1, -1)) {
      if (quote) quote = c === quote ? '' : quote;
      else if (c === '"' || c === "'") quote = c;
      else if (c === '[') depth++;
      else if (c === ']') depth--;
      else if (c === ',' && depth === 0) {
        items.push(cur);
        cur = '';
        continue;
      }
      cur += c;
    }
    items.push(cur);
    return items.map(unquote).filter(Boolean);
  }
  if (rest) return [unquote(rest)].filter(Boolean);
  const out: string[] = [];
  for (const l of lines.slice(i + 1, close)) {
    const m = /^\s*-\s*(.*)$/.exec(l);
    if (!m) break;
    const v = unquote(m[1]);
    if (v) out.push(v);
  }
  return out;
}
