// SPDX-License-Identifier: GPL-3.0-or-later
// A note for each open Linear issue, and their board in Obsidian: yours, and those you made for someone else. Only when
// a folder is chosen for them (the Accounts screen). The properties are Linear's, written again at each refresh; the
// text is the person's, and is never touched. A status changed in the note (a card dragged on the board) goes to Linear.
//
// The property is `state`, not `status`: a note with a status is a project (projects.ts), and an issue isn't one.
// A note is known by its `issue` property, so it can have another name or be in a folder inside. One that's deleted
// isn't made again, and a finished issue's note stays.

import path from 'node:path';
import { safeName } from './capture.ts';
import { addDays, localDate, startOfLocalDay } from './dates.ts';
import { texts } from './i18n.ts';
import { DONE_TYPES, LinearAuthError, type LinearIssue, type LinearState, safeLinearUrl } from './linear.ts';
import { yaml } from './mediaDetails.ts';
import { boardIn } from './notebookFilters.ts';
import { vaultNotes } from './projects.ts';
import type { State } from './state.ts';
import type { LinearRun, RefreshContext } from './sync.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';

type Ctx = Pick<RefreshContext, 'config' | 'io' | 'log' | 'state' | 'now' | 'linear'>;

/** For how many days the board shows an issue that's done. */
const DONE_SHOWN = 14;

const tidy = (folder: string) => folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

