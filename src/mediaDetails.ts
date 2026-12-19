// SPDX-License-Identifier: GPL-3.0-or-later
// A media note's details and card. A book, film or series note with the card's markers (the Media template has them;
// the vault check's Fix adds them to older notes) is looked up once by its name: books on Open Library (no key), films
// and series on TMDB (with the key from the Apps screen). What's found fills the note's empty properties (cover,
// author, year, pages, runtime or seasons, genre, link), never one you wrote. The card, between the markers, shows the
// note's properties as they are, so a value you correct shows there at the next refresh. When the name matches more
// than one title, or none, nothing is guessed: the card says so, and a year or an author written in the note tries
// again.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Language } from './config.ts';
import { type Texts, texts } from './i18n.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';

export const CARD = 'card';
/** The most titles looked up in one refresh. */
const LOOKUPS_PER_REFRESH = 5;
/** After a lookup failed (no internet), when to try again. */
const RETRY_AFTER_MS = 6 * 3_600_000;
const USER_AGENT = 'NotesBook (https://github.com/pointspotdot/NotesBook)';

export type MediaKind = 'book' | 'film' | 'series';
const KINDS: MediaKind[] = ['book', 'film', 'series'];

/** What a lookup found, as the note's properties hold it. */
export interface MediaDetails {
  cover?: string;
  creator?: string;
  year?: string;
  pages?: string;
  runtime?: string;
  seasons?: string;
  genre?: string;
  link?: string;
}

export type Lookup = { found: MediaDetails } | { ambiguous: true } | { none: true };

export interface MediaQuery {
  kind: MediaKind;
  title: string;
  year?: string;
  creator?: string;
}

export type Http = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

/** Titles compared without case, accents or punctuation. */
const norm = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Of several matches, the one to take: the only one, or one far better known than the next (10 times the votes or
 * editions), so a famous title isn't held up by an obscure one of the same name. Otherwise none: it's ambiguous.
 */
function pick<T>(matches: T[], weight: (m: T) => number): T | null {
  if (matches.length === 1) return matches[0];
  const sorted = [...matches].sort((a, b) => weight(b) - weight(a));
  return weight(sorted[0]) >= 10 * Math.max(1, weight(sorted[1])) ? sorted[0] : null;
}

