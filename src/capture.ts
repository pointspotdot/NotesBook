// SPDX-License-Identifier: GPL-3.0-or-later
// Quick capture: a new note in the inbox, from the tray menu (the control server's /capture) or from the phone. The
// phone app writes what's shared to it (Android's Share, or the widget's ＋) as lines in its own captures file, in its
// folder; each refresh turns the lines it hasn't yet into inbox notes, once each (the state keeps their ids). The
// phone drops lines older than a month, so the file stays small. A link to a book, film, series or game on a site
// NotesBook knows makes a media note instead (mediaLink.ts), and one to a tabletop game being played, a liveplay's note
// or an episode in it (liveplay.ts). A link sent to a recipes' section becomes a recipe there (notebookRecipes.ts).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import { createLiveplayFromLink } from './liveplay.ts';
import { type PageHttp, createMediaNoteFromLink } from './mediaLink.ts';
import { type ReadPage, addRecipe, webAddress } from './notebookRecipes.ts';
import type { RefreshContext } from './sync.ts';
import type { VaultIO } from './vault/io.ts';
import { join, vaultFile } from './vault/roles.ts';

export interface Capture {
  /** The phone's id for it (none from the tray). */
  id?: string;
  /** When it was captured (ISO). */
  at?: string;
  title?: string;
  text?: string;
  /** The recipes' section its link was sent to. */
  recipes?: string;
}

/** How long the state remembers a phone capture it made a note for (the phone keeps them a month). */
const REMEMBER_DAYS = 60;
/** The longest title kept in a note's name. */
const MAX_NAME = 80;
/** The most text taken from one capture. */
export const MAX_TEXT = 20_000;

const URL_ONLY = /^https?:\/\/\S+$/i;

/** The phone app's captures file, in its folder (NotesBook.json tells the app its name). */
export const phoneCapturesNote = (c: Pick<Config, 'vault' | 'language'>) => join(c.vault.phone.folder, texts(c.language).phoneCapturesFile);

/** A note name from a title: no characters Windows or Obsidian links refuse, on one line, not too long. */
export function safeName(title: string): string {
  let s = title.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > MAX_NAME) s = s.slice(0, MAX_NAME).replace(/\s+\S*$/, '') || s.slice(0, MAX_NAME);
  return s.replace(/[\s.]+$/, '').replace(/^\.+/, '');
}

