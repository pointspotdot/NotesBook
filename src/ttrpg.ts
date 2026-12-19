// SPDX-License-Identifier: GPL-3.0-or-later
// TTRPGs: a `ttrpg` media note stands for a game or campaign you play, and the notes that link to it with a date are
// its sessions: a date in their name (2026-12-12 Session 4) or a `date` property. Daily notes count too (a `media`
// property naming the game says you played that day); one session a day, its own note before the daily one. Links in
// NotesBook's own sections (the agenda, the reviews) don't count. The note's card shows how many, the first and the
// last, and the latest few; the monthly and yearly reviews count the sessions played in the period, by game.

import type { Config } from './config.ts';
import { type Texts, texts } from './i18n.ts';
import { CARD, mediaNotes } from './mediaDetails.ts';
import { vaultNotes } from './projects.ts';
import { mediaKeys, mediaType } from './settings/vaultRequirements.ts';
import type { RefreshContext } from './sync.ts';
import type { VaultIO } from './vault/io.ts';
import { readProperty } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';
import { findSection, replaceSection } from './vault/sections.ts';

/** The type index of a TTRPG in the language's media types. */
const TTRPG = 4;
/** How many sessions the card lists (the latest). */
const CARD_SESSIONS = 10;

export interface Session {
  date: string;
  /** The note, without .md. */
  note: string;
}

export interface Game {
  /** The note, without .md. */
  note: string;
  name: string;
  sessions: Session[];
}

/** The `ttrpg` media notes (paths with .md). */
export async function ttrpgNotes(config: Pick<Config, 'vaultPath' | 'vault' | 'language'>, io: Pick<VaultIO, 'read'>): Promise<{ rel: string; text: string }[]> {
  if (!config.vault.mediaFolder?.trim()) return [];
  const t = texts(config.language);
  const k = mediaKeys(t);
  const out = [];
  for (const rel of await mediaNotes(config as Config)) {
    const text = await io.read(vaultFile(config.vaultPath, rel));
    if (text !== null && mediaType(readProperty(text, k.type) ?? '', t) === t.mediaTypes[TTRPG]) out.push({ rel, text });
  }
  return out;
}

/** A note's text without NotesBook's own sections (%% vault-sync:start x %% … %% vault-sync:end x %%). */
const withoutOwnSections = (text: string) => text.replace(/%% vault-sync:start (\S+) %%[\s\S]*?%% vault-sync:end \1 %%/g, '');

const LINK = /\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const key = (s: string) => s.replace(/\\/g, '/').replace(/\.md$/i, '').normalize('NFC').toLowerCase();

