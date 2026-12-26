// SPDX-License-Identifier: GPL-3.0-or-later
// A daily note's conflict copy: the service writes the day's note while you change it on the phone, and the vault's sync
// (Syncthing, a cloud service) keeps both, one of them as a copy next to the note
// ("2026-12-01.sync-conflict-20261201-142501-ABCDEFG.md"). Each refresh joins the copy with the note, starting from the
// note as both sides had it (the state keeps what the last refreshes saw):
// - what's yours (properties, lines, the agenda's ticks) comes in from whichever side changed it;
// - what the service writes (the automatic habits, its sections) stays as in the note, and this refresh writes it again.
// Then the copy is moved out of the vault, to the state folder's conflict-copies, with the note as it was before.
// The phone and the PC can also each make the day's note before they sync: then they start from the template, not from
// what the refreshes saw, and what was written on either side stays. When both sides changed the same line, or there's nothing to start from, the copy is left, and the status line names it.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { readTicks, userChanges } from './agenda.ts';
import { type HabitDef, isAutomatic } from './habits.ts';
import { texts } from './i18n.ts';
import { changes, mergeNotes } from './noteMerge.ts';
import type { RefreshContext } from './sync.ts';
import { conflictCopies, dailyNotePath, dailyTemplatePath } from './vault/layout.ts';
import { findSection, replaceSection } from './vault/sections.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

const AGENDA = 'agenda';
/** How many versions of a day's note are remembered: what the two sides may have started from. */
const KEEP = 12;
const SECTION_START = /^%% vault-sync:start (.+?) %%$/gm;

/** The properties of a daily note that only the service writes: the automatic habits' values and levels. */
export const serviceProperties = (habits: HabitDef[]) =>
  new Set(habits.filter(isAutomatic).flatMap((h) => (h.levelProperty ? [h.property, h.levelProperty] : [h.property])));

const lf = (text: string) => text.replace(/\r\n/g, '\n');
const sectionNames = (text: string) => [...lf(text).matchAll(SECTION_START)].map((m) => m[1]);

