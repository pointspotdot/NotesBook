// SPDX-License-Identifier: GPL-3.0-or-later
// A media note for each link in the day's lists that has none. [[A Title]] written in `watching` (and clicked, which has
// Obsidian make it empty in its folder for new notes) becomes a media note from the Media template, in its type's
// folder: its type from the list (reading: book; watching: a film or a series, as TMDB finds it with its key, else a
// series; playing: game; listening: an artist, an album or a podcast, as listening.ts finds it), its status in progress
// and `start` the first day it's listed (an artist has neither: you never finish one; an album is listened to that day,
// so it's finished, with its `end` too). Its card is filled in the same
// refresh. An album's artist gets a note too, as listening to it is listening to them: at once when the link says who
// it is, or at the next refresh, when the album was looked up. The empty note a click made is removed; one with anything in it is a note of yours, and
// left alone, as is a name in more than one place. In `watching`, [[A System - A Name]] is a liveplay, in that system's
// folder, and so is a video's address, alone or after a name like that: the list then links the note (liveplay.ts).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { safeName } from './capture.ts';
import { DAILY_MEDIA_FIELDS, type DailyMediaField, linkTarget, replaceDayMedia } from './dailyMedia.ts';
import { texts } from './i18n.ts';
import { artistAndAlbum, type Heard, listenKind } from './listening.ts';
import { createLiveplayFromLink, liveplayFolder, liveplayText, systemAndName, systemsAndLiveplays } from './liveplay.ts';
import { type Http, detailKeys, mediaNotes, screenKind, yaml } from './mediaDetails.ts';
import { ALBUM, ARTIST, folderFor, mediaNoteText, type PageHttp, PODCAST } from './mediaLink.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import type { RefreshContext } from './sync.ts';
import { readListProperty, readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { dailyNote, join, vaultFile } from './vault/roles.ts';

/** How many days back the lists are read, today's included: a link written last night still gets its note. */
export const LISTED_DAYS = 7;

/** By list, its media type (an index into the language's types: book, film, series, game, ttrpg, music, podcast, artist, other). */
const TYPE_OF_FIELD: Record<DailyMediaField, number> = { reading: 0, watching: 2, playing: 3, listening: 5 };
const FILM = 1;

/** Who MusicBrainz credits an album to when it's no one's in particular (a soundtrack, say). */
const NO_ARTIST = /^(various artists|\[.*\]|unknown)$/i;
/** Whether a note (and a folder) can be named for them. */
const isArtist = (name: string) => !!name && !NO_ARTIST.test(name) && safeName(name) === name;

/** A note's name as a link finds it: no folder, no .md, NFC, lowercase. */
export const nameKey = (s: string) => s.replace(/\\/g, '/').split('/').at(-1)!.replace(/\.md$/i, '').normalize('NFC').toLowerCase();

/** The days from `days - 1` days before `today` to today (YYYY-MM-DD), oldest first. */
export function lastDays(today: string, days: number): string[] {
  const [y, m, d] = today.split('-').map(Number);
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(y, m - 1, d - (days - 1 - i));
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  });
}

/** The vault's notes with these names (keys as nameKey gives them), anywhere but hidden folders: their paths, with "/". */
export async function notesNamed(vaultPath: string, keys: Set<string>): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const entries = await fs.readdir(vaultPath, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    if (!e.isFile() || !e.name.toLowerCase().endsWith('.md')) continue;
    const key = nameKey(e.name);
    if (!keys.has(key)) continue;
    const rel = path.relative(vaultPath, path.join(e.parentPath, e.name)).replace(/\\/g, '/');
    if (rel.split('/').some((p) => p.startsWith('.'))) continue;
    out.set(key, [...(out.get(key) ?? []), rel]);
  }
  return out;
}

/** The addresses in `watching` that weren't a liveplay's, and when they were looked at: not at every refresh. */
const lookedAt = new Map<string, number>();
const LOOK_AGAIN_MS = 6 * 3_600_000;

