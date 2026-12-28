// SPDX-License-Identifier: GPL-3.0-or-later
// A media note's details and card. A book, film, series or (video) game note with the card's markers (the Media
// template has them; the vault check's Fix adds them to older notes) is looked up once by its name: books on Open
// Library, or Google Books when Open Library has nothing or can't be reached (neither needs a key), films and series on TMDB
// (with the key from the Apps screen), games on IGDB (with a Twitch app's client ID and secret, from the Apps screen
// too), albums on MusicBrainz, the covers of tabletop games on Wikipedia (no key), podcasts on Apple's directory or gpodder.net and musical artists on Deezer (listening.ts; no key). A site that can't be reached holds back only its own lookups, until a later refresh. What's found fills the note's empty properties (cover, author or
// developer, year, pages, runtime, seasons or platforms, genre, link), never one you wrote, but for a cover whose address no longer has a picture. What no site has comes from the page in
// the note's link, when that page is of the same title; a book's cover comes from there first. The card, between the markers, shows the
// note's properties as they are, so a value you correct shows there at the next refresh. When the name matches more
// than one title, or none, nothing is guessed: the card says so, and a year or an author written in the note tries
// again.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Language } from './config.ts';
import { type Texts, texts } from './i18n.ts';
import { inlineText } from './agenda.ts';
import { albumBy, lookUpAlbum, lookUpArtist, lookUpPodcast, lookUpTracks, type Track } from './listening.ts';
import { artistTemplatePath, mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';

export const CARD = 'card';
/** The most titles looked up in one refresh. */
const LOOKUPS_PER_REFRESH = 5;
/** After a lookup failed (no internet), when to try again. */
const RETRY_AFTER_MS = 6 * 3_600_000;
/** An album without tracks on MusicBrainz yet: when to look again. */
const NO_TRACKS_AGAIN_MS = 7 * 24 * 3_600_000;
/** How many covers one refresh checks are still there, and when each is checked again (sooner when its site didn't answer). */
const CHECKS_PER_REFRESH = 5;
const CHECK_AGAIN_MS = 30 * 24 * 3_600_000;
const NO_ANSWER_AGAIN_MS = 24 * 3_600_000;
/** A tracklist longer than this starts folded. */
const TRACKS_OPEN = 20;
const USER_AGENT = 'NotesBook (https://github.com/pointspotdot/NotesBook)';
/** A synopsis longer than this is cut at the end of a sentence (or a word) before it. */
const SYNOPSIS_MAX = 600;
/**
 * The lookups' version, part of what's remembered for each note: when it changes, notes already looked up are looked
 * up once more for what's new (2: the synopsis; 3: a book's synopsis or cover from Google Books when Open Library has
 * none; 4: a book's synopsis from Wikipedia when neither has one; 5: a book's other entries and
 * its translations on Open Library, a podcast on Apple's directory, and an album's cover on Deezer; 6: the page in
 * the note's link). Only empty properties are filled, so nothing
 * written changes.
 */
const LOOKUP_VERSION = '6';

/** The kinds with a looked-up card, in the order of the card's texts. */
export type MediaKind = 'book' | 'film' | 'series' | 'game' | 'music' | 'podcast' | 'artist';
const KINDS: MediaKind[] = ['book', 'film', 'series', 'game', 'music', 'podcast', 'artist'];
/** By media type (the language's mediaTypes' order), its kind: a TTRPG and other have none. */
const KIND_OF_TYPE: (MediaKind | null)[] = ['book', 'film', 'series', 'game', null, 'music', 'podcast', 'artist', null];

const TTRPG = 4;

/** What a lookup found, as the note's properties hold it. */
export interface MediaDetails {
  cover?: string;
  creator?: string;
  year?: string;
  pages?: string;
  runtime?: string;
  seasons?: string;
  platforms?: string;
  genre?: string;
  /** What it's about, a paragraph (at most SYNOPSIS_MAX characters). */
  synopsis?: string;
  link?: string;
}

export type Lookup = { found: MediaDetails } | { ambiguous: true } | { none: true };

export interface MediaQuery {
  kind: MediaKind;
  title: string;
  year?: string;
  creator?: string;
}

export type Http = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<any>; text?(): Promise<string> }>;

