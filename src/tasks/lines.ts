// SPDX-License-Identifier: GPL-3.0-or-later
// Feature 3: task lines in the vault. Pure functions.
//
// A tagged line, anywhere in the vault:   - [ ] Ligar ao [[João]] #urgente #gtask/casa 📅 2026-12-05 %%t41%%
// A mirror note line (owned section):     - [ ] Comprar lâmpadas 📅 2026-12-05 🔁 %%t40%%
//
// The service only ever changes the checkbox, the #gtask/ tag, the 📅 date, the people ("@[[Ana]]", whoWith.ts) and the
// %%tN%% ID.
// Everything else on the line is the task's title, kept exactly as written and in place.

import { lineWith, splitWith, type With, withText } from '../whoWith.ts';

const CHECKBOX = /^(\s*[-*+] \[)([ xX-])(\] ?)(.*)$/;
const ID = /\s*%%(t\d+)%%\s*$/;
const TAG = /(^|\s)#gtask\/([A-Za-z0-9_-]+)(?=\s|$)/;
const DATE = /(^|\s)\u{1F4C5}\s?(\d{4}-\d{2}-\d{2})(?=\s|$)/u;
const RECURRING = /(^|\s)\u{1F501}(?=\s|$)/u;

export interface TaskLine {
  checked: boolean;
  /** `- [-]`: to be deleted in Google. */
  cancelled?: true;
  title: string;
  due: string | null;
  id: string | null;
  /** The #gtask/ key, for tagged lines. */
  tag: string | null;
  /** 🔁 (mirror lines). */
  recurring: boolean;
  /** Who it's with; only the vault has them. */
  with?: With;
}

/** Removes the first match of `re` (with its leading space) from `s`. */
function cut(s: string, re: RegExp): string {
  return s.replace(re, '');
}

/** A checkbox line, or null if the line isn't one. */
export function parseTaskLine(line: string): TaskLine | null {
  const its = splitWith(line.replace(/\r$/, ''));
  const m = CHECKBOX.exec(its.text);
  if (!m) return null;
  let body = m[4];
  const id = ID.exec(body)?.[1] ?? null;
  body = body.replace(ID, '');
  const tag = TAG.exec(body)?.[2] ?? null;
  const due = DATE.exec(body)?.[2] ?? null;
  const recurring = RECURRING.test(body);
  const title = cut(cut(cut(body, TAG), DATE), RECURRING).trim();
  return { checked: /x/i.test(m[2]), ...(m[2] === '-' ? { cancelled: true as const } : {}), title, due, id, tag, recurring, ...(its.with ? { with: its.with } : {}) };
}

/**
 * Changes a tagged line in place: only the checkbox, the date and the ID. A new `title` (changed in
 * Google) rewrites the line as: title, tag, date, ID.
 */
export function updateTaggedLine(
  line: string,
  change: { checked?: boolean; due?: string | null; id?: string; title?: string; cancelled?: boolean; /** Left out: the ones it has. */ with?: With | null },
): string {
  const its = splitWith(line.replace(/\r$/, ''));
  const m = CHECKBOX.exec(its.text);
  if (!m) return line;
  const [, open, mark, close] = m;
  let body = m[4];
  const parsed = parseTaskLine(line)!;

  if (change.title !== undefined && change.title !== parsed.title) {
    const due = change.due !== undefined ? change.due : parsed.due;
    const id = change.id ?? parsed.id;
    body = [inline(change.title), parsed.tag ? `#gtask/${parsed.tag}` : '', due ? `\u{1F4C5} ${due}` : '', id ? `%%${id}%%` : '']
      .filter(Boolean)
      .join(' ');
  } else {
    if (change.due !== undefined && change.due !== parsed.due) {
      if (parsed.due && change.due) body = body.replace(DATE, (_, sp) => `${sp}\u{1F4C5} ${change.due}`);
      else if (parsed.due) body = body.replace(DATE, '');
      else {
        // No date yet: add it just before the ID (or at the end).
        const idPart = ID.exec(body)?.[0] ?? '';
        body = body.slice(0, body.length - idPart.length).replace(/\s+$/, '') + ` \u{1F4C5} ${change.due}` + idPart;
      }
    }
    if (change.id && !parsed.id) body = body.replace(/\s+$/, '') + ` %%${change.id}%%`;
  }
  const newMark = change.cancelled ? '-' : change.checked === undefined ? mark : change.checked ? 'x' : ' ';
  const eol = line.endsWith('\r') ? '\r' : '';
  const who = change.with === undefined ? its.with : (change.with ?? undefined);
  // As it was written, wherever the people are in it, when only its box changes.
  if (body === m[4] && withText(who) === withText(its.with)) return line.replace(/^(\s*[-*+] \[)[ xX-]/, `$1${newMark}`);
  return lineWith(`${open}${newMark}${close}${body}`, who) + eol;
}

/** Text safe on one task line: one line, no `%%` (it would open an Obsidian comment). */
export function inline(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/%+/g, '%').trim();
}

