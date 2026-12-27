// SPDX-License-Identifier: GPL-3.0-or-later
// The tasks written in a role's own note: plain "- [ ] …" lines, which Obsidian ticks as well. The phone app writes
// them the same way (RoleTasks.kt); both are tested on test/fixtures/role-tasks.json.
import { fold, folderLabel } from './notebook.ts';

const HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/;
const NAMES = new Set(['to do', 'todo', 'tasks', 'a fazer', 'por fazer', 'tarefas']);

/** The lines that aren't code or properties, by their place in the note. */
function written(lines: string[]): number[] {
  const out: number[] = [];
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, at) => at > 0 && l.trim() === '---');
    if (end > 0) i = end + 1;
  }
  let fence = '';
  for (; i < lines.length; i++) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(lines[i])?.[1] ?? '';
    if (fence) {
      if (mark.startsWith(fence)) fence = '';
    } else if (mark) fence = mark;
    else out.push(i);
  }
  return out;
}

/** How many tasks a note has open. */
export function openTasks(text: string): number {
  const lines = text.split(/\r?\n/);
  return written(lines).filter((i) => /^\s*[-*+] \[ \]\s+\S/.test(lines[i])).length;
}

/** What is written of a task, on one line and without a box of its own. */
export const taskSaid = (s: unknown) => (typeof s === 'string' ? s : '').replace(/\s+/g, ' ').trim().replace(/^[-*+] (\[.\] ?)?/, '').replaceAll('%%', '%').slice(0, 300).trim();

/** The note with a task at the end of its "To do", or of a new one at the end of the note. */
export function withTask(text: string, task: string, language: string | undefined): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const heads = written(lines).filter((i) => HEADING.test(lines[i]));
  const at = heads.find((i) => NAMES.has(fold(folderLabel(HEADING.exec(lines[i])![1]).name)));
  const line = `- [ ] ${task}`;
  if (at === undefined) {
    const body = text.replace(/\s+$/, '');
    return `${body}${body ? eol + eol : ''}## ${language === 'pt' ? 'A fazer' : 'To do'}${eol}${line}${eol}`;
  }
  let end = heads.find((i) => i > at) ?? lines.length;
  while (end > at + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, line);
  return lines.join(eol);
}
