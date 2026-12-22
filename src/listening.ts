// SPDX-License-Identifier: GPL-3.0-or-later
// What you listen to, looked up by name: albums on MusicBrainz, with their cover from the Cover Art Archive, and
// podcasts on gpodder.net. None needs a key. Both kinds go in the day's `listening` list, so a link there is looked up
// as both to tell which it is (listenKind).

import { type Http, type Lookup, type MediaQuery, getJson, norm, pick, synopsis } from './mediaDetails.ts';

/** An album with at least this many releases is a known one; a podcast, with at least this many subscribers. */
const KNOWN_ALBUM = 10;
const KNOWN_PODCAST = 100;
const TRIES = 4;

/** MusicBrainz takes one search a second, and says it's busy (503) now and then: how long to leave between two. */
export const musicBrainzPace = { ms: 1100 };
let lastSearch = 0;

async function musicBrainz(http: Http, url: string): Promise<any> {
  for (let tried = 1; ; tried++) {
    const wait = lastSearch + musicBrainzPace.ms * tried - Date.now();
    if (wait > 0) await new Promise((done) => setTimeout(done, wait));
    lastSearch = Date.now();
    try {
      return await getJson(http, url);
    } catch (e) {
      if (tried >= TRIES || !/ answered (429|503)$/.test((e as Error).message)) throw e;
    }
  }
}

const artistOf = (g: any): string => (g['artist-credit'] ?? []).map((a: any) => a.name ?? a.artist?.name).filter(Boolean).join(', ');
const releases = (g: any): number => Number(g.count) || 0;

/** The albums and EPs with exactly this title (and year and artist, when given); `more`: there are others not listed. */
async function albums(q: Pick<MediaQuery, 'title' | 'year' | 'creator'>, http: Http): Promise<{ found: any[]; more: boolean }> {
  const quoted = (s: string) => `"${s.replace(/["\\]/g, ' ')}"`;
  const query = [`releasegroup:${quoted(q.title)}`, 'primarytype:(album OR ep)', ...(q.creator ? [`artist:${quoted(q.creator)}`] : [])].join(' AND ');
  const data = await musicBrainz(http, `https://musicbrainz.org/ws/2/release-group/?${new URLSearchParams({ query, fmt: 'json', limit: '100' })}`);
  const listed: any[] = data['release-groups'] ?? [];
  const found = listed.filter((g) => norm(g.title ?? '') === norm(q.title)
    && (!q.year || String(g['first-release-date'] ?? '').startsWith(q.year))
    && (!q.creator || norm(artistOf(g)).includes(norm(q.creator))));
  return { found, more: Number(data.count ?? 0) > listed.length };
}

/** An album's cover, or undefined when the archive has none (it answers 404). */
async function albumCover(id: string, http: Http): Promise<string | undefined> {
  try {
    const data = await getJson(http, `https://coverartarchive.org/release-group/${id}`);
    return (data.images ?? []).some((i: any) => i.front) ? `https://coverartarchive.org/release-group/${id}/front-500` : undefined;
  } catch (e) {
    if (/ answered 404$/.test((e as Error).message)) return undefined;
    throw e;
  }
}

/** An album on MusicBrainz: cover, artist, the year it first came out, genres, and its page. */
export async function lookUpAlbum(q: MediaQuery, http: Http): Promise<Lookup> {
  const { found, more } = await albums(q, http);
  if (!found.length) return more ? { ambiguous: true } : { none: true };
  const g = pick(found, releases);
  // With more of the name than the search lists, only a known album is taken: a better one may be among the others.
  if (!g || (more && releases(g) < KNOWN_ALBUM)) return { ambiguous: true };
  const tags = [...(g.tags ?? [])].sort((a: any, b: any) => (b.count ?? 0) - (a.count ?? 0));
  return {
    found: {
      cover: await albumCover(g.id, http),
      creator: artistOf(g) || undefined,
      year: String(g['first-release-date'] ?? '').match(/^\d{4}/)?.[0],
      genre: tags.slice(0, 2).map((x: any) => String(x.name).toLowerCase()).join(', ') || undefined,
      link: `https://musicbrainz.org/release-group/${g.id}`,
    },
  };
}

const https = (url: unknown): string | undefined => {
  const u = typeof url === 'string' ? url.trim().replace(/^http:/, 'https:') : '';
  return /^https:\/\/[^\s()<>|]+$/.test(u) ? u : undefined;
};
const subscribers = (show: any[]): number => show.reduce((n, feed) => n + (Number(feed.subscribers) || 0), 0);

/** The podcasts with exactly this title. gpodder.net lists feeds, some of them the same show's: grouped by its site. */
async function podcasts(q: Pick<MediaQuery, 'title' | 'creator'>, http: Http): Promise<any[][]> {
  const data = await getJson(http, `https://gpodder.net/search.json?${new URLSearchParams({ q: q.title })}`);
  const shows = new Map<string, any[]>();
  for (const feed of Array.isArray(data) ? data : []) {
    if (norm(feed.title ?? '') !== norm(q.title)) continue;
    const site = https(feed.website);
    const key = site && URL.canParse(site) ? new URL(site).host.replace(/^www\./, '') : norm(feed.author ?? '') || String(feed.url);
    shows.set(key, [...(shows.get(key) ?? []), feed]);
  }
  const by = norm(q.creator ?? '');
  return [...shows.values()]
    .filter((show) => !by || show.some((f) => norm(f.author ?? '').includes(by)))
    .map((show) => show.sort((a, b) => (Number(b.subscribers) || 0) - (Number(a.subscribers) || 0)));
}

/** A podcast on gpodder.net: artwork, who makes it, what it's about, and its site. */
export async function lookUpPodcast(q: MediaQuery, http: Http): Promise<Lookup> {
  const found = await podcasts(q, http);
  if (!found.length) return { none: true };
  const show = pick(found, subscribers);
  if (!show) return { ambiguous: true };
  const first = <T>(of: (feed: any) => T | undefined) => show.map(of).find((v) => v !== undefined);
  return {
    found: {
      cover: first((f) => https(f.logo_url)),
      // Feeds often write "Name (address@example.org)": only the name.
      creator: first((f) => String(f.author ?? '').replace(/\s*\([^)]*@[^)]*\)/g, '').trim() || undefined),
      synopsis: first((f) => synopsis(f.description)),
      link: first((f) => https(f.website)),
    },
  };
}

/**
 * Whether a name in `listening` is an album or a podcast: the one it's found as. As both, an album, unless the podcast
 * is a known one and no album of the name is; as neither, music (a song, say). Fails when either can't be reached.
 */
export async function listenKind(title: string, http: Http): Promise<'music' | 'podcast'> {
  const [album, shows] = await Promise.all([albums({ title }, http), podcasts({ title }, http)]);
  if (!shows.length) return 'music';
  if (!album.found.length && !album.more) return 'podcast';
  const known = Math.max(...shows.map(subscribers)) >= KNOWN_PODCAST;
  return known && !album.found.some((g) => releases(g) >= KNOWN_ALBUM) ? 'podcast' : 'music';
}
