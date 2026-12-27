// SPDX-License-Identifier: GPL-3.0-or-later
// The Linear issues' page in the notebook, read from their notes (linearNotes.ts): it opens without Linear.

import { promises as fs } from 'node:fs';
import type { Config } from './config.ts';
import { addDays, localDate } from './dates.ts';
import { safeLinearUrl } from './linear.ts';
import { DONE_SHOWN, said, tidy } from './linearNotes.ts';
import { yaml } from './mediaDetails.ts';
import { type Chapter, chapters } from './notebook.ts';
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

const DATE = /^\d{4}-\d{2}-\d{2}$/;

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
      items.push({
        note: n.note, issue, title: get('title') || n.name, state: get('state'), states: of.get(issue) ?? columns,
        ...(get('assignee') ? { assignee: get('assignee') } : {}), ...(DATE.test(get('due')) ? { due: get('due') } : {}), ...(closed ? { closed } : {}), ...(url ? { url } : {}),
      });
    }
    if (rest.length) others.push({ ...ch, notes: rest });
  }
  // Those still open first, by day; the ones without a day after them.
  items.sort((a, b) => Number(Boolean(a.closed)) - Number(Boolean(b.closed)) || (a.due ?? '9').localeCompare(b.due ?? '9') || a.issue.localeCompare(b.issue, 'en', { numeric: true }));
  return { columns, items, others };
}

/** Writes another state in an issue's note, only one its team has. */
export async function issueState(c: Where, note: string, state: string): Promise<(text: string) => string> {
  const { of } = await statesKept(c);
  return (text) => {
    const issue = said(text, 'issue');
    if (!issue || !of.has(issue)) throw new NoteError('This note is not an issue any more.');
    if (!of.get(issue)!.includes(state)) throw new NoteError('Its team in Linear has no such state.');
    const next = setOrAddProperties(text, { state: yaml(state) });
    if (next === null) throw new NoteError('This note has no properties to write in.');
    return next;
  };
}
