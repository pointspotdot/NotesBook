// SPDX-License-Identifier: GPL-3.0-or-later
// An artist's albums, in their note's `discography` section (the Artist template has it; the vault check's Fix adds it
// to older notes): the studio albums MusicBrainz lists, by year. One with a note in the media folder links to it, with
// its status and rating; an album of theirs with a note that isn't on the list (a live one, say) is added to it. The
// list is kept in the state and looked up again once a month, for new albums. While MusicBrainz is busy, the section
// waits for the next refresh and keeps what it has.

import { inlineText, linkAlias } from './agenda.ts';
import { type Texts, texts } from './i18n.ts';
import { type Album, artistAndAlbum, lookUpDiscography } from './listening.ts';
import { type Http, detailKeys, mediaKind, mediaNotes, mediaQuery, norm } from './mediaDetails.ts';
import { mediaKeys } from './settings/vaultRequirements.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';

export const DISCOGRAPHY = 'discography';
export const discographyMarkers = [`%% vault-sync:start ${DISCOGRAPHY} %%`, `%% vault-sync:end ${DISCOGRAPHY} %%`];
/** The most artists looked up in one refresh. */
const LOOKUPS_PER_REFRESH = 3;
/** How long a list is kept before it's looked up again; and, after a failure that isn't a busy site, when to try again. */
const KEEP_MS = 30 * 86_400_000;
const RETRY_AFTER_MS = 6 * 3_600_000;
/** A list longer than this starts folded. */
const FOLD_OVER = 20;

/** An album with a note in the media folder. */
export interface AlbumNote {
  /** Its path, without .md. */
  note: string;
  title: string;
  year?: string;
  creator: string;
  status: string;
  rating: string;
}

/** The section's lines: a callout with the albums by year, the ones with a note as links; `message` when there's no list. */
export function discographyLines(albums: Album[], notes: AlbumNote[], t: Texts, message?: string): string[] {
  const d = t.discography;
  const left = [...notes];
  const rows = albums.map((a) => {
    const i = left.findIndex((n) => norm(n.title) === norm(a.title) && (!n.year || n.year === a.year));
    return { ...a, note: i < 0 ? undefined : left.splice(i, 1)[0] };
  });
  rows.push(...left.map((n) => ({ title: n.title, year: n.year ?? '', note: n })));
  if (!rows.length && !message) return [];
  rows.sort((a, b) => (a.year || '9999').localeCompare(b.year || '9999') || a.title.localeCompare(b.title));
  const line = ({ title, year, note }: (typeof rows)[number]) => [
    year && `**${year}**`,
    note ? `[[${note.note}|${linkAlias(title)}]]` : inlineText(title),
    note?.status && `*${inlineText(note.status)}*`,
    note && /^[1-5]$/.test(note.rating) && '⭐'.repeat(Number(note.rating)),
  ].filter(Boolean).join(' · ');
  return [
    `> [!abstract]${rows.length > FOLD_OVER ? '-' : '+'} ${d.title}${rows.length ? ` · ${d.count(rows.length)}` : ''}`,
    ...rows.map((r) => `> - ${line(r)}`),
    ...(message ? [`> *${message}*`] : []),
  ];
}

/** Each refresh: the artists' notes with the section get their albums in it. */
export async function updateDiscographies(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'now' | 'state'>, http: Http = fetch as unknown as Http): Promise<void> {
  const { config, io, log, now, state } = ctx;
  if (!config.vault.mediaFolder?.trim()) return;
  const t = texts(config.language);
  const k = mediaKeys(t);
  const artists: { rel: string; text: string; name: string }[] = [];
  const albums: AlbumNote[] = [];
  for (const rel of await mediaNotes(config)) {
    const text = await io.read(vaultFile(config.vaultPath, rel));
    const kind = text === null ? null : mediaKind(text, t);
    if (text === null || (kind !== 'artist' && kind !== 'music')) continue;
    const q = mediaQuery(rel, text, kind, t);
    if (kind === 'artist') {
      if (findSection(text, DISCOGRAPHY)) artists.push({ rel, text, name: q.title });
      continue;
    }
    const creator = (readProperty(text, detailKeys(t).creator) ?? '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1') || artistAndAlbum(q.title)?.creator;
    if (!creator) continue;
    albums.push({
      note: rel.replace(/\.md$/i, ''), title: q.title, year: q.year, creator,
      status: (readProperty(text, k.status) ?? '').trim(), rating: (readProperty(text, k.rating) ?? '').trim(),
    });
  }

  const kept = (state.discographies ??= {});
  for (const rel of Object.keys(kept)) if (!artists.some((a) => a.rel === rel)) delete kept[rel];
  let budget = LOOKUPS_PER_REFRESH;
  for (const { rel, text, name } of artists) {
    const had = kept[rel]?.name === name ? kept[rel] : undefined;
    const age = had ? now.getTime() - Date.parse(had.at) : Infinity;
    if (budget > 0 && age > (had?.result === 'error' ? RETRY_AFTER_MS : KEEP_MS)) {
      budget--;
      try {
        const r = await lookUpDiscography(name, http);
        kept[rel] = { name, at: now.toISOString(), result: 'found' in r ? 'found' : 'ambiguous' in r ? 'ambiguous' : 'none', albums: 'found' in r ? r.found : [] };
        log.info(`Looked up the albums of ${rel}: ${kept[rel].result}`);
      } catch (e) {
        budget = 0; // the same site for all: the others wait too
        if (/ answered (429|503)$/.test((e as Error).message)) log.info(`${rel}: MusicBrainz is busy, its albums are looked up at the next refresh`);
        else {
          kept[rel] = { name, at: now.toISOString(), result: 'error', albums: had?.albums ?? [] };
          log.warn(`Albums not looked up (${rel}): ${(e as Error).message}`);
        }
      }
    }
    const list = kept[rel]?.name === name ? kept[rel] : undefined;
    const theirs = albums.filter((a) => a.creator.split(',').some((c) => norm(c) === norm(name)) || norm(a.creator) === norm(name));
    const message = list?.result === 'ambiguous' ? t.discography.ambiguous(name) : list?.result === 'none' ? t.discography.none(name) : undefined;
    const next = replaceSection(text, DISCOGRAPHY, discographyLines(list?.albums ?? [], theirs, t, message));
    if (next && next !== text && (await io.update(vaultFile(config.vaultPath, rel), text, next, 'discography'))) log.info(`Updated ${rel}: its albums`);
  }
}