/** A note's date: one in its name, or its `date` (or `data`) property. */
function noteDate(note: string, text: string): string | undefined {
  const fromName = /(\d{4}-\d{2}-\d{2})/.exec(note.split('/').at(-1)!)?.[1];
  if (fromName) return fromName;
  for (const p of ['date', 'data']) {
    const d = /^\d{4}-\d{2}-\d{2}/.exec((readProperty(text, p) ?? '').trim().replace(/^(["'])(.*)\1$/, '$2'))?.[0];
    if (d) return d;
  }
  return undefined;
}

/** Each game's sessions, by date (one a day: its own note before the daily note). */
export async function gameSessions(
  config: Pick<Config, 'vaultPath' | 'vault' | 'language'>, io: Pick<VaultIO, 'read'>, games: { rel: string }[],
): Promise<Game[]> {
  if (!games.length) return [];
  // A link names a note by its name or its path: both lead to the game.
  const byName = new Map<string, number>();
  games.forEach((g, i) => {
    byName.set(key(g.rel), i);
    byName.set(key(g.rel.split('/').at(-1)!), i);
  });
  const daily = key(config.vault.dailyFolder ?? '');
  const found = games.map(() => new Map<string, Session & { isDaily: boolean }>());
  for (const note of await vaultNotes(config)) {
    if (byName.has(key(note)) && games.some((g) => key(g.rel) === key(note))) continue;
    const text = await io.read(vaultFile(config.vaultPath, `${note}.md`));
    if (text === null) continue;
    const body = withoutOwnSections(text);
    const hit = new Set<number>();
    for (const m of body.matchAll(LINK)) {
      const i = byName.get(key(m[1].trim()));
      if (i !== undefined) hit.add(i);
    }
    if (!hit.size) continue;
    const date = noteDate(note, text);
    if (!date) continue;
    const isDaily = !!daily && key(note).startsWith(`${daily}/`);
    for (const i of hit) {
      const had = found[i].get(date);
      if (!had || (had.isDaily && !isDaily)) found[i].set(date, { date, note, isDaily });
    }
  }
  return games.map((g, i) => ({
    note: g.rel.replace(/\.md$/i, ''),
    name: g.rel.split('/').at(-1)!.replace(/\.md$/i, ''),
    sessions: [...found[i].values()].map(({ date, note }) => ({ date, note })).sort((a, b) => a.date.localeCompare(b.date)),
  }));
}

/** A link to a note: [[path|name]]. */
const link = (note: string, name: string) => `[[${note}|${name.replace(/[[\]|]/g, '')}]]`;

/** A TTRPG note's card: its cover and genre, how many sessions, the first and the last, and the latest few. */
export function ttrpgCardLines(text: string, game: Game, t: Texts): string[] {
  const c = t.ttrpgCard;
  const cover = (readProperty(text, t.mediaDetailKeys.cover) ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');
  const img = /^https:\/\/[^\s"<>]+$/.test(cover) ? `<img src="${cover}" alt="" width="110" align="left" style="margin: 0.2em 1em 0.6em 0; border-radius: 6px">` : '';
  const genre = (readProperty(text, mediaKeys(t).genre) ?? '').replace(/^\[(.*)\]$/, '$1').trim();
  const s = game.sessions;
  const facts = [
    genre && `**${t.mediaCard.genre}:** ${genre}`,
    s.length
      ? `**${c.sessions}:** ${s.length} · **${c.first}:** ${s[0].date} · **${c.last}:** ${s.at(-1)!.date}`
      : `*${c.none}*`,
  ].filter(Boolean) as string[];
  facts[0] = img + facts[0];
  const latest = [...s].reverse().slice(0, CARD_SESSIONS);
  return [
    `> [!info]+ ${c.title}`,
    ...facts.map((l) => `> ${l}`),
    ...(latest.length ? ['>', ...latest.map((x) => `> - **${x.date}** · ${link(x.note, x.note.split('/').at(-1)!)}`)] : []),
    ...(s.length > CARD_SESSIONS ? [`> - *${c.more(s.length - CARD_SESSIONS)}*`] : []),
  ];
}

/** Each refresh: the TTRPG notes with a card get their sessions in it. */
export async function updateTtrpgCards(ctx: Pick<RefreshContext, 'config' | 'io' | 'log'>): Promise<void> {
  const { config, io, log } = ctx;
  const t = texts(config.language);
  const games = (await ttrpgNotes(config, io)).filter((g) => findSection(g.text, CARD));
  if (!games.length) return;
  const found = await gameSessions(config, io, games);
  for (const [i, g] of games.entries()) {
    const file = vaultFile(config.vaultPath, g.rel);
    const lines = ttrpgCardLines(g.text, found[i], t);
    const sec = findSection(g.text, CARD)!;
    if (lines.length === sec.lines.length && lines.every((l, j) => l === sec.lines[j])) continue;
    const next = replaceSection(g.text, CARD, lines);
    if (next && next !== g.text && (await io.update(file, g.text, next, 'card'))) log.info(`Updated ${g.rel}: its sessions`);
  }
}

/** The sessions played in a run of days, by game (most first); games with none left out. */
export async function periodSessions(
  dates: string[], config: Pick<Config, 'vaultPath' | 'vault' | 'language'>, io: Pick<VaultIO, 'read'>,
): Promise<{ note: string; name: string; count: number }[]> {
  const games = await gameSessions(config, io, await ttrpgNotes(config, io));
  const [from, to] = [dates[0], dates.at(-1)!];
  return games
    .map((g) => ({ note: g.note, name: g.name, count: g.sessions.filter((s) => s.date >= from && s.date <= to).length }))
    .filter((g) => g.count)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
