// SPDX-License-Identifier: GPL-3.0-or-later
// The media hub's lists (vaultRequirements.ts, mediaBlocks), answered here for the notebook, which has no Dataview: what's
// going on, wanted and finished this year, every title by type, and the week's and the month's. Only the queries
// NotesBook writes, in either language and with any names for the columns; another one stays as it is.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { dayMediaItems, linkTarget, mediaKey, updateMediaQueries } from './dailyMedia.ts';
import { addDays, localDate } from './dates.ts';
import { TEXTS } from './i18n.ts';
import { nameKey, notesNamed } from './listedMedia.ts';
import { shownTitle } from './mediaDetails.ts';
import { byName } from './notebook.ts';
import { under } from './notebookArea.ts';
import { dayNotes } from './notebookDays.ts';
import { mediaBlocks, mediaKeys } from './settings/vaultRequirements.ts';
import { readListProperty, readProperty } from './vault/frontmatter.ts';

type C = Pick<Config, 'vaultPath' | 'vault'>;

/** One thing in a cell: words, or a day to write as one, which open a note or a web address when they have it. */
export interface ListPart { text?: string; date?: string; note?: string; url?: string }
export interface MediaList {
  /** The query as the note has it, without its fence. */
  query: string;
  table: { columns: string[]; groups: { name?: string; rows: ListPart[][][] }[] };
}

const BLOCK = /^```dataview[ \t]*\n([^]*?)\n```[ \t]*$/gm;
const KINDS = ['now', 'want', 'finished', 'byType', 'week', 'month'] as const;
const nameOf = (note: string) => path.posix.basename(note).replace(/\.md$/i, '');
/** A query to compare: today's words for what older ones said, without the columns' names. */
const bare = (query: string) => {
  const lines = query.split('\n').map((l) => l.trim()).filter(Boolean).join('\n').normalize('NFC');
  return (updateMediaQueries(lines) ?? lines).replace(/ AS "[^"]*"/g, ' AS ""');
};

/** A property's value to show: a web address by its site, links by their names. */
function said(value: string): ListPart[] {
  const url = /https?:\/\/[^\s)>\]"']+/.exec(value)?.[0];
  if (url && URL.canParse(url)) return [{ text: new URL(url).hostname.replace(/^www\./, ''), url }];
  const text = value.replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1').trim();
  return text ? [{ text }] : [];
}

