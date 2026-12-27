// SPDX-License-Identifier: GPL-3.0-or-later
// The covers for the phone. The app on the phone has no access to the internet, so the PC keeps a copy of each web cover
// of the shelf's, the games', the people's and the recipes' notes in the app's folder in the vault, which the vault's sync carries like any other
// file. A copy is named after its address (coverName), so the app finds it from what the note says, with no list to
// keep. Only made once the app has written its own files there: without it, no one would look at them.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from './config.ts';
import { texts } from './i18n.ts';
import type { Log } from './log.ts';
import { detailKeys } from './mediaDetails.ts';
import { dividerPages, filesIn } from './notebook.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { recipeFacts } from './settings/static/page/recipes.js';
import { readProperty } from './vault/frontmatter.ts';
import type { VaultIO } from './vault/io.ts';
import { phoneStatusPath } from './vault/layout.ts';
import { phoneCoversFolder, vaultFile } from './vault/roles.ts';

export type ImageHttp = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; arrayBuffer(): Promise<ArrayBuffer> }>;

/** How many covers one refresh gets, and how many at a time: the rest come with the next ones. */
const PER_REFRESH = 40;
const AT_ONCE = 4;
/** The sites' covers are far smaller; what's bigger isn't put in everyone's vault. */
const MOST_BYTES = 1_500_000;
const DAY = 86_400_000;
/** A copy no note asks for any more goes after this long: a note may only be on its way through the sync. */
const UNUSED_DAYS = 30;
const OURS = /^[0-9a-f]{16}\.(jpg|png|webp|gif)$/;

/** The name of a cover's copy, without its ending. The phone app names it the same way (Shelf.kt). */
export const coverName = (url: string): string => createHash('sha256').update(url).digest('hex').slice(0, 16);

/** What kind of image these bytes are, by how they start; null for anything else (a page that says "not found"). */
export function imageEnding(b: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b[0] === 0x89 && text(1, 4) === 'PNG') return 'png';
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
  return text(0, 4) === 'GIF8' ? 'gif' : null;
}

/** The addresses that gave no cover, and when: not asked again for a day. */
const failed = new Map<string, number>();

/** Every web cover the phone's pages show. `all`: every note could be read; if not, nothing can be said to be unused. */
async function wanted(c: Config): Promise<{ urls: Set<string>; all: boolean }> {
  const key = detailKeys(texts(c.language)).cover;
  const urls = new Set<string>();
  let all = true;
  for (const d of await dividerPages(c)) {
    if (d.hidden || !d.folder || !['shelf', 'people', 'systems', 'recipes'].includes(d.kind)) continue;
    for await (const file of filesIn(c.vaultPath, d.folder)) {
      if (!/\.md$/i.test(file)) continue;
      const text = await fs.readFile(path.join(c.vaultPath, file), 'utf8').catch(() => null);
      if (text === null) all = false;
      const said = d.kind === 'recipes' ? (recipeFacts(text ?? '').cover ?? '') : (readProperty(text ?? '', key) ?? '').trim();
      if (/^https:\/\/[^\s"<>]+$/i.test(said)) urls.add(said);
    }
  }
  return { urls, all };
}

/** Gets the covers the phone doesn't have yet, and takes out the copies no note has asked for in a long while. */
export async function savePhoneCovers(ctx: { config: Config; io: VaultIO; log: Log; now: Date }, http: ImageHttp = fetch as unknown as ImageHttp): Promise<void> {
  const { config, io, log, now } = ctx;
  if (io.dryRun || (await io.read(phoneStatusPath(config))) === null) return;
  const { urls, all } = await wanted(config);
  const folder = vaultFile(config.vaultPath, phoneCoversFolder(config.vault));
  const there = (await fs.readdir(folder).catch(() => [] as string[])).filter((n) => OURS.test(n));
  const have = new Set(there.map((n) => n.slice(0, 16)));

  const missing = [...urls].filter((u) => !have.has(coverName(u)) && now.getTime() - (failed.get(u) ?? 0) > DAY).slice(0, PER_REFRESH);
  let offline = false;
  let made = 0;
  const get = async (url: string) => {
    let bytes: Uint8Array;
    try {
      const r = await http(url, { signal: AbortSignal.timeout(10_000), headers: { 'User-Agent': 'NotesBook (https://github.com/pointspotdot/NotesBook)', Accept: 'image/*' } });
      if (!r.ok || Number(r.headers.get('content-length') ?? 0) > MOST_BYTES) return void failed.set(url, now.getTime());
      bytes = new Uint8Array(await r.arrayBuffer());
    } catch {
      // No internet, or a site that doesn't answer: the next refresh tries again.
      offline = true;
      return;
    }
    const ending = bytes.length <= MOST_BYTES ? imageEnding(bytes) : null;
    if (!ending) return void failed.set(url, now.getTime());
    // Written whole under another name first, so that the sync never carries half a cover.
    const name = coverName(url);
    const half = path.join(folder, `.${name}.tmp`);
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(half, bytes);
    await fs.rename(half, path.join(folder, `${name}.${ending}`));
    made++;
  };
  for (let i = 0; i < missing.length && !offline; i += AT_ONCE) await Promise.all(missing.slice(i, i + AT_ONCE).map(get));
  if (made) log.info(`${made} cover(s) saved for the phone`);

  if (!all || !urls.size) return;
  const names = new Set([...urls].map(coverName));
  for (const n of there) {
    if (names.has(n.slice(0, 16))) continue;
    const file = path.join(folder, n);
    const s = await fs.stat(file).catch(() => null);
    if (s && now.getTime() - s.mtimeMs > UNUSED_DAYS * DAY) await fs.unlink(file).catch(() => {});
  }
}
