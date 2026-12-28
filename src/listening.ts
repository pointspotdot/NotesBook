// SPDX-License-Identifier: GPL-3.0-or-later
// What you listen to, looked up by name: musical artists on Deezer, with what Wikipedia says of them; albums on
// MusicBrainz, with their cover from the Cover Art Archive or, without one there, from Deezer; and podcasts on Apple's directory, or gpodder.net. None needs a key. All go in
// the day's `listening` list, so a link there is looked up to tell which it is (listenKind).

import type { Language } from './config.ts';
import { type Http, type Lookup, type MediaQuery, getJson, getText, norm, pick, synopsis } from './mediaDetails.ts';
import { plainWords } from './notebookRecipes.ts';

/** An artist with at least this many followers is a known one; an album, with this many releases; a podcast, subscribers. */
const KNOWN_ARTIST = 10_000;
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

const quoted = (s: string) => `"${s.replace(/["\\]/g, ' ')}"`;

/** The albums and EPs with exactly this title (and year and artist, when given); `more`: there are others not listed. */
async function albums(q: Pick<MediaQuery, 'title' | 'year' | 'creator'>, http: Http): Promise<{ found: any[]; more: boolean }> {
  const query = [`releasegroup:${quoted(q.title)}`, 'primarytype:(album OR ep)', ...(q.creator ? [`artist:${quoted(q.creator)}`] : [])].join(' AND ');
  const data = await musicBrainz(http, `https://musicbrainz.org/ws/2/release-group/?${new URLSearchParams({ query, fmt: 'json', limit: '100' })}`);
  const listed: any[] = data['release-groups'] ?? [];
  const found = listed.filter((g) => norm(g.title ?? '') === norm(q.title)
    && (!q.year || String(g['first-release-date'] ?? '').startsWith(q.year))
    && (!q.creator || norm(artistOf(g)).includes(norm(q.creator))));
  return { found, more: Number(data.count ?? 0) > listed.length };
}

/** Who the artist is in "Artist - Album" or "Album - Artist" (the first, when both are): one search, as it's often busy. */
async function albumArtist({ creator: a, title: b }: { creator: string; title: string }, http: Http): Promise<string | undefined> {
  const query = `primarytype:(album OR ep) AND ((releasegroup:${quoted(b)} AND artist:${quoted(a)}) OR (releasegroup:${quoted(a)} AND artist:${quoted(b)}))`;
  const data = await musicBrainz(http, `https://musicbrainz.org/ws/2/release-group/?${new URLSearchParams({ query, fmt: 'json', limit: '100' })}`);
  const by = (artist: string, title: string) => (data['release-groups'] ?? []).some((g: any) => norm(g.title ?? '') === norm(title) && norm(artistOf(g)).includes(norm(artist)));
  return by(a, b) ? a : by(b, a) ? b : undefined;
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

/** An album's cover on Deezer, by its title and artist. Without Deezer the rest of the album is still found. */
async function deezerCover(title: string, artist: string, http: Http): Promise<string | undefined> {
  const data = await getJson(http, `https://api.deezer.com/search/album?${new URLSearchParams({ q: `${title} ${artist}`, limit: '25' })}`).catch(() => null);
  const its = (Array.isArray(data?.data) ? data.data : []).find((a: any) => norm(a.title ?? '') === norm(title) && norm(a.artist?.name ?? '') === norm(artist) && https(a.cover_big));
  const cover = https(its?.cover_big);
  // Without a cover, the address has nothing between "cover/" and the size.
  return cover && !cover.includes('/cover//') ? cover : undefined;
}

/** The archive's cover or, when it has none or can't be reached, Deezer's. Fails when it wasn't reached and Deezer has none. */
async function coverOf(g: any, http: Http): Promise<string | undefined> {
  let failed: unknown;
  const cover = (await albumCover(g.id, http).catch((e) => void (failed = e)))
    ?? (g['artist-credit']?.length ? await deezerCover(String(g.title), g['artist-credit'][0].name ?? artistOf(g), http) : undefined);
  if (!cover && failed) throw failed;
  return cover;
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
      cover: await coverOf(g, http),
      creator: artistOf(g) || undefined,
      year: String(g['first-release-date'] ?? '').match(/^\d{4}/)?.[0],
      genre: tags.slice(0, 2).map((x: any) => String(x.name).toLowerCase()).join(', ') || undefined,
      link: `https://musicbrainz.org/release-group/${g.id}`,
    },
  };
}

const followers = (a: any): number => Number(a.nb_fan) || 0;