/** A title for a capture: its own, or the text's first line, or a link's site and page, or "Quick note" and the time. */
export function captureTitle(c: Capture, language: Config['language'], now: Date): string {
  const text = (c.text ?? '').trim();
  const firstLine = text.split(/\r?\n/)[0].trim();
  let title = (c.title ?? '').trim();
  if (!title && URL_ONLY.test(firstLine)) {
    try {
      const u = new URL(firstLine);
      const page = decodeURIComponent(u.pathname.split('/').filter(Boolean).at(-1) ?? '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_+]+/g, ' ');
      title = [u.hostname.replace(/^www\./, ''), page].filter(Boolean).join(' – ');
    } catch {}
  }
  if (!title) title = firstLine;
  const name = safeName(title);
  if (name) return name;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${texts(language).quickNote} ${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}${p(now.getMinutes())}`;
}

/** The note's text: what was captured, as it was (a link stays a bare address, which Obsidian shows as a link). */
export function captureBody(c: Capture): string {
  const text = (c.text ?? '').trim().slice(0, MAX_TEXT).replace(/\r\n?/g, '\n');
  return text ? `${text}\n` : '';
}

/**
 * Makes the note in the inbox, under a name not taken yet ("Title", "Title 2"…). Returns its path in the vault (with
 * "/"), or null when it couldn't be written.
 */
export async function createInboxNote(config: Pick<Config, 'vaultPath' | 'vault' | 'language'>, io: VaultIO, c: Capture, now: Date): Promise<string | null> {
  const title = captureTitle(c, config.language, now);
  const folder = config.vault.inboxFolder.replace(/\\/g, '/').replace(/\/$/, '');
  await fs.mkdir(path.join(config.vaultPath, ...folder.split('/').filter(Boolean)), { recursive: true });
  for (let n = 1; n < 100; n++) {
    const rel = join(folder, `${title}${n > 1 ? ` ${n}` : ''}.md`);
    const file = vaultFile(config.vaultPath, rel);
    if ((await io.read(file)) !== null) continue;
    return (await io.create(file, captureBody(c))) ? rel : null;
  }
  return null;
}

export interface CaptureMade {
  /** The note's path in the vault, with "/". */
  rel: string;
  /** What it is, for the log: "an inbox note", "a media note", "a liveplay", "the media note there already". */
  what: string;
}

/** A capture's note: a media note or a liveplay's when it's a link to one (or the one there already), otherwise an inbox note. */
export async function createCaptureNote(
  config: Pick<Config, 'vaultPath' | 'vault' | 'language'>, io: VaultIO, c: Capture, now: Date, http: PageHttp = fetch as unknown as PageHttp,
): Promise<CaptureMade | null> {
  const media = await createMediaNoteFromLink(config, io, c, now, http, safeName).catch(() => null);
  if (media) return { rel: media.rel, what: media.existed ? 'the media note there already' : 'a media note' };
  const liveplay = await createLiveplayFromLink(config, io, c, now, http, safeName).catch(() => null);
  if (liveplay) return { rel: liveplay.rel, what: liveplay.existed ? 'the liveplay there already' : 'a liveplay' };
  const rel = await createInboxNote(config, io, c, now);
  return rel === null ? null : { rel, what: 'an inbox note' };
}

/** The recipe of a link sent to a recipes' section; null when it can't be one, and it goes where the others do. */
async function createRecipeNote(config: Config, io: VaultIO, c: Capture, now: Date, page?: ReadPage): Promise<CaptureMade | null> {
  const url = c.recipes && !io.dryRun ? webAddress(c.text) : null;
  if (!url) return null;
  try {
    const made = await addRecipe(config, { folder: c.recipes, said: url.href, called: c.title }, now, page);
    return { rel: made.note, what: made.there ? 'the recipe there already' : made.read ? 'a recipe' : 'a recipe with only its link: the site could not be read' };
  } catch {
    // Its section may have another page by now, or be gone.
    return null;
  }
}

/** The captures in the phone's file: one JSON object a line, after "- ". Lines that aren't one are skipped. */
export function parseCaptures(text: string): Capture[] {
  const out: Capture[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*-\s+(\{.*\})\s*$/.exec(line);
    if (!m) continue;
    try {
      const o = JSON.parse(m[1]);
      if (typeof o?.id !== 'string' || !o.id) continue;
      const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
      out.push({ id: o.id, at: str(o.at), title: str(o.title), text: str(o.text), ...(str(o.recipes) ? { recipes: o.recipes } : {}) });
    } catch {}
  }
  return out;
}

/** Each refresh: the phone's captures not made into notes yet become inbox notes (or media notes, or recipes). */
export async function importPhoneCaptures(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'now' | 'state'>, http?: PageHttp, page?: ReadPage): Promise<void> {
  const { config, io, log, state, now } = ctx;
  const text = await io.read(vaultFile(config.vaultPath, phoneCapturesNote(config)));
  const done = (state.captures ??= {});
  // Forget the old ones (the phone dropped them long before).
  for (const [id, at] of Object.entries(done)) if (now.getTime() - Date.parse(at) > REMEMBER_DAYS * 86_400_000) delete done[id];
  if (text === null) return;
  for (const c of parseCaptures(text)) {
    if (done[c.id!]) continue;
    const at = c.at && !Number.isNaN(Date.parse(c.at)) ? new Date(c.at) : now;
    const made = (await createRecipeNote(config, io, c, at, page)) ?? (await createCaptureNote(config, io, c, at, http));
    if (made === null) {
      log.warn(`A note shared on the phone couldn't be made (${c.id}).`);
      continue;
    }
    done[c.id!] = now.toISOString();
    log.info(`${made.what.endsWith('there already') ? 'Found' : 'Made'} ${made.rel} (${made.what}), shared on the phone`);
  }
}