/** The addresses written in the last days' `watching`: a liveplay's becomes a link to its note, made if it's new. */
async function linkListedVideos(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'now'>, today: string, http: PageHttp): Promise<void> {
  const { config, io, log, now } = ctx;
  for (const day of lastDays(today, LISTED_DAYS)) {
    const file = vaultFile(config.vaultPath, dailyNote(config.vault, day));
    for (const item of readListProperty((await io.read(file)) ?? '', 'watching')) {
      const url = /https?:\/\/\S+/.exec(item)?.[0];
      if (!url || linkTarget(item) || now.getTime() - (lookedAt.get(item) ?? -Infinity) < LOOK_AGAIN_MS) continue;
      const [y, m, d] = day.split('-').map(Number);
      const made = await createLiveplayFromLink(config, io, { title: item.replace(url, '').trim(), text: url }, new Date(y, m - 1, d, 12), http, safeName);
      if (!made) {
        lookedAt.set(item, now.getTime());
        continue;
      }
      log.info(`${made.existed ? 'Found' : 'Created'} ${made.rel} (liveplay) from an address in the day's watching list`);
      const text = await io.read(file);
      const next = text === null ? null : replaceDayMedia(text, 'watching', item, `[[${made.rel.split('/').at(-1)!.replace(/\.md$/i, '')}]]`);
      if (next) await io.update(file, text!, next, 'watching');
    }
  }
}

