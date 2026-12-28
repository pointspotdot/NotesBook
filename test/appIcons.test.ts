// SPDX-License-Identifier: GPL-3.0-or-later
// The icons of the apps' sites: found, kept in the vault, and shown in the notes.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { appIcons, findIcon, iconsFolder, iconsIn, pngFromIco, updateAppIcons } from '../src/appIcons.ts';
import { type AppLink, appsLine, renderApps } from '../src/apps.ts';
import type { Config } from '../src/config.ts';
import type { ImageHttp } from '../src/phoneCovers.ts';
import { emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('picture')]);
/** A web with these addresses; every one asked is kept. */
function web(pages: Record<string, string | Buffer>): ImageHttp & { asked: string[] } {
  const asked: string[] = [];
  return Object.assign(async (url: string) => {
    asked.push(url);
    const body = pages[url];
    const bytes = Buffer.from(body ?? '');
    return { ok: body !== undefined, status: body === undefined ? 403 : 200, headers: { get: () => null }, arrayBuffer: async () => new Uint8Array(bytes).buffer };
  }, { asked }) as ImageHttp & { asked: string[] };
}
/** An .ico with one picture of 1 by 2: red above, blue below. `alpha`: the see-through part of both. */
function ico(alpha: number): Buffer {
  const picture = Buffer.alloc(40 + 8 + 8);
  picture.writeUInt32LE(40, 0);
  picture.writeInt32LE(1, 4);
  picture.writeInt32LE(4, 8);
  picture.writeUInt16LE(1, 12);
  picture.writeUInt16LE(32, 14);
  picture.set([255, 0, 0, alpha, 0, 0, 255, alpha], 40);
  const head = Buffer.alloc(22);
  head.set([0, 0, 1, 0, 1, 0, 1, 2]);
  head.writeUInt32LE(picture.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, picture]);
}

test('the icons a page says it has: the smallest that is sharp first, no SVG, and only safe addresses', () => {
  const html = `<link rel="icon" href="/small.ico" sizes="16x16"><link rel='apple-touch-icon' sizes='180x180' href='big.png?a=1&amp;b=2'>
    <LINK href=/right.png sizes=96x96 rel="icon"><link rel="alternate icon" href="https://cdn.example/plain.png"><link rel="icon" type="image/svg+xml" href="/a">
    <link rel="mask-icon" href="/b.png"><link rel="icon" href="/c.svg?v=1"><link rel="stylesheet" href="/icon.css"><link rel="icon" href="http://192.168.1.1/x.png"><link rel="icon" href="data:image/png;base64,AA">`;
  assert.deepEqual(iconsIn(html, 'https://app.example/'), ['https://app.example/right.png', 'https://app.example/big.png?a=1&b=2', 'https://cdn.example/plain.png', 'https://app.example/small.ico']);
});

test("a favicon.ico's picture as a PNG, the right way up; the PNG inside one as it is; a broken one is none", () => {
  const pixelsOf = (png: Buffer) => [...inflateSync(png.subarray(png.indexOf('IDAT') + 4, png.indexOf('IEND') - 8))];
  const made = pngFromIco(ico(200))!;
  assert.deepEqual([made.readUInt32BE(16), made.readUInt32BE(20)], [1, 2]);
  assert.deepEqual(pixelsOf(made), [0, 255, 0, 0, 200, 0, 0, 0, 255, 200]);
  assert.deepEqual(pixelsOf(pngFromIco(ico(0))!), [0, 255, 0, 0, 255, 0, 0, 0, 255, 255], 'nothing see-through: all of it shows');
  const holds = Buffer.concat([ico(1).subarray(0, 22), PNG]);
  holds.writeUInt32LE(PNG.length, 14);
  assert.deepEqual(pngFromIco(holds), PNG);
  assert.equal(pngFromIco(ico(1).subarray(0, 66)), null);
  assert.equal(pngFromIco(Buffer.from('<html>')), null);
});

test('a site that refuses its page may still give its icon; one that gives none has none; one out of reach fails', async () => {
  assert.deepEqual(await findIcon('https://a.example', web({ 'https://a.example/favicon.ico': PNG })), { bytes: PNG, ending: 'png' });
  assert.equal(await findIcon('https://a.example', web({ 'https://a.example/': '<html>', 'https://a.example/favicon.ico': '<html>' })), null);
  await assert.rejects(findIcon('https://a.example', (async () => { throw new Error('fetch failed'); }) as ImageHttp), /can't be reached/);
});

test("the icons are kept in the vault, asked for once and never by the profile's address, and shown in the notes", async () => {
  const vaultPath = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-app-icons-'));
  try {
    const apps: AppLink[] = [{ name: 'Shelf', type: 'books', url: 'https://shelf.example/users/me' }, { name: 'Reel', type: 'films', url: 'https://reel.example/me' }];
    const config = { vaultPath, vault: { ...DEFAULT_ROLES, mediaFolder: '📚 Media' }, apps } as unknown as Config;
    const http = web({ 'https://shelf.example/': '<link rel="icon" href="/i.png">', 'https://shelf.example/i.png': PNG });
    const state = emptyState();
    const refresh = (days: number, c = config, dry = false) => updateAppIcons({ config: c, io: new VaultIO(dry, () => {}), log: { info() {}, warn() {} } as any, state, now: new Date(2027, 0, 1 + days) }, http);
    await refresh(0, config, true);
    assert.deepEqual(http.asked, [], 'a try-out asks nothing');
    await refresh(0);
    assert.ok(!http.asked.some((u) => /me$/.test(u)));
    const icons = await appIcons(config);
    assert.deepEqual([...icons], [['shelf.example', '📚 Media/_files/apps/shelf.example.png']]);
    assert.equal(appsLine(apps, 'en', icons), '![[📚 Media/_files/apps/shelf.example.png|18]] [Shelf](https://shelf.example/users/me) · 🎬 [Reel](https://reel.example/me)');
    assert.deepEqual(renderApps(apps, 'en', icons), ['- 📚 Books: ![[📚 Media/_files/apps/shelf.example.png|18]] [Shelf](https://shelf.example/users/me)', '- 🎬 Films: [Reel](https://reel.example/me)']);

    const asked = http.asked.length;
    await refresh(1);
    assert.equal(http.asked.length, asked, 'not asked again');
    const file = path.join(vaultPath, icons.get('shelf.example')!);
    await fs.unlink(file);
    await refresh(2);
    assert.deepEqual(await fs.readFile(file), PNG, 'one that was deleted comes back');
    // An app taken off the list takes its icon with it.
    await refresh(3, { ...config, apps: [apps[1]] } as Config);
    assert.deepEqual(await fs.readdir(path.dirname(file)), []);
  } finally {
    await fs.rm(vaultPath, { recursive: true, force: true });
  }
});

test('without media the icons are beside the templates; a folder whose name would break a link has none', () => {
  const at = (mediaFolder: string, templatesFolder = 'Templates') => iconsFolder({ vault: { ...DEFAULT_ROLES, mediaFolder, templatesFolder } });
  assert.deepEqual([at('Media\\'), at(''), at('', ''), at('My #1')], ['Media/_files/apps', 'Templates/_files/apps', '', '']);
});