/** The frontmatter's lines, or [] when it has none (or never closes). */
function frontmatter(text: string): string[] {
  const lines = text.split('\n');
  if (lines[0] !== '---') return [];
  const close = lines.indexOf('---', 1);
  return close < 0 ? [] : lines.slice(1, close);
}
const keyOf = (line: string) => /^([^\s:#-][^:]*):/.exec(line)?.[1];

/** The text with each frontmatter line of the service's properties rewritten. */
function withServiceLines(text: string, service: Set<string>, line: (key: string, was: string) => string): string {
  const end = frontmatter(text).length;
  return text
    .split('\n')
    .map((l, i) => {
      const key = i > 0 && i <= end ? keyOf(l) : undefined;
      return key !== undefined && service.has(key) ? line(key, l) : l;
    })
    .join('\n');
}

/** What's yours in a daily note: the service's sections empty, and its properties without a value. */
export function ownText(text: string, service: Set<string>): string {
  let out = withServiceLines(lf(text), service, (key) => `${key}:`);
  for (const name of sectionNames(out)) out = replaceSection(out, name, []) ?? out;
  return out;
}

/**
 * The version the copy most likely came from: the one it differs least from (the older, when two are as close). A copy
 * written after the last version (`newer`) that is just as an older one was put back that way: it came from the last.
 */
export function nearest(versions: string[], copy: string, newer: boolean): string | undefined {
  if (newer && versions.includes(copy)) return versions.at(-1);
  let best: string | undefined;
  let least = Infinity;
  for (const v of versions) {
    const size = changes(v.split('\n'), copy.split('\n')).reduce((n, c) => n + (c.to - c.from) + c.lines.length, 0);
    if (size < least) [best, least] = [v, size];
  }
  return best;
}

/** The two joined. Lines both sides added at the same place (or on the same blank line) are both kept (not when `strict`); anything else both changed: null. */
export function joinTexts(base: string, note: string, copy: string, strict = false): string | null {
  const lines: string[] = [];
  for (const p of mergeNotes(base, note, copy)) {
    if (p.kind === 'same') lines.push(...p.lines);
    else if (!strict && !p.base.some((l) => l.trim())) lines.push(...p.mine, ...p.theirs);
    else return null;
  }
  const text = lines.join('\n');
  const keys = frontmatter(text)
    .map(keyOf)
    .filter((k) => k !== undefined);
  return new Set(keys).size === keys.length ? text : null;
}

/**
 * Which of the two was made apart from the other: the phone and the PC each made the day's note from its template before
 * they synced. The PC fills its sections right after making a note, and one made on the phone has them as the template
 * does. `made`: what a note of that day started from, the PC's first. When the sections can't tell, the one that is
 * still nearest to how it was made is taken for it: at worst a line that was taken out comes back.
 */
export function madeApart(note: string, copy: string, versions: string[], service: Set<string>, made: string[]): 'note' | 'copy' | undefined {
  if (!made.length) return undefined;
  const names = sectionNames(made[0]);
  const lines = (text: string, name: string) => findSection(lf(text), name)?.lines.join('\n');
  const asMade = (text: string) => names.every((n) => lines(text, n) === lines(made[0], n));
  const [n, c] = [asMade(note), asMade(copy)];
  if (n !== c) return n ? 'note' : 'copy';
  if (!n) return undefined;
  const first = ownText(made[0], service);
  const all = [first, ...versions.filter((v) => v !== first)];
  if (nearest(all, ownText(note, service), false) === first) return 'note';
  return ownText(copy, service) === first ? 'copy' : undefined;
}

/**
 * The note with the copy's changes of yours (the same text when it has none), or null when they can't be joined safely.
 * `versions`: what was yours in the note at the last refreshes, oldest first. `ticks`: the agenda's, changed in the copy.
 * `newer`: the copy was written after the last of the versions. `apart`: the one of the two that was made apart from the
 * other (madeApart), and `made`, what they both started from: the versions hold what only one of them ever had.
 */
export function mergeDayConflict(
  note: string,
  copy: string,
  versions: string[],
  service: Set<string>,
  ticks: { id: string; checked: boolean }[] = [],
  newer = false,
  apart?: 'note' | 'copy',
  made: string[] = [],
): string | null {
  const names = sectionNames(note);
  // Something else, that only looks like a copy by its name.
  if (frontmatter(lf(note)).length && !frontmatter(lf(copy)).length) return null;
  if (names.some((n) => !findSection(lf(copy), n))) return null;

  const mine = ownText(note, service);
  const theirs = ownText(copy, service);
  let out = lf(note);
  if (mine !== theirs) {
    const base = apart ? nearest(made.map((m) => ownText(m, service)), apart === 'note' ? mine : theirs, false) : nearest(versions, theirs, newer);
    const joined = base === undefined ? null : joinTexts(base, mine, theirs);
    if (joined === null) return null;
    const values = new Map(frontmatter(lf(note)).map((l) => [keyOf(l), l]));
    out = withServiceLines(joined, service, (key, was) => values.get(key) ?? was);
    for (const name of names) {
      const filled = replaceSection(out, name, findSection(lf(note), name)?.lines ?? []);
      if (filled === null) return null;
      out = filled;
    }
  }
  // Its sections are still empty: the PC's are in the copy, with what was ticked there.
  if (apart === 'note') for (const name of names) out = replaceSection(out, name, findSection(lf(copy), name)?.lines ?? []) ?? out;
  for (const { id, checked } of ticks) {
    const agenda = findSection(out, AGENDA);
    if (!agenda || !readTicks(agenda.lines).has(id)) return null; // not in the note's agenda (yet): a later refresh may join it
    const ticked = agenda.lines.map((l) => (readTicks([l]).has(id) ? l.replace(/\[[ xX]\]/, checked ? '[x]' : '[ ]') : l));
    out = replaceSection(out, AGENDA, ticked) ?? out;
  }
  return note.includes('\r\n') ? out.replace(/\n/g, '\r\n') : out;
}

/** What a note of that day would start from now, when it isn't known what it did. */
async function fromTemplate({ config, io, now }: Pick<RefreshContext, 'config' | 'io' | 'now'>, date: string): Promise<string[]> {
  const template = await io.read(dailyTemplatePath(config));
  return template === null ? [] : [fillTemplate(template, { title: date, date, now, ...templateFormats(await io.read(templatesJsonPath(config.vaultPath))) })];
}

/** Remembers what's yours in the days' notes, for a conflict later. Not while a copy waits: the two sides differ then. */
export async function rememberDays(ctx: Pick<RefreshContext, 'config' | 'io' | 'state' | 'now'>, dates: string[]): Promise<void> {
  const { config, io, state, now } = ctx;
  if (io.dryRun) return;
  const service = serviceProperties(config.habits);
  for (const date of dates) {
    const text = await io.read(dailyNotePath(config, date));
    if (!text?.trim() || (await conflictCopies(config, date)).length) continue;
    const own = ownText(text, service);
    const before = state.dayVersions?.[date] ?? [];
    if (before.at(-1)?.text !== own) (state.dayVersions ??= {})[date] = [...before.filter((v) => v.text !== own), { at: now.toISOString(), text: own }].slice(-KEEP);
  }
}

/**
 * Joins the conflict copies of the days' notes. Returns the days that had one: an older value of the service's in
 * their notes is the sync's doing, not typed by hand. A copy that's left is named in `warnings`.
 */
export async function mergeDayConflicts(
  ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'state' | 'now'>,
  dates: string[],
  warnings: string[],
): Promise<Set<string>> {
  const { config, io, log, state } = ctx;
  const service = serviceProperties(config.habits);
  const days = new Set<string>();
  for (const date of dates) {
    const file = dailyNotePath(config, date);
    for (const name of await conflictCopies(config, date)) {
      days.add(date);
      const left = () => warnings.push(texts(config.language).conflictCopy(name));
      const copyFile = path.join(path.dirname(file), name);
      try {
        const note = await io.read(file);
        const copy = await io.read(copyFile);
        if (copy === null) continue;
        const changed = (text: string) => userChanges(state.notes[date], findSection(text, AGENDA)?.lines ?? []);
        const mine = new Set(note === null ? [] : changed(note).map((c) => c.id));
        const ticks = changed(copy).filter((c) => !mine.has(c.id));
        const versions = state.dayVersions?.[date] ?? [];
        const newer = versions.length > 0 && (await fs.stat(copyFile)).mtime.toISOString() > versions.at(-1)!.at;
        const seen = versions.map((v) => v.text);
        const made = state.dayMade?.[date] ?? (await fromTemplate(ctx, date));
        // Once found it is remembered: a copy that stays is looked at again when the note's sections are filled.
        const known = state.dayApart?.[date]?.[name];
        const apart = note === null ? undefined : (known ?? madeApart(note, copy, seen, service, made));
        const next = note === null ? null : mergeDayConflict(note, copy, seen, service, ticks, newer, apart, made);
        if (note === null || next === null) {
          if (apart && !io.dryRun) ((state.dayApart ??= {})[date] ??= {})[name] = apart;
          left();
          continue;
        }
        if (!io.dryRun) {
          const dir = path.join(config.stateDir, 'conflict-copies');
          await fs.mkdir(dir, { recursive: true });
          await fs.writeFile(path.join(dir, name), copy, 'utf8');
          if (next !== note) await fs.writeFile(path.join(dir, name.replace(/\.md$/i, '.note-before.md')), note, 'utf8');
        }
        // Changed while it was being read: the next refresh joins it.
        if (next !== note && !(await io.update(file, note, next, `your changes from ${name}`))) {
          left();
          continue;
        }
        // The one made apart may be written in again before it gets this: that starts from what is joined now.
        if (apart && !io.dryRun) {
          (state.dayMade ??= {})[date] = [...new Set([...made, apart === 'note' ? note : copy])].slice(0, KEEP);
          delete state.dayApart?.[date]?.[name];
        }
        if (await io.remove(copyFile, copy, 'joined with the note')) {
          log.info(`Joined ${name} with the note of ${date}; the copy is now in the state folder's conflict-copies`);
        }
      } catch (e) {
        log.warn(`${name} not joined with its note: ${(e as Error).message}`);
        left();
      }
    }
  }
  return days;
}