/** Makes the media notes the last days' lists link to and don't have yet (see the top of this file). */
export async function createListedMedia(
  ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'now'>, today: string, http: Http = fetch as unknown as Http, pages: PageHttp = fetch as unknown as PageHttp,
): Promise<void> {
  const { config, io, log, now } = ctx;
  if (!config.vault.mediaFolder.trim()) return;
  const t = texts(config.language);
  const k = mediaKeys(t);

  await linkListedVideos(ctx, today, pages).catch((e) => log.warn(`Addresses in the watching list not read: ${(e as Error).message}`));

  // The links, each with its list and the first day it's in.
  const listed = new Map<string, { name: string; field: DailyMediaField; day: string; type?: number }>();
  for (const day of lastDays(today, LISTED_DAYS)) {
    const text = await io.read(vaultFile(config.vaultPath, dailyNote(config.vault, day)));
    if (text === null) continue;
    for (const field of DAILY_MEDIA_FIELDS) {
      for (const item of readListProperty(text, field)) {
        const name = linkTarget(item)?.replace(/\\/g, '/').split('/').at(-1)?.replace(/\.md$/i, '').trim();
        if (!name || safeName(name) !== name) continue;
        const key = nameKey(name);
        if (!listed.has(key)) listed.set(key, { name, field, day });
      }
    }
  }
  if (!listed.size) return;
  const notes = await mediaNotes(config);
  // The artist of an album in `listening`: listed too, when one is named and has no note.
  const addArtist = (creator: string, day: string) => {
    const name = creator.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').trim();
    const key = nameKey(name);
    if (isArtist(name) && !listed.has(key) && !noted.has(key)) listed.set(key, { name, field: 'listening', day, type: ARTIST });
  };
  const noted = new Set(notes.map(nameKey));
  for (const rel of notes) {
    const item = listed.get(nameKey(rel));
    if (!item) continue;
    listed.delete(nameKey(rel));
    if (item.field !== 'listening') continue;
    const text = await io.read(vaultFile(config.vaultPath, rel));
    if (text === null || mediaType(readProperty(text, k.type) ?? '', t) !== t.mediaTypes[ALBUM]) continue;
    const creator = readProperty(text, detailKeys(t).creator) ?? '';
    // "A, B" as found may be two artists, or one with a comma in the name: not guessed.
    if (!creator.includes(',')) addArtist(creator, item.day);
  }
  // An album the link itself names the artist of is known below, once it's found to be one.
  if (!listed.size) return;

  const found = await notesNamed(config.vaultPath, new Set([...listed.values()].flatMap((x) => [x.name, ...Object.values(artistAndAlbum(x.name) ?? {})].map(nameKey))));
  let rpgs: Awaited<ReturnType<typeof systemsAndLiveplays>> | undefined;
  // An album's artist is added as it goes: a Map is walked through to those too.
  for (const [key, { name, field, day, type: known }] of listed) {
    // A note by that name already: left alone, unless it's the one empty note a click on the link made.
    const there = found.get(key) ?? [];
    if (there.length > 1) continue;
    const empty = there.length ? { rel: there[0], text: await io.read(vaultFile(config.vaultPath, there[0])) } : null;
    if (empty && (empty.text === null || empty.text.trim())) continue;

    if (field === 'watching' && artistAndAlbum(name)) {
      rpgs ??= await systemsAndLiveplays(config, io);
      const liveplay = systemAndName(name, rpgs.systems);
      if (liveplay) {
        const { system } = liveplay;
        const same = rpgs.liveplays.find((l) => l.rel.startsWith(`${system.folder}/`) && nameKey(l.rel) === nameKey(liveplay.name));
        if (same) {
          log.info(`"${name}" in the day's watching list has a note already, ${same.rel}: link it by that name`);
          continue;
        }
        const written = await liveplayText(config, io, name, system.name, now);
        const rel = join(liveplayFolder(system), `${name}.md`);
        if (!(await io.create(vaultFile(config.vaultPath, rel), setOrAddProperties(written, { start: day }) ?? written))) continue;
        log.info(`Created ${rel} (liveplay) from the day's ${field} list`);
        if (empty && (await io.remove(vaultFile(config.vaultPath, empty.rel), empty.text!, 'the empty note the link made'))) {
          log.info(`Removed ${empty.rel}: the empty note made by clicking the link`);
        }
        continue;
      }
    }

    let type = known ?? TYPE_OF_FIELD[field];
    let creator: string | undefined;
    if (field === 'watching') {
      const screen = await screenKind(name, config.tmdbKey, http).catch(() => null);
      if (screen === 'film') type = FILM;
    } else if (field === 'listening' && known === undefined) {
      let failed = '';
      let heard: Heard | null = await listenKind(name, http, config.language).catch((e) => ((failed = (e as Error).message), null));
      // Not known yet (no internet, say): a later refresh asks again, that day; from the next, it's what it looks like.
      // With a dash, which side is the artist can't be told by looking: asked for as long as the day is read.
      const both = artistAndAlbum(name);
      if (heard === null && (day === today || (both && day !== lastDays(today, LISTED_DAYS)[0]))) {
        log.info(`"${name}" in the day's listening list couldn't be looked up (${failed}): tried again at the next refresh`);
        continue;
      }
      heard ??= both ? { kind: 'music', creator: both.creator } : { kind: 'artist' };
      if (heard.kind !== 'music') type = heard.kind === 'podcast' ? PODCAST : ARTIST;
      creator = heard.creator;
    }
    let text = await mediaNoteText(config, io, name, type, now);
    const word = DAILY_MEDIA_FIELDS.indexOf(field);
    text = setOrAddProperties(text, {
      ...(type === ARTIST ? {} : type === ALBUM ? { [k.status]: t.mediaStatus.done[word], [k.start]: day, [k.end]: day }
        : { [k.status]: t.mediaStatus.now[word], [k.start]: day }),
      ...(creator ? { [detailKeys(t).creator]: yaml(creator) } : {}),
    }) ?? text;
    // An artist's folder has their note and their albums'. "A, B" may be two artists: in none's.
    const artist = type === ARTIST ? name : type === ALBUM && creator && !creator.includes(',') && isArtist(creator) ? creator : undefined;
    const rel = join(await folderFor(config, io, type, notes, artist), `${name}.md`);
    if (!(await io.create(vaultFile(config.vaultPath, rel), text))) continue;
    log.info(`Created ${rel} (${t.mediaTypes[type]}) from the day's ${field} list`);
    if (creator && !creator.includes(',')) addArtist(creator, day);
    if (empty && (await io.remove(vaultFile(config.vaultPath, empty.rel), empty.text!, 'the empty note the link made'))) {
      log.info(`Removed ${empty.rel}: the empty note made by clicking the link`);
    }
  }
}
