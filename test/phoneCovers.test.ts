// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { coverName, imageEnding, savePhoneCovers } from '../src/phoneCovers.ts';
import { VaultIO } from '../src/vault/io.ts';
import { notesbookFileContent } from '../src/vault/notesbookFile.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]);
const NOW = new Date('2026-03-14T10:00:00Z');
const log = { info() {}, warn() {}, error() {} } as any;

async function vaultWith(notes: Record<string, string>) {
  const vaultPath = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-covers-'));
  for (const [f, text] of Object.entries(notes)) {
    await fs.mkdir(path.dirname(path.join(vaultPath, f)), { recursive: true });
    await fs.writeFile(path.join(vaultPath, f), text);
  }
  const config = { vaultPath, vault: { ...DEFAULT_ROLES, mediaFolder: 'Media', peopleFolder: 'People' }, habits: [], taskLists: [], language: 'en', stateDir: path.join(vaultPath, '.state') } as any;
  const folder = path.join(vaultPath, DEFAULT_ROLES.phone.folder, 'covers');
  return { config, folder, covers: async () => (await fs.readdir(folder).catch(() => [])).sort() };
}
const answers = (all: Record<string, Uint8Array | number | Error>, asked: string[] = []) => async (url: string) => {
  asked.push(url);
  const a = all[url] ?? 404;
  if (a instanceof Error) throw a;
  const bytes = typeof a === 'number' ? new Uint8Array() : a;
  return { ok: typeof a !== 'number', status: typeof a === 'number' ? a : 200, headers: { get: () => null }, arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer };
};
const film = (cover: string) => `---\ntype: film\nstatus: want\ncover: ${cover}\n---\n`;
const PHONE = { [`${DEFAULT_ROLES.phone.folder}/${DEFAULT_ROLES.phone.statusFile}`]: 'x' };

test('covers for the phone: a copy of each web cover, named by its address, got once', async () => {
  const { config, covers } = await vaultWith({
    ...PHONE, 'Media/Films/One.md': film('https://covers.example/one.jpg'), 'Media/Two.md': film('"https://covers.example/two.png"'), 'Media/Same.md': film('https://covers.example/one.jpg'),
    'Media/Own.md': film('"[[own.jpg]]"'), 'Media/Plain.md': film('http://covers.example/plain.jpg'), 'People/Ana.md': '---\ncover: https://covers.example/ana.jpg\n---\n', 'Notes/Else.md': film('https://covers.example/else.jpg'),
  });
  const asked: string[] = [];
  const http = answers({ 'https://covers.example/one.jpg': JPG, 'https://covers.example/two.png': PNG, 'https://covers.example/ana.jpg': JPG }, asked) as any;
  const run = () => savePhoneCovers({ config, io: new VaultIO(false, () => {}), log, now: NOW }, http);
  await run();
  assert.deepEqual(await covers(), [`${coverName('https://covers.example/one.jpg')}.jpg`, `${coverName('https://covers.example/two.png')}.png`, `${coverName('https://covers.example/ana.jpg')}.jpg`].sort());
  await run();
  assert.equal(asked.length, 3, 'each address is asked for once, and only those of the shelf and the people');
});

test("covers for the phone: a recipe's too, whatever its property is called", async () => {
  const { config, covers } = await vaultWith({ ...PHONE, 'Recipes/Soup.md': '---\nimage: https://covers.example/soup.jpg\n---\n' });
  await savePhoneCovers({ config, io: new VaultIO(false, () => {}), log, now: NOW }, answers({ 'https://covers.example/soup.jpg': JPG }) as any);
  assert.deepEqual(await covers(), [`${coverName('https://covers.example/soup.jpg')}.jpg`]);
});

