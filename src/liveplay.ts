// SPDX-License-Identifier: GPL-3.0-or-later
// Liveplays (tabletop games you watch), made without a note to create first. A system is a note named like its folder,
// with that name in its `system` property too (RPG/Moonfall/Moonfall.md); its liveplays go in its Liveplays folder,
// from the Liveplay template. One is made from:
//   - the day's `watching` list: [[Moonfall - The Long Night]], a system and a name, either side first (listedMedia.ts);
//   - an address in that list, which becomes a link to the note, or a shared or captured one, with a title like that;
//   - the same, without one, for a YouTube or Twitch video whose title or description names a system and says it's a game being
//     played (an episode number, "actual play", "one-shot"…). Any other video stays an inbox note.
// An episode of one that has a note already is added to that note, once.

import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { artistAndAlbum } from './listening.ts';
import { norm, yaml } from './mediaDetails.ts';
import { decodeEntities, type PageHttp } from './mediaLink.ts';
import { vaultNotes } from './projects.ts';
import { liveplayTemplate } from './settings/vaultRequirements.ts';
import { readProperty, setOrAddProperties } from './vault/frontmatter.ts';
import type { VaultIO } from './vault/io.ts';
import { join, vaultFile } from './vault/roles.ts';
import { fillTemplate, templateFormats, templatesJsonPath } from './vault/templates.ts';

type VaultConfig = Pick<Config, 'vaultPath' | 'vault' | 'language'>;

export interface System {
  name: string;
  /** Its folder, with "/". */
  folder: string;
}

interface LiveplayNote {
  /** Its path, with .md. */
  rel: string;
  text: string;
}

const base = (note: string) => note.split('/').at(-1)!.replace(/\.md$/i, '');
const plain = (v: string | undefined) => (v ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').replace(/^\[\[(?:[^\]|]*[|/])?([^\]]*)\]\]$/, '$1').trim();

/** A note in a Liveplays folder is one too, unless it says it's something else or is the folder's own. */
const isLiveplay = (parts: string[], type: string) =>
  type.toLowerCase() === 'liveplay' || (!type && /(^|[^\p{L}])liveplays$/iu.test(parts.at(-2) ?? '') && norm(parts.at(-1)!) !== norm(parts.at(-2)!));

/** The systems of the vault, or of the notes `among` (the longest names first, so "Moonfall Zero" isn't taken for "Moonfall"), and the liveplays. */
export async function systemsAndLiveplays(config: VaultConfig, io: Pick<VaultIO, 'read'>, among?: string[]): Promise<{ systems: System[]; liveplays: LiveplayNote[] }> {
  const systems: System[] = [];
  const liveplays: LiveplayNote[] = [];
  for (const note of among ?? (await vaultNotes(config))) {
    const text = await io.read(vaultFile(config.vaultPath, `${note}.md`));
    if (text === null) continue;
    const parts = note.split('/');
    if (isLiveplay(parts, plain(readProperty(text, 'type')))) liveplays.push({ rel: `${note}.md`, text });
    const name = parts.at(-1)!;
    if (norm(name) && parts.at(-2) === name && norm(plain(readProperty(text, 'system'))) === norm(name)) systems.push({ name, folder: parts.slice(0, -1).join('/') });
  }
  return { systems: systems.sort((a, b) => b.name.length - a.name.length), liveplays };
}

/** The system a liveplay's note says, or the one whose folder it's in. */
export const systemOf = (l: LiveplayNote, systems: System[]): string =>
  plain(readProperty(l.text, 'system')) || (systems.find((s) => l.rel.startsWith(`${s.folder}/`))?.name ?? '');

/** "Moonfall - The Long Night", either side first: the system and the liveplay's name; null when neither is a system. */
export function systemAndName(title: string, systems: System[]): { system: System; name: string } | null {
  const both = artistAndAlbum(title.trim());
  if (!both) return null;
  for (const [a, name] of [[both.creator, both.title], [both.title, both.creator]]) {
    const system = systems.find((s) => norm(s.name) === norm(a));
    if (system) return { system, name };
  }
  return null;
}

/** An address on YouTube or Twitch, without what the share added to it; `video`: one video, not a playlist or a channel. */
export function videoLink(url: string): { url: string; video: boolean; youtube: boolean } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const parts = u.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be' || host === 'youtube.com') {
    const id = host === 'youtu.be' ? parts[0] : parts[0] === 'watch' ? u.searchParams.get('v') : parts[0] === 'live' ? parts[1] : null;
    if (id && /^[\w-]+$/.test(id)) return { url: `https://www.youtube.com/watch?v=${id}`, video: true, youtube: true };
    const list = parts[0] === 'playlist' ? u.searchParams.get('list') : null;
    return list && /^[\w-]+$/.test(list) ? { url: `https://www.youtube.com/playlist?list=${list}`, video: false, youtube: true } : null;
  }
  if (host === 'twitch.tv') {
    const id = parts[0] === 'videos' ? parts[1] : parts[1] === 'video' || parts[1] === 'v' ? parts[2] : null;
    return id && /^\d+$/.test(id) ? { url: `https://www.twitch.tv/videos/${id}`, video: true, youtube: false } : null;
  }
  return null;
}

