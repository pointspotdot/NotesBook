// SPDX-License-Identifier: GPL-3.0-or-later
// Feature 3: two-way sync between Google Tasks lists and the vault (mirror notes and tagged lines).
//
// Each refresh: read Google; read the mirror notes and the tagged lines; for every known task,
// combine the changes on both sides since the last sync (merge.ts); send changes to Google; then
// write the mirror notes' owned sections and, on tagged lines, only the checkbox, date and ID.
// Task IDs (%%tN%%) are the same as in the daily agenda (state.tasks).

import type { Language } from '../config.ts';
import { texts } from '../i18n.ts';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { TaskListConfig } from '../config.ts';
import { mirrorNote } from '../vault/roles.ts';
import type { GoogleTask } from '../agenda.ts';
import { AuthError } from '../google/errors.ts';
import { shortId } from '../state.ts';
import type { RefreshContext } from '../sync.ts';
import { findSection, replaceSection } from '../vault/sections.ts';
import { type MirrorTask, type TaskLine, deletedLine, mirrorLines, mirrorSectionTasks, parseTaskLine, taggedLines, updateTaggedLine } from './lines.ts';
import type { DayDeletes } from './deletes.ts';
import { type TaskFields, mergeTask } from './merge.ts';
import { keepWho, taskKeys, type With, whoOf, withText } from '../whoWith.ts';
import { localDate } from '../dates.ts';

export interface TaskBaseline extends TaskFields {
  listKey: string;
  /** "mirror", or the note (path in the vault, forward slashes) holding the tagged line. */
  home: string;
  /** NotesBook made it in Google, which can't make one that repeats: it doesn't, whatever its list says. */
  made?: true;
  /** The vault wasn't updated after the last sync (the note changed meanwhile): what it still says. */
  pendingVault?: TaskFields;
  /** Who its line was with when last written, as written there; none, left out. */
  who?: string;
}

export interface TaskSyncState {
  /** Short task ID → the task as last synced. */
  tasks: Record<string, TaskBaseline>;
  /** Tasks no longer synced (line deleted, untagged, or gone from Google): never listed or created again. */
  dropped: string[];
  /** Per list: titles of tasks seen to repeat (a task with the same title came back with a new ID). */
  recurringTitles: Record<string, string[]>;
  /** Per account with "sync new lists" on: the IDs of its lists already seen, which are never added by themselves. */
  knownLists?: Record<string, string[]>;
}

export const emptyTaskSync = (): TaskSyncState => ({ tasks: {}, dropped: [], recurringTitles: {} });

/** Whether a task repeats, as far as NotesBook can know: it was seen to, or its list is said to and it wasn't made here. */
export const taskRepeats = (ts: TaskSyncState | undefined, list: TaskListConfig, id: string, title: string): boolean =>
  (ts?.recurringTitles[list.key] ?? []).includes(title) || (list.recurring && !ts?.tasks[id]?.made);

/** The sections of a list's note: its own tasks, and the ones written in other notes. */
export const MIRROR = 'tarefas';
export const OTHERS = 'outras';
const KEEP_DONE_DAYS = 7;

const abs = (vault: string, rel: string) => path.join(vault, ...rel.split('/')).normalize('NFC');
const dueOf = (t: GoogleTask) => (t.due ? t.due.slice(0, 10) : null);
const fieldsOf = (t: GoogleTask): TaskFields => ({ title: t.title, due: dueOf(t), done: t.status === 'completed' });
const setWho = (base: TaskBaseline, w: With | undefined) => {
  if (withText(w)) base.who = withText(w);
  else delete base.who;
};
const same = (a: TaskFields, b: TaskFields) => a.title === b.title && a.due === b.due && a.done === b.done;
const lineFields = (l: TaskLine): TaskFields => ({ title: l.title, due: l.due, done: l.checked });