/** A property's value as it is said: Obsidian may write it with other quotes than ours. */
const said = (text: string, key: string) => (readProperty(text, key) ?? '').trim().replace(/\\(["\\])/g, '$1').replaceAll("''", "'");

/** What is remembered of the notes, for the folder chosen now. */
function remembered(state: State, folder: string): NonNullable<State['linear']> {
  if (state.linear?.folder !== folder) state.linear = { folder, notes: {}, columns: [] };
  return state.linear!;
}

/** The folder's notes, by the issue each one says it is. */
async function issueNotes(ctx: Ctx, folder: string): Promise<Map<string, { rel: string; text: string }>> {
  const found = new Map<string, { rel: string; text: string }>();
  for (const name of await vaultNotes(ctx.config, folder)) {
    const text = await ctx.io.read(vaultFile(ctx.config.vaultPath, `${name}.md`));
    const issue = text === null ? '' : said(text, 'issue');
    if (issue && !found.has(issue)) found.set(issue, { rel: `${name}.md`, text: text! });
  }
  return found;
}

/** Sends the statuses changed in the notes, before Linear is read. */
export async function sendIssueMoves(ctx: Ctx, linear: LinearRun, warnings: string[]): Promise<void> {
  const { config, io, log } = ctx;
  const folder = tidy(config.vault.linearFolder);
  if (!folder || !ctx.linear) return;
  const kept = remembered(ctx.state, folder);
  if (!Object.keys(kept.notes).length) return;
  const notes = await issueNotes(ctx, folder);
  const held = (linear.held = new Set<string>());
  const unknown = (linear.unknown = new Set<string>());
  for (const [id, entry] of Object.entries(kept.notes)) {
    const note = notes.get(entry.issue);
    const wanted = note ? said(note.text, 'state') : '';
    if (!wanted || wanted === entry.state) continue;
    if (io.dryRun) {
      held.add(id);
      io.print(`[dry-run] would move in Linear: ${entry.issue} to ${wanted}`);
      continue;
    }
    try {
      if (linear.refused) throw new LinearAuthError('refused');
      const states = await ctx.linear.states(entry.team);
      const to = states.find((s) => s.name === wanted) ?? states.find((s) => s.name.toLowerCase() === wanted.toLowerCase());
      if (!to) {
        unknown.add(id);
        warnings.push(texts(config.language).linearNoState(entry.issue, wanted));
        continue;
      }
      await ctx.linear.setState(id, to.id);
      entry.state = wanted;
      log.info(`Linear: moved ${entry.issue} to ${to.name}, from ${note!.rel}`);
    } catch (e) {
      if (e instanceof LinearAuthError) linear.refused = true;
      else log.warn(`Could not move ${entry.issue} in Linear: ${(e as Error).message}`);
      held.add(id);
      linear.unsent.push(entry.issue);
    }
  }
}

const isClosed = (i: LinearIssue) => DONE_TYPES.includes(i.stateType);

function propertiesOf(i: LinearIssue, today: string): Record<string, string> {
  const at = i.completedAt ?? i.canceledAt;
  return {
    issue: i.identifier, title: i.title.replace(/\s+/g, ' ').trim(), state: i.stateName, team: i.teamKey, assignee: i.assignee, due: i.dueDate ?? '',
    closed: isClosed(i) ? (at ? localDate(new Date(at)) : today) : '', url: safeLinearUrl(i.url) ?? '',
  };
}

const written = (v: string) => (v ? yaml(v) : '');

/** The note's text with these properties; the same text when it already says them. */
function withProperties(text: string, values: Record<string, string>): string {
  const changed = Object.entries(values).filter(([k, v]) => {
    const now = readProperty(text, k);
    // A value over several lines can't be changed line by line.
    return (now === undefined || said(text, k) !== v) && !/^[|>][-+\d]*$/.test(now ?? '');
  });
  return changed.length ? (setOrAddProperties(text, Object.fromEntries(changed.map(([k, v]) => [k, written(v)]))) ?? text) : text;
}

/** Makes and updates the notes from what Linear says now, and makes the board. */
export async function updateIssueNotes(ctx: Ctx, linear: LinearRun): Promise<void> {
  const { config, io, log } = ctx;
  const folder = tidy(config.vault.linearFolder);
  if (!folder || !ctx.linear || linear.refused || linear.unreadable) return;
  const today = localDate(ctx.now);
  const kept = remembered(ctx.state, folder);
  const issues = new Map<string, LinearIssue>();
  let gone: string[];
  try {
    const mine = linear.issues ?? (await ctx.linear.issues(startOfLocalDay(addDays(today, -1))));
    for (const i of [...(await ctx.linear.withOthers()), ...mine]) issues.set(i.id, i);
    // Done or given to someone else since: no longer in those lists.
    const missing = Object.keys(kept.notes).filter((id) => !issues.has(id) && !kept.notes[id].closed);
    if (missing.length) for (const i of await ctx.linear.byId(missing)) issues.set(i.id, i);
    gone = missing.filter((id) => !issues.has(id));
  } catch (e) {
    log.warn(`Could not read Linear; its issues' notes are left as they are: ${(e as Error).message}`);
    return;
  }

  const notes = await issueNotes(ctx, folder);
  /** False: the note changed meanwhile, and stays as it is until the next refresh. */
  const update = async (note: { rel: string; text: string }, values: Record<string, string>): Promise<boolean> => {
    const next = withProperties(note.text, values);
    if (next === note.text) return true;
    if (!(await io.update(vaultFile(config.vaultPath, note.rel), note.text, next, 'the Linear issue'))) return false;
    log.info(`Updated ${note.rel}, from Linear`);
    return true;
  };
  for (const i of issues.values()) {
    const before = kept.notes[i.id];
    const note = notes.get(before?.issue ?? i.identifier) ?? notes.get(i.identifier);
    if (!before && !note && (isClosed(i) || !i.title.trim())) continue;
    const values = propertiesOf(i, today);
    const now = note ? said(note.text, 'state') : '';
    // One waiting to be sent, or changed since this refresh looked, stays: the next refresh sends it.
    const waits = before && note && (linear.held?.has(i.id) || (now !== '' && now !== before.state && !linear.unknown?.has(i.id)));
    // What the note says is what's remembered: anything else would look like a card that was dragged.
    let says = i.stateName;
    if (note) {
      const { state, ...others } = values;
      const done = await update(note, waits ? others : { ...others, state });
      if (before && (waits || !done)) says = before.state;
      else if (!done) continue;
    } else if (before) says = before.state;
    else {
      const rel = `${folder}/${`${i.identifier} ${safeName(i.title)}`.trim()}.md`;
      const text = ['---', ...Object.entries(values).map(([k, v]) => `${k}: ${written(v)}`.trimEnd()), '---', values.url ? `[${i.identifier}](${values.url})` : i.identifier, '', ''].join('\n');
      if (await io.create(vaultFile(config.vaultPath, rel), text)) log.info(`Created ${rel}, from Linear`);
      else log.warn(`${rel} is another note: the issue has none`);
    }
    kept.notes[i.id] = { issue: i.identifier, team: i.teamId, state: says, ...(isClosed(i) && !waits ? { closed: true as const } : {}) };
  }
  // Deleted or archived in Linear: off the board, in a while.
  for (const id of gone) {
    const note = notes.get(kept.notes[id].issue);
    if (note) await update(note, { closed: today });
    kept.notes[id].closed = true;
  }
  await keepBoard(ctx, kept, [...issues.values()]);
}

// --- The board ------------------------------------------------------------------------------------------------

const TYPES = ['triage', 'backlog', 'unstarted', 'started', 'completed', 'canceled', 'duplicate'];
/** The statuses that only have a column when an issue is there. */
const SELDOM = ['triage', 'duplicate'];

/** The teams' statuses in the order work goes through them, each name once. */
export const columnsOf = (states: LinearState[]): string[] =>
  [...new Set(states.toSorted((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || a.position - b.position).map((s) => s.name))];

const y = (s: string) => `'${s.replaceAll("'", "''")}'`;

export function issueBoard(folder: string, columns: string[], name: string): string {
  return [
    'filters:', '  and:', `    - ${y(`file.inFolder(${JSON.stringify(folder)})`)}`, `    - ${y('note.issue.isTruthy()')}`,
    '    - or:', `        - ${y('!note.closed.isTruthy()')}`, `        - ${y(`date(note.closed) > today() - "${DONE_SHOWN}d"`)}`,
    'views:', '  - type: kanban', `    name: ${JSON.stringify(name)}`,
    '    groupBy:', '      property: note.state', '      direction: ASC',
    '    groupOrder:', ...columns.map((c) => `      - ${y(c)}`),
    '    order:', ...['title', 'issue', 'assignee', 'due'].map((k) => `      - note.${k}`),
  ].join('\n') + '\n';
}

/** The board with these columns too, after the ones it has; as it is without a list of columns (Obsidian shows them all). */
export function withColumns(text: string, columns: string[]): string {
  return text.replace(/^([ \t]*)groupOrder:[ \t]*(\r?\n)((?:[ \t]*- .*(?:\r?\n|$))+)/m, (all, _indent, eol: string, items: string) => {
    const there = new Set(items.split(/\r?\n/).map((l) => l.replace(/^[ \t]*- /, '').trim().replace(/^(["'])(.*)\1$/, '$2').replaceAll("''", "'")));
    const add = columns.filter((c) => !there.has(c));
    if (!add.length) return all;
    const dash = /^[ \t]*/.exec(items)![0];
    return `${all.replace(/\r?\n$/, '')}${eol}${add.map((c) => `${dash}- ${y(c)}${eol}`).join('')}`;
  });
}

/** Makes the board once. A status no issue had before (another team's, for example) gets its column. */
async function keepBoard(ctx: Ctx, kept: NonNullable<State['linear']>, issues: LinearIssue[]): Promise<void> {
  const { config, io, log } = ctx;
  const unseen = issues.filter((i) => kept.notes[i.id] && i.stateName && !kept.columns.includes(i.stateName));
  if (!unseen.length) return;
  const states: LinearState[] = [];
  try {
    for (const team of new Set(unseen.map((i) => i.teamId))) states.push(...(await ctx.linear!.states(team)));
  } catch (e) {
    log.warn(`Could not read the Linear teams' statuses: ${(e as Error).message}`);
    return;
  }
  const add = columnsOf(states.filter((s) => !SELDOM.includes(s.type) || unseen.some((i) => i.stateName === s.name))).filter((c) => !kept.columns.includes(c));
  const there = await boardIn(config, kept.folder);
  if (there) {
    const file = vaultFile(config.vaultPath, there);
    const text = await io.read(file);
    const next = text === null ? null : withColumns(text, add);
    if (text !== null && next !== text && !(await io.update(file, text, next!, 'columns'))) return;
  } else if (!kept.board) {
    const rel = `${kept.folder}/${path.posix.basename(kept.folder)}.base`;
    if (await io.create(vaultFile(config.vaultPath, rel), issueBoard(kept.folder, add, texts(config.language).board))) log.info(`Created ${rel}: the issues' board`);
  }
  kept.board = true;
  kept.columns.push(...add);
}
