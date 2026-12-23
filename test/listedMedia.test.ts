// SPDX-License-Identifier: GPL-3.0-or-later
// A media note for each link in the day's lists that has none: its type from the list, and the empty note a click made.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { createListedMedia, lastDays } from '../src/listedMedia.ts';
import { musicBrainzPace } from '../src/listening.ts';
import type { Http } from '../src/mediaDetails.ts';
import { VaultIO } from '../src/vault/io.ts';
import { dayListed, listMediaNow } from '../src/sync.ts';
import { DEFAULT_ROLES, dailyNote } from '../src/vault/roles.ts';

const NOW = new Date(2026, 11, 21, 18, 0);
const TODAY = '2026-12-21';
const TEMPLATE = '---\ntype: \nstatus: want\nstart: \nend: \n---\n# {{title}}\n\n%% vault-sync:start card %%\n%% vault-sync:end card %%\n';

musicBrainzPace.ms = 0;

let vault: string;
let config: Config;
const io = () => new VaultIO(false, () => {});
const logged: string[] = [];
const log = { info: (m: string) => logged.push(m), warn: (m: string) => logged.push(m) };
const file = (rel: string) => path.join(vault, ...rel.split('/'));
const write = async (rel: string, text: string) => {
  await fs.mkdir(path.dirname(file(rel)), { recursive: true });
  await fs.writeFile(file(rel), text);
};
const read = (rel: string) => fs.readFile(file(rel), 'utf8');
const exists = (rel: string) => fs.access(file(rel)).then(() => true, () => false);
const day = (date: string, lists: string) => write(dailyNote(config.vault, date), `---\n${lists}---\n# ${date}\n`);
const noWeb: Http = async () => { throw new Error('no web in tests'); };
/** TMDB as a fake: each search finds the titles given for it. */
const tmdb = (films: string[], series: string[]): Http => async (url) => {
  const q = new URL(url).searchParams.get('query')!;
  const names = url.includes('/search/tv') ? series : films;
  return { ok: true, status: 200, json: async () => ({ results: names.includes(q) ? [{ title: q, name: q }] : [] }) };
};

/** Deezer, MusicBrainz and gpodder.net as a fake: the podcasts and the albums (each by Quartet) there are; no artists. */
const listenWeb = (podcasts: string[], albums: string[] = []): Http => async (url) => {
  const { host, searchParams } = new URL(url);
  const q = searchParams.get('q') ?? '';
  const groups = albums.filter((a) => searchParams.get('query')?.includes(`"${a}"`)).map((title) => ({ id: title, title, 'artist-credit': [{ name: 'Quartet' }], count: 1 }));
  const body = host === 'api.deezer.com' ? { data: [] } : host === 'musicbrainz.org' ? { count: groups.length, 'release-groups': groups } : podcasts.includes(q) ? [{ title: q, subscribers: 9 }] : [];
  return { ok: true, status: 200, json: async () => body };
};

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-listedmedia-'));
  config = { vaultPath: vault, vault: { ...DEFAULT_ROLES, inboxFolder: 'Inbox', mediaFolder: 'Media', mediaTemplate: 'Templates/Media.md', mediaHub: 'Media/Media.md' }, language: 'en', tmdbKey: '' } as unknown as Config;
  logged.length = 0;
  await write('Templates/Media.md', TEMPLATE);
  await write('Media/Films/Arrival.md', '---\ntype: film\n---\n# Arrival\n');
  await write('Media/Series/Severance.md', '---\ntype: series\n---\n# Severance\n');
  await write('Media/Books/Piranesi.md', '---\ntype: book\n---\n# Piranesi\n');
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

test('the last days, oldest first, across a month', () => {
  assert.deepEqual(lastDays('2027-01-02', 3), ['2026-12-31', '2027-01-01', '2027-01-02']);
});

