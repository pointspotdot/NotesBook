// SPDX-License-Identifier: GPL-3.0-or-later
// The Linear issues' page in the notebook, read from their notes (linearNotes.ts): it opens without Linear.

import { promises as fs } from 'node:fs';
import type { Config } from './config.ts';
import { addDays, localDate } from './dates.ts';
import { PRIORITIES, safeLinearUrl } from './linear.ts';
import { DONE_SHOWN, priorityNamed, said, tidy } from './linearNotes.ts';
import { yaml } from './mediaDetails.ts';
import { type Chapter, chapters, isDate } from './notebook.ts';
import { loadState } from './state.ts';
import { NoteError } from './noteEditor.ts';
import { setOrAddProperties } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';

type Where = Pick<Config, 'vaultPath' | 'vault' | 'stateDir'>;

export interface IssueItem {
  note: string;
  issue: string;
  title: string;
  state: string;
  /** Those its team has. */
  states: string[];
  assignee?: string;
  due?: string;
  /** Linear's word for it; none without one. */
  priority?: string;
  closed?: string;
  url?: string;
}

/** The states by issue ("ENG-12"), and every one in the order of the columns. */
async function statesKept(c: Where): Promise<{ of: Map<string, string[]>; columns: string[] }> {
  const kept = (await loadState(c.stateDir)).linear;
  if (!kept || kept.folder !== tidy(c.vault.linearFolder)) return { of: new Map(), columns: [] };
  const teams = kept.states ?? {};
  const now = new Set(Object.values(teams).flat());
  return {
    of: new Map(Object.values(kept.notes).map((n) => [n.issue, teams[n.team] ?? kept.columns])),
    // One no longer in Linear has no column, unless an issue still says it (the page adds those).
    columns: [...now].length === 0 ? kept.columns : Object.keys(teams).length === 1 ? [...now] : kept.columns.filter((s) => now.has(s)),
  };
}

/** What the phone app needs to show the issues and make them, in NotesBook.json. */
export interface PhoneLinear {
  /** Where the issues' notes are, and the states in the order of the columns; left out without those notes. */
  folder?: string;
  columns?: string[];
  /** `states`: those it has, in order; left out while none of its issues has a note. */
  teams: { key: string; name: string; states?: string[] }[];
}

/** Undefined without Linear, or before it is first read. */
export async function phoneLinear(c: Where): Promise<PhoneLinear | undefined> {
  const state = await loadState(c.stateDir);
  if (!state.linearTeams?.length) return undefined;
  const folder = tidy(c.vault.linearFolder ?? '');
  const states = folder && state.linear?.folder === folder ? (state.linear.states ?? {}) : {};
  return {
    ...(folder ? { folder, columns: (await statesKept(c)).columns } : {}),
    teams: state.linearTeams.map((t) => ({ key: t.key, name: t.name, ...(states[t.id]?.length ? { states: states[t.id] } : {}) })),
  };
}

/** The open issues and those done in the last days, as on the board; the folder's other notes come after. */
export async function issuesPage(c: Where, folder: string, now: Date): Promise<{ columns: string[]; items: IssueItem[]; others: Chapter[] }> {
  const { of, columns } = await statesKept(c);
  const since = addDays(localDate(now), -DONE_SHOWN);
  const items: IssueItem[] = [];
  const others: Chapter[] = [];
  for (const ch of await chapters(c, folder)) {
    const rest = [];
    for (const n of ch.notes) {
      const text = await fs.readFile(vaultFile(c.vaultPath, n.note), 'utf8').catch(() => '');
      const get = (k: string) => said(text, k);
      const issue = get('issue');
      const closed = get('closed');
      if (!issue || (closed && closed <= since)) {
        rest.push(n);
        continue;
      }
      const url = safeLinearUrl(get('url'));
      const priority = PRIORITIES[priorityNamed(get('priority')) ?? 0];
      items.push({
        note: n.note, issue, title: get('title') || n.name, state: get('state'), states: of.get(issue) ?? columns,
        ...(get('assignee') ? { assignee: get('assignee') } : {}), ...(isDate(get('due')) ? { due: get('due') } : {}), ...(priority ? { priority } : {}), ...(closed ? { closed } : {}), ...(url ? { url } : {}),
      });
    }
    if (rest.length) others.push({ ...ch, notes: rest });
  }
  // Those still open first, by day; the ones without a day after them.
  items.sort((a, b) => Number(Boolean(a.closed)) - Number(Boolean(b.closed)) || (a.due ?? '9').localeCompare(b.due ?? '9') || a.issue.localeCompare(b.issue, 'en', { numeric: true }));
  return { columns, items, others };
}

/** Writes another state (only one its team has), day or priority in an issue's note. */
export async function issueChanged(c: Where, what: string, value: string): Promise<(text: string) => string> {
  const { of } = await statesKept(c);
  return (text) => {
    const issue = said(text, 'issue');
    if (!issue || !of.has(issue)) throw new NoteError('This note is not an issue any more.');
    if (what === 'state' ? !of.get(issue)!.includes(value) : what === 'due' ? value !== '' && !isDate(value) : what !== 'priority' || !PRIORITIES.includes(value)) throw new NoteError(what === 'state' ? 'Its team in Linear has no such state.' : 'Unknown day.');
    if (said(text, what) === value) return text;
    const next = setOrAddProperties(text, { [what]: value && yaml(value) });
    if (next === null) throw new NoteError('This note has no properties to write in.');
    return next;
  };
}