/** The content of a new mirror note. */
export function mirrorNoteContent(list: TaskListConfig, language: Language = 'pt'): string {
  const t = texts(language);
  return (
    `# ✅ ${list.note}\n\n` +
    `${t.mirrorComment(list.key)}\n\n` +
    `%% vault-sync:start ${MIRROR} %%\n%% vault-sync:end ${MIRROR} %%\n\n` +
    `## ${t.fromOtherNotes}\n%% vault-sync:start ${OTHERS} %%\n%% vault-sync:end ${OTHERS} %%\n`
  );
}

// --- Reading tagged lines (only notes whose modification time changed are read again) --------

interface TaggedLine {
  /** The note, in the vault (forward slashes). */
  path: string;
  index: number;
  task: TaskLine;
}

const scanCache = new Map<string, { mtimeMs: number; size: number; found: { index: number; task: TaskLine }[] }>();

/** Tagged lines in the vault, except in `skip` (the tasks and templates folders). */
async function scanTagged(vault: string, skip: string[]): Promise<{ lines: TaggedLine[]; notes: number } | null> {
  const lines: TaggedLine[] = [];
  let notes = 0;
  const seen = new Set<string>();
  async function walk(rel: string): Promise<void> {
    for (const e of await fs.readdir(path.join(vault, rel), { withFileTypes: true })) {
      const name = e.name.normalize('NFC');
      if (name.startsWith('.')) continue;
      const child = rel ? `${rel}/${name}` : name;
      if (e.isDirectory()) {
        if (!skip.includes(child)) await walk(child);
      } else if (e.isFile() && name.toLowerCase().endsWith('.md')) {
        notes++;
        const file = path.join(vault, child);
        seen.add(file);
        const st = await fs.stat(file);
        let cached = scanCache.get(file);
        if (!cached || cached.mtimeMs !== st.mtimeMs || cached.size !== st.size) {
          const text = await fs.readFile(file, 'utf8');
          cached = { mtimeMs: st.mtimeMs, size: st.size, found: text.includes('#gtask/') ? taggedLines(text) : [] };
          scanCache.set(file, cached);
        }
        for (const f of cached.found) lines.push({ path: child, ...f });
      }
    }
  }
  try {
    await walk('');
  } catch {
    return null;
  }
  for (const k of scanCache.keys()) if (k.startsWith(vault) && !seen.has(k)) scanCache.delete(k);
  return notes === 0 ? null : { lines, notes };
}

// --- The sync -----------------------------------------------------------------------------

interface MirrorNote {
  list: TaskListConfig;
  file: string;
  text: string;
  tasks: TaskLine[];
  /** Ticks in "De outras notas". */
  others: Map<string, boolean>;
  /** What will be written. */
  model: (MirrorTask & { done: boolean; completed?: string })[];
  /** The ones marked `- [-]` there. */
  othersCancelled: Set<string>;
  othersModel: { id: string; done: boolean; cancelled?: boolean; title: string; due: string | null; note: string }[];
  /** Lines kept as they are (a new task not created yet, an unknown ID). */
  kept: string[];
  /** Tasks made in Google now, whose lines have no ID in the note yet. */
  made: { id: string; line: TaskLine }[];
}

/** Writes the IDs of the tasks just made on their lines, in the note as it is now. */
async function giveIds(mirror: MirrorNote, io: RefreshContext['io']): Promise<void> {
  for (let tries = 0; tries < 3; tries++) {
    const text = await io.read(mirror.file);
    const lines = text === null ? undefined : findSection(text, MIRROR)?.lines;
    if (!lines) return;
    for (const { id, line } of mirror.made) {
      const at = lines.findIndex((l) => {
        const t = /^\s/.test(l) ? null : parseTaskLine(l);
        return t && !t.id && t.title === line.title && t.due === line.due;
      });
      if (at >= 0) lines[at] = updateTaggedLine(lines[at], { id });
    }
    if (await io.update(mirror.file, text!, replaceSection(text!, MIRROR, lines)!, `mirror note "${mirror.list.note}"`)) return;
  }
}