/** The artists with exactly this name on Deezer, the most followed first. */
async function artists(name: string, http: Http): Promise<any[]> {
  const data = await getJson(http, `https://api.deezer.com/search/artist?${new URLSearchParams({ q: name, limit: '50' })}`);
  // Deezer answers 200 with an error in it (too many requests, say).
  if (data.error) throw new Error(`api.deezer.com answered ${data.error.message ?? 'an error'}`);
  return (data.data ?? []).filter((a: any) => norm(a.name ?? '') === norm(name)).sort((a: any, b: any) => followers(b) - followers(a));
}

/** The words that say a Wikipedia article is about someone who makes music, in its short description; and those that say it isn't. */
const MUSICIAN = /\b(band|musician|singer|songwriter|rapper|composer|duo|trio|quartet|orchestra|ensemble|choir|dj|producer|pianist|guitarist|drummer|saxophonist|trumpeter|bassist|violinist|cellist|vocalist|(musical|music|pop|rock|girl|boy|vocal|hip hop|folk|k-pop) (group|artist|act|project)|english group|banda|músic[oa]|cantora?|compositora?|grupo musical|dupla|orquestra|rapper|guitarrista|pianista)\b/i;
const RECORDING = /\b(album|song|single|ep|film|discography|álbum|canção|filme)\b/i;

/**
 * What Wikipedia says of an artist (the vault's language first, then English): the article with exactly the name, when
 * it's about a musician; else "Name (band)", "(singer)" and the like. "Name (Scottish band)" is one of several of the
 * name, so it isn't taken; nor is an article of another name an address leads to. Undefined when there's none.
 */
async function aboutArtist(name: string, language: Language, http: Http): Promise<string | undefined> {
  for (const lang of language === 'pt' ? ['pt', 'en'] : ['en']) {
    for (const kind of lang === 'pt' ? ['', 'banda', 'cantora', 'cantor', 'músico'] : ['', 'band', 'musician', 'singer', 'rapper', 'group']) {
      const page = encodeURIComponent(`${name}${kind && ` (${kind})`}`.replace(/ /g, '_'));
      const s = await getJson(http, `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${page}`).catch(() => null);
      const what = String(s?.description ?? '');
      const its = norm(String(s?.title ?? '').replace(/\s*\([^)]*\)$/, '')) === norm(name);
      if (s?.type === 'standard' && its && MUSICIAN.test(what) && !RECORDING.test(what)) return synopsis(s.extract);
    }
  }
  return undefined;
}

/** An artist on Deezer: photo and page; and what Wikipedia says. Of several, the one followed far more than the next. */
export async function lookUpArtist(q: MediaQuery, language: Language, http: Http): Promise<Lookup> {
  const [a, next] = await artists(q.title, http);
  if (!a) return { none: true };
  if (next && followers(a) < 3 * Math.max(1, followers(next))) return { ambiguous: true };
  const photo = https(a.picture_big);
  return {
    found: {
      // Without a photo, the address has nothing between "artist/" and the size.
      cover: photo && !photo.includes('/artist//') ? photo : undefined,
      synopsis: await aboutArtist(q.title, language, http),
      link: https(a.link),
    },
  };
}

const https = (url: unknown): string | undefined => {
  const u = typeof url === 'string' ? url.trim().replace(/^http:/, 'https:') : '';
  return /^https:\/\/[^\s()<>|]+$/.test(u) ? u : undefined;
};
const subscribers = (show: any[]): number => show.reduce((n, feed) => n + (Number(feed.subscribers) || 0), 0);

/**
 * The podcasts with this title on Apple's directory, which has far more of them in Portuguese than gpodder.net; each
 * with its entries, the one with the most episodes first. A station often puts its name before the title ("Rádio Tal -
 * O Programa"): that is the podcast too.
 */
async function appleShows(q: Pick<MediaQuery, 'title' | 'creator'>, language: Language, http: Http): Promise<any[][]> {
  const params = new URLSearchParams({ media: 'podcast', country: language === 'pt' ? 'PT' : 'US', limit: '50', term: q.title });
  const data = await getJson(http, `https://itunes.apple.com/search?${params}`);
  const by = norm(q.creator ?? '');
  const title = (p: any) => String(p.collectionName ?? '').normalize('NFC');
  const called = (p: any) => [title(p), title(p).replace(/^.{1,40}? [-–|] /, '')].some((t) => norm(t) === norm(q.title));
  let all: any[] = (Array.isArray(data?.results) ? data.results : []).filter((p: any) => called(p) && (!by || norm(`${p.artistName} ${title(p)}`).includes(by)));
  // Written just like it, before one with other signs or accents.
  const same = all.filter((p) => title(p).toLowerCase().endsWith(q.title.normalize('NFC').toLowerCase()));
  if (same.length) all = same;
  const shows = new Map<string, any[]>();
  for (const p of all.sort((a, b) => episodes(b) - episodes(a))) {
    // A show that changed feed has two entries: with a station's name in both, they are one.
    const key = norm(title(p)) === norm(q.title) ? norm(p.artistName ?? '') : norm(title(p));
    shows.set(key, [...(shows.get(key) ?? []), p]);
  }
  return [...shows.values()];
}
const episodes = (p: any): number => Number(p.trackCount) || 0;

