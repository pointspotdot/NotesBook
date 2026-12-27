// SPDX-License-Identifier: GPL-3.0-or-later
// A task line with #linear, anywhere in the vault, becomes a Linear issue:
//
//   - [ ] Fix the menu #linear                          yours, in your only team
//   - [ ] Fix the menu #linear/eng @Ana 📅 2026-12-30   the team's key, someone else, and a due date
//
// and then holds its link, before the same words: - [ ] [ENG-12](https://linear.app/…) Fix the menu #linear
// From then on only its tick follows the issue's, both ways. Deleting the line leaves the issue.
//
// Someone may still be writing the line: it waits until its note has been still for a minute, or until the next refresh
// finds it the same. The issue's ID is chosen here and kept before Linear is asked, so no line makes two issues.

import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { inlineText, LINKED } from './agenda.ts';
import { texts } from './i18n.ts';
import { DONE_TYPES, LinearAuthError, LinearError, type LinearMe, safeLinearUrl } from './linear.ts';
import { personNamed } from './linearPeople.ts';
import { isDate } from './notebook.ts';
import { vaultNotes } from './projects.ts';
import type { LinearRun, RefreshContext } from './sync.ts';
import { ownLines } from './tasks/lines.ts';
import { vaultFile } from './vault/roles.ts';

const CHECKBOX = /^(\s*[-*+] \[)([ xX])(\] )(.*)$/;
const TAG = /(^|\s)#linear(?:\/([A-Za-z0-9]+))?(?=\s|$)/;
const DUE = /(^|\s)\u{1F4C5}\s?(\d{4}-\d{2}-\d{2})(?=\s|$)/u;
/** Someone comes right after the tag, so that an @ in the words stays theirs. */
const WHO = /((?:^|\s)#linear(?:\/[A-Za-z0-9]+)?)\s+@([^\u{1F4C5}#@]+?)(?=\s*(?:\u{1F4C5}|#|$))/u;
/** How long a note is left alone before a new line in it counts as written. */
const STILL = 60_000;

export interface IssueLine {
  checked: boolean;
  /** As a title in Linear: the words, without links' signs. */
  title: string;
  /** The team's key. */
  team?: string;
  who?: string;
  due?: string;
  /** "ENG-12", once it's made. */
  issue?: string;
}

/** Links as their words: "[[People/Ana|her]]" is "her". */
const words = (s: string) => s
  .replace(/!?\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (_, to: string, as?: string) => as || to.split('/').at(-1)!)
  .replace(/\[([^\]]*)\]\([^)\s]*\)/g, '$1').replace(/\\([^\p{L}\p{N}\s])/gu, '$1').replace(/\s+/g, ' ').trim();