test('covers for the phone: none without the app, in a dry run, or of what is not an image', async () => {
  const none = await vaultWith({ 'Media/One.md': film('https://covers.example/one.jpg') });
  const asked: string[] = [];
  await savePhoneCovers({ config: none.config, io: new VaultIO(false, () => {}), log, now: NOW }, answers({}, asked) as any);
  const dry = await vaultWith({ ...PHONE, 'Media/One.md': film('https://covers.example/one.jpg') });
  await savePhoneCovers({ config: dry.config, io: new VaultIO(true, () => {}), log, now: NOW }, answers({}, asked) as any);
  assert.deepEqual(asked, []);

  const odd = await vaultWith({ ...PHONE, 'Media/Page.md': film('https://odd.example/page'), 'Media/Gone.md': film('https://odd.example/gone'), 'Media/Big.md': film('https://odd.example/big') });
  const big = new Uint8Array(1_500_001);
  big.set(JPG);
  const http = answers({ 'https://odd.example/page': new TextEncoder().encode('<html>'), 'https://odd.example/big': big }, asked) as any;
  const run = (now: Date) => savePhoneCovers({ config: odd.config, io: new VaultIO(false, () => {}), log, now }, http);
  await run(NOW);
  await run(new Date(NOW.getTime() + 3_600_000));
  assert.deepEqual([await odd.covers(), asked.length], [[], 3], 'not asked again within the day');
  await run(new Date(NOW.getTime() + 25 * 3_600_000));
  assert.equal(asked.length, 6);
});

test('covers for the phone: without internet nothing is lost, and the next refresh tries again', async () => {
  const v = await vaultWith({ ...PHONE, 'Media/One.md': film('https://off.example/one.jpg') });
  const run = (a: Uint8Array | Error) => savePhoneCovers({ config: v.config, io: new VaultIO(false, () => {}), log, now: NOW }, answers({ 'https://off.example/one.jpg': a }) as any);
  await run(new Error('offline'));
  assert.deepEqual(await v.covers(), []);
  await run(JPG);
  assert.equal((await v.covers()).length, 1);
});

test('covers for the phone: a copy no note asks for goes only after a month, and only NotesBook’s own', async () => {
  const v = await vaultWith({ ...PHONE, 'Media/One.md': film('https://use.example/one.jpg') });
  await fs.mkdir(v.folder, { recursive: true });
  const old = new Date(NOW.getTime() - 40 * 86_400_000);
  for (const [n, when] of [['0123456789abcdef.jpg', old], ['fedcba9876543210.jpg', NOW], ['holiday.jpg', old]] as const) {
    await fs.writeFile(path.join(v.folder, n), JPG);
    await fs.utimes(path.join(v.folder, n), when, when);
  }
  await savePhoneCovers({ config: v.config, io: new VaultIO(false, () => {}), log, now: NOW }, answers({ 'https://use.example/one.jpg': JPG }) as any);
  assert.deepEqual(await v.covers(), [`${coverName('https://use.example/one.jpg')}.jpg`, 'fedcba9876543210.jpg', 'holiday.jpg'].sort());
});

test('covers for the phone: names the app works out too (ShelfTest.kt), and images known by their start', () => {
  assert.equal(coverName('https://covers.example/one.jpg'), createHash('sha256').update('https://covers.example/one.jpg').digest('hex').slice(0, 16));
  const text = (s: string) => new TextEncoder().encode(s);
  assert.deepEqual([JPG, PNG, text('RIFF1234WEBP'), text('GIF89a'), text('<svg')].map(imageEnding), ['jpg', 'png', 'webp', 'gif', null]);
});

test('NotesBook.json says where the covers are, and the vault’s words for the shelf', () => {
  const media = (language: 'en' | 'pt') => JSON.parse(notesbookFileContent({ vault: DEFAULT_ROLES, habits: [], language }, undefined, undefined, {}, undefined, [])).media;
  assert.equal(media('en').covers, `${DEFAULT_ROLES.phone.folder}/covers`);
  assert.deepEqual(media('en').shelves, { now: ['reading', 'watching', 'playing', 'listening'], want: ['want'], done: ['read', 'watched', 'played', 'listened'], dropped: ['dropped'] });
  assert.equal(media('pt').keys.cover, 'capa');
  assert.ok(new RegExp(media('pt').types.film).test('filme'));
  assert.equal(JSON.parse(notesbookFileContent({ vault: DEFAULT_ROLES, habits: [] })).media, undefined);
});
