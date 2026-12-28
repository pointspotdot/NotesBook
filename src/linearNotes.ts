// SPDX-License-Identifier: GPL-3.0-or-later
// A note for each open Linear issue, and their board in Obsidian: yours, and those you made for someone else. Only when
// a folder is chosen for them (the Linear screen). The properties are Linear's, written again at each refresh; the
// text is the person's, and is never touched, but for the description and the comments (linearTexts.ts). A status changed in the note (a card dragged on the board) goes to Linear,
// and so do another person in `assignee`, and the day in `due` and the `priority`, which can also be emptied.
//
// The property is `state`, not `status`: a note with a status is a project (projects.ts), and an issue isn't one.
// A note is known by its `issue` property, so it can have another name or be in a folder inside. One that's deleted
// isn't made again, and a finished issue's note stays.

import path from 'node:path';
import { safeName } from './capture.ts';
import { addDays, localDate, startOfLocalDay } from './dates.ts';
import { texts } from './i18n.ts';
import { DONE_TYPES, LinearAuthError, type LinearIssue, type LinearState, PRIORITIES, safeLinearUrl } from './linear.ts';
import { notFound, personNamed } from './linearPeople.ts';
import { yaml } from './mediaDetails.ts';
import { entries, folderLabel, isDate } from './notebook.ts';
import { boardIn } from './notebookFilters.ts';
import { vaultNotes } from './projects.ts';
import type { State } from './state.ts';
import type { LinearRun, RefreshContext } from './sync.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';

type Ctx = Pick<RefreshContext, 'config' | 'io' | 'log' | 'state' | 'now' | 'linear'>;

/** For how many days the board shows an issue that's done. */
export const DONE_SHOWN = 14;

export const tidy = (folder: string) => folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

/** The folder for them when they are turned on: the one there from before, or a new one, with an icon where the others have theirs. */
export async function issuesFolder(vaultPath: string): Promise<string> {
  const folders = (await entries(vaultPath)).filter((e) => e.isDirectory()).map((e) => e.name);
  return folders.find((f) => folderLabel(f).name.toLowerCase() === 'linear') ?? (folders.some((f) => folderLabel(f).icon) ? '📋 Linear' : 'Linear');
}