export function issueLine(line: string): IssueLine | null {
  const m = CHECKBOX.exec(line);
  const tag = m && TAG.exec(m[4]);
  // A Google task stays one.
  if (!m || !tag || /(^|\s)#gtask\//.test(m[4])) return null;
  const link = LINKED.exec(m[4]);
  const due = DUE.exec(m[4])?.[2];
  const who = link ? undefined : WHO.exec(m[4])?.[2];
  const title = words((link ? m[4].slice(link[0].length) : m[4].replace(WHO, '$1')).replace(TAG, '').replace(DUE, ''));
  return { checked: m[2] !== ' ', title, ...(tag[2] ? { team: tag[2] } : {}), ...(who ? { who } : {}), ...(due && isDate(due) ? { due } : {}), ...(link ? { issue: link[1].replace(/\\(.)/g, '$1') } : {}) };
}

/** The line once its issue is made: its link first, and without who it was given to. */
export const lineMade = (line: string, issue: string, url: string): string =>
  line.replace(CHECKBOX, (_, open, mark, close, body: string) => `${open}${mark}${close}[${inlineText(issue)}](${url}) ${body.trimStart().replace(WHO, '$1')}`);

const lineTicked = (line: string, done: boolean): string => line.replace(CHECKBOX, (_, open, _mark, close, body) => `${open}${done ? 'x' : ' '}${close}${body}`);

/** Which of your teams: the one with that key, or the only one. */
export const teamOf = (me: LinearMe, key: string | undefined) => (key ? me.teams.find((t) => t.key.toLowerCase() === key.toLowerCase()) : me.teams.length === 1 ? me.teams[0] : undefined);

interface Found extends IssueLine {
  note: string;
  index: number;
  /** The line's text when it was read. */
  text: string;
}

// Only the notes that changed are read again.
const read = new Map<string, { at: number; size: number; found: Omit<Found, 'note'>[] }>();

async function linesIn(ctx: Pick<RefreshContext, 'config'>): Promise<{ lines: Found[]; changed: Map<string, number> }> {
  const lines: Found[] = [];
  const changed = new Map<string, number>();
  for (const name of await vaultNotes(ctx.config)) {
    const note = `${name}.md`;
    const file = vaultFile(ctx.config.vaultPath, note);
    const st = await fs.stat(file).catch(() => null);
    if (!st) continue;
    let its = read.get(file);
    if (!its || its.at !== st.mtimeMs || its.size !== st.size) {
      const text = await fs.readFile(file, 'utf8').catch(() => '');
      const all = text.split('\n');
      its = { at: st.mtimeMs, size: st.size, found: text.includes('#linear') ? ownLines(text, issueLine).map(({ index, task }) => ({ ...task, index, text: all[index].replace(/\r$/, '') })) : [] };
      read.set(file, its);
    }
    if (its.found.length) changed.set(note, st.mtimeMs);
    for (const f of its.found) lines.push({ ...f, note });
  }
  return { lines, changed };
}

/** Keeps which teams there are, for the phone to make issues in; without Linear, none. */
export async function rememberTeams(ctx: Pick<RefreshContext, 'log' | 'state' | 'linear'>, linear: LinearRun): Promise<void> {
  if (!ctx.linear) return void delete ctx.state.linearTeams;
  if (linear.refused || linear.unreadable) return;
  try {
    ctx.state.linearTeams = (await ctx.linear.me()).teams.map(({ id, key, name }) => ({ id, key, name }));
  } catch (e) {
    ctx.log.warn(`Could not read the Linear teams: ${(e as Error).message}`);
  }
}

export async function syncIssueLines(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'state' | 'linear' | 'saveState'>, linear: LinearRun, warnings: string[]): Promise<void> {
  const { config, io, log, state } = ctx;
  if (!ctx.linear) return;
  const t = texts(config.language);
  const { lines, changed } = await linesIn(ctx);
  const kept = state.linearLines ?? { made: {}, next: {} };
  const waiting: Record<string, string> = {};
  /** `key`: a new issue's; `done`: the tick of one already made. */
  const edits: { line: Found; to: string; key?: string; done?: boolean }[] = [];
  /** True: Linear can't be asked anything more now. */
  const stopped = (e: unknown): boolean => {
    if (e instanceof LinearAuthError) linear.refused = true;
    return !(e instanceof LinearError) || e.status === undefined || e.status === 429 || e.status >= 500;
  };

  // The new ones.
  let me: LinearMe | undefined;
  let off = linear.refused || Boolean(linear.unreadable);
  const times = new Map<string, number>();
  for (const l of lines.filter((x) => !x.issue && !x.checked && x.title)) {
    // The same words twice in a note are two issues.
    const same = `${l.note}\0${l.text}`;
    const n = times.get(same) ?? 0;
    times.set(same, n + 1);
    const key = createHash('sha1').update(`${same}\0${n}`).digest('hex');
    if (io.dryRun) {
      io.print(`[dry-run] would make a Linear issue: ${l.title}`);
      continue;
    }
    const seen = kept.next[key];
    waiting[key] = seen ?? randomUUID();
    if (off || (!seen && Date.now() - changed.get(l.note)! < STILL)) continue;
    // Kept before Linear is asked, for when its answer is lost.
    state.linearLines = { made: kept.made, next: { ...kept.next, ...waiting } };
    if (!seen) await ctx.saveState?.();
    try {
      me ??= await ctx.linear.me();
      const team = teamOf(me, l.team);
      if (!team) {
        warnings.push(t.linearWhichTeam(l.title, me.teams.map((x) => `#linear/${x.key.toLowerCase()}`).join(', ')));
        continue;
      }
      let assigneeId = me.id;
      if (l.who) {
        const to = personNamed(await ctx.linear.people(team.id), l.who);
        if (!('person' in to)) {
          warnings.push(to.many.length ? t.linearNewManyPeople(l.title, l.who, to.many.map((p) => p.name).join(', ')) : t.linearNewNoPerson(l.title, l.who));
          continue;
        }
        assigneeId = to.person.id;
      }
      const made = await ctx.linear.create({ id: waiting[key], teamId: team.id, title: l.title, assigneeId, ...(l.due ? { dueDate: l.due } : {}) });
      const url = safeLinearUrl(made.url);
      if (!url) throw new LinearError(`An address that isn't Linear's: ${made.url}`, 400);
      kept.made[made.identifier] = { id: made.id, team: made.teamId, done: false };
      edits.push({ line: l, to: lineMade(l.text, made.identifier, url), key });
      log.info(`Linear: made ${made.identifier}, from ${l.note}`);
    } catch (e) {
      log.warn(`Could not make a Linear issue from ${l.note}: ${(e as Error).message}`);
      if (stopped(e)) {
        off = true;
        linear.unsent.push(waiting[key]);
      } else warnings.push(t.linearNotMade(l.title));
    }
  }

  // The ticks of those already made.
  const byIssue = Map.groupBy(lines.filter((l) => l.issue && kept.made[l.issue]), (l) => l.issue!);
  const open: string[] = [];
  for (const [issue, its] of byIssue) {
    const was = kept.made[issue];
    const ticked = its.find((l) => l.checked !== was.done);
    if (!ticked) {
      if (!was.done) open.push(issue);
      continue;
    }
    if (io.dryRun) {
      io.print(`[dry-run] would ${ticked.checked ? 'complete' : 'reopen'} in Linear: ${issue}`);
      continue;
    }
    try {
      if (off) throw new LinearError('not now');
      await ctx.linear.setDone(was.id, was.team, ticked.checked);
      was.done = ticked.checked;
      log.info(`Linear: ${was.done ? 'completed' : 'reopened'} ${issue}, from ${ticked.note}`);
      for (const l of its) if (l.checked !== was.done) edits.push({ line: l, to: lineTicked(l.text, was.done), done: was.done });
    } catch (e) {
      if (stopped(e)) off = true;
      linear.unsent.push(issue);
      log.warn(`Could not change ${issue} in Linear: ${(e as Error).message}`);
    }
  }
  if (open.length && !off) {
    try {
      const now = new Map((await ctx.linear.byId(open.map((i) => kept.made[i].id))).map((i) => [i.id, i]));
      for (const issue of open) {
        const its = now.get(kept.made[issue].id);
        if (!its || !DONE_TYPES.includes(its.stateType)) continue;
        for (const l of byIssue.get(issue)!) edits.push({ line: l, to: lineTicked(l.text, true), done: true });
      }
    } catch (e) {
      stopped(e);
      log.warn(`Could not read the issues of the lines with #linear: ${(e as Error).message}`);
    }
  }

  if (io.dryRun) return;
  const unwritten: typeof edits = [];
  for (const [note, its] of Map.groupBy(edits, (x) => x.line.note)) {
    const file = vaultFile(config.vaultPath, note);
    const text = await io.read(file);
    const all = text?.split('\n') ?? [];
    let ok = text !== null;
    for (const { line, to } of its) {
      if (all[line.index]?.replace(/\r$/, '') !== line.text) ok = false;
      else all[line.index] = all[line.index].endsWith('\r') ? `${to}\r` : to;
    }
    if (!ok || !(await io.update(file, text!, all.join('\n'), 'Linear issues'))) {
      unwritten.push(...its);
      continue;
    }
    for (const { line, key, done } of its) {
      if (key) delete waiting[key];
      else kept.made[line.issue!].done = done!;
    }
  }
  // A note that changed meanwhile: the next refresh finds a new issue by its ID, and writes its link then. A tick is as it
  // was in the line, or it would look like one taken off by hand.
  for (const { line } of unwritten) if (line.issue) kept.made[line.issue].done = line.checked;
  if (Object.keys(waiting).length || Object.keys(kept.made).length) state.linearLines = { made: kept.made, next: waiting };
  else delete state.linearLines;
}
