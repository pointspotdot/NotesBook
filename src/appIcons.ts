// SPDX-License-Identifier: GPL-3.0-or-later
// The icons of the user's apps (the settings' `apps`): each site's own, instead of its type's emoji. The PC asks the
// site itself, for its front page and never for the profile's address, and keeps the icon as a small file in the vault,
// so that Obsidian shows it too, also without internet. A site with no icon, or that refuses, keeps the emoji.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { isWebUrl } from './apps.ts';
import type { Config } from './config.ts';
import { imageEnding, type ImageHttp } from './phoneCovers.ts';
import type { RefreshContext } from './sync.ts';
import { vaultFile } from './vault/roles.ts';

/** After how long a site is asked again: for a new icon, for one it didn't have, and after it didn't answer. */
const DAY = 86_400_000;
const AGAIN: Record<'found' | 'none' | 'error', number> = { found: 90 * DAY, none: 30 * DAY, error: DAY };
const PER_REFRESH = 4;
/** How many addresses of one site are tried, and the most that is read from each. */
const TRIES = 5;
const MOST_ICON = 300_000;
const MOST_PAGE = 3_000_000;
/** The smallest icon that is still sharp where it is shown. */
const SHARP = 64;
const HEADERS = { 'User-Agent': 'NotesBook (https://github.com/pointspotdot/NotesBook)' };

/** The site an app's address is in, as its icon's file is named. */
export const siteOf = (url: string): string => new URL(url).host.replace(/[^a-z0-9.-]/g, '-');

/** Where the icons are kept: beside the media, or beside the templates in a vault without media. '' for nowhere. */
export function iconsFolder(config: Pick<Config, 'vault'>): string {
  const beside = (config.vault.mediaFolder || config.vault.templatesFolder).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  // These would end the link to the image in a note.
  return beside && !/[[\]|#^]/.test(beside) ? `${beside}/_files/apps` : '';
}

/** The icons there are, by site: each one's path in the vault. */
export async function appIcons(config: Pick<Config, 'vault' | 'vaultPath'> & { apps?: Config['apps'] }): Promise<Map<string, string>> {
  const folder = iconsFolder(config);
  const sites = new Set((config.apps ?? []).filter((a) => isWebUrl(a.url)).map((a) => siteOf(a.url)));
  const files = folder && sites.size ? await fs.readdir(vaultFile(config.vaultPath, folder)).catch(() => []) : [];
  return new Map(files.flatMap((f) => {
    const site = /^([^/]+)\.(?:png|jpg|webp|gif)$/.exec(f)?.[1];
    return site && sites.has(site) ? [[site, `${folder}/${f}`] as const] : [];
  }));
}

/** The icons a page says it has, the best first: the smallest that is sharp, or else the biggest. */
export function iconsIn(html: string, page: string): string[] {
  const found: { url: string; size: number }[] = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const value = (name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(1).find((x) => x !== undefined) ?? '';
    const rel = value('rel').toLowerCase().split(/\s+/);
    const apple = rel.some((r) => /^apple-touch-icon(?:-precomposed)?$/.test(r));
    if (!apple && !rel.includes('icon')) continue;
    const href = value('href').replaceAll('&amp;', '&');
    // An SVG can hold more than a picture: not put in anyone's vault.
    if (!href || /svg/i.test(value('type')) || /\.svg(?:[?#]|$)/i.test(href) || !URL.canParse(href, page)) continue;
    const { href: url, protocol, origin } = new URL(href, page);
    if (protocol !== 'https:' && origin !== new URL(page).origin) continue;
    found.push({ url, size: Number(/^(\d+)x\d+/i.exec(value('sizes'))?.[1] ?? (apple ? 180 : 32)) });
  }
  const rank = ({ size }: { size: number }) => (size >= SHARP ? size : 100_000 - size);
  return [...new Set(found.sort((a, b) => rank(a) - rank(b)).map((f) => f.url))];
}

/** A PNG of these pixels (red, green, blue and see-through, a byte each). */
function png(width: number, height: number, pixels: Buffer): Buffer {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name, 'latin1'), data]);
    let crc = 0xffffffff;
    for (const b of body) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const lines = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) pixels.copy(lines, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(lines)), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * A favicon.ico's biggest picture as a PNG, since Obsidian doesn't show .ico files: the PNG inside it, or its pixels
 * when they have full colour. Null for any other, and for a file that isn't whole.
 */
export function pngFromIco(ico: Buffer): Buffer | null {
  try {
    if (ico.readUInt32LE(0) !== 0x00010000) return null;
    const pictures = Array.from({ length: Math.min(ico.readUInt16LE(4), 40) }, (_, i) => {
      const at = 6 + i * 16;
      const start = ico.readUInt32LE(at + 12);
      return { width: ico[at] || 256, data: ico.subarray(start, start + ico.readUInt32LE(at + 8)) };
    }).sort((a, b) => b.width - a.width);
    for (const { data } of pictures) {
      if (imageEnding(data) === 'png') return Buffer.from(data);
      const from = data.readUInt32LE(0);
      const width = data.readInt32LE(4);
      // The height counts the picture twice: its mask is after it.
      const height = data.readInt32LE(8) / 2;
      const plain = data.readUInt16LE(14) === 32 && data.readUInt32LE(16) === 0;
      if (!plain || width < 1 || width > 256 || !Number.isInteger(height) || height < 1 || height > 256) continue;
      const pixels = Buffer.alloc(width * height * 4);
      let seen = false;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          // From the last line up, and blue first.
          const p = from + ((height - 1 - y) * width + x) * 4;
          const to = (y * width + x) * 4;
          pixels.writeUInt32BE(((data.readUInt8(p + 2) << 24) | (data.readUInt8(p + 1) << 16) | (data.readUInt8(p) << 8) | data.readUInt8(p + 3)) >>> 0, to);
          seen ||= data[p + 3] !== 0;
        }
      }
      // Some leave the see-through part empty, and say what shows in the mask: with none of it, all of it shows.
      if (!seen) for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
      return png(width, height, pixels);
    }
  } catch {
    // Cut short: not an icon to show.
  }
  return null;
}

