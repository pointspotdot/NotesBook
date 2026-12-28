// SPDX-License-Identifier: GPL-3.0-or-later
// A media note from a shared link: a link to a book, film, series or game on a site NotesBook knows (StoryGraph,
// Goodreads, Letterboxd, Trakt, TMDB, Backloggd, IGDB), shared on the phone or captured from the tray, makes a media
// note of that type (from the Media template, with the link and status "want") instead of an inbox note. Its name is
// the capture's title, or the page's, or what the link's address says; its card is filled at the refresh, as any.

import { promises as fs } from 'node:fs';

import type { Config } from './config.ts';
import { TEXTS, texts } from './i18n.ts';
import { detailKeys, mediaNotes, yaml } from './mediaDetails.ts';
import { artistTemplate, artistTemplatePath, mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import type { VaultIO } from './vault/io.ts';
import { join, vaultFile } from './vault/roles.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

/** A page fetch: its text. */
export type PageHttp = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; text(): Promise<string> }>;

/** The kinds a link can be, as indexes into the media types (book, film, series, game). */
export const Kind = { Book: 0, Film: 1, Series: 2, Game: 3 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

/** The types of what you listen to, as indexes into the media types. */
export const ALBUM = 5;
export const PODCAST = 6;
export const ARTIST = 7;

export interface MediaLink {
  kind: Kind;
  url: string;
  /** A title read from the address itself, when it has one (Letterboxd's, Trakt's…). */
  slug?: string;
}

/** Each site: its host, and what a path on it is. */
const SITES: [RegExp, (parts: string[]) => MediaLink | Omit<MediaLink, 'url'> | null][] = [
  [/(^|\.)thestorygraph\.com$/, (p) => (p[0] === 'books' && p[1] ? { kind: Kind.Book } : null)],
  [/(^|\.)goodreads\.com$/, (p) => (p[0] === 'book' && p[1] === 'show' && p[2] ? { kind: Kind.Book, slug: p[2].replace(/^\d+[-.]?/, '') } : null)],
  // A film's page, or a member's diary or review of it (/name/film/slug/).
  [/(^|\.)letterboxd\.com$/, (p) => { const i = p.indexOf('film'); return i >= 0 && i <= 1 && p[i + 1] ? { kind: Kind.Film, slug: p[i + 1] } : null; }],
  [/^boxd\.it$/, (p) => (p[0] ? { kind: Kind.Film } : null)],
  [/(^|\.)trakt\.tv$/, (p) => (p[0] === 'movies' && p[1] ? { kind: Kind.Film, slug: p[1] } : p[0] === 'shows' && p[1] ? { kind: Kind.Series, slug: p[1] } : null)],
  [/(^|\.)themoviedb\.org$/, (p) => (p[0] === 'movie' && p[1] ? { kind: Kind.Film, slug: p[1].replace(/^\d+-?/, '') } : p[0] === 'tv' && p[1] ? { kind: Kind.Series, slug: p[1].replace(/^\d+-?/, '') } : null)],
  [/(^|\.)backloggd\.com$/, (p) => (p[0] === 'games' && p[1] ? { kind: Kind.Game, slug: p[1] } : null)],
  [/(^|\.)igdb\.com$/, (p) => (p[0] === 'games' && p[1] ? { kind: Kind.Game, slug: p[1] } : null)],
];

const URL_IN_TEXT = /https?:\/\/[^\s<>"]+/gi;

/**
 * The media link a capture is: one address on a site NotesBook knows, with at most a line of other text (a share's
 * "… on Letterboxd"). A capture with more to say, or two links, stays an inbox note.
 */
export function mediaLink(text: string | undefined): MediaLink | null {
  const t = (text ?? '').trim();
  const urls = t.match(URL_IN_TEXT) ?? [];
  if (urls.length !== 1) return null;
  const rest = t.replace(urls[0], '').trim();
  if (rest.includes('\n') || rest.length > 200) return null;
  let u: URL;
  try {
    u = new URL(urls[0].replace(/[).,;!?]+$/, ''));
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m|app)\./, '');
  const parts = u.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p));
  for (const [re, read] of SITES) {
    if (!re.test(host)) continue;
    const hit = read(parts);
    if (!hit) return null;
    u.hash = '';
    return { ...hit, url: u.toString() };
  }
  return null;
}

/** A title and year from a slug ("love-lies-bleeding-2024", "All_About_Love"): words, capitalised; a year at the end. */
export function slugTitle(slug: string): { title: string; year?: string } {
  const words = slug.replace(/[-_+.]+/g, ' ').trim();
  const m = /^(.*\S)\s+((?:19|20)\d{2})$/.exec(words);
  const title = (m ? m[1] : words).replace(/(^|\s)(\p{Ll})/gu, (_, s, c) => s + c.toUpperCase());
  return { title, year: m?.[2] };
}