export async function syncTasks(ctx: RefreshContext, warnings: string[], authFailed: Set<string>, deletes: DayDeletes = new Map()): Promise<void> {
  const { config, state, io, log, google, now } = ctx;
  const lists = config.taskLists;
  if (lists.length === 0) return;
  const ts = (state.taskSync ??= emptyTaskSync());
  const dropped = new Set(ts.dropped);
  const droppedBefore = new Set(ts.dropped);
  const vault = config.vaultPath;
  const since = new Date(now.getTime() - KEEP_DONE_DAYS * 86_400_000);
  const tx = texts(config.language);
  const warn = (w: string) => {
    if (!warnings.includes(w)) warnings.push(w);
  };
  const listByKey = new Map(lists.map((l) => [l.key, l]));

  // 1. Google. If a list can't be read, nothing is synced this time (no conclusions from half the data).
  const fromGoogle = new Map<string, { t: GoogleTask; list: TaskListConfig }>();
  let subtasks = 0;
  const parents = new Set<string>();
  for (const list of lists) {
    if (authFailed.has(list.account)) return;
    let tasks: GoogleTask[];
    try {
      tasks = await google.tasks(list.account, list.listId, since);
    } catch (e) {
      if (e instanceof AuthError) authFailed.add(list.account);
      else log.warn(`Tasks not synced: could not read the list "${list.key}": ${(e as Error).message}`);
      return;
    }
    for (const t of tasks) {
      if (t.deleted) continue;
      if (t.parent) {
        subtasks++;
        parents.add(t.parent);
        continue;
      }
      fromGoogle.set(shortId(state, { account: list.account, listId: list.listId, taskId: t.id }), { t, list });
    }
  }
  if (subtasks) warn(tx.subtasks(subtasks));
  // The newest day of each task still in Google's lists, by list and title.
  const newestDue = new Map<string, string>();
  const titleIn = (list: TaskListConfig, title: string) => JSON.stringify([list.key, title]);
  for (const { t, list } of fromGoogle.values()) {
    const due = dueOf(t);
    const key = titleIn(list, t.title);
    if (due && due > (newestDue.get(key) ?? '')) newestDue.set(key, due);
  }

  // 2. The vault: mirror notes and tagged lines.
  const mirrors = new Map<string, MirrorNote>();
  const folderExists = await fs.stat(abs(vault, config.vault.tasksFolder)).then((s) => s.isDirectory()).catch(() => false);
  for (const list of lists) {
    const file = abs(vault, mirrorNote(config.vault, list.note));
    let text = await io.read(file);
    if (text === null) {
      if (!folderExists) {
        warn(tx.tasksFolderMissing(config.vault.tasksFolder));
        continue;
      }
      text = mirrorNoteContent(list, config.language);
      if (!(await io.create(file, text))) continue;
      log.info(`Created mirror note ${mirrorNote(config.vault, list.note)}`);
    }
    const secT = findSection(text, MIRROR);
    const secO = findSection(text, OTHERS);
    if (!secT || !secO) {
      warn(tx.mirrorNoMarkers(list.note, list.key));
      continue;
    }
    const others = new Map<string, boolean>();
    const othersCancelled = new Set<string>();
    for (const l of secO.lines) {
      const t = parseTaskLine(l);
      if (t?.id && t.cancelled) othersCancelled.add(t.id);
      else if (t?.id) others.set(t.id, t.checked);
    }
    mirrors.set(list.key, { list, file, text, tasks: mirrorSectionTasks(secT.lines), others, othersCancelled, model: [], othersModel: [], kept: [], made: [] });
  }
  const scan = await scanTagged(vault, [config.vault.tasksFolder, config.vault.templatesFolder]);
  if (!scan) {
    log.warn('Tasks not synced: could not read the vault');
    return;
  }

  const tagged = new Map<string, TaggedLine>();
  const newTagged: TaggedLine[] = [];
  for (const l of scan.lines) {
    if (l.task.cancelled && !l.task.id) continue; // cancelled before it was ever a task, or deleted already
    if (!listByKey.has(l.task.tag!)) {
      warn(tx.unknownTag(l.task.tag!, l.path));
      continue;
    }
    if (!l.task.id) newTagged.push(l);
    else if (tagged.has(l.task.id)) warn(tx.taskOnManyLines(l.task.id, l.path));
    else tagged.set(l.task.id, l);
  }

  const taggedUpdates: { line: TaggedLine; change: Parameters<typeof updateTaggedLine>[1]; deleted?: true }[] = [];
  const vanishedTitles = new Map<string, Set<string>>();
  let past = 0;
  let unsent = 0;
  const isRecurring = (list: TaskListConfig, title: string) => list.recurring || (ts.recurringTitles[list.key] ?? []).includes(title);
  const drop = (id: string) => {
    dropped.add(id);
    delete ts.tasks[id];
  };

  // Who each task is with: only the vault says it, and what repeats keeps it for the next times.
  const who = (state.who ??= {});
  const today = localDate(now);
  const keysOf = (id: string, list: TaskListConfig, title: string) => taskKeys(id, list, title, taskRepeats(ts, list, id, title));
  const whoNow = (id: string) => {
    const base = ts.tasks[id];
    const list = base && listByKey.get(base.listKey);
    return list && whoOf(who, keysOf(id, list, base.title), today);
  };
  const takeWho = (id: string, w: With | undefined) => {
    const base = ts.tasks[id];
    const list = base && listByKey.get(base.listKey);
    if (!list || withText(w) === (base.who ?? '')) return;
    keepWho(who, keysOf(id, list, base.title), w, today);
    setWho(base, w);
  };
  for (const m of mirrors.values()) for (const l of m.tasks) if (l.id && ts.tasks[l.id]?.home === 'mirror') takeWho(l.id, l.with);
  for (const [id, l] of tagged) if (ts.tasks[id] && ts.tasks[id].home !== 'mirror') takeWho(id, l.task.with);

  const send = async (what: string, fn: () => Promise<void>): Promise<boolean> => {
    if (io.dryRun) {
      io.print(`[dry-run] would ${what}`);
      return true;
    }
    try {
      await fn();
      log.info(`Google Tasks: ${what}`);
      return true;
    } catch (e) {
      if (e instanceof AuthError) authFailed.add(e.account);
      unsent++;
      log.warn(`Could not ${what}: ${(e as Error).message}`);
      return false;
    }
  };

  // 3. Known tasks.
  for (const [id, base] of Object.entries(ts.tasks)) {
    const list = listByKey.get(base.listKey);
    const ref = state.tasks[id];
    if (!list || !ref) {
      delete ts.tasks[id];
      continue;
    }
    const mirror = mirrors.get(list.key);
    if (base.home === 'mirror' && !mirror) continue; // can't see its home now: decide nothing
    const homeLine = base.home === 'mirror' ? mirror!.tasks.find((t) => t.id === id) : tagged.get(id)?.task;
    if (homeLine && base.home !== 'mirror') base.home = tagged.get(id)!.path; // the note was moved or renamed
    // Marked `- [-]` in any of its places.
    const cancelled = Boolean(homeLine?.cancelled || mirror?.othersCancelled.has(id) || deletes.has(id));

    let g = fromGoogle.get(id)?.t ?? null;
    if (!g) {
      // Not open, not completed in the last 7 days: look it up only if something depends on it.
      const vaultChanged = cancelled || (homeLine && !same(lineFields(homeLine), base));
      if (base.done && homeLine && !vaultChanged) {
        if (base.home === 'mirror') drop(id); // completed long ago: leaves the mirror note
        continue;
      }
      try {
        g = await google.getTask(ref.account, ref.listId, ref.taskId);
      } catch (e) {
        log.warn(`Could not read task ${id}: ${(e as Error).message}`);
        continue;
      }
      if (!g) {
        // Gone from Google (e.g. a past occurrence of a recurring task): not completed, just no longer listed.
        drop(id);
        if (!vanishedTitles.has(list.key)) vanishedTitles.set(list.key, new Set());
        vanishedTitles.get(list.key)!.add(base.title);
        log.info(`Task ${id} ("${base.title}") no longer exists in Google; no longer synced`);
        continue;
      }
      // A past day of a repeating task: Google still has it open, but lists only a newer one. It leaves the note and
      // stays as it is in Google. One ticked in the note is the user's word, and goes on to Google below.
      const due = dueOf(g);
      if (base.home === 'mirror' && homeLine && !homeLine.checked && g.status !== 'completed' && !g.parent && due
        && isRecurring(list, g.title) && due < (newestDue.get(titleIn(list, g.title)) ?? '')) {
        drop(id);
        past++;
        continue;
      }
    }
    const gf = fieldsOf(g);

    if (cancelled) {
      const refused = taskRepeats(ts, list, id, g.title) || homeLine?.recurring ? tx.taskDeleteRepeats(g.title) : parents.has(g.id) ? tx.taskDeleteSubtasks(g.title) : null;
      if (!refused) {
        const ok = await send(`delete task ${id} ("${gf.title}"${gf.due ? `, ${gf.due}` : ''})`, () => google.deleteTask(ref.account, ref.listId, ref.taskId));
        const line = base.home === 'mirror' ? undefined : tagged.get(id);
        if (ok) {
          deletes.delete(id);
          if (line) taggedUpdates.push({ line, change: {}, deleted: true });
          if (!io.dryRun) {
            drop(id);
            delete state.tasks[id];
          }
        } else {
          // Not sent: it stays marked in its line, and is tried again.
          deletes.set(id, deletes.get(id) ?? '');
          if (base.home === 'mirror') mirror!.model.push({ id, ...gf, checked: gf.done, cancelled: true, recurring: false, notes: g.notes, completed: g.completed });
          else if (line) {
            taggedUpdates.push({ line, change: { cancelled: true } });
            mirror?.othersModel.push({ id, ...gf, cancelled: true, note: line.path });
          }
        }
        continue;
      }
      deletes.delete(id);
      warn(refused);
    }

    if (!homeLine) {
      // Its line was deleted, or its #gtask/ tag removed: complete it in Google, and stop syncing it.
      const ok = gf.done || (await send(`complete task ${id} ("${gf.title}"): its line was deleted`, () => google.patchTask(ref.account, ref.listId, ref.taskId, { done: true })));
      if (ok && !io.dryRun) drop(id);
      continue;
    }
    if (homeLine.tag && homeLine.tag !== list.key) warn(tx.taskListMove(homeLine.title, list.key));

    // What the vault says; if the last write didn't reach the note, its old text isn't an edit.
    let home = lineFields(homeLine);
    if (homeLine.cancelled) home.done = base.done; // refused above: as if not marked
    if (base.pendingVault && same(home, base.pendingVault)) home = { title: base.title, due: base.due, done: base.done };
    const otherTick = base.home !== 'mirror' ? mirror?.others.get(id) : undefined;
    const recurring = taskRepeats(ts, list, id, gf.title);
    const m = mergeTask({ base, google: gf, home, otherTicks: otherTick === undefined ? [] : [otherTick], recurring });
    for (const c of m.conflicts) {
      warn(tx.taskBothChanged(gf.title, c === 'title' ? 'text' : 'date'));
      log.warn(`Task ${id}: ${c} changed on both sides; kept Google's. The vault had: ${JSON.stringify(home[c])}`);
    }
    if (m.ignoredRecurring) warn(tx.taskRepeats(gf.title));

    let synced = true;
    if (Object.keys(m.toGoogle).length) {
      synced = await send(`update task ${id} ("${m.result.title}"): ${JSON.stringify(m.toGoogle)}`, () =>
        google.patchTask(ref.account, ref.listId, ref.taskId, m.toGoogle),
      );
    }
    if (synced && !io.dryRun) {
      // One that repeats keeps its people under its new title.
      const [before, after] = [keysOf(id, list, base.title), keysOf(id, list, m.result.title)];
      if (before.all && after.all && before.all !== after.all && who[before.all]) who[after.all] ??= { ...who[before.all] };
      Object.assign(base, m.result);
    }

    // What the vault will show.
    if (base.home === 'mirror') {
      mirror!.model.push({ id, ...m.result, checked: m.result.done, recurring, notes: g.notes, completed: g.completed });
    } else {
      const line = tagged.get(id)!;
      taggedUpdates.push({ line, change: { checked: m.result.done, due: m.result.due, title: m.result.title } });
      // Listed while open, and for 7 days after being completed (also when completed just now).
      if (!m.result.done || !g.completed || new Date(g.completed) >= since) {
        mirror?.othersModel.push({ id, done: m.result.done, title: m.result.title, due: m.result.due, note: line.path });
      }
    }
  }

  if (past) log.info(`${past} past days of repeating tasks, no longer in Google's lists, left the task notes; not completed in Google`);

  // 4. New tasks written in the vault.
  for (const mirror of mirrors.values()) {
    const { list } = mirror;
    for (const line of mirror.tasks) {
      if (line.id && (ts.tasks[line.id] || dropped.has(line.id))) continue;
      if (line.id) {
        warn(tx.unknownTaskId(list.note, line.id));
        mirror.kept.push(...mirrorLines({ id: line.id, checked: line.checked, cancelled: line.cancelled, title: line.title, due: line.due, recurring: line.recurring, with: line.with }));
        continue;
      }
      if (!line.title || line.cancelled) continue;
      let created: GoogleTask | null = null;
      const ok = await send(`create task "${line.title}" in "${list.key}"`, async () => {
        created = await google.insertTask(list.account, list.listId, lineFields(line));
      });
      if (!ok || !created) {
        mirror.kept.push(`- [${line.checked ? 'x' : ' '}] ${line.title}${withText(line.with)}${line.due ? ` \u{1F4C5} ${line.due}` : ''}`);
        continue;
      }
      const t = created as GoogleTask;
      const id = shortId(state, { account: list.account, listId: list.listId, taskId: t.id });
      ts.tasks[id] = { listKey: list.key, home: 'mirror', made: true, ...lineFields(line) };
      takeWho(id, line.with);
      mirror.model.push({ id, ...lineFields(line), checked: line.checked, recurring: false });
      mirror.made.push({ id, line });
    }
  }
  for (const line of newTagged) {
    const list = listByKey.get(line.task.tag!)!;
    let created: GoogleTask | null = null;
    const ok = await send(`create task "${line.task.title}" in "${list.key}" (from ${line.path})`, async () => {
      created = await google.insertTask(list.account, list.listId, lineFields(line.task));
    });
    if (!ok || !created) continue;
    const t = created as GoogleTask;
    const id = shortId(state, { account: list.account, listId: list.listId, taskId: t.id });
    ts.tasks[id] = { listKey: list.key, home: line.path, made: true, ...lineFields(line.task) };
    takeWho(id, line.task.with);
    taggedUpdates.push({ line, change: { id } });
    mirrors.get(list.key)?.othersModel.push({ id, done: line.task.checked, title: line.task.title, due: line.task.due, note: line.path });
  }

  // 5. New tasks from Google: they live in the mirror note. Completed ones are not added. A task dropped
  // in an earlier refresh was completed in Google then, so one that is open again was reopened there (by
  // hand, or by a tool that reopens tasks): it comes back, in the mirror note. (One dropped in this
  // refresh is still open in what was read from Google in step 1.)
  for (const [id, { t, list }] of fromGoogle) {
    if (ts.tasks[id] || t.status === 'completed' || !t.title.trim()) continue;
    if (dropped.has(id) && !droppedBefore.has(id)) continue;
    const mirror = mirrors.get(list.key);
    if (!mirror) continue;
    if (dropped.has(id)) {
      if (io.dryRun) continue;
      dropped.delete(id);
      log.info(`Task ${id} ("${t.title}") was reopened in Google; synced again`);
    }
    if (vanishedTitles.get(list.key)?.has(t.title)) {
      const titles = (ts.recurringTitles[list.key] ??= []);
      if (!titles.includes(t.title)) titles.push(t.title);
    }
    const f = fieldsOf(t);
    if (!io.dryRun) ts.tasks[id] = { listKey: list.key, home: 'mirror', ...f };
    mirror.model.push({ id, ...f, checked: f.done, recurring: isRecurring(list, f.title), notes: t.notes });
  }

  // 6. Write the vault.
  const order = (a: { done: boolean; due: string | null; title: string }, b: typeof a) =>
    Number(a.done) - Number(b.done) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.title.localeCompare(b.title);
  for (const mirror of mirrors.values()) {
    const tasks = [...mirror.model].sort(order).flatMap((t) => mirrorLines({ ...t, with: whoNow(t.id) }));
    const others = [...mirror.othersModel]
      .sort(order)
      .map((o) => `- [${o.cancelled ? '-' : o.done ? 'x' : ' '}] ${o.title.replace(/%+/g, '%')}${withText(whoNow(o.id))} · [[${o.note.replace(/\.md$/i, '')}|${path.basename(o.note, '.md')}]] %%${o.id}%%`);
    let next = replaceSection(mirror.text, MIRROR, [...tasks, ...mirror.kept])!;
    next = replaceSection(next, OTHERS, others)!;
    const written = () => {
      for (const t of mirror.model) if (ts.tasks[t.id]) setWho(ts.tasks[t.id], whoNow(t.id));
    };
    if (next === mirror.text) {
      written();
      continue;
    }
    if (await io.update(mirror.file, mirror.text, next, `mirror note "${mirror.list.note}"`)) {
      written();
      log.info(`Updated mirror note ${mirror.list.note}`);
    } else {
      // The note changed meanwhile: remember what it still says, so it isn't taken as an edit.
      const inNote = new Set(mirror.tasks.map((t) => t.id));
      for (const t of mirror.tasks) if (t.id && ts.tasks[t.id]) ts.tasks[t.id].pendingVault ??= lineFields(t);
      // A task just made keeps its line, so it isn't made again; one that only came from Google was never in the note,
      // and comes again next time: without its line it would be taken as deleted, and completed.
      const made = new Set(mirror.made.map((m) => m.id));
      for (const t of mirror.model) if (!inNote.has(t.id) && !made.has(t.id)) delete ts.tasks[t.id];
      if (made.size) await giveIds(mirror, io);
      log.info(`Mirror note ${mirror.list.note} changed while syncing; it will be updated next time`);
      continue;
    }
    for (const t of mirror.model) if (ts.tasks[t.id]) delete ts.tasks[t.id].pendingVault;
  }

  for (const u of taggedUpdates) {
    const id = u.line.task.id ?? u.change.id;
    if (id && !u.deleted && ts.tasks[id]) u.change.with = whoNow(id) ?? null;
  }
  const byNote = new Map<string, typeof taggedUpdates>();
  for (const u of taggedUpdates) byNote.set(u.line.path, [...(byNote.get(u.line.path) ?? []), u]);
  for (const [note, updates] of byNote) {
    const file = abs(vault, note);
    const text = await io.read(file);
    if (text === null) continue;
    const lines = text.split('\n');
    for (const u of updates) {
      const current = parseTaskLine(lines[u.line.index] ?? '');
      // Only the line that was read: same ID (or, for a new task, still without one and the same title).
      if (!current || current.id !== u.line.task.id || current.title !== u.line.task.title) continue;
      lines[u.line.index] = u.deleted ? deletedLine(lines[u.line.index]) : updateTaggedLine(lines[u.line.index], u.change);
    }
    const next = lines.join('\n');
    if (next === text) continue;
    const ids = updates.map((u) => u.line.task.id ?? u.change.id).filter((x): x is string => !!x);
    if (await io.update(file, text, next, `tagged tasks (${ids.join(', ')})`)) {
      log.info(`Updated tagged tasks in ${note}`);
      for (const id of ids) if (ts.tasks[id]) delete ts.tasks[id].pendingVault;
      for (const u of updates) {
        const base = ts.tasks[u.line.task.id ?? u.change.id ?? ''];
        if (base && u.change.with !== undefined) setWho(base, u.change.with ?? undefined);
      }
    } else {
      for (const u of updates) {
        const id = u.line.task.id;
        if (id && ts.tasks[id]) ts.tasks[id].pendingVault ??= lineFields(u.line.task);
      }
    }
  }

  if (unsent) warn(tx.unsentTaskChanges(unsent));
  if (!io.dryRun) ts.dropped = [...dropped].slice(-2000);
}