/** A site's icon as a file's bytes and ending; null when it has none that can be shown. Fails when it can't be reached. */
export async function findIcon(origin: string, http: ImageHttp): Promise<{ bytes: Uint8Array; ending: string } | null> {
  let reached = false;
  const get = async (url: string, accept: string, most: number): Promise<Buffer | null> => {
    const r = await http(url, { signal: AbortSignal.timeout(10_000), headers: { ...HEADERS, Accept: accept } }).catch(() => null);
    if (!r) return null;
    reached = true;
    if (!r.ok || Number(r.headers.get('content-length') ?? 0) > most) return null;
    const bytes = Buffer.from(await r.arrayBuffer().catch(() => new ArrayBuffer(0)));
    return bytes.length <= most ? bytes : null;
  };
  const page = await get(`${origin}/`, 'text/html', MOST_PAGE);
  // Many sites that refuse their page to a program still give these.
  const usual = [`${origin}/apple-touch-icon.png`, `${origin}/favicon.ico`];
  const said = page ? iconsIn(page.toString('utf8'), `${origin}/`).slice(0, TRIES - usual.length) : [];
  for (const url of new Set([...said, ...usual])) {
    const bytes = await get(url, 'image/*', MOST_ICON);
    if (!bytes?.length) continue;
    const ending = imageEnding(bytes);
    if (ending) return { bytes, ending };
    const made = pngFromIco(bytes);
    if (made) return { bytes: made, ending: 'png' };
  }
  if (!reached) throw new Error(`${origin} can't be reached`);
  return null;
}

/** Gets the icons that are missing or old, a few each refresh, and takes out those of apps that are no longer listed. */
export async function updateAppIcons(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'state' | 'now'>, http: ImageHttp = fetch as unknown as ImageHttp): Promise<void> {
  const { config, io, log, state, now } = ctx;
  const folder = iconsFolder(config);
  if (io.dryRun || !folder) return;
  const known = (state.appIcons ??= {});
  const origins = new Map((config.apps ?? []).filter((a) => isWebUrl(a.url)).map((a) => [siteOf(a.url), new URL(a.url).origin]));
  const have = await appIcons(config);
  const due = [...origins].filter(([site]) => {
    const seen = known[site];
    return !seen || now.getTime() - Date.parse(seen.at) > AGAIN[seen.result] || (seen.result === 'found' && !have.has(site));
  }).slice(0, PER_REFRESH);
  const dir = vaultFile(config.vaultPath, folder);
  await Promise.all(due.map(async ([site, origin]) => {
    let result: 'found' | 'none' | 'error';
    try {
      const icon = await findIcon(origin, http);
      result = icon ? 'found' : 'none';
      if (icon) {
        const file = `${site}.${icon.ending}`;
        // Written whole under another name first, so that the sync never carries half an icon.
        const half = path.join(dir, `.${site}.tmp`);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(half, icon.bytes);
        await fs.rename(half, path.join(dir, file));
        const before = have.get(site);
        if (before && path.posix.basename(before) !== file) await fs.unlink(vaultFile(config.vaultPath, before)).catch(() => {});
        log.info(`Saved the icon of ${site}`);
      }
    } catch (e) {
      result = 'error';
      log.info(`No icon for ${site} yet: ${(e as Error).message}`);
    }
    known[site] = { at: now.toISOString(), result };
  }));
  for (const site of Object.keys(known)) {
    if (origins.has(site)) continue;
    if (known[site].result === 'found') for (const ending of ['png', 'jpg', 'webp', 'gif']) await fs.unlink(path.join(dir, `${site}.${ending}`)).catch(() => {});
    delete known[site];
  }
}
