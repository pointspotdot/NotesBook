// SPDX-License-Identifier: GPL-3.0-or-later
// Joins two people's changes to the same note, line by line. No Node APIs: the page runs this file too.

/** Lines `from`..`to` (not included) of the old text became `lines`. */
export interface Change {
  from: number;
  to: number;
  lines: string[];
}

/** Text both sides agree on, or one place they both changed differently. */
export type Piece = { kind: 'same'; lines: string[] } | { kind: 'conflict'; base: string[]; mine: string[]; theirs: string[] };

/** Above this many cells, the part that differs counts as one change (a note that big is rare, and it stays safe). */
const MAX_CELLS = 4_000_000;

/** The changes that turn `a` into `b`, in order. They never touch each other. */
export function changes(a: string[], b: string[]): Change[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  if (!n && !m) return [];
  if (!n || !m || n * m > MAX_CELLS) return [{ from: start, to: endA, lines: b.slice(start, endB) }];

  // common[i, j]: how many lines the rest of both sides share.
  const width = m + 1;
  const common = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      common[i * width + j] =
        a[start + i] === b[start + j] ? common[(i + 1) * width + j + 1] + 1 : Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
    }
  }
  const out: Change[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[start + i] === b[start + j]) {
      i++;
      j++;
      continue;
    }
    const fromA = i;
    const fromB = j;
    while ((i < n || j < m) && !(i < n && j < m && a[start + i] === b[start + j])) {
      if (j >= m || (i < n && common[(i + 1) * width + j] >= common[i * width + j + 1])) i++;
      else j++;
    }
    out.push({ from: start + fromA, to: start + i, lines: b.slice(start + fromB, start + j) });
  }
  return out;
}

const sameLines = (a: string[], b: string[]) => a.length === b.length && a.every((line, i) => line === b[i]);

/** Two changes meet when they share a line, or when both add something at the very same spot. */
const meet = (a: Change, b: Change) => (a.from < b.to && b.from < a.to) || a.from === b.from;

/** The old lines from..to with one side's changes made. */
function apply(base: string[], from: number, to: number, list: Change[]): string[] {
  const out: string[] = [];
  let at = from;
  for (const c of list) {
    out.push(...base.slice(at, c.from), ...c.lines);
    at = c.to;
  }
  out.push(...base.slice(at, to));
  return out;
}

/** Both sides' changes since `base`, joined. A place both changed, differently, is a conflict. */
export function mergeNotes(base: string, mine: string, theirs: string): Piece[] {
  const old = base.split('\n');
  const a = changes(old, mine.split('\n'));
  const b = changes(old, theirs.split('\n'));
  const pieces: Piece[] = [];
  const same = (lines: string[]) => {
    const last = pieces.at(-1);
    if (!lines.length) return;
    if (last?.kind === 'same') last.lines.push(...lines);
    else pieces.push({ kind: 'same', lines: [...lines] });
  };
  let at = 0;
  while (a.length || b.length) {
    const mineNow: Change[] = [];
    const theirsNow: Change[] = [];
    const first = !b.length || (a.length && (a[0].from < b[0].from || (a[0].from === b[0].from && a[0].to <= b[0].to))) ? a : b;
    (first === a ? mineNow : theirsNow).push(first.shift()!);
    // Everything that meets it, and everything that meets those.
    for (let grew = true; grew; ) {
      grew = false;
      if (b.length && mineNow.some((c) => meet(c, b[0]))) grew = !!theirsNow.push(b.shift()!);
      if (a.length && theirsNow.some((c) => meet(c, a[0]))) grew = !!mineNow.push(a.shift()!);
    }
    const all = [...mineNow, ...theirsNow];
    const from = Math.min(...all.map((c) => c.from));
    const to = Math.max(...all.map((c) => c.to));
    same(old.slice(at, from));
    const m = apply(old, from, to, mineNow);
    const t = apply(old, from, to, theirsNow);
    if (!theirsNow.length || sameLines(m, t)) same(m);
    else if (!mineNow.length) same(t);
    else if (m.length === t.length && m.length === to - from) {
      // The same lines, changed in place: only those both changed are asked about.
      for (let i = 0; i < m.length; i++) {
        const was = old[from + i];
        if (m[i] === t[i] || t[i] === was) same([m[i]]);
        else if (m[i] === was) same([t[i]]);
        else pieces.push({ kind: 'conflict', base: [was], mine: [m[i]], theirs: [t[i]] });
      }
    } else pieces.push({ kind: 'conflict', base: old.slice(from, to), mine: m, theirs: t });
    at = to;
  }
  same(old.slice(at));
  return pieces;
}

/** The joined text, or null when there is something to ask. */
export function mergedText(pieces: Piece[]): string | null {
  const lines: string[] = [];
  for (const p of pieces) {
    if (p.kind === 'conflict') return null;
    lines.push(...p.lines);
  }
  return lines.join('\n');
}