/** The hub's lists in a note's text, each with what it has. */
export async function mediaLists(c: C, text: string, now: Date): Promise<MediaList[]> {
  if (!c.vault.mediaFolder.trim()) return [];
  const known = new Map<string, { kind: (typeof KINDS)[number]; t: (typeof TEXTS)[keyof typeof TEXTS] }>();
  for (const t of Object.values(TEXTS)) {
    const blocks = mediaBlocks(c.vault, t);
    // Between the opening of the fence and its end.
    for (const kind of KINDS) known.set(bare(blocks[kind].lines.slice(3, -1).join('\n')), { kind, t });
  }
  const asked = [...text.replace(/\r\n/g, '\n').matchAll(BLOCK)].flatMap(([, query]) => {
    const its = known.get(bare(query));
    return its ? [{ query, columns: [...query.matchAll(/ AS "([^"]*)"/g)].map((m) => m[1]), ...its }] : [];
  });
  if (!asked.length) return [];
  const today = localDate(now);

  const ofDays = (kind: string) => kind === 'week' || kind === 'month';
  const read = (note: string) => fs.readFile(path.join(c.vaultPath, note), 'utf8').catch(() => '');
  const folder = c.vault.mediaFolder.split(/[\\/]/).filter(Boolean).join('/');
  const notes = asked.some((a) => !ofDays(a.kind))
    ? (await Promise.all((await under(c.vaultPath, folder)).notes.map(async (note) => ({ note, name: nameOf(note), text: await read(note) })))).sort((a, b) => byName(a.name, b.name))
    : [];
  const days = asked.some((a) => ofDays(a.kind))
    ? (await dayNotes(c)).map((d) => ({ ...d, items: dayMediaItems(d.text) })).filter((d) => d.items.length && (d.date >= addDays(today, -6) || d.date.slice(0, 7) === today.slice(0, 7)))
    : [];
  const targets = days.flatMap((d) => d.items.map(linkTarget)).filter((x) => x !== null);
  const named = targets.length ? await notesNamed(c.vaultPath, new Set(targets.map(nameKey))) : new Map<string, string[]>();

  const heard = new Map<string, string>();
  for (const note of new Set([...named.values()].flat())) if (note.startsWith(`${folder}/`)) heard.set(note, await read(note));

  return asked.map(({ query, columns, kind, t }) => {
    const k = mediaKeys(t);
    const st = t.mediaStatus;
    if (ofDays(kind)) {
      const by = new Map<string, { title: ListPart; days: ListPart[] }>();
      for (const d of days) {
        if (kind === 'week' ? d.date < addDays(today, -6) : d.date.slice(0, 7) !== today.slice(0, 7)) continue;
        for (const item of d.items) {
          const target = linkTarget(item);
          const there = target === null ? [] : (named.get(nameKey(target)) ?? []);
          // A link by its name alone may be to any of them: the media folder's is the title.
          const note = there.find((n) => mediaKey(n) === mediaKey(target!)) ?? there.find((n) => n.startsWith(`${folder}/`)) ?? there[0];
          const title = note ? { text: heard.has(note) ? shownTitle(note, heard.get(note)!, t).name : nameOf(note), note } : target !== null ? { text: nameOf(target) } : (said(item)[0] ?? { text: item });
          const key = note ?? item.normalize('NFC').toLowerCase();
          if (!by.has(key)) by.set(key, { title, days: [] });
          const its = by.get(key)!.days;
          if (its.at(-1)?.note !== d.note) its.push({ date: d.date, note: d.note });
        }
      }
      const rows = [...by.values()].sort((a, b) => byName(a.title.text ?? '', b.title.text ?? '')).map((x) => [[x.title], x.days]);
      return { query, table: { columns, groups: rows.length ? [{ rows }] : [] } };
    }
    const all = notes.map((n) => {
      const get = (key: string) => (readProperty(n.text, key) ?? '').trim();
      const day = (key: string): ListPart[] => (/^\d{4}-\d{2}-\d{2}/.test(get(key)) ? [{ date: get(key).slice(0, 10) }] : said(get(key)));
      return { title: [{ text: shownTitle(n.note, n.text, t).name, note: n.note }] as ListPart[], get, day, status: get(k.status), type: get(k.type) };
    });
    const list = (rows: ListPart[][][]) => ({ query, table: { columns, groups: rows.length ? [{ rows }] : [] } });
    if (kind === 'now') return list(all.filter((x) => st.now.includes(x.status)).sort((a, b) => a.get(k.start).localeCompare(b.get(k.start))).map((x) => [x.title, said(x.type), x.day(k.start)]));
    if (kind === 'want') return list(all.filter((x) => x.status === st.want).map((x) => [x.title, said(x.type), said(x.get(k.link))]));
    if (kind === 'finished') {
      return list(all.filter((x) => st.done.includes(x.status) && x.get(k.end).startsWith(`${today.slice(0, 4)}-`)).sort((a, b) => b.get(k.end).localeCompare(a.get(k.end)))
        .map((x) => [x.title, said(x.type), said(x.get(k.rating)), x.day(k.end)]));
    }
    const place = (status: string) => (st.now.includes(status) ? 0 : status === st.want ? 1 : 2);
    const groups = [...Map.groupBy(all.filter((x) => x.type), (x) => x.type)].sort(([a], [b]) => byName(a, b)).map(([name, its]) => ({
      name,
      rows: its.sort((a, b) => place(a.status) - place(b.status)).map((x) => [x.title, readGenres(x.title[0].note!), said(x.status), said(x.get(k.rating))]),
    }));
    // The type is each group's name, not a column.
    return { query, table: { columns: columns.slice(1), groups } };

    function readGenres(note: string): ListPart[] {
      return said(readListProperty(notes.find((n) => n.note === note)!.text, k.genre).join(', '));
    }
  });
}