/** What a podcast's own feed says of it, and its site. Nothing when it can't be read. */
async function feedSays(url: string | undefined, http: Http): Promise<{ about?: string; site?: string }> {
  const text = url ? await getText(http, url).catch(() => '') : '';
  const top = text.split(/<item[\s>]/i)[0];
  const said = (tag: string) => plainWords(new RegExp(`<${tag}(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[([^]*?)\\]\\]>|([^<]*))\\s*</${tag}>`, 'i').exec(top)?.slice(1).find(Boolean) ?? '');
  return { about: synopsis(said('itunes:summary')) ?? synopsis(said('description')), site: https(said('link')) };
}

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

/**
 * A podcast: artwork, who makes it, what it's about, its genre and its site. On Apple's directory, or on gpodder.net
 * when Apple's has none, has several alike, or can't be reached. Fails when nothing was found and one wasn't reached.
 */
export async function lookUpPodcast(q: MediaQuery, http: Http, language: Language = 'en'): Promise<Lookup> {
  let failed: unknown;
  const without = (e: unknown): Lookup => ((failed = e), { none: true });
  const apple = await onApple(q, language, http).catch(without);
  if ('found' in apple) return apple;
  const gpodder = await onGpodder(q, http).catch(without);
  if ('found' in gpodder) return gpodder;
  if (failed) throw failed;
  return 'ambiguous' in apple ? apple : gpodder;
}

async function onApple(q: MediaQuery, language: Language, http: Http): Promise<Lookup> {
  const found = await appleShows(q, language, http);
  if (!found.length) return { none: true };
  const show = pick(found, (s) => episodes(s[0]));
  if (!show) return { ambiguous: true };
  const [p] = show;
  const { about, site } = await feedSays(https(p.feedUrl), http);
  return {
    found: {
      cover: https(p.artworkUrl600) ?? https(p.artworkUrl100),
      creator: String(p.artistName ?? '').trim() || undefined,
      genre: String(p.primaryGenreName ?? '').toLowerCase() || undefined,
      synopsis: about,
      link: site ?? https(p.collectionViewUrl),
    },
  };
}

