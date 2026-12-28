// SPDX-License-Identifier: GPL-3.0-or-later
// Artists on Deezer, albums on MusicBrainz and podcasts on gpodder.net, with a fake web: which a name is, and its details.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { Config } from '../src/config.ts';
import { TEXTS } from '../src/i18n.ts';
import { listenKind, lookUpAlbum, lookUpArtist, lookUpPodcast, lookUpTracks, musicBrainzPace } from '../src/listening.ts';
import { type Http, cardLines, mediaKind, mediaQuery, updateMediaNotes, trackLines } from '../src/mediaDetails.ts';
import { emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

musicBrainzPace.ms = 0;

const album = (title: string, artist: string, count: number, more: object = {}) =>
  ({ id: `id-${artist}`, title, 'artist-credit': [{ name: artist }], 'first-release-date': '1999-05-01', count, ...more });
const feed = (title: string, subscribers: number, more: object = {}) =>
  ({ title, subscribers, author: 'A Studio (hello@example.org)', website: 'http://www.example.org/show', logo_url: 'http://example.org/logo.png', description: '<p>Stories.</p>', url: `https://example.org/${subscribers}`, ...more });

const artist = (name: string, nb_fan: number, more: object = {}) =>
  ({ name, nb_fan, link: `https://www.deezer.com/artist/${nb_fan}`, picture_big: `https://cdn.example.org/artist/${nb_fan}/500.jpg`, ...more });

/** The sites as a fake; an Error for one that can't be reached. */
function web(groups: any[] | Error, feeds: any[] | Error, opts: { total?: number; covers?: boolean | Error; busy?: number; artists?: any[] | Error; deezer?: any[] | Error; shows?: any[] | Error; feed?: string; wiki?: Record<string, object> } = {}): Http & { asked: string[] } {
  let busy = opts.busy ?? 0;
  const asked: string[] = [];
  const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
  const no = (status: number) => ({ ok: false, status, json: async () => ({}) });
  const http: Http = async (url) => {
    asked.push(url);
    if (url.startsWith('https://coverartarchive.org/')) {
      if (opts.covers instanceof Error) throw opts.covers;
      return opts.covers ? ok({ images: [{ front: true }] }) : no(404);
    }
    if (url.startsWith('https://musicbrainz.org/')) {
      if (groups instanceof Error) throw groups;
      return busy-- > 0 ? no(503) : ok({ count: opts.total ?? groups.length, 'release-groups': groups });
    }
    if (url.startsWith('https://api.deezer.com/search/album')) {
      if (opts.deezer instanceof Error) throw opts.deezer;
      return ok({ data: opts.deezer ?? [] });
    }
    if (url.startsWith('https://api.deezer.com/')) {
      if (opts.artists instanceof Error) throw opts.artists;
      return ok({ data: opts.artists ?? [] });
    }
    if (url.includes('.wikipedia.org/')) {
      const page = opts.wiki?.[decodeURIComponent(url.split('/').at(-1)!)];
      return page ? ok({ type: 'standard', title: decodeURIComponent(url.split('/').at(-1)!).replace(/_/g, ' '), ...page }) : no(404);
    }
    if (url.startsWith('https://itunes.apple.com/')) {
      if (opts.shows instanceof Error) throw opts.shows;
      return ok({ results: opts.shows ?? [] });
    }
    if (url.endsWith('.rss')) return opts.feed === undefined ? no(404) : { ...ok(null), text: async () => opts.feed! };
    if (feeds instanceof Error) throw feeds;
    return ok(feeds);
  };
  return Object.assign(http, { asked });
}

test('a name in listening: a known artist, album or podcast first, then the one it is found as', async () => {
  const kind = async (...w: Parameters<typeof web>) => (await listenKind('Same', web(...w))).kind;
  const [few, many] = [album('Same', 'X', 2), album('Same', 'X', 40)];
  assert.equal(await kind([few], []), 'music');
  assert.equal(await kind([album('Same Again', 'X', 3)], [feed('Same', 5)]), 'podcast', 'another title is no match');
  assert.equal(await kind([], []), 'artist', 'found nowhere');
  assert.equal(await kind([], [], { shows: [{ collectionName: 'Same', artistName: 'A' }] }), 'podcast', "only on Apple's directory");
  assert.equal(await kind([few], [feed('Same', 900)]), 'podcast');
  assert.equal(await kind([many], [feed('Same', 900)]), 'music');
  assert.equal(await kind([few], [feed('Same', 3)]), 'music');
  assert.equal(await kind([many], [feed('Same', 900)], { artists: [artist('Same', 50_000)] }), 'artist');
  assert.equal(await kind([many], [], { artists: [artist('Same', 700)] }), 'music', 'the known album, not the small artist');
  assert.equal(await kind([few], [feed('Same', 3)], { artists: [artist('Same', 700)] }), 'artist');
  assert.equal(await kind([], [feed('Same', 60)], { artists: [artist('Same', 40)] }), 'podcast', 'more followed than the artist');
  assert.equal(await kind([album('Same', 'Same', 40)], [], { artists: [artist('Same', 700)] }), 'artist', "an artist's album of the same name");
  await assert.rejects(kind([], new Error('fetch failed')), 'never a guess from only some of them');
  await assert.rejects(kind([many], [], { artists: new Error('fetch failed') }));
  const known = web(new Error('busy'), [], { artists: [artist('Same', 50_000)] });
  assert.equal((await listenKind('Same', known)).kind, 'artist', 'a known artist needs no other site');
});

test('"Artist - Album" is that album, when the artist has it; its note is looked up by the two', async () => {
  const http = web([album('Blue Hour', 'Quartet', 1)], [], { artists: [artist('Quartet', 90_000)] });
  assert.deepEqual(await listenKind('Quartet - Blue Hour', http), { kind: 'music', creator: 'Quartet' });
  assert.deepEqual(await listenKind('Blue Hour - Quartet', http), { kind: 'music', creator: 'Quartet' }, 'the album first');
  assert.equal(http.asked.length, 2, 'one search each');
  assert.deepEqual(await listenKind('Someone – Blue Hour', http), { kind: 'artist' }, 'not that artist\'s');
  const note = (creator: string) => `---\ntype: music\ncreator: ${creator}\n---\n`;
  assert.deepEqual(mediaQuery('Media/Quartet - Blue Hour.md', note('Quartet'), 'music', TEXTS.en), { kind: 'music', title: 'Blue Hour', year: undefined, creator: 'Quartet' });
  assert.equal(mediaQuery('Media/Blue Hour - Quartet.md', note('Quartet'), 'music', TEXTS.en).title, 'Blue Hour');
  assert.equal(mediaQuery('Media/Live - Part 2.md', note('Quartet'), 'music', TEXTS.en).title, 'Live - Part 2');
});

test('an artist: photo, page and what Wikipedia says; the far more followed of several, else ambiguous', async () => {
  const q = { kind: 'artist' as const, title: 'Quartet' };
  const wiki = { Quartet: { description: 'Group of four', extract: 'Four of anything.' }, 'Quartet_(band)': { description: 'Portuguese jazz band', extract: 'Quartet is a jazz band.' } };
  assert.deepEqual(await lookUpArtist(q, 'en', web([], [], { artists: [artist('Quartet', 20), artist('Quartet', 9000), artist('Quartets', 99_999)], wiki })), {
    found: { cover: 'https://cdn.example.org/artist/9000/500.jpg', synopsis: 'Quartet is a jazz band.', link: 'https://www.deezer.com/artist/9000' },
  });
  const album = { Quartet: { description: '1999 album by a band', extract: 'An album.' } };
  assert.deepEqual(await lookUpArtist(q, 'pt', web([], [], { artists: [artist('Quartet', 5, { picture_big: 'https://cdn.example.org/artist//500.jpg' })], wiki: album })), {
    found: { cover: undefined, synopsis: undefined, link: 'https://www.deezer.com/artist/5' },
  }, 'no photo, and an article about an album');
  const other = { 'Quartet_(singer)': { title: 'Another Trio', description: 'Music trio', extract: 'Another Trio is a trio.' } };
  const r = await lookUpArtist(q, 'en', web([], [], { artists: [artist('Quartet', 5)], wiki: other }));
  assert.ok('found' in r && r.found.synopsis === undefined, 'an address that leads to another name');
  assert.deepEqual(await lookUpArtist(q, 'en', web([], [], { artists: [artist('Quartet', 20), artist('Quartet', 30)] })), { ambiguous: true });
  assert.deepEqual(await lookUpArtist(q, 'en', web([], [])), { none: true });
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
  assert.deepEqual(await listenKind('Blue Hour', web([album('Blue Hour', 'X', 3)], [], { busy: 2 })), { kind: 'music', creator: 'X' });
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

test("an album's tracks: the earliest of the usual releases, by disc, in its card; asked once", async () => {
  const id = '11111111-2222-3333-4444-555555555555';
  const disc = (titles: string[], format = 'CD', length: number | null = 61_000) => ({ format, tracks: titles.map((title) => ({ title, length })) });
  const releases = [
    { date: '1998', media: [disc(['Early, short'])] },
    { date: '2001-02-03', media: [disc(['One', 'Two'])] },
    { date: '1999-05-01', media: [disc(['One [live]']), disc(['Two']), disc(['A film'], 'DVD-Video')] },
    { date: '1999', media: [disc(['One', 'Two', 'Bonus'])] },
  ];
  let busy = false;
  let asked = 0;
  const http: Http = async (url) => {
    assert.equal(new URL(url).searchParams.get('release-group'), id);
    asked++;
    return { ok: !busy, status: busy ? 503 : 200, json: async () => ({ releases }) };
  };
  assert.deepEqual(await lookUpTracks(id, http), [[{ title: 'One [live]', seconds: 61 }], [{ title: 'Two', seconds: 61 }]]);
  assert.deepEqual(await lookUpTracks(id, async () => ({ ok: true, status: 200, json: async () => ({ releases: [] }) })), []);

  const one = trackLines([[{ title: 'One', seconds: 61 }, { title: 'Two' }]], TEXTS.en);
  assert.deepEqual(one.slice(-3), ['> > [!abstract]+ 🎶 Tracks · 2', '> > 1. One · 1:01', '> > 2. Two'], 'no total without every length');
  assert.match(trackLines([Array.from({ length: 21 }, () => ({ title: 'x', seconds: 60 }))], TEXTS.en)[3], /^> > \[!abstract\]- 🎶 Tracks · 21 · 21 min$/);

  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-tracks-'));
  try {
    await fs.mkdir(path.join(vault, 'Media'));
    const file = path.join(vault, 'Media', 'Blue Hour.md');
    // Its details are all there already: only the tracks are asked for.
    await fs.writeFile(file, `---\ntype: music\ncover: https://example.org/c.jpg\nsynopsis: x\nlink: "https://musicbrainz.org/release-group/${id}"\n---\n%% vault-sync:start card %%\n%% vault-sync:end card %%\nmine\n`);
    const config = { vaultPath: vault, vault: { ...DEFAULT_ROLES, mediaFolder: 'Media' }, language: 'en', tmdbKey: '', igdbKey: '' } as unknown as Config;
    const ctx = { config, io: new VaultIO(false, () => {}), log: { info: () => {}, warn: () => {} }, now: new Date(2026, 11, 21), state: emptyState() } as unknown as Parameters<typeof updateMediaNotes>[0];
    busy = true;
    await updateMediaNotes(ctx, http);
    assert.doesNotMatch(await fs.readFile(file, 'utf8'), /Tracks/);
    busy = false;
    await updateMediaNotes(ctx, http);
    const text = await fs.readFile(file, 'utf8');
    assert.ok(text.includes('> > [!abstract]+ 🎶 Tracks · 2 · 2 min\n> > **Disc 1**\n> >\n> > 1. One'), text);
    assert.ok(text.includes('> >\n> > **Disc 2**\n> >\n> > 1. Two · 1:01\n%% vault-sync:end card %%\nmine\n'), text);
    asked = 0;
    await updateMediaNotes(ctx, http);
    assert.equal(asked, 0);
    assert.equal(await fs.readFile(file, 'utf8'), text);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});

test("an album's cover from Deezer when the archive has none: that album's, by that artist; without Deezer, no cover", async () => {
  const its = (title: string, name: string, n: number) => ({ title, artist: { name }, cover_big: `https://cdn.example.org/cover/${n}/500.jpg` });
  const cover = async (deezer: any[] | Error, covers: boolean | Error = false) => {
    const r = await lookUpAlbum({ kind: 'music', title: 'Blue Hour' }, web([album('Blue Hour', 'Quartet', 1)], [], { deezer, covers }));
    return 'found' in r && r.found.cover;
  };
  const listed = [its('Blue Hour (Encore)', 'Quartet', 1), its('Blue Hour', 'Someone', 2), its('blue hour', 'QUARTET', 3)];
  assert.equal(await cover(listed), 'https://cdn.example.org/cover/3/500.jpg');
  assert.match(String(await cover(listed, true)), /coverartarchive/);
  assert.equal(await cover(listed.slice(0, 2)), undefined);
  assert.equal(await cover([{ ...its('Blue Hour', 'Quartet', 1), cover_big: 'https://cdn.example.org/cover//500.jpg' }]), undefined);
  assert.equal(await cover(new Error('fetch failed')), undefined);
  assert.equal(await cover(listed, new Error('fetch failed')), 'https://cdn.example.org/cover/3/500.jpg', 'the archive down');
  await assert.rejects(cover([], new Error('fetch failed')), 'asked again another day');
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

test("a podcast on Apple's directory, with what its feed says; gpodder.net when it isn't there", async () => {
  const show = (collectionName: string, artistName: string, trackCount: number, more: object = {}) =>
    ({ collectionName, artistName, trackCount, artworkUrl600: `https://art.example.org/${trackCount}.jpg`, primaryGenreName: 'Comédia', feedUrl: 'https://feeds.example.org/a.rss', collectionViewUrl: 'https://podcasts.example.org/1', ...more });
  const find = (shows: any[] | Error, more: object = {}, feeds: any[] | Error = [], feedText?: string) =>
    lookUpPodcast({ kind: 'podcast', title: 'O Serão', ...more }, web([], feeds, { shows, feed: feedText }), 'pt') as Promise<any>;
  const rss = '<rss><channel><title>O Serão</title><link>https://serao.example.org/</link><description><![CDATA[<p>Conversas &agrave; noite &amp; m&uacute;sica.</p>]]></description><item><description>Um</description><itunes:summary>Não</itunes:summary></item></channel></rss>';
  assert.deepEqual(await find([show('O Serão', 'Ana', 90), show('O Serão Perdido', 'Rui', 900)], {}, [], rss), {
    found: { cover: 'https://art.example.org/90.jpg', creator: 'Ana', genre: 'comédia', synopsis: 'Conversas à noite & música.', link: 'https://serao.example.org/' },
  });
  assert.equal((await find([show('O Serão', 'Ana', 90)])).found.link, 'https://podcasts.example.org/1', 'without its feed');
  // A station's name before the title, twice; and one written with other signs.
  assert.equal((await find([show('Rádio Tal - O Serão', 'Rádio Tal', 1400), show('Rádio Tal - O Serão', 'O Serão', 1000), show('O Serão', 'Rui', 100)])).found.creator, 'Rádio Tal');
  assert.equal((await find([show('O Serão', 'Ana', 90), show('O Serao', 'Rui', 80)])).found.creator, 'Ana');
  const two = [show('O Serão', 'Ana', 90), show('O Serão', 'Rui', 80)];
  assert.deepEqual(await find(two), { ambiguous: true });
  assert.equal((await find(two, { creator: 'Rui' })).found.creator, 'Rui');

  assert.equal((await find([], {}, [feed('O Serão', 3)])).found.creator, 'A Studio');
  assert.equal((await find(new Error('fetch failed'), {}, [feed('O Serão', 3)])).found.creator, 'A Studio');
  assert.deepEqual(await find([]), { none: true });
  await assert.rejects(find(new Error('fetch failed')), 'not the same as finding nothing');
  await assert.rejects(find([], {}, new Error('fetch failed')));
});

test('their cards', () => {
  const en = TEXTS.en;
  assert.equal(mediaKind('---\ntype: music\n---\n', en), 'music');
  assert.equal(mediaKind('---\ntipo: podcast\n---\n', TEXTS.pt), 'podcast');
  assert.equal(mediaKind('---\ntipo: Banda\n---\n', TEXTS.pt), 'artist');
  assert.equal(mediaKind('---\ntype: ttrpg\n---\n', en), null);
  assert.deepEqual(cardLines('---\ntype: music\ncreator: Quartet\nyear: 1999\ngenre: jazz\nlink: "https://musicbrainz.org/release-group/x"\n---\n', 'music', en), [
    '> [!info]+ 🎵 Album', '> **Artist:** Quartet', '> **Year:** 1999', '> **Genre:** jazz', '> [MusicBrainz ↗](https://musicbrainz.org/release-group/x)',
  ]);
  assert.deepEqual(cardLines('---\ntype: podcast\ncreator: A Studio\nlink: "https://example.org/show"\n---\n', 'podcast', en), [
    '> [!info]+ 🎙️ Podcast', '> **By:** A Studio', '> [Website ↗](https://example.org/show)',
  ]);
  assert.deepEqual(cardLines('---\ntype: artist\nsynopsis: A jazz band.\nlink: "https://www.deezer.com/artist/5"\n---\n', 'artist', en), [
    '> [!info]+ 🎤 Artist', '> [Deezer ↗](https://www.deezer.com/artist/5)', '>', '> A jazz band.',
  ]);
});
