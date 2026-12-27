// SPDX-License-Identifier: GPL-3.0-or-later
// A project's open issues in Linear, in its note: with a `linear` property that says which project (its address there, or
// its name), the note gets a part with them, written again at each refresh. The notebook's card reads them from there.

import { inlineText } from './agenda.ts';
import { texts } from './i18n.ts';
import { LinearAuthError, type LinearIssue, safeLinearUrl } from './linear.ts';
import { projectState } from './notebook.ts';
import { vaultNotes } from './projects.ts';
import type { LinearRun, RefreshContext } from './sync.ts';
import { readProperty } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';

const PART = 'linear';
/** The most issues written in the note. */
const SHOWN = 20;

/** What the property says: the ID at the end of a project's address (also inside a link), or a name. */
export function projectSaid(value: string): { slugId: string } | { name: string } | null {
  const said = value.trim();
  if (!said) return null;
  const address = /https:\/\/linear\.app\/[^/\s]+\/project\/([^/\s)?#\]]+)/.exec(said);
  if (address) return { slugId: address[1].split('-').at(-1)! };
  return /^https?:/.test(said) ? null : { name: said };
}

const ORDER = ['started', 'unstarted', 'backlog', 'triage'];
const byState = (a: LinearIssue, b: LinearIssue) => ORDER.indexOf(a.stateType) - ORDER.indexOf(b.stateType) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9') || a.identifier.localeCompare(b.identifier, 'en', { numeric: true });

export interface LinearPart {
  url: string;
  open: number;
  /** There are more than were counted. */
  more?: true;
  issues: { id: string; url: string; title: string; says: string }[];
}

const HEAD = /^\*\*\[(?:\\.|[^\]\\])+\]\((https:\/\/linear\.app\/[^)\s]+)\)\*\* · (\d+)(\+?) /;
const ISSUE = /^- \[((?:\\.|[^\]\\])+)\]\((https:\/\/linear\.app\/[^)\s]+)\) (.*?)(?: · \*((?:\\.|[^*\\])*)\*(?: · (.*))?)?$/;
const unescaped = (s = '') => s.replace(/\\([^\p{L}\p{N}\s])/gu, '$1');

/** What the note's part says. */
export function linearIssuesIn(text: string): LinearPart | undefined {
  const lines = findSection(text, PART)?.lines ?? [];
  const head = HEAD.exec(lines[0] ?? '');
  if (!head) return undefined;
  const issues = lines.map((l) => ISSUE.exec(l)).filter((m) => m !== null).map((m) => ({ id: unescaped(m[1]), url: m[2], title: unescaped(m[3]), says: [m[4], m[5]].filter(Boolean).map(unescaped).join(' · ') }));
  return { url: head[1], open: Number(head[2]), ...(head[3] ? { more: true as const } : {}), issues };
}

export async function updateLinearProjects(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'state' | 'linear'>, linear: LinearRun, warnings: string[]): Promise<void> {
  const { config, io, log, state } = ctx;
  if (!ctx.linear || linear.refused || linear.unreadable) return;
  const t = texts(config.language);
  for (const name of await vaultNotes(config)) {
    const rel = `${name}.md`;
    const file = vaultFile(config.vaultPath, rel);
    const text = await io.read(file);
    if (text === null) continue;
    const value = readProperty(text, 'linear')?.trim() ?? '';
    const had = state.linearProjects?.[rel];
    if (!value) {
      // No longer linked: its part is emptied, and the rest of the note stays.
      if (had) {
        const next = replaceSection(text, PART, []);
        if (next !== null && next !== text && !(await io.update(file, text, next, 'its Linear issues'))) continue;
        delete state.linearProjects![rel];
      }
      continue;
    }
    // A finished project stays as it was; a note without a status isn't a project.
    if (!readProperty(text, 'status')?.trim() || projectState(text) === 'finished') continue;
    const by = projectSaid(value);
    const said = name.split('/').at(-1)!;
    let found;
    try {
      found = by ? await ctx.linear.project(by) : [];
    } catch (e) {
      if (e instanceof LinearAuthError) linear.refused = true;
      log.warn(`Could not read the Linear project of ${rel}: ${(e as Error).message}`);
      return;
    }
    const url = found.length === 1 ? safeLinearUrl(found[0].url) : undefined;
    if (!url) {
      warnings.push(found.length > 1 ? t.linearManyProjects(said, value) : t.linearNoProject(said, value));
      continue;
    }
    const { issues, more } = found[0];
    const shown = issues.toSorted(byState).slice(0, SHOWN);
    const lines = [
      `**[${inlineText(found[0].name)}](${url})** · ${t.linearOpen(`${issues.length}${more ? '+' : ''}`)}`,
      ...(shown.length ? ['', ...shown.map((i) => {
        const link = safeLinearUrl(i.url);
        return `- ${link ? `[${inlineText(i.identifier)}](${link})` : inlineText(i.identifier)} ${inlineText(i.title)}${i.stateName ? ` · *${inlineText(i.stateName)}*` : ''}${i.assignee ? ` · ${inlineText(i.assignee)}` : ''}`;
      })] : []),
      ...(issues.length > shown.length ? [`- ${t.linearMore(`${issues.length - shown.length}${more ? '+' : ''}`)}`] : []),
    ];
    let next = replaceSection(text, PART, lines);
    if (next === null) {
      // Taken out by hand, or its markers are broken: it isn't put back.
      if (had || text.includes(`%% vault-sync:start ${PART} %%`)) continue;
      const eol = text.includes('\r\n') ? '\r\n' : '\n';
      next = `${text.trimEnd()}${eol}${eol}${['## Linear', `%% vault-sync:start ${PART} %%`, ...lines, `%% vault-sync:end ${PART} %%`].join(eol)}${eol}`;
    }
    if (next !== text && !(await io.update(file, text, next, 'its Linear issues'))) continue;
    (state.linearProjects ??= {})[rel] = true;
  }
}