async function onGpodder(q: MediaQuery, http: Http): Promise<Lookup> {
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

/** A track: its title and, when known, its length in seconds. */
export interface Track {
  title: string;
  seconds?: number;
}

/**
 * An album's tracks on MusicBrainz, by disc, from its release group's id. Its releases differ (a deluxe one, another
 * country's bonus track): the earliest of those with the number of tracks most of them have. Empty when none has any.
 */
export async function lookUpTracks(id: string, http: Http): Promise<Track[][]> {
  const data = await musicBrainz(http, `https://musicbrainz.org/ws/2/release?${new URLSearchParams({ 'release-group': id, status: 'official', inc: 'media recordings', fmt: 'json', limit: '25' })}`);
  const all = (data.releases ?? []).map((r: any) => ({
    date: String(r.date || '9999'),
    // A film that comes with it isn't part of the album.
    discs: (r.media ?? []).filter((m: any) => !/DVD|Blu-?ray|VHS/i.test(m.format ?? '')).map((m: any) => (m.tracks ?? []).map((x: any): Track => {
      const ms = Number(x.length ?? x.recording?.length) || 0;
      return { title: String(x.title ?? x.recording?.title ?? '').trim(), ...(ms ? { seconds: Math.round(ms / 1000) } : {}) };
    }).filter((x: Track) => x.title)).filter((d: Track[]) => d.length) as Track[][],
  })).filter((r: { discs: Track[][] }) => r.discs.length) as { date: string; discs: Track[][] }[];
  const size = (r: { discs: Track[][] }) => r.discs.reduce((n, d) => n + d.length, 0);
  const times = new Map<number, number>();
  for (const r of all) times.set(size(r), (times.get(size(r)) ?? 0) + 1);
  const usual = [...times].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  return all.filter((r) => size(r) === usual).sort((a, b) => a.date.localeCompare(b.date))[0]?.discs ?? [];
}

/** An album in an artist's discography. */
export interface Album {
  title: string;
  year: string;
}

/**
 * An artist's studio albums on MusicBrainz (no live ones, compilations, EPs, singles or bootlegs), by year. Of several artists
 * with the name, the one with far more releases; otherwise it's ambiguous.
 */
export async function lookUpDiscography(name: string, http: Http): Promise<{ found: Album[] } | { ambiguous: true } | { none: true }> {
  const query = `artist:"${name.replace(/["\\]/g, ' ')}" AND primarytype:album AND status:official AND NOT secondarytype:*`;
  const byArtist = new Map<string, any[]>();
  const PAGE = 100;
  for (let offset = 0, total = 1; offset < total && offset < 3 * PAGE; offset += PAGE) {
    const data = await musicBrainz(http, `https://musicbrainz.org/ws/2/release-group/?${new URLSearchParams({ query, fmt: 'json', limit: String(PAGE), offset: String(offset) })}`);
    total = Number(data.count) || 0;
    for (const g of data['release-groups'] ?? []) {
      const credit = (g['artist-credit'] ?? []).find((a: any) => [a.name, a.artist?.name].some((n) => n && norm(n) === norm(name)));
      // One without a date is hardly ever a real album of theirs.
      if (!credit || (g['secondary-types'] ?? []).length || !/^\d{4}/.test(g['first-release-date'] ?? '')) continue;
      const id = String(credit.artist?.id ?? name);
      byArtist.set(id, [...(byArtist.get(id) ?? []), g]);
    }
  }
  if (!byArtist.size) return { none: true };
  const all = (groups: any[]) => groups.reduce((n, g) => n + Math.max(1, releases(g)), 0);
  const [first, next] = [...byArtist.values()].sort((a, b) => all(b) - all(a));
  if (next && all(first) < 3 * all(next)) return { ambiguous: true };
  const seen = new Set<string>();
  const found = first
    .map((g) => ({ title: String(g.title), year: String(g['first-release-date']).slice(0, 4) }))
    .filter((a) => !seen.has(`${norm(a.title)}|${a.year}`) && seen.add(`${norm(a.title)}|${a.year}`))
    .sort((a, b) => a.year.localeCompare(b.year) || a.title.localeCompare(b.title));
  return { found };
}

/** "Artist - Album" (or with a longer dash): the two; null for any other name. */
export function artistAndAlbum(name: string): { creator: string; title: string } | null {
  const m = /^(.*?\S)\s+[-–—]\s+(\S.*)$/.exec(name);
  return m && { creator: m[1], title: m[2] };
}

/** The album in "Artist - Album" or "Album - Artist", by who the artist is; null when neither side is them. */
export function albumBy(name: string, creator: string): string | null {
  const both = artistAndAlbum(name);
  if (!both) return null;
  return norm(both.creator) === norm(creator) ? both.title : norm(both.title) === norm(creator) ? both.creator : null;
}

/** What a name in `listening` is, with the album's artist when it's known. */
export interface Heard {
  kind: 'artist' | 'music' | 'podcast';
  creator?: string;
}

/**
 * What a name in `listening` is. "Artist - Album" is that album, when the artist has it, and so is "Album - Artist". Otherwise: a known artist; a
 * known album (but not the one an artist named after themself); a known podcast; a less known artist, unless a podcast
 * of the name has more followers; then an album or a podcast as it's found; and found nowhere, an artist. Fails when
 * a site it needs can't be reached.
 */
export async function listenKind(name: string, http: Http, language: Language = 'en'): Promise<Heard> {
  const both = artistAndAlbum(name);
  const creator = both && (await albumArtist(both, http));
  if (creator) return { kind: 'music', creator };
  const fans = followers((await artists(name, http))[0] ?? {});
  if (fans >= KNOWN_ARTIST) return { kind: 'artist' };
  const [album, shows] = await Promise.all([albums({ title: name }, http), podcasts({ title: name }, http)]);
  const found = album.found.filter((g) => norm(artistOf(g)) !== norm(name));
  // Whose it is, when the album's lookup would take it (lookUpAlbum).
  const g = album.found.length ? pick(album.found, releases) : null;
  const by = g && (!album.more || releases(g) >= KNOWN_ALBUM) ? artistOf(g) : '';
  const music: Heard = { kind: 'music', ...(by ? { creator: by } : {}) };
  if (found.some((g) => releases(g) >= KNOWN_ALBUM)) return music;
  const listeners = Math.max(0, ...shows.map(subscribers));
  if (listeners >= KNOWN_PODCAST) return { kind: 'podcast' };
  if (fans > 0 && fans >= listeners) return { kind: 'artist' };
  if (found.length) return music;
  // gpodder.net doesn't have many of the podcasts that aren't in English.
  return { kind: shows.length || (await appleShows({ title: name }, language, http)).length ? 'podcast' : 'artist' };
}