/** What a page's title says: the title without the site's name; a year in brackets, and a book's author, apart. */
export function cleanTitle(raw: string, kind: Kind): { title: string; year?: string; creator?: string } {
  let s = decodeEntities(raw).replace(/\s+/g, ' ').trim()
    .replace(/\s*(?:[|•–—-]|\bon)\s*(?:the storygraph|goodreads|letterboxd|backloggd|igdb(?:\.com)?|trakt(?:\.tv)?|tmdb|the movie database(?: \(tmdb\))?)\s*$/i, '')
    .replace(/^(?:watch|play)\s+/i, '');
  let year: string | undefined;
  const y = /^(.*\S)\s*\(((?:19|20)\d{2})\)\s*$/.exec(s);
  if (y) [s, year] = [y[1], y[2]];
  let creator: string | undefined;
  const by = kind === Kind.Book ? /^(.*\S)\s+by\s+([^,]+?)\s*$/i.exec(s) : null;
  if (by) [s, creator] = [by[1], by[2]];
  return { title: s, year, creator };
}

const ACCENTS: Record<string, string> = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327', ring: '\u030a' };
export const decodeEntities = (s: string) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z])(acute|grave|circ|tilde|uml|cedil|ring);/gi, (_, letter, mark) => (letter + ACCENTS[mark.toLowerCase()]).normalize('NFC'))
  .replace(/&([lr])squo;/g, (_, side) => (side === 'l' ? '‘' : '’')).replace(/&([lr])dquo;/g, (_, side) => (side === 'l' ? '“' : '”')).replace(/&ndash;/g, '–').replace(/&mdash;/g, '—').replace(/&hellip;/g, '…')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/** A page's title: its og:title, or its <title>; null when it can't be read. */