const EPISODE = /(?:\bS(\d+)\s*[:.]?\s*E(\d+)\b|\b(?:episode|epis[óo]dio|ep|part|parte|session|sess[ãa]o|chapter|cap[íi]tulo)\b\.?\s*#?(\d+)\b|#(\d+)\b)/i;
/** What says a video is a game being played. */
const PLAYED = /\b(?:actual[ -]?plays?|live[ -]?plays?|one[ -]?shots?|campaign|campanha|solo play|play-?through)\b/i;

/** The same in a description, which says more about other videos: only what can't be a review or a lesson. */
const PLAYED_ABOUT = /\b(?:actual[ -]?plays?|live[ -]?plays?)\b/i;
/** A video about one (a recap, a reaction, a trailer), which isn't the game itself. */
const ABOUT_IT = /\b(?:recaps?|reacts?|reactions?|reacting|spoilers?|breakdowns?|reviews?|explained|trailers?|teasers?|coming soon|announcements?|highlights?|overview|how to|tutorial|resumo|rea[çc][ãa]o|an[áa]lise|como jogar)\b/i;
/** An episode's number in words: "Episode One". */
const WORDS = ['one|um', 'two|dois', 'three|tr[êe]s', 'four|quatro', 'five|cinco', 'six|seis', 'seven|sete', 'eight|oito', 'nine|nove', 'ten|dez'];
const digits = (s: string) => WORDS.reduce((out, w, i) => out.replace(new RegExp(`\\b(episode|epis[óo]dio|part|parte|session|sess[ãa]o|chapter|cap[íi]tulo)\\s+(?:${w})\\b`, 'gi'), `$1 ${i + 1}`), s);
/** An episode's number; a "part 2" or a "session 0" may be a lesson's. */
const NUMBERED = /\bS\d+\s*[:.]?\s*E\d+\b|\b(?:episode|epis[óo]dio|ep)\b\.?\s*#?\d+/i;

export interface VideoTitle {
  /** The liveplay's name; empty when the title has only the system's. */
  name: string;
  /** The episode, as the note's heading says it: "3", or "S2E3". */
  episode?: string;
  /** The episode's own title. */
  title?: string;
}

/**
 * A video's title taken apart: "The Tower | The Long Night | Episode 3", "The Long Night Ep. 3: The Tower (Moonfall
 * Actual Play)". The name is the part next to the episode, before it; a part with the system in it is no name.
 */
export function readVideoTitle(raw: string, system?: string): VideoTitle {
  const ofSystem = (s: string) => !!system && ` ${norm(s)} `.includes(` ${norm(system)} `);
  // Without what's in brackets about the system or the kind of video.
  const title = digits(raw).replace(/[([]([^)\]]*)[)\]]/g, (all, inside) => ((PLAYED.test(inside) || ofSystem(inside)) && !EPISODE.test(inside) ? ' ' : all)).replace(/\s+/g, ' ').trim();
  // The parts that say something besides the system, the season and the kind of video.
  const parts = (s: string) => s.split(/\s*\|\s*|\s+[-–—·•]\s+|:\s+/)
    .map((p) => p.replace(/^[\s\-–—:,.|([]+|[\s\-–—:,|([]+$/g, ''))
    .filter((p) => !ofSystem(p) && !/^(?:season|temporada)\s+\S+$/i.test(p))
    .map((p) => p.replace(new RegExp(`^(?:(?:ttrpg|rpg)\\s+)?${PLAYED.source}\\s*|\\s*(?:\\b(?:ttrpg|rpg)\\s+)?${PLAYED.source}$`, 'gi'), '').trim())
    .filter((p) => norm(p) && !/^(?:live ?stream|ttrpg|rpg)$/i.test(p))
    .map((p) => p.replace(/^['"‘“](.*)['"’”]$/, '$1'));
  const m = EPISODE.exec(title);
  if (!m) return { name: parts(title)[0] ?? '' };
  const before = parts(title.slice(0, m.index));
  const after = parts(title.slice(m.index + m[0].length).replace(/^[)\]]/, ''));
  // "Episode 3 | The Long Night": nothing at all before the episode, so the name comes after it.
  const name = before.pop() ?? (title.slice(0, m.index).trim() ? '' : after.shift() ?? '');
  const episode = m[1] ? `S${Number(m[1])}E${Number(m[2])}` : String(Number(m[3] ?? m[4]));
  const own = after[0] ?? before[0];
  return { name, episode, ...(own ? { title: own } : {}) };
}

/** A YouTube page's whole description; its og:description is cut short. */
function description(page: string): string {
  const m = /"shortDescription":("(?:[^"\\]|\\.)*")/.exec(page);
  try {
    return m ? String(JSON.parse(m[1])) : '';
  } catch {
    return '';
  }
}

/** What the site says of a video: its title, its channel (YouTube's), its description. */
async function videoPage(link: { url: string; youtube: boolean }, http: PageHttp): Promise<{ title?: string; channel?: string; about: string }> {
  const get = async (url: string, accept: string) => {
    try {
      const r = await http(url, { headers: { Accept: accept, 'User-Agent': 'NotesBook' }, signal: AbortSignal.timeout(10_000) });
      return r.ok ? await r.text() : '';
    } catch {
      return '';
    }
  };
  const [embed, page] = await Promise.all([
    link.youtube ? get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link.url)}`, 'application/json') : '',
    get(link.url, 'text/html'),
  ]);
  let o: { title?: unknown; author_name?: unknown } = {};
  try {
    o = JSON.parse(embed) ?? {};
  } catch {}
  const meta = (name: string) => {
    const tag = new RegExp(`<meta\\b[^>]*\\b(?:property|name)=["']${name}["'][^>]*>`, 'i').exec(page)?.[0];
    const m = tag && /\bcontent=(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    return m ? decodeEntities(m[1] ?? m[2] ?? '').trim() : '';
  };
  const title = typeof o.title === 'string' ? o.title : meta('og:title').replace(/\s+-\s+(?:Twitch|YouTube)$/i, '');
  // The site's own name, or a page that asks for cookies, isn't a video's title.
  return {
    title: /^(?:twitch|youtube|before you continue.*)?$/i.test(title.trim()) ? undefined : title.trim(),
    channel: typeof o.author_name === 'string' ? o.author_name.trim() : undefined,
    about: description(page) || meta('og:description'),
  };
}

const EPISODES_HEADING = /^## (?:Episodes|Epis[óo]dios)[ \t]*$/im;
/** The template's episode with nothing in it yet (a comment written is kept, after it). */
const BLANK_EPISODE = /^### (?:Episode|Epis[óo]dio) 1[ \t]*\n- Link:[ \t]*\n- (?:Watched on|Visto em):[ \t]*\n- (?:Comments|Coment[áa]rios):[ \t]*/m;
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** A liveplay's note with an episode more, at the end of its Episodes; in the template's still empty block, the first. */
export function addEpisode(text: string, e: { url: string; episode?: string; title?: string; date: string }, language: Config['language']): string {
  const t = texts(language).liveplay;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let s = text.replace(/\r\n/g, '\n');
  const heading = EPISODES_HEADING.exec(s);
  const start = heading ? heading.index + heading[0].length : s.length;
  const next = heading ? s.slice(start).search(/\n## /) : -1;
  const end = next < 0 ? s.length : start + next;
  const section = s.slice(start, end);
  const count = section.match(/^### /gm)?.length ?? 0;
  const blank = BLANK_EPISODE.test(section);
  const number = e.episode ?? String((blank ? 0 : count) + 1);
  const title = (e.title ?? '').replace(/[[\]#^|]/g, ' ').replace(/\s+/g, ' ').trim();
  const block = `### ${/^\d+$/.test(number) ? t.episode(number) : number}${title ? ` · ${title}` : ''}\n- ${t.link}: ${e.url}\n- ${t.watchedOn}: ${e.date}\n- ${t.comments}: `;
  const inner = blank
    ? section.replace(BLANK_EPISODE, () => block)
    : `${section.trimEnd()}\n\n${block}\n`;
  s = `${s.slice(0, start)}${heading ? '' : `${s.endsWith('\n') ? '' : '\n'}\n${t.episodes}`}${inner}${s.slice(end)}`;
  // The last one watched: never back to an earlier one.
  const had = plain(readProperty(s, 'episode'));
  if (!had || (/^\d+$/.test(had) && /^\d+$/.test(number) && Number(number) > Number(had))) s = setOrAddProperties(s, { episode: number }) ?? s;
  return s.replace(/\n/g, eol);
}

/** A new liveplay's text: the vault's Liveplay template, or the one it would be created with. */
export async function liveplayText(config: VaultConfig, io: Pick<VaultIO, 'read'>, name: string, system: string, now: Date): Promise<string> {
  const template = await io.read(vaultFile(config.vaultPath, join(config.vault.templatesFolder, 'Liveplay.md')));
  const formats = templateFormats(await io.read(templatesJsonPath(config.vaultPath)));
  const text = fillTemplate(template ?? liveplayTemplate(texts(config.language)), { title: name, date: day(now), now, ...formats });
  return setOrAddProperties(text, { type: 'liveplay', system: yaml(system) }) ?? text;
}

/** Where a system's new liveplays go: its Liveplays folder. */
export const liveplayFolder = (system: System) => join(system.folder, 'Liveplays');

/**
 * The liveplay note for a capture: made, or the one there already with the episode added. Null when the capture isn't
 * one (the caller makes an inbox note).
 */
export async function createLiveplayFromLink(
  config: VaultConfig, io: VaultIO, c: { title?: string; text?: string }, now: Date, http: PageHttp, safeName: (s: string) => string,
): Promise<{ rel: string; existed: boolean } | null> {
  const text = (c.text ?? '').trim();
  const urls = text.match(/https?:\/\/[^\s<>"]+/gi) ?? [];
  if (urls.length !== 1) return null;
  const shared = urls[0].replace(/[).,;!?]+$/, '');
  const rest = text.replace(urls[0], '').trim();
  // More to say than a share's line: an inbox note, which keeps it all.
  if (rest.includes('\n') || rest.length > 200) return null;
  const site = videoLink(shared);
  const given = (c.title ?? '').trim();
  if (!site && !artistAndAlbum(given)) return null;

  const { systems, liveplays } = await systemsAndLiveplays(config, io);
  if (!systems.length && !liveplays.length) return null;
  const url = site?.url ?? shared;
  const lines = (s: string) => s.split(/\r?\n/).some((l) => l.replace(/^[^:]*:\s*/, '').replace(/^"|"$/g, '').trim() === url);
  const there = liveplays.find((l) => lines(l.text));
  if (there) return { rel: there.rel, existed: true };

  const written = systemAndName(given, systems);
  if (!site && !written) return null;
  const page = site ? await videoPage(site, http) : { about: '' };
  const title = page.title ?? given;
  const names = (s: string) => systems.find((x) => ` ${norm(s)} `.includes(` ${norm(x.name)} `));
  // A description that names several (a channel that plays them all) doesn't tell which.
  const only = (s: string) => {
    const inIt = systems.filter((x) => ` ${norm(s)} `.includes(` ${norm(x.name)} `));
    return inIt.every((x) => ` ${norm(inIt[0].name)} `.includes(` ${norm(x.name)} `)) ? inIt[0] : undefined;
  };
  const system = written?.system ?? names(title) ?? names(`${given} ${rest}`) ?? only(page.about);
  if (!written && ABOUT_IT.test(`${title} ${given}`)) return null;
  const video = readVideoTitle(title, system?.name);
  // Named by hand: that's its name. Only the system's in the title: the channel's, so it isn't named like the system.
  const name = safeName(written?.name || video.name || (system ? `${system.name} - ${page.channel ?? ''}`.replace(/ - $/, ' - Liveplay') : ''));
  if (!name) return null;

  const same = (rel: string) => {
    const b = base(rel);
    return norm(b) === norm(name) || norm(systemAndName(b, systems)?.name ?? '') === norm(name);
  };
  const episode = site?.video !== false ? { url, episode: video.episode, title: video.title, date: day(now) } : null;
  const known = liveplays.find((l) => same(l.rel) && (!system || l.rel.startsWith(`${system.folder}/`)));
  if (known) {
    // One made from the day's list has no link yet: this is its first.
    const linked = plain(readProperty(known.text, 'link')) ? known.text : setOrAddProperties(known.text, { link: yaml(url) }) ?? known.text;
    const next = episode ? addEpisode(linked, episode, config.language) : linked;
    if (next !== known.text && !(await io.update(vaultFile(config.vaultPath, known.rel), known.text, next, 'episode'))) return null;
    return { rel: known.rel, existed: true };
  }
  const says = digits(`${title} ${given} ${rest}`);
  const played = NUMBERED.test(says) || PLAYED.test(says) || PLAYED_ABOUT.test(page.about);
  if (!system || !(written || played)) return null;

  let note = await liveplayText(config, io, name, system.name, now);
  note = setOrAddProperties(note, { link: yaml(url), ...(page.channel ? { channel: yaml(page.channel) } : {}) }) ?? note;
  if (episode) note = addEpisode(note, episode, config.language);
  const rel = join(liveplayFolder(system), `${name}.md`);
  return (await io.create(vaultFile(config.vaultPath, rel), note)) ? { rel, existed: false } : null;
}
