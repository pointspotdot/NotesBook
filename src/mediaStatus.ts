// SPDX-License-Identifier: GPL-3.0-or-later
// A media note's status follows its dates. When a refresh finds an `end` newly written, the status becomes its type's
// finished one (read, watched, played, listened), unless it's finished or dropped already; when it finds a `start`
// newly written on a note you only want, it becomes its type's in-progress one (reading, watching…). The state keeps
// each note's dates as last seen, so only a change counts: the first refresh only notes them, and older notes are
// the vault check's Fix (statusEdits), which you confirm.

import type { Texts } from './i18n.ts';
import { texts } from './i18n.ts';
import { mediaNotes } from './mediaDetails.ts';
import { type Insertion, frontmatter, mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';

/** By type (book, film, series, game, ttrpg, music, podcast, artist, other): which of the statuses' words it takes; an artist and other, none. */
const STATUS_WORD = [0, 1, 1, 2, 2, 3, 3, -1, -1];

const day = (v: string | undefined) => /^\d{4}-\d{2}-\d{2}/.exec((v ?? '').trim().replace(/^(["'])(.*)\1$/, '$2'))?.[0];

/**
 * The status a note's dates call for: `end` set, its type's finished word (unless finished or dropped already);
 * `start` set on a note you only want (or with none), its in-progress word. Null when it already fits, or its type
 * has no words. `only` limits it to one of the two.
 */
export function statusFromDates(text: string, t: Texts, only?: 'start' | 'end'): string | null {
  const k = mediaKeys(t);
  const type = mediaType(readProperty(text, k.type) ?? '', t);
  const word = type === null ? -1 : STATUS_WORD[t.mediaTypes.indexOf(type)] ?? -1;
  if (word < 0) return null;
  const status = (readProperty(text, k.status) ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').toLowerCase();
  const st = t.mediaStatus;
  const isDone = st.done.includes(status) || status === st.dropped;
  if (only !== 'start' && day(readProperty(text, k.end))) return isDone ? null : st.done[word];
  if (only !== 'end' && day(readProperty(text, k.start)) && (status === '' || status === st.want)) return st.now[word];
  return null;
}

/** For the vault check's Fix: the change that sets the status its dates call for (none when it fits). */
export function statusEdits(text: string, t: Texts): Insertion[] {
  const wanted = statusFromDates(text, t);
  const fm = frontmatter(text);
  if (!wanted || !fm || fm === 'unclosed') return [];
  const k = mediaKeys(t);
  const block = text.slice(0, fm.closeStart);
  const m = new RegExp(`^${k.status.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:[ \\t]*(.*?)[ \\t]*\\r?$`, 'm').exec(block);
  if (m) {
    const at = m.index + /^[^:]*:[ \t]*/.exec(m[0])![0].length;
    return [{ at, text: wanted, remove: m[1].length }];
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return [{ at: fm.closeStart, text: `${k.status}: ${wanted}${eol}` }];
}

/** Each refresh: a media note whose start or end was just written gets the status they call for. */
export async function followMediaDates(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'state'>): Promise<void> {
  const { config, io, log, state } = ctx;
  if (!config.vault.mediaFolder?.trim()) return;
  const t = texts(config.language);
  const k = mediaKeys(t);
  const seen = (state.mediaDates ??= {});
  const present = new Set<string>();
  for (const rel of await mediaNotes(config)) {
    present.add(rel);
    const file = vaultFile(config.vaultPath, rel);
    const text = await io.read(file);
    if (text === null) continue;
    const now = { start: day(readProperty(text, k.start)), end: day(readProperty(text, k.end)) };
    const before = seen[rel];
    seen[rel] = Object.fromEntries(Object.entries(now).filter(([, v]) => v)) as { start?: string; end?: string };
    if (!before) continue;
    const changed = now.end && now.end !== before.end ? 'end' : now.start && now.start !== before.start ? 'start' : null;
    if (!changed) continue;
    const status = statusFromDates(text, t, changed);
    if (!status) continue;
    const next = setOrAddProperties(text, { [k.status]: status });
    if (next && next !== text && (await io.update(file, text, next, 'status'))) log.info(`Updated ${rel}: status ${status}, from its ${changed}`);
  }
  for (const rel of Object.keys(seen)) if (!present.has(rel)) delete seen[rel];
}