test("a link without a note becomes a media note of its list's type, in progress since the day it's listed", async () => {
  await day('2026-12-20', 'reading:\n  - "[[The Hobbit]]"\n');
  await day(TODAY, 'reading:\n  - "[[The Hobbit]]"\n  - "[[Piranesi]]"\nwatching:\n  - "[[The Bear]]"\nplaying:\n  - "[[Hades]]"\nlistening:\n  - "[[Blue]]"\n  - just some words\n');
  await createListedMedia({ config, io: io(), log, now: NOW }, TODAY, listenWeb([], ['Blue']));

  const hobbit = await read('Media/Books/The Hobbit.md');
  assert.match(hobbit, /^type: book$/m);
  assert.match(hobbit, /^status: reading$/m);
  assert.match(hobbit, /^start: 2026-12-20$/m, 'the first day it was listed');
  assert.match(hobbit, /^# The Hobbit$/m, 'from the template');
  assert.ok(hobbit.includes('%% vault-sync:start card %%'), 'with its card, to fill');
  assert.match(await read('Media/Series/The Bear.md'), /^status: watching$/m, 'watching, with no TMDB key: a series');
  assert.match(await read('Media/Hades.md'), /^type: game$/m, 'no games folder yet: the media folder');
  assert.match(await read('Media/Music/Quartet/Blue.md'), /^type: music$/m);
  assert.equal(await read('Media/Books/Piranesi.md'), '---\ntype: book\n---\n# Piranesi\n', 'a note already there is left alone');
});

test("listening: a podcast when it's found as one; out of reach, it waits that day, then it's an artist", async () => {
  await day('2026-12-15', 'listening:\n  - "[[Old Band - Old Album]]"\n');
  await day('2026-12-20', 'listening:\n  - "[[Old Tune]]"\n  - "[[One - Other]]"\n');
  await day(TODAY, 'listening:\n  - "[[Night Talk]]"\n');
  await createListedMedia({ config, io: io(), log, now: NOW }, TODAY, noWeb);
  assert.equal(await exists('Media/Podcasts/Night Talk.md'), false, 'today: a later refresh asks again');
  assert.equal(await exists('Media/Music/One - Other.md'), false, 'either may be the artist: asked again all week');
  assert.ok(logged.some((l) => l.includes('"One - Other"') && l.includes('no web in tests')), 'and the log says so');
  const artist = await read('Media/Music/Old Tune/Old Tune.md');
  assert.match(artist, /^type: artist$/m);
  assert.doesNotMatch(artist, /^(status|start|end):/m, 'never finished, so never in progress');
  assert.match(artist, /^# Old Tune\n%% vault-sync:start card %%\n%% vault-sync:end card %%\n\n%% vault-sync:start discography %%/m);
  const album = await read('Media/Music/Old Band/Old Band - Old Album.md');
  assert.match(album, /^type: music$/m);
  assert.match(album, /^creator: Old Band$/m);
  assert.match(album, /^status: listened$/m, 'an album is listened to that day, not in progress');
  assert.match(album, /^start: 2026-12-15$/m);
  assert.match(album, /^end: 2026-12-15$/m);
  await fs.writeFile(path.join(vault, 'Templates', 'Artist.md'), '---\ntype: artist\n---\n# {{title}}\nMy own.\n');
  await day(TODAY, 'listening:\n  - "[[Night Talk]]"\n  - "[[New Band]]"\n');
  await createListedMedia({ config, io: io(), log, now: NOW }, TODAY, listenWeb(['Night Talk']));
  assert.equal(await read('Media/Music/New Band/New Band.md'), '---\ntype: artist\n---\n# New Band\nMy own.\n', 'from your own Artist template');
  const note = await read('Media/Podcasts/Night Talk.md');
  assert.match(note, /^type: podcast$/m);
  assert.match(note, /^status: listening$/m);
});

test("listening: an album's artist gets a note too, at once or once the album is looked up", async () => {
  const run = () => createListedMedia({ config, io: io(), log, now: NOW }, TODAY, listenWeb([], ['Blue', 'Green']));
  await day(TODAY, 'listening:\n  - "[[Quartet - Blue]]"\n  - "[[Green]]"\n');
  await run();
  assert.match(await read('Media/Music/Quartet/Quartet - Blue.md'), /^creator: Quartet$/m);
  assert.match(await read('Media/Music/Quartet/Quartet.md'), /^type: artist$/m);
  const green = path.join(vault, 'Media', 'Music', 'Quartet', 'Green.md');
  const looked = async (creator: string) => fs.writeFile(green, `---\ntype: music\ncreator: ${creator}\n---\n`);
  await looked('Duo, Trio');
  await run();
  assert.equal(await exists('Media/Music/Duo/Duo.md'), false, 'two artists, or one with a comma: not guessed');
  await looked('Various Artists');
  await run();
  assert.equal(await exists('Media/Music/Various Artists/Various Artists.md'), false);
  await looked('Trio');
  await run();
  assert.match(await read('Media/Music/Trio/Trio.md'), /^type: artist$/m);
  const mine = await read('Media/Music/Quartet/Quartet.md');
  await run();
  assert.equal(await read('Media/Music/Quartet/Quartet.md'), mine, 'once');
});

test('listening: "Album - Artist" is that album too, and an artist with a note elsewhere gets no second one', async () => {
  await write('Inbox/Blue - Quartet.md', '');
  await write('People/Quartet.md', 'mine');
  await day(TODAY, 'listening:\n  - "[[Blue - Quartet]]"\n');
  await createListedMedia({ config, io: io(), log, now: NOW }, TODAY, listenWeb([], ['Blue']));
  const note = await read('Media/Music/Quartet/Blue - Quartet.md');
  assert.match(note, /^type: music$/m);
  assert.match(note, /^creator: Quartet$/m);
  assert.equal(await exists('Inbox/Blue - Quartet.md'), false, 'the empty note the click made');
  assert.equal(await exists('Media/Music/Quartet/Quartet.md'), false);
});

test('what you listen to: a folder of its own when the other types have one; else the media folder', async () => {
  const make = async (podcasts: string[], albums: string[]) => {
    await day(TODAY, 'listening:\n  - "[[Quartet - Blue]]"\n  - "[[Night Talk]]"\n  - "[[Green]]"\n');
    await createListedMedia({ config, io: io(), log, now: NOW }, TODAY, listenWeb(podcasts, albums));
  };
  // An empty folder made by hand is used, whatever emoji it has.
  await fs.mkdir(path.join(vault, 'Media', '🎧 Podcasts'));
  // Where the other artists are, each in a folder: this one's is there already.
  await write('Media/Bands/Old Band/Old Band.md', '---\ntype: artist\n---\n');
  await write('Media/Bands/Old Band/Old Band - Old Album.md', '---\ntype: music\ncreator: "[[Old Band]]"\n---\n');
  await fs.mkdir(path.join(vault, 'Media', 'Bands', '🎻 quartet'));
  await make(['Night Talk'], ['Blue', 'Green']);
  for (const rel of ['Media/🎧 Podcasts/Night Talk.md', 'Media/Bands/🎻 quartet/Quartet - Blue.md', 'Media/Bands/🎻 quartet/Green.md', 'Media/Bands/🎻 quartet/Quartet.md']) assert.ok(await exists(rel), rel);

  await fs.rm(path.join(vault, 'Media'), { recursive: true });
  await write('Media/Arrival.md', '---\ntype: film\n---\n');
  await make(['Night Talk'], ['Blue', 'Green']);
  for (const rel of ['Media/Night Talk.md', 'Media/Quartet - Blue.md', 'Media/Quartet.md']) assert.ok(await exists(rel), rel);
});

test('watching: a film when TMDB finds it only as a film, else a series', async () => {
  config.tmdbKey = 'fake-tmdb-key';
  await day(TODAY, 'watching:\n  - "[[Past Lives]]"\n  - "[[Shogun]]"\n  - "[[Both Ways]]"\n');
  await createListedMedia({ config, io: io(), log, now: NOW }, TODAY, tmdb(['Past Lives', 'Both Ways'], ['Shogun', 'Both Ways']));
  assert.match(await read('Media/Films/Past Lives.md'), /^type: film$/m);
  assert.match(await read('Media/Series/Shogun.md'), /^type: series$/m);
  assert.match(await read('Media/Series/Both Ways.md'), /^type: series$/m, 'found as both: a series');
});

test("the empty note a click made is replaced; a note with anything in it, or a name in two places, isn't", async () => {
  await write('Inbox/Night Shift.md', '');
  await write('Inbox/Dune.md', 'my thoughts on it\n');
  await write('A/Twice.md', '');
  await write('B/Twice.md', '');
  await day(TODAY, 'watching:\n  - "[[Night Shift]]"\n  - "[[Dune]]"\n  - "[[Twice]]"\n');
  await createListedMedia({ config, io: io(), log, now: NOW }, TODAY, noWeb);

  assert.match(await read('Media/Series/Night Shift.md'), /^status: watching$/m);
  assert.equal(await exists('Inbox/Night Shift.md'), false, 'the empty one is gone: the link finds the new note');
  assert.equal(await read('Inbox/Dune.md'), 'my thoughts on it\n');
  assert.equal(await exists('Media/Series/Dune.md'), false);
  assert.equal(await exists('Media/Series/Twice.md'), false, 'which of the two the link means is unclear');
  assert.ok(logged.some((m) => m.startsWith('Removed Inbox/Night Shift.md')));
});

test('without a media folder, nothing is made', async () => {
  config.vault.mediaFolder = '';
  await day(TODAY, 'reading:\n  - "[[The Hobbit]]"\n');
  await createListedMedia({ config, io: io(), log, now: NOW }, TODAY, noWeb);
  assert.equal(await exists('Media/Books/The Hobbit.md'), false);
});

test("the daily note's in-progress cards: the notes the day's lists name, whatever their status", async () => {
  await write('Media/Books/Piranesi.md', '---\ntype: book\nstatus: read\n---\n# Piranesi\n');
  await write('Media/Films/Arrival.md', '---\ntype: film\nstatus: watching\n---\n# Arrival\n');
  const listed = dayListed('---\nreading:\n  - "[[Piranesi]]"\nmaking:\n  - "[[Scarf]]"\nwatching:\n  - just words\n---\n');
  assert.deepEqual([...listed].sort(), ['piranesi', 'scarf']);
  const media = await listMediaNow({ config, io: io(), log }, listed);
  assert.deepEqual(media?.shown.map((m) => `${m.name} ${m.status}`), ['Piranesi read'], 'finished that day still shows; watching but not listed, no');
  assert.equal(media?.total, 1);
});