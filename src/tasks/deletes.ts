// SPDX-License-Identifier: GPL-3.0-or-later
// Tasks marked `- [-]` in the days' agendas: to be deleted in Google. Those of a synced list are deleted by its sync
// (sync.ts), as when they're marked in the list's note; the ones of other lists, which only the days have, here.

import { cancelledLines } from '../agenda.ts';
import { AuthError } from '../google/errors.ts';
import { texts } from '../i18n.ts';
import type { RefreshContext } from '../sync.ts';
import { dailyNotePath } from '../vault/layout.ts';
import { findSection } from '../vault/sections.ts';

/** Short task ID → its line in the day. What is still in it after the refresh waits to be deleted. */
export type DayDeletes = Map<string, string>;

export async function dayDeletes(ctx: RefreshContext, dates: string[]): Promise<DayDeletes> {
  const { config, state, io } = ctx;
  const out: DayDeletes = new Map();
  for (const date of dates) {
    const ns = state.notes[date];
    if (!ns) continue;
    const text = await io.read(dailyNotePath(config, date));
    for (const [id, line] of cancelledLines((text && findSection(text, 'agenda')?.lines) || [])) {
      const ref = state.tasks[id];
      // Only a task NotesBook wrote in that day: another's number may be the same in a note from before.
      if (!ref || ref.source === 'linear' || !ns.renders.some((r) => id in r.ticks)) continue;
      out.set(id, line);
    }
  }
  return out;
}

export async function deleteUnsynced(ctx: RefreshContext, deletes: DayDeletes, warnings: string[], authFailed: Set<string>): Promise<void> {
  const { config, state, io, log, google, now } = ctx;
  const tx = texts(config.language);
  const warn = (w: string) => {
    if (!warnings.includes(w)) warnings.push(w);
  };
  let unsent = 0;
  for (const [id, line] of [...deletes]) {
    const known = state.taskSync?.tasks[id];
    if (known && config.taskLists.some((l) => l.key === known.listKey)) continue;
    const ref = state.tasks[id];
    if (!config.accounts.find((a) => a.key === ref.account)?.taskSync) {
      deletes.delete(id);
      continue;
    }
    if (authFailed.has(ref.account)) continue;
    try {
      const t = await google.getTask(ref.account, ref.listId, ref.taskId);
      const repeats = line.includes(' \u{1F501} ') || config.taskLists.some((l) => l.account === ref.account && l.listId === ref.listId && l.recurring);
      const refused = !t ? null
        : repeats ? tx.taskDeleteRepeats(t.title)
        : (await google.tasks(ref.account, ref.listId, now)).some((s) => s.parent === t.id) ? tx.taskDeleteSubtasks(t.title) : null;
      if (refused) warn(refused);
      else if (io.dryRun) io.print(`[dry-run] would delete task ${id}`);
      else {
        if (t) {
          await google.deleteTask(ref.account, ref.listId, ref.taskId);
          log.info(`Google Tasks: delete task ${id} ("${t.title}"${t.due ? `, ${t.due.slice(0, 10)}` : ''})`);
        }
        delete state.tasks[id];
      }
      deletes.delete(id);
    } catch (e) {
      if (e instanceof AuthError) authFailed.add(e.account);
      unsent++;
      log.warn(`Could not delete task ${id}: ${(e as Error).message}`);
    }
  }
  if (unsent) warn(tx.unsentTaskChanges(unsent));
}