/** A tagged line whose task was deleted: without its ID, so taking the `-` out makes a new task of it. */
export function deletedLine(line: string): string {
  const eol = line.endsWith('\r') ? '\r' : '';
  const { text, with: who } = splitWith(updateTaggedLine(line, { cancelled: true }).replace(/\r$/, ''));
  return lineWith(text.replace(ID, ''), who) + eol;
}

export interface MirrorTask {
  id: string;
  checked: boolean;
  /** Waits to be deleted in Google. */
  cancelled?: boolean;
  title: string;
  due: string | null;
  recurring: boolean;
  /** Google's details field, shown read-only under the task. */
  notes?: string;
  with?: With;
}

/** A task in a mirror note, with its notes as an indented quote. */
export function mirrorLines(t: MirrorTask): string[] {
  const head =
    `- [${t.cancelled ? '-' : t.checked ? 'x' : ' '}] ${inline(t.title)}${withText(t.with)}` +
    (t.due ? ` \u{1F4C5} ${t.due}` : '') +
    (t.recurring ? ' \u{1F501}' : '') +
    ` %%${t.id}%%`;
  const notes = (t.notes ?? '').replace(/\r\n?/g, '\n').replace(/%+/g, '%').trimEnd();
  return [head, ...(notes ? notes.split('\n').map((l) => (l.trim() ? `    > ${l.trimEnd()}` : '    >')) : [])];
}

/** The task lines of a mirror section (indented lines under a task are its notes, and are skipped). */
export function mirrorSectionTasks(lines: string[]): TaskLine[] {
  const out: TaskLine[] = [];
  for (const l of lines) {
    if (/^\s/.test(l)) continue;
    const t = parseTaskLine(l);
    if (t) out.push(t);
  }
  return out;
}

/**
 * Tagged task lines in a note, with their line numbers. Not tagged tasks: lines inside Obsidian
 * comments (`%% … %%`, also over several lines) and inside service-owned sections.
 */
export function taggedLines(text: string): { index: number; task: TaskLine }[] {
  return ownLines(text, parseTaskLine).filter((l) => l.task.tag);
}

/** The user's own lines that `read` takes, outside comments and the service's sections. */
export function ownLines<T>(text: string, read: (line: string) => T | null): { index: number; task: T }[] {
  const out: { index: number; task: T }[] = [];
  let inComment = false;
  let inOwned = false;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, '');
    if (/%% vault-sync:start /.test(line)) inOwned = true;
    const wasInComment = inComment;
    // Each %% that isn't the task's own ID comment opens or closes a comment.
    const marks = (splitWith(line).text.replace(ID, '').match(/%%/g) ?? []).length;
    if (marks % 2 === 1) inComment = !inComment;
    if (!inOwned && !wasInComment && !inComment && marks === 0) {
      const t = read(line);
      if (t) out.push({ index: i, task: t });
    }
    if (/%% vault-sync:end /.test(line)) inOwned = false;
  }
  return out;
}