/** A synopsis as the card shows it: one paragraph, without markup, cut to SYNOPSIS_MAX at a sentence's end. */
export function synopsis(text: unknown): string | undefined {
  const raw = typeof text === 'string' ? text : typeof (text as any)?.value === 'string' ? (text as any).value : '';
  // Open Library's often end with a source line or links after a rule ("----------"): only the text before.
  const s = raw.split(/\r?\n\s*-{3,}/)[0].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  if (!s) return undefined;
  if (s.length <= SYNOPSIS_MAX) return s;
  const cut = s.slice(0, SYNOPSIS_MAX);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > SYNOPSIS_MAX / 2 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

/** Titles compared without case, accents or punctuation. */
export const norm = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Of several matches, the one to take: the only one, or one far better known than the next (10 times the votes or
 * editions), so a famous title isn't held up by an obscure one of the same name. Otherwise none: it's ambiguous.
 */
export function pick<T>(matches: T[], weight: (m: T) => number): T | null {
  if (matches.length === 1) return matches[0];
  const sorted = [...matches].sort((a, b) => weight(b) - weight(a));
  return weight(sorted[0]) >= 10 * Math.max(1, weight(sorted[1])) ? sorted[0] : null;
}

export async function getJson(http: Http, url: string, headers: Record<string, string> = {}, body?: string): Promise<any> {
  const r = await http(url, {
    ...(body !== undefined ? { method: 'POST', body } : {}),
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
}

export async function getText(http: Http, url: string): Promise<string> {
  const r = await http(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok || !r.text) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.text();
}

/**
 * A book on Google Books, which lists editions: those with the note's title, grouped by their first author (a work).
 * One work, or one with far more editions than the next, is taken; its year is its earliest edition's (the first
 * publication Google knows of), and the rest comes from one of its editions: in the vault's language when there is
 * one, with a cover and a description when there is one.
 */
export async function lookUpGoogleBook(q: MediaQuery, language: Language, http: Http): Promise<Lookup> {
  const terms = [`intitle:"${q.title.replace(/"/g, ' ')}"`, ...(q.creator ? [`inauthor:"${q.creator.replace(/"/g, ' ')}"`] : [])];
  const params = new URLSearchParams({ q: terms.join(' '), maxResults: '40', printType: 'books' });
  const data = await getJson(http, `https://www.googleapis.com/books/v1/volumes?${params}`);
  const editions = (data.items ?? []).map((i: any) => i.volumeInfo ?? {}).filter((v: any) =>
    v.title && v.authors?.length && [v.title, v.subtitle ? `${v.title} ${v.subtitle}` : ''].some((x: string) => x && norm(x) === norm(q.title)));
  const yearOf = (v: any) => String(v.publishedDate ?? '').match(/^\d{4}/)?.[0] ?? '';
  const works = new Map<string, any[]>();
  for (const v of editions) {
    const author = norm(v.authors[0]);
    if (q.creator && !author.includes(norm(q.creator)) && !norm(q.creator).includes(author)) continue;
    works.set(author, [...(works.get(author) ?? []), v]);
  }
  const first = (eds: any[]) => eds.map(yearOf).filter(Boolean).sort()[0] ?? '';
  let found = [...works.values()];
  if (q.year) found = found.filter((eds) => first(eds) === q.year);
  if (!found.length) return { none: true };
  const work = pick(found, (eds) => eds.length);
  if (!work) return { ambiguous: true };
  const lang = language === 'pt' ? 'pt' : 'en';
  const score = (v: any) => (v.language === lang ? 4 : 0) + (v.imageLinks?.thumbnail ? 2 : 0) + (v.description ? 1 : 0);
  const v = [...work].sort((a, b) => score(b) - score(a))[0];
  const cover = typeof v.imageLinks?.thumbnail === 'string' ? v.imageLinks.thumbnail.replace(/^http:/, 'https:').replace(/&edge=curl/, '') : '';
  const link = typeof v.canonicalVolumeLink === 'string' ? v.canonicalVolumeLink : typeof v.infoLink === 'string' ? v.infoLink : '';
  return {
    found: {
      cover: cover.startsWith('https://') ? cover : undefined,
      creator: v.authors.slice(0, 2).join(', '),
      year: first(work) || undefined,
      pages: v.pageCount ? String(v.pageCount) : undefined,
      synopsis: synopsis(v.description),
      link: link.replace(/^http:/, 'https:') || undefined,
    },
  };
}

/**
 * A book: on Open Library, or on Google Books when Open Library finds none or can't be reached (some networks block
 * it). When Open Library finds it without a synopsis or a cover (many of its works have no description), Google Books
 * fills those (only those) if it finds the same book. Still without a synopsis, Wikipedia's summary of the book's
 * article (wikipediaBook). Fails only when neither Open Library nor Google Books can be reached.
 */
export async function lookUpBookAnywhere(q: MediaQuery, language: Language, http: Http): Promise<Lookup> {
  const r = await lookUpBookSites(q, language, http);
  if (!('found' in r) || r.found.synopsis) return r;
  const about = await wikipediaBook(q.title, r.found.creator ?? q.creator, language, http).catch(() => undefined);
  return about ? { found: { ...r.found, synopsis: about } } : r;
}

/** The words that say a Wikipedia article is about a book, in its short description. */
const BOOK_WORDS = /\b(book|novel|novella|memoir|essay|essays|poetry|poems|collection|non-?fiction|livro|romance|novela|ensaio|poesia|poemas|contos|crónicas|memórias)\b/i;

/**
 * A book's summary on Wikipedia (the vault's language first, then English). Its search, for the title and the author's
 * surname, gives the candidates; an article is taken when its name starts with the title ("The Long Road: New
 * Paths" for The Long Road) and it's about that book: its short description or its summary names the author, or,
 * with no author known, its short description says it's a book. Undefined when none is.
 */
export async function wikipediaBook(title: string, creator: string | undefined, language: Language, http: Http): Promise<string | undefined> {
  const surname = norm((creator ?? '').split(',')[0].trim().split(/\s+/).at(-1) ?? '');
  const want = norm(title);
  for (const lang of language === 'pt' ? ['pt', 'en'] : ['en']) {
    const params = new URLSearchParams({ action: 'query', list: 'search', srsearch: `"${title.replace(/"/g, ' ')}" ${surname}`.trim(), srlimit: '5', srprop: '', format: 'json' });
    const found = await getJson(http, `https://${lang}.wikipedia.org/w/api.php?${params}`).catch(() => null);
    const pages: string[] = (found?.query?.search ?? []).map((x: any) => String(x.title ?? '')).filter((t: string) => norm(t).startsWith(want));
    for (const page of pages.slice(0, 3)) {
      const s = await getJson(http, `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(page.replace(/ /g, '_'))}`).catch(() => null);
      if (!s || s.type !== 'standard' || typeof s.extract !== 'string') continue;
      const about = `${s.description ?? ''} ${s.extract}`;
      const isIt = surname.length > 2 ? norm(about).includes(surname) : BOOK_WORDS.test(String(s.description ?? ''));
      if (isIt) return synopsis(s.extract);
    }
  }
  return undefined;
}

/** What a tabletop game's name can have after it, on Wikipedia or in a note's name, and that isn't its name. */
const RPG_ENDING = /\s*(?:\((?:[^()]*\b(?:role-?playing|rpg|ttrpg|game|jogo)\b[^()]*)\)|[:,–-]?\s*(?:the\s+)?(?:tabletop\s+)?(?:role-?\s?playing game|rpg|ttrpg))\s*$/i;
const rpgName = (s: string) => norm(s.replace(RPG_ENDING, ''));

/**
 * A tabletop roleplaying game's cover, from its article on the English Wikipedia (no key): one with exactly its name,
 * that says it's a role-playing game. A cover is kept there apart from the free images, so a picture of anything else,
 * such as its author's, isn't taken for one.
 */
export async function lookUpTtrpg(title: string, http: Http): Promise<Lookup> {
  const name = title.replace(RPG_ENDING, '').trim() || title;
  const ask = async (q: Record<string, string>): Promise<any[]> => {
    const params = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: '500', pilicense: 'any', ...q });
    return (await getJson(http, `https://en.wikipedia.org/w/api.php?${params}`))?.query?.pages ?? [];
  };
  const isIt = (p: any) => rpgName(String(p.title ?? '')) === norm(name) && /\b(role-?\s?playing|rpg)\b/i.test(String(p.description ?? '')) && !/\bvideo\b/i.test(p.description);
  const plain = name.replace(/\|/g, ' ');
  let found = (await ask({ titles: [plain, `${plain} (role-playing game)`, `${plain} (tabletop role-playing game)`, `${plain} RPG`].join('|') })).filter(isIt);
  if (!found.length) found = (await ask({ generator: 'search', gsrsearch: `"${plain.replace(/"/g, ' ')}" tabletop role-playing game`, gsrlimit: '6' })).filter(isIt);
  if (!found.length) return { none: true };
  const cover = found.map((p) => String(p.thumbnail?.source ?? '').replace(/\?.*$/, '')).find((u) => /^https:\/\/[a-z]+\.wikimedia\.org\/wikipedia\/en\//.test(u));
  return cover ? { found: { cover } } : { none: true };
}

/** A book on Open Library or Google Books (lookUpBookAnywhere, before Wikipedia). */
async function lookUpBookSites(q: MediaQuery, language: Language, http: Http): Promise<Lookup> {
  let open: Lookup | null = null;
  try {
    open = await lookUpBook(q, http, language);
  } catch {
    // Google Books next.
  }
  if (open && 'found' in open && (!open.found.synopsis || !open.found.cover)) {
    const f = open.found;
    const google = await lookUpGoogleBook({ ...q, creator: q.creator || f.creator?.split(',')[0] }, language, http).catch(() => null);
    if (google && 'found' in google) {
      return { found: { ...f, synopsis: f.synopsis ?? google.found.synopsis, cover: f.cover ?? google.found.cover } };
    }
    return open;
  }
  if (open && !('none' in open)) return open;
  try {
    const google = await lookUpGoogleBook(q, language, http);
    return 'none' in google && open ? open : google;
  } catch (e) {
    if (open) return open;
    throw e;
  }
}

/** An author's name as it is compared: the old spellings of a surname are the same (Queiroz, Queirós). */
const authorWords = (name: string) => norm(name).replace(/z\b/g, 's').split(' ').filter(Boolean);
/** Whether two names are one author's: all the words of the shorter are in the other ("Eça de Queirós", "José Maria de Eça de Queirós"). */
export function sameAuthor(a: string, b: string): boolean {
  const [few, many] = [authorWords(a), authorWords(b)].sort((x, y) => x.length - y.length);
  return few.length > 0 && few.every((w) => many.includes(w));
}

const called = (x: any, q: MediaQuery) => norm(x?.title ?? '') === norm(q.title);
/** The edition with the note's title: a translation's, when the entry has the original's. */
const editionIn = (d: any, q: MediaQuery) => (d.editions?.docs ?? []).find((e: any) => called(e, q));
const authorsOf = (d: any): string[] => (d.author_name ?? []).filter((n: string) => !/^\[.*\]$/.test(n));

/** The entries of the one book these say it is, the one with the most editions first. */
function bookIn(entries: any[], q: MediaQuery): any[] | { none: true } | { ambiguous: true } {
  const count = (d: any): number => d.edition_count ?? 0;
  const unique = [...new Map(entries.map((d) => [d.key ?? JSON.stringify(d), d])).values()];
  let docs = unique.filter((d) => called(d, q) || editionIn(d, q)).filter((d) => !q.creator || !authorsOf(d).length || authorsOf(d).some((n) => sameAuthor(n, q.creator!)));
  // Entries that don't say who wrote it only count when there are no others.
  if (docs.some((d) => authorsOf(d).length)) docs = docs.filter((d) => authorsOf(d).length);
  const books: any[][] = [];
  for (const d of docs.sort((a, b) => count(b) - count(a))) {
    const same = books.find(([lead]) => authorsOf(lead).length && authorsOf(d).some((n) => sameAuthor(n, authorsOf(lead)[0])));
    if (same) same.push(d);
    else books.push([d]);
  }
  const found = q.year ? books.filter((b) => b.some((d) => String(d.first_publish_year) === q.year)) : books;
  if (!found.length) return { none: true };
  return pick(found, (b) => b.reduce((n, d) => n + count(d), 0)) ?? { ambiguous: true };
}

/** The cover with the note's title on it, or else any of the book's. */
const coverIn = (book: any[], q: MediaQuery): number | undefined =>
  book.map((d) => editionIn(d, q)?.cover_i).find(Boolean) ?? (book.find((d) => called(d, q) && d.cover_i) ?? book.find((d) => d.cover_i))?.cover_i;

/**
 * A book on Open Library: cover, author, first year, pages, and its page. It keeps some books in several entries, more so
 * the ones in Portuguese, and a translation often only as an edition of the original: the entries by one author are one
 * book, and an entry is also known by the title of its edition. What is told comes from the entry with the most
 * editions, and the cover from the edition with the note's title when it has one.
 */
export async function lookUpBook(q: MediaQuery, http: Http, language: Language = 'en'): Promise<Lookup> {
  const search = async (by: Record<string, string>): Promise<any[]> => {
    const params = new URLSearchParams({
      ...by, lang: language, limit: '20',
      fields: 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,edition_count,editions,editions.title,editions.cover_i',
    });
    return (await getJson(http, `https://openlibrary.org/search.json?${params}`)).docs ?? [];
  };
  const words = [q.title, q.creator ?? ''].join(' ').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  const byTitle = await search({ title: q.title, ...(q.creator ? { author: q.creator } : {}) });
  let book = bookIn(byTitle, q);
  // By title it only looks at the entries' own titles; the search of everything also looks at their editions'.
  if (!Array.isArray(book) || !coverIn(book, q)) {
    const all = await search({ q: words }).catch((e) => {
      if (Array.isArray(book)) return [];
      throw e;
    });
    book = bookIn([...byTitle, ...all], q);
  }
  if (!Array.isArray(book)) return book;
  const its: any[] = book;
  const first = (key: string) => its.map((d) => d[key]).find(Boolean);
  const [d] = its;
  const cover = coverIn(its, q);
  const year = first('first_publish_year');
  const pages = first('number_of_pages_median');
  // The description is the work's, one more request; without it, the rest is still found.
  const work = d.key ? await getJson(http, `https://openlibrary.org${d.key}.json`).catch(() => null) : null;
  return {
    found: {
      synopsis: synopsis(work?.description),
      cover: cover ? `https://covers.openlibrary.org/b/id/${cover}-M.jpg` : undefined,
      creator: authorsOf(d).slice(0, 2).join(', ') || undefined,
      year: year ? String(year) : undefined,
      pages: pages ? String(pages) : undefined,
      link: d.key ? `https://openlibrary.org${d.key}` : undefined,
    },
  };
}

/** A film or series on TMDB: poster, director or creators, year, runtime or seasons, genres, and its page. */
export async function lookUpScreen(q: MediaQuery, key: string, language: Language, http: Http): Promise<Lookup> {
  // A v4 read access token (long, a JWT) goes in a header; a v3 API key in the address.
  const bearer = key.length > 60;
  const auth = (p: URLSearchParams) => (bearer ? p : (p.set('api_key', key), p));
  const headers: Record<string, string> = bearer ? { Authorization: `Bearer ${key}` } : {};
  const lang = language === 'pt' ? 'pt-PT' : 'en-US';
  const tv = q.kind === 'series';
  const params = auth(new URLSearchParams({ query: q.title, language: lang, include_adult: 'false' }));
  const data = await getJson(http, `https://api.themoviedb.org/3/search/${tv ? 'tv' : 'movie'}?${params}`, headers);
  const date = (r: any) => String((tv ? r.first_air_date : r.release_date) ?? '').slice(0, 4);
  let results: any[] = (data.results ?? []).filter((r: any) =>
    [r.title, r.original_title, r.name, r.original_name].some((t) => t && norm(t) === norm(q.title)));
  if (q.year) results = results.filter((r) => date(r) === q.year);
  if (!results.length) return { none: true };
  const r = pick(results, (x) => x.vote_count ?? 0);
  if (!r) return { ambiguous: true };
  const detail = await getJson(http, `https://api.themoviedb.org/3/${tv ? 'tv' : 'movie'}/${r.id}?${auth(new URLSearchParams({ language: lang, ...(tv ? {} : { append_to_response: 'credits' }) }))}`, headers);
  let overview = detail.overview;
  if (!overview && lang !== 'en-US') {
    overview = (await getJson(http, `https://api.themoviedb.org/3/${tv ? 'tv' : 'movie'}/${r.id}?${auth(new URLSearchParams({ language: 'en-US' }))}`, headers).catch(() => null))?.overview;
  }
  const creators: string[] = tv
    ? (detail.created_by ?? []).map((c: any) => c.name)
    : (detail.credits?.crew ?? []).filter((c: any) => c.job === 'Director').map((c: any) => c.name);
  return {
    found: {
      cover: detail.poster_path ? `https://image.tmdb.org/t/p/w342${detail.poster_path}` : undefined,
      creator: creators.slice(0, 2).join(', ') || undefined,
      year: date(detail) || undefined,
      runtime: !tv && detail.runtime ? String(detail.runtime) : undefined,
      seasons: tv && detail.number_of_seasons ? String(detail.number_of_seasons) : undefined,
      genre: (detail.genres ?? []).slice(0, 2).map((g: any) => String(g.name).toLowerCase()).join(', ') || undefined,
      synopsis: synopsis(overview),
      link: `https://www.themoviedb.org/${tv ? 'tv' : 'movie'}/${r.id}`,
    },
  };
}

/**
 * Whether a title is a film or a series on TMDB: the one it's found in by its exact name. Null when it's found in both
 * or neither, or with no key (the caller decides).
 */
export async function screenKind(title: string, key: string, http: Http): Promise<'film' | 'series' | null> {
  if (!key) return null;
  const bearer = key.length > 60;
  const headers: Record<string, string> = bearer ? { Authorization: `Bearer ${key}` } : {};
  const foundIn = async (tv: boolean) => {
    const params = new URLSearchParams({ query: title, include_adult: 'false' });
    if (!bearer) params.set('api_key', key);
    const data = await getJson(http, `https://api.themoviedb.org/3/search/${tv ? 'tv' : 'movie'}?${params}`, headers);
    return (data.results ?? []).some((r: any) => [r.title, r.original_title, r.name, r.original_name].some((n) => n && norm(n) === norm(title)));
  };
  const [film, series] = await Promise.all([foundIn(false), foundIn(true)]);
  return film === series ? null : film ? 'film' : 'series';
}

/** Where IGDB's access token is kept between refreshes: the refresh's state. */export interface TokenStore {
  igdbToken?: { client: string; token: string; expires: string };
}

/** IGDB's access token: the one kept, while it has more than a day left, or a new one from Twitch. */
async function igdbToken(key: string, store: TokenStore, http: Http, now: Date): Promise<string> {
  const [client, secret] = key.split(':');
  const kept = store.igdbToken;
  if (kept && kept.client === client && Date.parse(kept.expires) - now.getTime() > 86_400_000) return kept.token;
  const params = new URLSearchParams({ client_id: client, client_secret: secret, grant_type: 'client_credentials' });
  const r = await getJson(http, `https://id.twitch.tv/oauth2/token?${params}`, {}, '');
  if (typeof r.access_token !== 'string') throw new Error('id.twitch.tv gave no token');
  store.igdbToken = { client, token: r.access_token, expires: new Date(now.getTime() + Number(r.expires_in ?? 0) * 1000).toISOString() };
  return r.access_token;
}

/** A game on IGDB: cover, developer, first release year, platforms, genres, and its page. Editions and DLC left out. */
export async function lookUpGame(q: MediaQuery, key: string, store: TokenStore, http: Http, now: Date): Promise<Lookup> {
  const token = await igdbToken(key, store, http, now);
  const fields = 'name,summary,alternative_names.name,first_release_date,cover.image_id,involved_companies.company.name,involved_companies.developer,platforms.abbreviation,platforms.name,genres.name,url,total_rating_count,rating_count';
  const body = `search "${q.title.replace(/["\\]/g, ' ')}"; fields ${fields}; where version_parent = null; limit 50;`;
  const data = await getJson(http, 'https://api.igdb.com/v4/games', { 'Client-ID': key.split(':')[0], Authorization: `Bearer ${token}` }, body);
  const year = (g: any) => (g.first_release_date ? String(new Date(g.first_release_date * 1000).getUTCFullYear()) : '');
  let games: any[] = (Array.isArray(data) ? data : []).filter((g: any) =>
    [g.name, ...(g.alternative_names ?? []).map((a: any) => a.name)].some((n) => n && norm(n) === norm(q.title)));
  if (q.year) games = games.filter((g) => year(g) === q.year);
  if (q.creator) {
    const c = norm(q.creator);
    games = games.filter((g) => (g.involved_companies ?? []).some((i: any) => norm(i.company?.name ?? '').includes(c)));
  }
  if (!games.length) return { none: true };
  const g = pick(games, (x) => x.total_rating_count ?? x.rating_count ?? 0);
  if (!g) return { ambiguous: true };
  const developers: string[] = (g.involved_companies ?? []).filter((i: any) => i.developer && i.company?.name).map((i: any) => i.company.name);
  const platforms: string[] = (g.platforms ?? []).map((p: any) => p.abbreviation || p.name).filter(Boolean);
  return {
    found: {
      cover: g.cover?.image_id ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${g.cover.image_id}.jpg` : undefined,
      creator: developers.slice(0, 2).join(', ') || undefined,
      year: year(g) || undefined,
      platforms: platforms.slice(0, 5).join(', ') || undefined,
      genre: (g.genres ?? []).slice(0, 2).map((x: any) => String(x.name).toLowerCase()).join(', ') || undefined,
      synopsis: synopsis(g.summary),
      link: typeof g.url === 'string' && g.url.startsWith('https://') ? g.url : undefined,
    },
  };
}

/** The sites whose links a lookup writes: it has already read what they have. */
const LOOKED_UP = /^https:\/\/(?:[^/]+\.)?(?:openlibrary\.org|books\.google\.[a-z.]+|themoviedb\.org|igdb\.com|musicbrainz\.org|deezer\.com)\//i;

const unescapeHtml = (s: string) => s
  .replace(/&#(x[0-9a-f]+|\d+);/gi, (all, n: string) => {
    const code = Number(/^x/i.test(n) ? `0${n}` : n);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  })
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/**
 * The cover and the synopsis in the page of a note's link (a book's page on StoryGraph, a small publisher's…), as the
 * page gives them for a link shared elsewhere. Only when the page's title starts with the note's: a site's front page,
 * or another title's, has nothing to say of this one.
 */
export async function pageDetails(link: string, title: string, http: Http): Promise<MediaDetails> {
  const html = await getText(http, link);
  const said = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const value = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(1).find((x) => x !== undefined);
    const name = (value('property') ?? value('name') ?? '').toLowerCase();
    const content = value('content');
    if (name.startsWith('og:') && content && !said.has(name)) said.set(name, unescapeHtml(content).trim());
  }
  const wanted = norm(title);
  if (!wanted || !`${norm(said.get('og:title') ?? '')} `.startsWith(`${wanted} `)) return {};
  const image = said.get('og:image') ?? '';
  const about = said.get('og:description') ?? '';
  return {
    cover: /^https:\/\/[^\s"<>]+$/.test(image) ? image : undefined,
    // Many pages give only its first words.
    synopsis: /(?:\.\.\.|…)$/.test(about) ? undefined : synopsis(about),
  };
}

/** Whether a cover's address says there's nothing there any more; null when its site didn't answer. */
async function coverGone(url: string, http: Http): Promise<boolean | null> {
  // Some sites say "not found" to HEAD alone: asked in full before it's believed.
  for (const method of ['HEAD', 'GET']) {
    const r = await http(url, { method, headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!r) return null;
    if (r.status !== 404 && r.status !== 410) return false;
  }
  return true;
}

/** The note's property names for each detail, in the vault's language. */
export function detailKeys(t: Texts): Record<keyof MediaDetails, string> {
  const k = mediaKeys(t);
  return { ...t.mediaDetailKeys, genre: k.genre, link: k.link };
}

/** A value as YAML can hold it: quoted when it has a colon, a # or quotes, or starts with a sign YAML reads. */
export const yaml = (v: string) => (/^[^\s\-?:,[\]{}#&*!|>'"%@`][^:#"]*$/.test(v) && !/\s$/.test(v) ? v : JSON.stringify(v));

/** The note with what was found in its empty properties (missing ones added); null when nothing changes. */
export function fillDetails(text: string, found: MediaDetails, t: Texts): string | null {
  const keys = detailKeys(t);
  const values: Record<string, string> = {};
  for (const [d, v] of Object.entries(found) as [keyof MediaDetails, string | undefined][]) {
    if (!v) continue;
    if ((readProperty(text, keys[d]) ?? '') !== '') continue;
    values[keys[d]] = yaml(v);
  }
  return Object.keys(values).length ? setOrAddProperties(text, values) : null;
}

/** The note's kind (book, film, music…) by its type property, or null for any other type. */
export function mediaKind(text: string, t: Texts): MediaKind | null {
  const type = mediaType(readProperty(text, mediaKeys(t).type) ?? '', t);
  return type === null ? null : KIND_OF_TYPE[t.mediaTypes.indexOf(type)] ?? null;
}

/** Text with its links as their names, and a list of one as its item. */
const plain = (v: string | undefined) => v?.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/^\[|\]$/g, '').trim() || undefined;

/**
 * What a title is called where it's shown: its note's name, but for an album whose note says the artist too
 * ("Album - Artist", or "Artist - Album"), which is called by the album's. `by`: that artist, to be shown beside it.
 */
export function shownTitle(notePath: string, text: string, t: Texts): { name: string; by?: string } {
  const name = notePath.split(/[\\/]/).at(-1)!.replace(/\.md$/i, '');
  const by = mediaKind(text, t) === 'music' ? plain(readProperty(text, detailKeys(t).creator)) : undefined;
  if (!by) return { name };
  return { name: albumBy(name, by) ?? albumBy(name, by.split(',')[0].trim()) ?? name, by };
}

/**
 * What a note asks to look up: its name (without a year in brackets, which is taken as the year), year and author. An
 * album's note named "Artist - Album" or "Album - Artist", with that artist, is looked up as the album.
 */
export function mediaQuery(notePath: string, text: string, kind: MediaKind, t: Texts): MediaQuery {
  const keys = detailKeys(t);
  const name = path.basename(notePath, '.md').normalize('NFC');
  const m = /^(.*?)\s*\((\d{4})\)\s*$/.exec(name);
  const creator = plain(readProperty(text, keys.creator));
  const title = m ? m[1] : name;
  return {
    kind,
    title: (kind === 'music' && creator && albumBy(title, creator)) || title,
    year: plain(readProperty(text, keys.year))?.match(/^\d{4}/)?.[0] ?? m?.[2],
    creator: creator?.split(',')[0].trim(),
  };
}

/** What was asked, as it's remembered; with the note's link when it's a page to read, so that one added later is read. */
const queryKey = (q: MediaQuery, link = '') => [`v${LOOKUP_VERSION}`, q.kind, q.title, q.year ?? '', q.creator ?? '', ...(link ? [link] : [])].join('|');

/** An album's tracks, as a callout inside its card, under the cover. */
export function trackLines(discs: Track[][], t: Texts): string[] {
  const all = discs.flat();
  if (!all.length) return [];
  const time = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  // The whole length only when every track's is known.
  const total = all.every((x) => x.seconds) ? ` · ${t.mediaCard.minutes(String(Math.round(all.reduce((n, x) => n + x.seconds!, 0) / 60)))}` : '';
  return [
    '>', '> <div style="clear: both"></div>', '>',
    `> > [!abstract]${all.length > TRACKS_OPEN ? '-' : '+'} ${t.tracks.title} · ${all.length}${total}`,
    ...discs.flatMap((d, i) => [
      ...(discs.length > 1 ? [...(i ? ['> >'] : []), `> > **${t.tracks.disc(i + 1)}**`, '> >'] : []),
      ...d.map((x, n) => `> > ${n + 1}. ${inlineText(x.title)}${x.seconds ? ` · ${time(x.seconds)}` : ''}`),
    ]),
  ];
}

/** The card's lines: the note's details as a callout, with a message (no match, no key…) when there is one. */
export function cardLines(text: string, kind: MediaKind, t: Texts, message?: string, discs: Track[][] = []): string[] {
  const c = t.mediaCard;
  const keys = detailKeys(t);
  // An inline list ("[a, b]") is shown as its items; anything else as written, links included (on one line).
  const get = (k: keyof MediaDetails) => {
    const v = readProperty(text, keys[k]) ?? '';
    return (/^\[[^[].*\]$/.test(v) ? v.slice(1, -1) : v).replace(/\s+/g, ' ').trim().replace(/%%+/g, '%');
  };
  const cover = readProperty(text, keys.cover) ?? '';
  // Floated left, with room beside and below it, so the facts and the synopsis read next to it.
  const img = /^https:\/\/[^\s"<>]+$/.test(cover) ? `<img src="${cover}" alt="" width="110" align="left" style="margin: 0.2em 1em 0.6em 0; border-radius: 6px">` : '';
  const facts = [
    get('creator') && `**${c.creator[KINDS.indexOf(kind)]}:** ${get('creator')}`,
    [get('year') && `**${c.year}:** ${get('year')}`, kind === 'book' && get('pages') && `**${c.pages}:** ${get('pages')}`,
      kind === 'film' && get('runtime') && `**${c.runtime}:** ${c.minutes(get('runtime'))}`,
      kind === 'series' && get('seasons') && `**${c.seasons}:** ${get('seasons')}`,
      kind === 'game' && get('platforms') && `**${c.platforms}:** ${get('platforms')}`].filter(Boolean).join(' · '),
    get('genre') && `**${c.genre}:** ${get('genre')}`,
  ].filter(Boolean) as string[];
  const link = readProperty(text, keys.link) ?? '';
  const site = /^https:\/\/openlibrary\.org\//.test(link) ? 'Open Library' : /^https:\/\/books\.google\.[a-z.]+\//.test(link) ? 'Google Books'
    : /^https:\/\/www\.themoviedb\.org\//.test(link) ? 'TMDB'
    : /^https:\/\/www\.igdb\.com\//.test(link) ? 'IGDB' : /^https:\/\/musicbrainz\.org\//.test(link) ? 'MusicBrainz'
    : /^https:\/\/www\.deezer\.com\//.test(link) ? 'Deezer'
    : kind === 'podcast' && /^https:\/\/[^\s()<>]+$/.test(link) ? c.website : '';
  if (site) facts.push(`[${site} ↗](${link})`);
  const about = get('synopsis');
  if (!img && !facts.length && !about && !message) return [];
  const body = facts.length ? facts : [''];
  body[0] = img + body[0];
  return [
    `> [!info]+ ${c.title[KINDS.indexOf(kind)]}`, ...body.map((l) => `> ${l}`),
    ...(about ? ['>', `> ${about}`] : []),
    ...(message ? [`> *${message}*`] : []),
    ...trackLines(discs, t),
  ];
}

/** The media folder's notes (paths in the vault, with "/"), but its hub and the template. */
export async function mediaNotes(config: RefreshContext['config']): Promise<string[]> {
  const folder = config.vault.mediaFolder.replace(/\\/g, '/').replace(/\/$/, '');
  const skip = new Set([config.vault.mediaHub, config.vault.mediaTemplate, artistTemplatePath(config.vault)].map((p) => p.replace(/\\/g, '/').normalize('NFC').toLowerCase()));
  const entries = await fs.readdir(path.join(config.vaultPath, ...folder.split('/')), { recursive: true, withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const e of entries) {
    if (!e.isFile() || !e.name.toLowerCase().endsWith('.md')) continue;
    const rel = path.relative(config.vaultPath, path.join(e.parentPath, e.name)).replace(/\\/g, '/');
    if (rel.split('/').some((p) => p.startsWith('.')) || skip.has(rel.normalize('NFC').toLowerCase())) continue;
    out.push(rel);
  }
  return out.sort();
}

/**
 * Each media note with a card: looks it up when it hasn't been (or its name, year or author changed since), fills its
 * empty properties, and redraws its card from them.
 */
export async function updateMediaNotes(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'now' | 'state'>, http: Http = fetch as unknown as Http): Promise<void> {
  const { config, io, log, state, now } = ctx;
  if (!config.vault.mediaFolder) return;
  const t = texts(config.language);
  const lookups = (state.mediaLookups ??= {});
  const tracklists = (state.tracklists ??= {});
  const checks = (state.coverChecks ??= {});
  let budget = LOOKUPS_PER_REFRESH;
  let checksLeft = CHECKS_PER_REFRESH;
  // The sites that couldn't be reached in this refresh: their notes wait for the next one, the others go on.
  const offline = new Set<string>();
  const siteOf = (kind: MediaKind) => (kind === 'book' ? 'books' : kind === 'game' ? 'igdb' : kind === 'music' ? 'musicbrainz' : kind === 'podcast' ? 'podcasts' : kind === 'artist' ? 'deezer' : 'tmdb');
  for (const rel of await mediaNotes(config)) {
    const file = vaultFile(config.vaultPath, rel);
    const read = await io.read(file);
    if (read === null || !findSection(read, CARD)) continue;
    let text: string = read;
    const kind = mediaKind(text, t);
    // A tabletop game's card is its sessions (ttrpg.ts): only its cover is looked up.
    if (!kind && mediaType(readProperty(text, mediaKeys(t).type) ?? '', t) === t.mediaTypes[TTRPG] && !(readProperty(text, detailKeys(t).cover) ?? '').trim()) {
      const title = path.basename(rel, '.md').normalize('NFC');
      const query = `v1|ttrpg|${title}`;
      const seen = lookups[rel];
      if (budget <= 0 || offline.has('wikipedia') || (seen?.query === query && !(seen.result === 'error' && now.getTime() - Date.parse(seen.at) > RETRY_AFTER_MS))) continue;
      budget--;
      try {
        const r = await lookUpTtrpg(title, http);
        lookups[rel] = { query, result: 'found' in r ? 'found' : 'none', at: now.toISOString() };
        log.info(`Looked up ${rel}: ${lookups[rel].result}`);
        const next = 'found' in r ? fillDetails(text, r.found, t) : null;
        if (next) await io.update(file, text, next, 'cover');
      } catch (e) {
        offline.add('wikipedia');
        lookups[rel] = { query, result: 'error', at: now.toISOString() };
        log.warn(`Cover not looked up (${rel}): ${(e as Error).message}`);
      }
      continue;
    }
    if (!kind) continue;
    const before = text;
    let filled = false;
    const q = mediaQuery(rel, text, kind, t);
    const pageOf = (note: string) => {
      const link = (readProperty(note, detailKeys(t).link) ?? '').trim();
      return kind !== 'artist' && /^https:\/\/[^\s"<>]+$/i.test(link) && URL.canParse(link) && !LOOKED_UP.test(link) ? link : '';
    };
    const link = pageOf(text);
    const key = queryKey(q, link);
    const seen = lookups[rel];
    const needsKey = kind === 'game' ? !config.igdbKey : (kind === 'film' || kind === 'series') && !config.tmdbKey;
    const failedLately = seen?.result === 'error' && now.getTime() - Date.parse(seen.at) <= RETRY_AFTER_MS;
    const cover = readProperty(text, detailKeys(t).cover) ?? '';
    const checked = checks[rel]?.url === cover ? checks[rel] : undefined;
    let gone = false;
    if (/^https:\/\/[^\s"<>]+$/.test(cover) && checksLeft > 0 && budget > 0 && !needsKey && !failedLately && !offline.has(siteOf(kind))
      && (!checked || now.getTime() - Date.parse(checked.at) > (checked.answered ? CHECK_AGAIN_MS : NO_ANSWER_AGAIN_MS))) {
      checksLeft--;
      const answer = await coverGone(cover, http);
      gone = answer === true;
      checks[rel] = { url: cover, at: now.toISOString(), answered: answer !== null };
      if (gone) {
        log.info(`${rel}: its cover is no longer at its address, looking for another`);
        text = setOrAddProperties(text, { [detailKeys(t).cover]: '' }) ?? text;
      }
    }
    const cleared = text;
    const hasCover = cover !== '' && !gone;
    const hasSynopsis = (readProperty(text, detailKeys(t).synopsis) ?? '') !== '';
    const due = !(hasCover && hasSynopsis) && !needsKey && (gone || !seen || seen.query !== key || (seen.result === 'error' && !failedLately));
    if (due && budget > 0 && !offline.has(siteOf(kind))) {
      budget--;
      let page: MediaDetails | null = null;
      const readPage = async () => (page ??= await pageDetails(link, q.title, http).catch((e) => {
        log.info(`${rel}: the page in its link could not be read (${(e as Error).message})`);
        return {} as MediaDetails;
      }));
      // The link is the very edition the person has: its cover comes before a catalogue's, which may be another's.
      if (kind === 'book' && link && !hasCover) {
        const its = (await readPage()).cover;
        if (its && !(gone && its === cover)) text = fillDetails(text, { cover: its }, t) ?? text;
      }
      try {
        let r: Lookup = kind === 'book' ? await lookUpBookAnywhere(q, config.language, http)
          : kind === 'game' ? await lookUpGame(q, config.igdbKey, state, http, now)
          : kind === 'music' ? await lookUpAlbum(q, http)
          : kind === 'podcast' ? await lookUpPodcast(q, http, config.language)
          : kind === 'artist' ? await lookUpArtist(q, config.language, http)
          : await lookUpScreen(q, config.tmdbKey, config.language, http);
        const had = 'found' in r ? r.found : {};
        // The address with nothing there may be what the site still gives.
        if (gone && had.cover === cover) had.cover = undefined;
        if (link && ((!hasCover && !had.cover) || (!hasSynopsis && !had.synopsis))) {
          const more = { ...(await readPage()) };
          if (gone && more.cover === cover) more.cover = undefined;
          if (more.cover || more.synopsis) r = { found: { ...had, cover: had.cover ?? more.cover, synopsis: had.synopsis ?? more.synopsis } };
        }
        if ('found' in r) text = fillDetails(text, r.found, t) ?? text;
        filled = text !== cleared;
        // Remembered as the note asks now: a year or an author just filled in isn't a new name to look up again.
        lookups[rel] = { query: queryKey(mediaQuery(rel, text, kind, t), pageOf(text)), result: 'found' in r ? 'found' : 'ambiguous' in r ? 'ambiguous' : 'none', at: now.toISOString() };
        log.info(`Looked up ${rel}: ${lookups[rel].result}`);
      } catch (e) {
        offline.add(siteOf(kind));
        // Checked again when the lookup is tried again.
        if (gone) delete checks[rel];
        // MusicBrainz is often busy for a moment: not remembered, so the next refresh asks again.
        if (kind === 'music' && / answered (429|503)$/.test((e as Error).message)) {
          log.info(`${rel}: MusicBrainz is busy, looked up at the next refresh`);
          continue;
        }
        lookups[rel] = { query: key, result: 'error', at: now.toISOString() };
        log.warn(`Media details not looked up (${rel}): ${(e as Error).message}`);
      }
    }
    // Just found: not checked for a while.
    const got = readProperty(text, detailKeys(t).cover) ?? '';
    if (got && got !== cover) checks[rel] = { url: got, at: now.toISOString(), answered: true };
    // No other was found: what the note says stays.
    if (gone && !got) text = text === cleared ? before : setOrAddProperties(text, { [detailKeys(t).cover]: yaml(cover) }) ?? text;
    // An album's tracks, by the page it has on MusicBrainz (looked up, or put in `link` by hand).
    const id = kind === 'music' ? /^https:\/\/musicbrainz\.org\/release-group\/([0-9a-f-]{36})/.exec(readProperty(text, detailKeys(t).link) ?? '')?.[1] : undefined;
    let list = id && tracklists[rel]?.id === id ? tracklists[rel] : undefined;
    const age = list ? now.getTime() - Date.parse(list.at) : Infinity;
    if (id && budget > 0 && !offline.has('musicbrainz') && list?.result !== 'found' && age > (list?.result === 'error' ? RETRY_AFTER_MS : NO_TRACKS_AGAIN_MS)) {
      budget--;
      try {
        const discs = await lookUpTracks(id, http);
        list = tracklists[rel] = { id, at: now.toISOString(), result: discs.length ? 'found' : 'none', discs };
        log.info(`Looked up the tracks of ${rel}: ${list.result}`);
      } catch (e) {
        offline.add('musicbrainz');
        if (/ answered (429|503)$/.test((e as Error).message)) log.info(`${rel}: MusicBrainz is busy, its tracks are looked up at the next refresh`);
        else {
          tracklists[rel] = { id, at: now.toISOString(), result: 'error', discs: [] };
          log.warn(`Tracks not looked up (${rel}): ${(e as Error).message}`);
        }
      }
    }
    const result = lookups[rel]?.query === queryKey(mediaQuery(rel, text, kind, t), pageOf(text)) ? lookups[rel].result : undefined;
    const who = t.mediaCard.who[KINDS.indexOf(kind)];
    const message = cover || filled ? undefined
      : needsKey ? (kind === 'game' ? t.mediaCard.needsIgdb : t.mediaCard.needsKey)
      : kind === 'artist' && result && result !== 'found' && result !== 'error' ? t.mediaCard.noArtist(q.title, result === 'ambiguous')
      : result === 'ambiguous' ? (kind === 'podcast' ? t.mediaCard.ambiguousPodcast : t.mediaCard.ambiguous)(q.title, who)
      : result === 'none' ? t.mediaCard.notFound(q.title, who)
      : undefined;
    // The message asks for the author or the year: the note gets the empty properties to write them in.
    if (kind !== 'artist' && (result === 'ambiguous' || result === 'none')) {
      const keys = detailKeys(t);
      text = setOrAddProperties(text, Object.fromEntries([keys.creator, ...(kind === 'podcast' ? [] : [keys.year])].filter((k) => readProperty(text, k) === undefined).map((k) => [k, '']))) ?? text;
    }
    const next = replaceSection(text, CARD, cardLines(text, kind, t, message, list?.discs)) ?? text;
    if (next !== before && (await io.update(file, before, next, 'card'))) log.info(`Updated ${rel}: its card`);
  }
}

/** Where the card goes in a note: right under its "# " title, or after its frontmatter when it has none. */
export const cardMarkers = [`%% vault-sync:start ${CARD} %%`, `%% vault-sync:end ${CARD} %%`];
