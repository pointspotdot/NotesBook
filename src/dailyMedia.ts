// SPDX-License-Identifier: GPL-3.0-or-later
// The media of the day, in the daily note: what you read, watched, played and listened to, each in its own list
// property (reading, watching, playing, listening), so a title without a note still says what it is. The older
// `media` list (any kind, told apart only by its notes' type) is still read; the vault check's Fix
// (fixes.ts DAILY_MEDIA_FIX) moves its links to the new lists by their note's type, leaving in it what has no note.

import type { Config } from './config.ts';
import { type HabitDef, MEDIA_SOURCE_TYPES } from './habits.ts';
import { type Texts, TEXTS, texts } from './i18n.ts';
import { mediaNotes } from './mediaDetails.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import type { VaultIO } from './vault/io.ts';
import { readListProperty, readProperty } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';

/** The older property with the media of the day, of any kind. */
export const MEDIA_PROPERTY = 'media';

/** The daily notes' lists of the day's media, by what you did. */
export const DAILY_MEDIA_FIELDS = ['reading', 'watching', 'playing', 'listening'] as const;
export type DailyMediaField = (typeof DAILY_MEDIA_FIELDS)[number];

/** By media type (book, film, series, game, ttrpg, music, podcast, artist, other: the language's order), its list; other has none. */
export const FIELD_OF_TYPE: (DailyMediaField | null)[] = ['reading', 'watching', 'watching', 'playing', 'playing', 'listening', 'listening', 'listening', null];

/** The day's lists that tick a habit when there is something in them: `reading`, for one that follows books. */
export const dayLists = (h: HabitDef): string[] => (h.type !== 'checkbox' ? [] : [...new Set(h.sources.flatMap((s) =>
  (s.kind === 'making' ? ['making'] : s.kind === 'media' ? [FIELD_OF_TYPE[MEDIA_SOURCE_TYPES.indexOf(s.mediaType)] ?? []].flat() : [])))]);

/** Every item of the day's media, in the lists' order (reading, watching, playing, listening, then media), without repeats. */
export function dayMediaItems(text: string): string[] {
  const out: string[] = [];
  for (const key of [...DAILY_MEDIA_FIELDS, MEDIA_PROPERTY]) for (const m of readListProperty(text, key)) if (!out.includes(m)) out.push(m);
  return out;
}

