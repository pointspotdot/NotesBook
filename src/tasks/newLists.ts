// SPDX-License-Identifier: GPL-3.0-or-later
// Accounts with "sync new lists" on: a Google Tasks list that appears in the account is added to the settings
// (taskLists), with a tag and a mirror note made from its title, so it syncs from then on like any other list.
//
// The tag and the note are chosen once and saved: renaming the list in Google later changes neither (lists are matched
// by ID). The lists already there when the option is turned on are not added here: the settings page ticks them then,
// and one left unticked stays unsynced.

import type { TaskListConfig } from '../config.ts';
import { AuthError } from '../google/errors.ts';
import type { RefreshContext } from '../sync.ts';
import { emptyTaskSync } from './sync.ts';

/** A #gtask/ tag from a list's title: lowercase letters, digits and dashes (as the settings page suggests). */
export function tagFromTitle(title: string): string {
  const k = title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return k && !/^\d+$/.test(k) ? k : 'lista';
}

/** A mirror note name from a list's title: without leading emoji or symbols, nor characters a note name can't have. */
export function noteFromTitle(title: string): string {
  return title.normalize('NFC').replace(/^[^\p{L}\p{N}]+/u, '').replace(/[\\/:*?"<>|#^[\]]/g, '').trim();
}

/** `base`, or `base` with " 2", "-3"… after it, so that it isn't in `taken` (compared ignoring case). */
function unique(base: string, taken: Set<string>, sep: string): string {
  let v = base;
  for (let n = 2; taken.has(v.toLowerCase()); n++) v = `${base}${sep}${n}`;
  taken.add(v.toLowerCase());
  return v;
}

/**
 * Adds the new lists of accounts with "sync new lists" on to `ctx.config.taskLists` (for this refresh) and, through
 * `ctx.saveTaskLists`, to the settings file. A list that can't be saved is tried again next time.
 */
export async function addNewTaskLists(ctx: RefreshContext): Promise<void> {
  const { config, state, google, io, log } = ctx;
  const accounts = config.accounts.filter((a) => a.taskSync && a.syncNewLists);
  const ts = (state.taskSync ??= emptyTaskSync());
  // Accounts with the option off forget what they saw: turning it on again starts from the lists there then.
  for (const key of Object.keys(ts.knownLists ?? {})) if (!accounts.some((a) => a.key === key)) delete ts.knownLists![key];
  if (!accounts.length) return;
  const known = (ts.knownLists ??= {});

  for (const account of accounts) {
    let lists: { id: string; title: string }[];
    try {
      lists = await google.taskLists(account.key);
    } catch (e) {
      // A sign-in problem is reported by the rest of the refresh.
      if (!(e instanceof AuthError)) log.warn(`Could not look for new task lists in "${account.key}": ${(e as Error).message}`);
      continue;
    }
    const synced = new Set(config.taskLists.map((l) => l.listId));
    if (!known[account.key]) {
      known[account.key] = lists.map((l) => l.id);
      continue;
    }
    const seen = new Set(known[account.key]);
    const fresh = lists.filter((l) => !seen.has(l.id) && !synced.has(l.id));
    // Lists deleted in Google are forgotten; lists synced or seen stay known.
    const stillThere = (id: string) => lists.some((l) => l.id === id);
    known[account.key] = known[account.key].filter(stillThere);
    for (const l of lists) if (synced.has(l.id) && !known[account.key].includes(l.id)) known[account.key].push(l.id);
    if (!fresh.length) continue;

    const tags = new Set(config.taskLists.map((l) => l.key.toLowerCase()));
    const notes = new Set(config.taskLists.map((l) => l.note.toLowerCase()));
    const added: TaskListConfig[] = fresh.map((l) => {
      const key = unique(tagFromTitle(l.title), tags, '-');
      const note = unique(noteFromTitle(l.title) || key, notes, ' ');
      return { key, account: account.key, listId: l.id, note, recurring: false };
    });
    const names = added.map((l) => `"${l.note}" (#gtask/${l.key})`).join(', ');
    if (io.dryRun) {
      io.print(`[dry-run] would sync the new task list(s) of "${account.key}": ${names}`);
      continue;
    }
    const saved = ctx.saveTaskLists ? await ctx.saveTaskLists(added).catch((e) => (log.warn(`Could not save the new task lists: ${(e as Error).message}`), false)) : false;
    if (!saved) continue; // tried again next time
    config.taskLists.push(...added);
    known[account.key].push(...added.map((l) => l.listId));
    log.info(`New task list(s) in "${account.key}", synced from now on: ${names}`);
  }
}
