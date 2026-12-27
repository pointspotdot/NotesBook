// SPDX-License-Identifier: GPL-3.0-or-later
// A Linear issue given to someone else: "@Ana" typed at the end of its line in a daily note's agenda, someone chosen in
// the notebook, or another name in the issue's note (linearNotes.ts). A name no one in the team has, or more than one
// has, changes nothing: the agenda's status line says so.

import { LINKED, taskLines } from './agenda.ts';
import { type Texts, texts } from './i18n.ts';
import { LinearAuthError, LinearError, type LinearPerson } from './linear.ts';
import type { LinearRun, RefreshContext } from './sync.ts';
import { dailyNotePath } from './vault/layout.ts';
import { findSection, replaceSection } from './vault/sections.ts';

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Who a name says: the whole name, or else a short name or a first name that is only one person's. */
export function personNamed(people: LinearPerson[], said: string): { person: LinearPerson } | { many: LinearPerson[] } {
  // "@Ana", or a link to their note: "[[People/Ana Silva|Ana]]".
  const name = fold(said.trim().replace(/^@/, '').replace(/^\[\[(?:[^\]|]*\/)?([^\]|]+)(?:\|[^\]]*)?\]\]$/, '$1'));
  if (!name) return { many: [] };
  const whole = people.filter((p) => fold(p.name) === name);
  // Someone's short name can be another's first name: then it isn't clear who it is.
  const found = whole.length ? whole : people.filter((p) => fold(p.displayName) === name || fold(p.name).startsWith(`${name} `));
  return found.length === 1 ? { person: found[0] } : { many: found };
}

export const notFound = (t: Texts, issue: string, said: string, many: LinearPerson[]): string =>
  many.length ? t.linearManyPeople(issue, said, many.map((p) => p.name).join(', ')) : t.linearNoPerson(issue, said);

/** The name at the end of a task's line, after its ID or just before it, and the line without it. */
export function givenTo(line: string): { name: string; line: string } | null {
  const after = /^(.*%%t\d+%%)\s*@([^%]+)$/.exec(line);
  if (after) return after[2].trim() ? { name: after[2].trim(), line: after[1] } : null;
  // After the list's name: an @ in the title is only a part of it.
  const before = /^(.* · \*(?:\\.|[^*\\])+\*[^*@]*?)\s*@([^*%]+?)\s*(%%t\d+%%)\s*$/.exec(line);
  return before ? { name: before[2], line: `${before[1]} ${before[3]}` } : null;
}

/** Sends the issues given to someone in the days' agendas, and takes the name off the line once it is dealt with. */
export async function sendAssigned(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'state' | 'linear'>, days: string[], linear: LinearRun, warnings: string[]): Promise<void> {
  const { config, io, log, state } = ctx;
  if (!ctx.linear) return;
  const t = texts(config.language);
  for (const date of days) {
    const file = dailyNotePath(config, date);
    const text = await io.read(file);
    const lines = text === null ? undefined : findSection(text, 'agenda')?.lines;
    if (!lines) continue;
    const next = [...lines];
    for (const [id, line] of taskLines(lines)) {
      const ref = state.tasks[id];
      const given = ref?.source === 'linear' ? givenTo(line) : null;
      if (!given) continue;
      const issue = LINKED.exec(line.replace(/^(?:> ?)*- \[.\] /, ''))?.[1] ?? id;
      if (io.dryRun) {
        io.print(`[dry-run] would assign in Linear: ${issue} to ${given.name}`);
        continue;
      }
      try {
        if (linear.refused) throw new LinearAuthError('refused');
        const to = personNamed(await ctx.linear.people(ref.listId), given.name);
        if ('person' in to) {
          await ctx.linear.assign(ref.taskId, to.person.id);
          log.info(`Linear: assigned ${issue}, from the note ${date}`);
        } else warnings.push(notFound(t, issue, given.name, to.many));
      } catch (e) {
        const answered = e instanceof LinearError && e.status !== undefined && e.status !== 429 && e.status < 500;
        if (!answered) {
          // It waits in its line, which stays as it is: Linear isn't read in this refresh.
          if (e instanceof LinearAuthError) linear.refused = true;
          else linear.unreadable = true;
          linear.unsent.push(id);
          log.warn(`Could not assign ${issue} in Linear: ${(e as Error).message}`);
          continue;
        }
        warnings.push(t.linearNotGiven(issue, given.name));
        log.warn(`Linear did not assign ${issue}: ${(e as Error).message}`);
      }
      next[lines.indexOf(line)] = given.line;
    }
    if (next.some((l, i) => l !== lines[i])) await io.update(file, text!, replaceSection(text!, 'agenda', next)!, 'agenda');
  }
}