/** The note a media item links ([[Name]], [[Folder/Name|alias]]): its name or path; null for plain text. */
export const linkTarget = (item: string) => /^\[\[([^\]|#^]+)/.exec(item.trim())?.[1].trim() ?? null;

/** A media note's name or path as a link gives it: no .md, "/" for "\", NFC, lowercase. */
export const mediaKey = (s: string) => s.trim().replace(/\\/g, '/').replace(/\.md$/i, '').normalize('NFC').toLowerCase();

/** Each media note's type (its index in the language's media types), by its name and by its path. */
export async function mediaTypeIndex(config: Pick<Config, 'vaultPath' | 'vault' | 'language'>, io: Pick<VaultIO, 'read'>): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!config.vault.mediaFolder?.trim()) return out;
  const t = texts(config.language);
  const k = mediaKeys(t);
  for (const rel of await mediaNotes(config as Config)) {
    const text = await io.read(vaultFile(config.vaultPath, rel));
    const type = text === null ? null : mediaType(readProperty(text, k.type) ?? '', t);
    if (type === null) continue;
    const i = t.mediaTypes.indexOf(type);
    out.set(mediaKey(rel), i);
    out.set(mediaKey(rel.split('/').at(-1)!), i);
  }
  return out;
}

/**
 * Which lists the day has something in: each new list with an item, and the list each `media` link's note type
 * belongs to (a link to a book: reading).
 */
export function dayMediaFields(text: string, index: Map<string, number>): Set<DailyMediaField> {
  const out = new Set<DailyMediaField>(DAILY_MEDIA_FIELDS.filter((f) => readListProperty(text, f).length));
  for (const item of readListProperty(text, MEDIA_PROPERTY)) {
    const target = linkTarget(item);
    const type = target === null ? undefined : index.get(mediaKey(target));
    const field = type === undefined ? null : FIELD_OF_TYPE[type];
    if (field) out.add(field);
  }
  return out;
}

/** The day's note with an item of a list as another (no repeats); null when it isn't in it. */
export function replaceDayMedia(text: string, field: DailyMediaField, item: string, by: string): string | null {
  const at = entries(text)?.list.find((e) => e.key === field);
  const items = readListProperty(text, field);
  if (!at || !items.includes(item)) return null;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return text.slice(0, at.start) + listLines(field, [...new Set(items.map((i) => (i === item ? by : i)))], eol) + text.slice(at.end);
}

/** The day's note with one more item in a list, unless it's there already; null without properties to add it to. */
export function addDayMedia(text: string, field: DailyMediaField | 'making' | 'cooking' | 'with', item: string): string | null {
  const fm = entries(text);
  if (!fm) return null;
  const key = (s: string) => mediaKey((linkTarget(s) ?? s).split('/').at(-1)!);
  const items = readListProperty(text, field);
  if (items.some((i) => key(i) === key(item))) return text;
  const at = fm.list.find((e) => e.key === field) ?? { start: fm.close, end: fm.close };
  return text.slice(0, at.start) + listLines(field, [...items, item], text.includes('\r\n') ? '\r\n' : '\n') + text.slice(at.end);
}

/** The day's note without the items `is` picks in one of its lists. */
export function dayListWithout(text: string, field: string, is: (item: string) => boolean): string {
  const at = entries(text)?.list.find((e) => e.key === field);
  const items = readListProperty(text, field);
  if (!at || !items.some(is)) return text;
  return text.slice(0, at.start) + listLines(field, items.filter((i) => !is(i)), text.includes('\r\n') ? '\r\n' : '\n') + text.slice(at.end);
}

// --- Bringing older notes over (the vault check's Fix) ----------------------------------------------------------

interface Entry {
  key: string;
  /** Where the property starts, and where its last line ends (with its line ending). */
  start: number;
  end: number;
}

/** The frontmatter's properties with their spans (a block list's item lines included), and where it closes. */
function entries(text: string): { list: Entry[]; close: number } | null {
  const open = /^---\r?\n/.exec(text);
  if (!open) return null;
  const list: Entry[] = [];
  let pos = open[0].length;
  while (pos < text.length) {
    const nl = text.indexOf('\n', pos);
    const next = nl < 0 ? text.length : nl + 1;
    const line = text.slice(pos, nl < 0 ? text.length : nl).replace(/\r$/, '');
    if (line === '---') return { list, close: pos };
    const m = /^([^\s:#][^:]*):/.exec(line);
    if (m) list.push({ key: m[1], start: pos, end: next });
    else if (list.length && /^\s/.test(line)) list.at(-1)!.end = next;
    pos = next;
  }
  return null;
}

/** A list property written as a YAML block list (`key:` then `  - "item"`), or `key: []` when empty. */
function listLines(key: string, items: string[], eol: string): string {
  if (!items.length) return `${key}: []${eol}`;
  return `${key}:${eol}` + items.map((i) => `  - ${JSON.stringify(i)}${eol}`).join('');
}

/**
 * A daily note (or the daily template) with its `media` brought over: each link whose note has a type goes to that
 * type's list (added to what's there, no repeats); plain text, unknown links and "other" stay in `media`, which is
 * removed when nothing stays. Null when there's nothing to bring over.
 */
export function convertDailyMedia(text: string, index: Map<string, number>): string | null {
  const fm = entries(text);
  const media = fm?.list.find((e) => e.key === MEDIA_PROPERTY);
  if (!fm || !media) return null;
  const items = readListProperty(text, MEDIA_PROPERTY);
  const moved = new Map<DailyMediaField, string[]>();
  const stay: string[] = [];
  for (const item of items) {
    const target = linkTarget(item);
    const type = target === null ? undefined : index.get(mediaKey(target));
    const field = type === undefined ? null : FIELD_OF_TYPE[type];
    if (field) moved.set(field, [...(moved.get(field) ?? []), item]);
    else stay.push(item);
  }
  // Only an empty media (the template's) is removed outright; otherwise something must move.
  if (!moved.size && stay.length) return null;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  // From the end, so earlier positions stay valid: each changed list replaced, the new ones added before the close.
  const edits: { start: number; end: number; text: string }[] = [];
  const added: string[] = [];
  for (const field of DAILY_MEDIA_FIELDS) {
    const add = moved.get(field) ?? [];
    const at = fm.list.find((e) => e.key === field);
    if (!at) {
      if (add.length) added.push(listLines(field, add, eol));
      continue;
    }
    if (!add.length) continue;
    const had = readListProperty(text, field);
    edits.push({ start: at.start, end: at.end, text: listLines(field, [...had, ...add.filter((a) => !had.includes(a))], eol) });
  }
  edits.push({ start: media.start, end: media.end, text: stay.length ? listLines(MEDIA_PROPERTY, stay, eol) : '' });
  if (added.length) edits.push({ start: fm.close, end: fm.close, text: added.join('') });
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start || b.end - a.end)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out === text ? null : out;
}

/** In a Dataview query, every item of the day's media: the new lists and the older one. */
export const ALL_DAY_MEDIA = `filter(flat(list(${[MEDIA_PROPERTY, ...DAILY_MEDIA_FIELDS].join(', ')})), (x) => x)`;

/**
 * In a Dataview query, a title's link: an album's says the album without its artist, as shownTitle does (but only for
 * the plain "Album - Artist" and "Artist - Album"). `row`: the row it is of, in a table of groups.
 */
export function titleLink(t: Texts, row = ''): string {
  const by = `${row}${t.mediaDetailKeys.creator}`;
  return `link(${row}file.path, choice(${row}${mediaKeys(t).type} = "${t.mediaTypes[5]}" and ${by}, replace(replace(${row}file.name, " - " + ${by}, ""), ${by} + " - ", ""), ${row}file.name))`;
}

/** The older Dataview lines that read only `media` (mediaBlocks before the lists), and what replaces each. */
export const OLD_MEDIA_QUERIES: [string, string][] = [
  ['WHERE contains(media, this.file.link)', `WHERE contains(${ALL_DAY_MEDIA}, this.file.link)`],
  ['FLATTEN media AS m', `FLATTEN ${ALL_DAY_MEDIA} AS m`],
  ['WHERE media AND ', `WHERE length(${ALL_DAY_MEDIA}) > 0 AND `],
  ['(l) => !contains(media, l))', `(l) => !contains(${ALL_DAY_MEDIA}, l))`],
];

/** A note's text with its older media queries brought up to date; null when it has none. */
export function updateMediaQueries(text: string): string | null {
  let out = text;
  for (const [old, now] of OLD_MEDIA_QUERIES) out = out.split(old).join(now);
  // The hub's tables of titles, with any names for the columns.
  for (const t of Object.values(TEXTS)) {
    const k = mediaKeys(t);
    out = out.replace(new RegExp(`^(TABLE WITHOUT ID )file\\.link( AS "[^"\\n]*", ${k.type} AS )`, 'gm'), (_, before, after) => `${before}${titleLink(t)}${after}`)
      .replace(new RegExp(`^(TABLE WITHOUT ID key AS "[^"\\n]*", )rows\\.file\\.link( AS "[^"\\n]*", rows\\.${k.genre} AS )`, 'gm'), (_, before, after) => `${before}map(rows, (r) => ${titleLink(t, 'r.')})${after}`);
  }
  return out === text ? null : out;
}