async function getJson(http: Http, url: string, headers: Record<string, string> = {}): Promise<any> {
  const r = await http(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
}

/** A book on Open Library: cover, author, first year, pages, and its page. */
export async function lookUpBook(q: MediaQuery, http: Http): Promise<Lookup> {
  const params = new URLSearchParams({ title: q.title, fields: 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,edition_count', limit: '20' });
  if (q.creator) params.set('author', q.creator);
  const data = await getJson(http, `https://openlibrary.org/search.json?${params}`);
  let docs: any[] = (data.docs ?? []).filter((d: any) => norm(d.title ?? '') === norm(q.title));
  if (q.year) docs = docs.filter((d) => String(d.first_publish_year) === q.year);
  if (!docs.length) return { none: true };
  const d = pick(docs, (x) => x.edition_count ?? 0);
  if (!d) return { ambiguous: true };
  return {
    found: {
      cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : undefined,
      creator: d.author_name?.slice(0, 2).join(', ') || undefined,
      year: d.first_publish_year ? String(d.first_publish_year) : undefined,
      pages: d.number_of_pages_median ? String(d.number_of_pages_median) : undefined,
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
      link: `https://www.themoviedb.org/${tv ? 'tv' : 'movie'}/${r.id}`,
    },
  };
}

/** The note's property names for each detail, in the vault's language. */
export function detailKeys(t: Texts): Record<keyof MediaDetails, string> {
  const k = mediaKeys(t);
  return { ...t.mediaDetailKeys, genre: k.genre, link: k.link };
}

/** A value as YAML can hold it: quoted when it has a colon, a # or quotes, or starts with a sign YAML reads. */
const yaml = (v: string) => (/^[^\s\-?:,[\]{}#&*!|>'"%@`][^:#"]*$/.test(v) && !/\s$/.test(v) ? v : JSON.stringify(v));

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

/** The note's kind (book, film, series) by its type property, or null for any other type. */
export function mediaKind(text: string, t: Texts): MediaKind | null {
  const type = mediaType(readProperty(text, mediaKeys(t).type) ?? '', t);
  const i = type === null ? -1 : t.mediaTypes.indexOf(type);
  return i >= 0 && i < 3 ? KINDS[i] : null;
}

/** What a note asks to look up: its name (without a year in brackets, which is taken as the year), year and author. */
export function mediaQuery(notePath: string, text: string, kind: MediaKind, t: Texts): MediaQuery {
  const keys = detailKeys(t);
  const name = path.basename(notePath, '.md').normalize('NFC');
  const m = /^(.*?)\s*\((\d{4})\)\s*$/.exec(name);
  const plain = (v: string | undefined) => v?.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/^\[|\]$/g, '').trim() || undefined;
  return {
    kind,
    title: m ? m[1] : name,
    year: plain(readProperty(text, keys.year))?.match(/^\d{4}/)?.[0] ?? m?.[2],
    creator: plain(readProperty(text, keys.creator))?.split(',')[0].trim(),
  };
}

const queryKey = (q: MediaQuery) => [q.kind, q.title, q.year ?? '', q.creator ?? ''].join('|');

/** The card's lines: the note's details as a callout, with a message (no match, no key…) when there is one. */
export function cardLines(text: string, kind: MediaKind, t: Texts, message?: string): string[] {
  const c = t.mediaCard;
  const keys = detailKeys(t);
  // An inline list ("[a, b]") is shown as its items; anything else as written, links included (on one line).
  const get = (k: keyof MediaDetails) => {
    const v = readProperty(text, keys[k]) ?? '';
    return (/^\[[^[].*\]$/.test(v) ? v.slice(1, -1) : v).replace(/\s+/g, ' ').trim().replace(/%%+/g, '%');
  };
  const cover = readProperty(text, keys.cover) ?? '';
  const img = /^https:\/\/[^\s"<>]+$/.test(cover) ? `<img src="${cover}" alt="" width="110" align="left">` : '';
  const facts = [
    get('creator') && `**${c.creator[KINDS.indexOf(kind)]}:** ${get('creator')}`,
    [get('year') && `**${c.year}:** ${get('year')}`, kind === 'book' && get('pages') && `**${c.pages}:** ${get('pages')}`,
      kind === 'film' && get('runtime') && `**${c.runtime}:** ${c.minutes(get('runtime'))}`,
      kind === 'series' && get('seasons') && `**${c.seasons}:** ${get('seasons')}`].filter(Boolean).join(' · '),
    get('genre') && `**${c.genre}:** ${get('genre')}`,
  ].filter(Boolean) as string[];
  const link = readProperty(text, keys.link) ?? '';
  const site = /^https:\/\/openlibrary\.org\//.test(link) ? 'Open Library' : /^https:\/\/www\.themoviedb\.org\//.test(link) ? 'TMDB' : '';
  if (site) facts.push(`[${site} ↗](${link})`);
  if (!img && !facts.length && !message) return [];
  const body = facts.length ? facts : [''];
  body[0] = img + body[0];
  return [`> [!info]+ ${c.title[KINDS.indexOf(kind)]}`, ...body.map((l) => `> ${l}`), ...(message ? [`> *${message}*`] : [])];
}

/** The media folder's notes (paths in the vault, with "/"), but its hub and the template. */
async function mediaNotes(config: RefreshContext['config']): Promise<string[]> {
  const folder = config.vault.mediaFolder.replace(/\\/g, '/').replace(/\/$/, '');
  const skip = new Set([config.vault.mediaHub, config.vault.mediaTemplate].map((p) => p.replace(/\\/g, '/').normalize('NFC').toLowerCase()));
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
  let budget = LOOKUPS_PER_REFRESH;
  let offline = false;
  for (const rel of await mediaNotes(config)) {
    const file = vaultFile(config.vaultPath, rel);
    let text = await io.read(file);
    if (text === null || !findSection(text, CARD)) continue;
    const kind = mediaKind(text, t);
    if (!kind) continue;
    const before = text;
    const q = mediaQuery(rel, text, kind, t);
    const key = queryKey(q);
    const seen = lookups[rel];
    const needsKey = kind !== 'book' && !config.tmdbKey;
    const hasCover = (readProperty(text, detailKeys(t).cover) ?? '') !== '';
    const due = !hasCover && !needsKey && (!seen || seen.query !== key || (seen.result === 'error' && now.getTime() - Date.parse(seen.at) > RETRY_AFTER_MS));
    if (due && budget > 0 && !offline) {
      budget--;
      try {
        const r = kind === 'book' ? await lookUpBook(q, http) : await lookUpScreen(q, config.tmdbKey, config.language, http);
        if ('found' in r) text = fillDetails(text, r.found, t) ?? text;
        lookups[rel] = { query: key, result: 'found' in r ? 'found' : 'ambiguous' in r ? 'ambiguous' : 'none', at: now.toISOString() };
        log.info(`Looked up ${rel}: ${lookups[rel].result}`);
      } catch (e) {
        offline = true;
        lookups[rel] = { query: key, result: 'error', at: now.toISOString() };
        log.warn(`Media details not looked up (${rel}): ${(e as Error).message}`);
      }
    }
    const result = lookups[rel]?.query === key ? lookups[rel].result : undefined;
    const message = hasCover || text !== before ? undefined
      : needsKey ? t.mediaCard.needsKey
      : result === 'ambiguous' ? t.mediaCard.ambiguous(q.title)
      : result === 'none' ? t.mediaCard.notFound(q.title)
      : undefined;
    const next = replaceSection(text, CARD, cardLines(text, kind, t, message)) ?? text;
    if (next !== before && (await io.update(file, before, next, 'card'))) log.info(`Updated ${rel}: its card`);
  }
}

/** Where the card goes in a note: right under its "# " title, or after its frontmatter when it has none. */
export const cardMarkers = [`%% vault-sync:start ${CARD} %%`, `%% vault-sync:end ${CARD} %%`];