/** A property's value as it is said: Obsidian may write it with other quotes than ours. */
export const said = (text: string, key: string) => (readProperty(text, key) ?? '').trim().replace(/\\(["\\])/g, '$1').replaceAll("''", "'");

/** What is remembered of the notes, for the folder chosen now. */
function remembered(state: State, folder: string): NonNullable<State['linear']> {
  if (state.linear?.folder !== folder) state.linear = { folder, notes: {}, columns: [] };
  return state.linear!;
}

/** The folder's notes, by the issue each one says it is. */
export async function issueNotes(ctx: Pick<Ctx, 'config' | 'io'>, folder: string): Promise<Map<string, { rel: string; text: string }>> {
  const found = new Map<string, { rel: string; text: string }>();
  for (const name of await vaultNotes(ctx.config, folder)) {
    const text = await ctx.io.read(vaultFile(ctx.config.vaultPath, `${name}.md`));
    const issue = text === null ? '' : said(text, 'issue');
    if (issue && !found.has(issue)) found.set(issue, { rel: `${name}.md`, text: text! });
  }
  return found;
}

/** What goes to Linear when it's changed in a note. */
const SENT = ['state', 'assignee', 'due', 'priority'] as const;
type Sent = (typeof SENT)[number];
/** These can also be emptied; the others are put back. */
const CAN_BE_NONE: readonly Sent[] = ['due', 'priority'];

/** What the note says now, when it isn't what was last known. */
function changedIn(text: string, entry: Partial<Record<Sent, string>>, what: Sent): string | null {
  if (entry[what] === undefined || readProperty(text, what) === undefined) return null;
  const now = said(text, what);
  return now === entry[what] || (!now && !CAN_BE_NONE.includes(what)) ? null : now;
}

const OTHER_WORDS: Record<string, number> = { 'no priority': 0, 'sem prioridade': 0, urgente: 1, alta: 2, média: 3, media: 3, baixa: 4 };
/** A priority as it can be written: Linear's word, the Portuguese one, or its number. Undefined: none of them. */
export function priorityNamed(name: string): number | undefined {
  const at = PRIORITIES.findIndex((p, i) => p.toLowerCase() === name.toLowerCase() || String(i) === name);
  return at >= 0 ? at : OTHER_WORDS[name.toLowerCase()];
}

/** Sends the statuses, people, days and priorities changed in the notes, before Linear is read. */
export async function sendIssueMoves(ctx: Ctx, linear: LinearRun, warnings: string[]): Promise<void> {
  const { config, io, log } = ctx;
  const folder = tidy(config.vault.linearFolder);
  if (!folder || !ctx.linear) return;
  const kept = remembered(ctx.state, folder);
  if (!Object.keys(kept.notes).length) return;
  const notes = await issueNotes(ctx, folder);
  const held = (linear.held = new Set<string>());
  const unknown = (linear.unknown = new Set<string>());
  const t = texts(config.language);
  /** One changed property: `send` gives false when Linear has nothing by that name. */
  const changed = async (id: string, entry: { issue: string }, what: Sent, to: string, send: () => Promise<boolean>) => {
    const key = `${id} ${what}`;
    if (io.dryRun) {
      held.add(key);
      return io.print(`[dry-run] would change in Linear: ${entry.issue}, ${what} ${to}`);
    }
    try {
      if (linear.refused) throw new LinearAuthError('refused');
      if (await send()) log.info(`Linear: ${entry.issue}, ${what} changed from its note`);
      else unknown.add(key);
    } catch (e) {
      if (e instanceof LinearAuthError) linear.refused = true;
      else log.warn(`Could not change ${entry.issue} in Linear (${what}): ${(e as Error).message}`);
      held.add(key);
      linear.unsent.push(entry.issue);
    }
  };
  for (const [id, entry] of Object.entries(kept.notes)) {
    const note = notes.get(entry.issue);
    if (!note) continue;
    const wanted = changedIn(note.text, entry, 'state');
    if (wanted !== null) {
      await changed(id, entry, 'state', wanted, async () => {
        const states = await ctx.linear!.states(entry.team);
        const to = states.find((s) => s.name === wanted) ?? states.find((s) => s.name.toLowerCase() === wanted.toLowerCase());
        if (!to) {
          warnings.push(t.linearNoState(entry.issue, wanted));
          return false;
        }
        await ctx.linear!.setState(id, to.id);
        entry.state = wanted;
        return true;
      });
    }
    const due = changedIn(note.text, entry, 'due');
    if (due !== null) {
      await changed(id, entry, 'due', due, async () => {
        if (due && !isDate(due)) {
          warnings.push(t.linearNoDay(entry.issue, due));
          return false;
        }
        await ctx.linear!.change(id, { dueDate: due || null });
        entry.due = due;
        return true;
      });
    }
    const priority = changedIn(note.text, entry, 'priority');
    if (priority !== null) {
      await changed(id, entry, 'priority', priority, async () => {
        const to = priorityNamed(priority);
        if (to === undefined) {
          warnings.push(t.linearNoPriority(entry.issue, priority, PRIORITIES.filter(Boolean).join(', ')));
          return false;
        }
        await ctx.linear!.change(id, { priority: to });
        entry.priority = priority;
        return true;
      });
    }
    const who = changedIn(note.text, entry, 'assignee');
    if (who !== null) {
      await changed(id, entry, 'assignee', who, async () => {
        const to = personNamed(await ctx.linear!.people(entry.team), who);
        if (!('person' in to)) {
          warnings.push(notFound(t, entry.issue, who, to.many));
          return false;
        }
        await ctx.linear!.assign(id, to.person.id);
        entry.assignee = who;
        return true;
      });
    }
  }
}

const isClosed = (i: LinearIssue) => DONE_TYPES.includes(i.stateType);

function propertiesOf(i: LinearIssue, today: string): Record<string, string> {
  const at = i.completedAt ?? i.canceledAt;
  return {
    issue: i.identifier, title: i.title.replace(/\s+/g, ' ').trim(), state: i.stateName, team: i.teamKey, assignee: i.assignee.replace(/\s+/g, ' ').trim(), due: i.dueDate ?? '', priority: PRIORITIES[i.priority],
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
    // One waiting to be sent, or changed since this refresh looked, stays: the next refresh sends it.
    const waits = (what: Sent) => Boolean(before && note && changedIn(note.text, before, what) !== null && !linear.unknown?.has(`${i.id} ${what}`));
    // What the note says is what's remembered: anything else would look like a change made in it.
    const pick = (of: (what: Sent) => string | undefined) => Object.fromEntries(SENT.map((k) => [k, of(k)])) as { state: string; assignee: string; due?: string; priority?: string };
    let says = pick((k) => values[k]);
    if (note) {
      const stay = new Set<string>(SENT.filter(waits));
      const done = await update(note, Object.fromEntries(Object.entries(values).filter(([k]) => !stay.has(k))));
      if (!before && !done) continue;
      if (before) says = pick((k) => (!done || stay.has(k) ? before[k] : values[k]));
    } else if (before) says = pick((k) => before[k]);
    else {
      const rel = `${folder}/${`${i.identifier} ${safeName(i.title)}`.trim()}.md`;
      const text = ['---', ...Object.entries(values).map(([k, v]) => `${k}: ${written(v)}`.trimEnd()), '---', values.url ? `[${i.identifier}](${values.url})` : i.identifier, '', ''].join('\n');
      if (await io.create(vaultFile(config.vaultPath, rel), text)) log.info(`Created ${rel}, from Linear`);
      else log.warn(`${rel} is another note: the issue has none`);
    }
    kept.notes[i.id] = { issue: i.identifier, team: i.teamId, ...says, ...(before?.texts ? { texts: before.texts } : {}), ...(isClosed(i) && says.state === values.state ? { closed: true as const } : {}) };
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

/** The statuses in the order work goes through them. */
export const inOrder = (states: LinearState[]): LinearState[] => states.toSorted((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || a.position - b.position);
/** Their names, each once. */
export const columnsOf = (states: LinearState[]): string[] => [...new Set(inOrder(states).map((s) => s.name))];

const y = (s: string) => `'${s.replaceAll("'", "''")}'`;

export function issueBoard(folder: string, columns: string[], name: string): string {
  return [
    'filters:', '  and:', `    - ${y(`file.inFolder(${JSON.stringify(folder)})`)}`, `    - ${y('note.issue.isTruthy()')}`,
    '    - or:', `        - ${y('!note.closed.isTruthy()')}`, `        - ${y(`date(note.closed) > today() - "${DONE_SHOWN}d"`)}`,
    'views:', '  - type: kanban', `    name: ${JSON.stringify(name)}`,
    '    groupBy:', '      property: note.state', '      direction: ASC',
    '    groupOrder:', ...columns.map((c) => `      - ${y(c)}`),
    '    order:', ...['title', 'issue', 'assignee', 'due', 'priority'].map((k) => `      - note.${k}`),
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

/** Makes the board once. A status that wasn't there before (a new one, or another team's) gets its column. */
async function keepBoard(ctx: Ctx, kept: NonNullable<State['linear']>, issues: LinearIssue[]): Promise<void> {
  const { config, io, log } = ctx;
  const noted = issues.filter((i) => kept.notes[i.id] && i.stateName);
  // Read each time: a status made in Linear since then gets its column too.
  const states: LinearState[] = [];
  const own: Record<string, string[]> = {};
  try {
    for (const team of new Set(noted.map((i) => i.teamId))) {
      const its = (await ctx.linear!.states(team)).filter((s) => !SELDOM.includes(s.type) || noted.some((i) => i.teamId === team && i.stateName === s.name));
      own[team] = columnsOf(its);
      states.push(...its);
    }
  } catch (e) {
    log.warn(`Could not read the Linear teams' statuses: ${(e as Error).message}`);
    return;
  }
  kept.states = { ...kept.states, ...own };
  const add = columnsOf(states).filter((c) => !kept.columns.includes(c));
  if (!add.length) return;
  const there = await boardIn(config, kept.folder);
  if (there) {
    const file = vaultFile(config.vaultPath, there);
    const text = await io.read(file);
    const next = text === null ? null : withColumns(text, add);
    if (text !== null && next !== text && !(await io.update(file, text, next!, 'columns'))) return;
  } else if (!kept.board) {
    const rel = `${kept.folder}/${folderLabel(path.posix.basename(kept.folder)).name}.base`;
    if (await io.create(vaultFile(config.vaultPath, rel), issueBoard(kept.folder, add, texts(config.language).board))) log.info(`Created ${rel}: the issues' board`);
  }
  kept.board = true;
  kept.columns.push(...add);
}