export async function pageTitle(url: string, http: PageHttp): Promise<string | null> {
  try {
    const r = await http(url, { headers: { Accept: 'text/html', 'User-Agent': 'NotesBook' }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    const html = (await r.text()).slice(0, 300_000);
    const meta = /<meta\b[^>]*\bproperty=["']og:title["'][^>]*>/i.exec(html)?.[0];
    const og = meta && /\bcontent=["']([^"']*)["']/i.exec(meta)?.[1];
    const title = og || /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1];
    return title?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * A new media note's text: the Media template (or the language's properties) filled in for it, with its type. An
 * artist's: the Artist template, or without one, the text it would be created with.
 */
export async function mediaNoteText(config: Pick<Config, 'vaultPath' | 'vault' | 'language'>, io: VaultIO, name: string, type: number, now: Date): Promise<string> {
  const t = texts(config.language);
  const template = t.mediaTypes[type] === t.mediaTypes[ARTIST]
    ? (await io.read(vaultFile(config.vaultPath, artistTemplatePath(config.vault)))) ?? artistTemplate(t)
    : config.vault.mediaTemplate.trim() ? await io.read(vaultFile(config.vaultPath, config.vault.mediaTemplate)) : null;
  const formats = templateFormats(await io.read(templatesJsonPath(config.vaultPath)));
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const text = template !== null
    ? fillTemplate(template, { title: name, date: day, now, ...formats })
    : `---\n${t.mediaProperties.map(([key, v]) => `${key}: ${v}`).join('\n')}\n---\n# ${name}\n`;
  return setOrAddProperties(text, { [mediaKeys(t).type]: t.mediaTypes[type] }) ?? text;
}

/**
 * The media folder where most notes of a type (an index into the language's media types) are (Media/Books for books,
 * say), or the media folder itself. Albums and artists share one. With no notes of them yet, what you listen to gets a
 * folder of its own (Media/Music, Media/Podcasts, or one there by that name) when the other types are kept in folders.
 * With `artist`, theirs in it: Media/Music/Quartet, for their note and their albums'.
 */
export async function folderFor(config: Pick<Config, 'vaultPath' | 'vault' | 'language'>, io: VaultIO, kind: number, notes: string[], artist?: string): Promise<string> {
  const t = texts(config.language);
  const k = mediaKeys(t);
  const root = config.vault.mediaFolder.replace(/\\/g, '/').replace(/\/$/, '');
  const together = kind === ALBUM ? ARTIST : kind === ARTIST ? ALBUM : kind;
  const counts = new Map<string, number>();
  const near = new Map<string, number>();
  let inFolders = 0;
  // By its name in either language, or the artist's, whatever emoji it has.
  const plain = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || s.toLowerCase();
  const inside = async (dir: string, names: string[]) => {
    const dirs = await fs.readdir(vaultFile(config.vaultPath, dir), { withFileTypes: true }).catch(() => []);
    return dirs.find((d) => d.isDirectory() && names.some((n) => plain(n) === plain(d.name)))?.name;
  };
  const theirs = async (dir: string) => (artist && dir !== root ? join(dir, (await inside(dir, [artist])) ?? artist) : dir);
  for (const rel of notes) {
    const text = await io.read(vaultFile(config.vaultPath, rel));
    const type = text === null ? null : mediaType(readProperty(text, k.type) ?? '', t);
    if (type === null) continue;
    let dir = rel.split('/').slice(0, -1).join('/');
    // In a folder of the artist's: the one that is in.
    const who = type === t.mediaTypes[ARTIST] ? rel.split('/').at(-1)!.replace(/\.md$/i, '')
      : type === t.mediaTypes[ALBUM] ? (readProperty(text!, detailKeys(t).creator) ?? '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1') : '';
    if (who && dir !== root && plain(who) === plain(dir.split('/').at(-1)!)) dir = dir.split('/').slice(0, -1).join('/');
    inFolders += dir === root ? -1 : 1;
    const its = type === t.mediaTypes[kind] ? counts : type === t.mediaTypes[together] ? near : null;
    its?.set(dir, (its.get(dir) ?? 0) + 1);
  }
  const best = [...(counts.size ? counts : near)].sort((a, b) => b[1] - a[1])[0];
  if (best) return theirs(best[0]);
  const own = kind === ALBUM || kind === ARTIST ? 0 : kind === PODCAST ? 1 : null;
  if (own === null) return root;
  // One made by hand, still empty, or a new one.
  const there = await inside(root, Object.values(TEXTS).map((x) => x.listeningFolders[own]));
  return there ? theirs(join(root, there)) : inFolders > 0 ? theirs(join(root, t.listeningFolders[own])) : root;
}

export interface MediaNoteMade {
  /** The note's path in the vault, with "/". */
  rel: string;
  /** It was there already: the link was added to it when it had none. */
  existed: boolean;
}

/**
 * The media note for a capture that is a media link: made from the Media template, or the one with that name already.
 * Null when the capture isn't a media link or its title can't be told (the caller makes an inbox note).
 */
export async function createMediaNoteFromLink(
  config: Pick<Config, 'vaultPath' | 'vault' | 'language'>, io: VaultIO, c: { title?: string; text?: string }, now: Date, http: PageHttp,
  safeName: (s: string) => string,
): Promise<MediaNoteMade | null> {
  const link = mediaLink(c.text);
  if (!link || !config.vault.mediaFolder.trim()) return null;
  const t = texts(config.language);
  const k = mediaKeys(t);
  const keys = detailKeys(t);
  const given = c.title?.trim() ? cleanTitle(c.title, link.kind) : null;
  const fetched = given ? null : await pageTitle(link.url, http);
  const found = given ?? (fetched ? cleanTitle(fetched, link.kind) : link.slug ? slugTitle(link.slug) : null);
  const name = found ? safeName(found.title) : '';
  if (!name) return null;

  const notes = await mediaNotes(config as Config);
  const same = notes.find((rel) => rel.split('/').at(-1)!.slice(0, -3).normalize('NFC').toLowerCase() === name.normalize('NFC').toLowerCase());
  if (same) {
    const file = vaultFile(config.vaultPath, same);
    const text = await io.read(file);
    if (text !== null && !(readProperty(text, k.link) ?? '').trim()) {
      const next = setOrAddProperties(text, { [k.link]: yaml(link.url) });
      if (next && next !== text) await io.update(file, text, next, 'link');
    }
    return { rel: same, existed: true };
  }

  const folder = await folderFor(config, io, link.kind, notes);
  let text = await mediaNoteText(config, io, name, link.kind, now);
  const values: Record<string, string> = { [k.type]: t.mediaTypes[link.kind], [k.link]: yaml(link.url) };
  if (!(readProperty(text, k.status) ?? '').trim()) values[k.status] = t.mediaStatus.want;
  if (found?.year) values[keys.year] = found.year;
  const creator = (found as { creator?: string }).creator;
  if (creator) values[keys.creator] = yaml(creator);
  text = setOrAddProperties(text, values) ?? text;
  const rel = join(folder, `${name}.md`);
  return (await io.create(vaultFile(config.vaultPath, rel), text)) ? { rel, existed: false } : null;
}

