// SPDX-License-Identifier: GPL-3.0-or-later
// Albums on MusicBrainz and podcasts on gpodder.net, with a fake web: which of the two a name is, and its details.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { Config } from '../src/config.ts';
import { TEXTS } from '../src/i18n.ts';
import { listenKind, lookUpAlbum, lookUpPodcast, musicBrainzPace } from '../src/listening.ts';
import { type Http, cardLines, mediaKind, updateMediaNotes } from '../src/mediaDetails.ts';
import { emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

musicBrainzPace.ms = 0;

const album = (title: string, artist: string, count: number, more: object = {}) =>
  ({ id: `id-${artist}`, title, 'artist-credit': [{ name: artist }], 'first-release-date': '1999-05-01', count, ...more });
const feed = (title: string, subscribers: number, more: object = {}) =>
  ({ title, subscribers, author: 'A Studio (hello@example.org)', website: 'http://www.example.org/show', logo_url: 'http://example.org/logo.png', description: '<p>Stories.</p>', url: `https://example.org/${subscribers}`, ...more });

/** Both sites as a fake; an Error for one that can't be reached. */
function web(groups: any[] | Error, feeds: any[] | Error, opts: { total?: number; covers?: boolean; busy?: number } = {}): Http & { asked: string[] } {
  let busy = opts.busy ?? 0;
  const asked: string[] = [];
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
  const no = (status: number) => ({ ok: false, status, json: async () => ({}) });
  const http: Http = async (url) => {
    asked.push(url);
    if (url.startsWith('https://coverartarchive.org/')) return opts.covers ? ok({ images: [{ front: true }] }) : no(404);
    if (url.startsWith('https://musicbrainz.org/')) {
      if (groups instanceof Error) throw groups;
      return busy-- > 0 ? no(503) : ok({ count: opts.total ?? groups.length, 'release-groups': groups });
    }
    if (feeds instanceof Error) throw feeds;
    return ok(feeds);
  };
  return Object.assign(http, { asked });
}

test('a name in listening: the one it is found as; as both, an album, unless only the podcast is known', async () => {
  assert.equal(await listenKind('Blue Hour', web([album('Blue Hour', 'X', 3)], [])), 'music');
  assert.equal(await listenKind('Night Talk', web([album('Night Talks', 'X', 3)], [feed('Night Talk', 5)])), 'podcast', 'another title is no match');
  assert.equal(await listenKind('A Song', web([], [])), 'music', 'neither');
  assert.equal(await listenKind('Both', web([album('Both', 'X', 2)], [feed('Both', 900)])), 'podcast');
  assert.equal(await listenKind('Both', web([album('Both', 'X', 40)], [feed('Both', 900)])), 'music');
  assert.equal(await listenKind('Both', web([album('Both', 'X', 2)], [feed('Both', 3)])), 'music');
  await assert.rejects(listenKind('Both', web([], new Error('fetch failed'))), 'never a guess from only one of the two');
});

test('an album: artist, first year, genres, cover and page; a far better-known one of two; the artist settles it', async () => {
  const tags = [{ name: 'live', count: 1 }, { name: 'Jazz', count: 9 }, { name: 'modal jazz', count: 4 }];
  const http = web([album('Blue Hour', 'Quartet', 80, { tags }), album('Blue Hour', 'Someone', 2)], [], { covers: true });
  assert.deepEqual(await lookUpAlbum({ kind: 'music', title: 'blue hour' }, http), {
    found: { cover: 'https://coverartarchive.org/release-group/id-Quartet/front-500', creator: 'Quartet', year: '1999', genre: 'jazz, modal jazz', link: 'https://musicbrainz.org/release-group/id-Quartet' },
  });
  const alike = [album('Blue Hour', 'One', 3), album('Blue Hour', 'Two', 2)];
  assert.deepEqual(await lookUpAlbum({ kind: 'music', title: 'Blue Hour' }, web(alike, [])), { ambiguous: true });
  const two = web(alike, []);
  const r = await lookUpAlbum({ kind: 'music', title: 'Blue Hour', creator: 'Two' }, two);
  assert.ok('found' in r && r.found.creator === 'Two' && r.found.cover === undefined, 'no cover in the archive: the rest is still found');
  assert.match(new URL(two.asked[0]).searchParams.get('query')!, /AND artist:"Two"$/);
  assert.deepEqual(await lookUpAlbum({ kind: 'music', title: 'Nope' }, web([], [])), { none: true });
  // More of the name than the search lists: an obscure one isn't taken for it.
  assert.deepEqual(await lookUpAlbum({ kind: 'music', title: 'Blue' }, web([album('Blue', 'X', 2)], [], { total: 900 })), { ambiguous: true });
});

test('MusicBrainz busy: asked again a few times; then the note waits for the next refresh, not for hours', async () => {
  assert.equal(await listenKind('Blue Hour', web([album('Blue Hour', 'X', 3)], [], { busy: 2 })), 'music');
  await assert.rejects(listenKind('Blue Hour', web([], [], { busy: 9 })), /musicbrainz\.org answered 503/);

  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-listening-'));
  try {
    await fs.mkdir(path.join(vault, 'Media'));
    const file = path.join(vault, 'Media', 'Blue Hour.md');
    await fs.writeFile(file, '---\ntype: music\n---\n# Blue Hour\n\n%% vault-sync:start card %%\n%% vault-sync:end card %%\n');
    const config = { vaultPath: vault, vault: { ...DEFAULT_ROLES, mediaFolder: 'Media' }, language: 'en', tmdbKey: '', igdbKey: '' } as unknown as Config;
    const log = { info: () => {}, warn: () => {} };
    const ctx = { config, io: new VaultIO(false, () => {}), log, now: new Date(2026, 11, 21, 18, 0), state: emptyState() } as unknown as Parameters<typeof updateMediaNotes>[0];
    const http = web([album('Blue Hour', 'Quartet', 3)], [], { busy: 4 });
    await updateMediaNotes(ctx, http);
    assert.doesNotMatch(await fs.readFile(file, 'utf8'), /creator/);
    await updateMediaNotes(ctx, http);
    const text = await fs.readFile(file, 'utf8');
    assert.match(text, /^creator: Quartet$/m);
    assert.ok(text.includes('> [!info]+ 🎵 Album\n> **Artist:** Quartet\n'), text);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});

test("a podcast: its feeds as one show, without the author's address; two shows alike are ambiguous", async () => {
  const feeds = [feed('Night Talk', 4, { logo_url: null }), feed('Night Talk', 9, { website: 'https://example.org/other', logo_url: '' }), feed('Night Talk Extra', 500)];
  assert.deepEqual(await lookUpPodcast({ kind: 'podcast', title: 'Night Talk' }, web([], [...feeds, feed('Night Talk', 1)])), {
    found: { cover: 'https://example.org/logo.png', creator: 'A Studio', synopsis: 'Stories.', link: 'https://example.org/other' },
  });
  const other = feed('Night Talk', 8, { website: 'https://example.com', author: 'Another' });
  assert.deepEqual(await lookUpPodcast({ kind: 'podcast', title: 'Night Talk' }, web([], [...feeds, other])), { ambiguous: true });
  const r = await lookUpPodcast({ kind: 'podcast', title: 'Night Talk', creator: 'another' }, web([], [...feeds, other]));
  assert.ok('found' in r && r.found.creator === 'Another');
});

test('their cards', () => {
  const en = TEXTS.en;
  assert.equal(mediaKind('---\ntype: music\n---\n', en), 'music');
  assert.equal(mediaKind('---\ntipo: podcast\n---\n', TEXTS.pt), 'podcast');
  assert.equal(mediaKind('---\ntype: ttrpg\n---\n', en), null);
  assert.deepEqual(cardLines('---\ntype: music\ncreator: Quartet\nyear: 1999\ngenre: jazz\nlink: "https://musicbrainz.org/release-group/x"\n---\n', 'music', en), [
    '> [!info]+ 🎵 Album', '> **Artist:** Quartet', '> **Year:** 1999', '> **Genre:** jazz', '> [MusicBrainz ↗](https://musicbrainz.org/release-group/x)',
  ]);
  assert.deepEqual(cardLines('---\ntype: podcast\ncreator: A Studio\nlink: "https://example.org/show"\n---\n', 'podcast', en), [
    '> [!info]+ 🎙️ Podcast', '> **By:** A Studio', '> [Website ↗](https://example.org/show)',
  ]);
});
