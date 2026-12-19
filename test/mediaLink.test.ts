// SPDX-License-Identifier: GPL-3.0-or-later
// A media note from a shared link: which links are media, their titles, and the note made (or found).

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { createCaptureNote, importPhoneCaptures, phoneCapturesNote } from '../src/capture.ts';
import type { Config } from '../src/config.ts';
import { Kind, type PageHttp, cleanTitle, mediaLink, pageTitle, slugTitle } from '../src/mediaLink.ts';
import { type State, emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const NOW = new Date(2026, 11, 19, 16, 44);

test('a media link: one address on a known site, with at most a line of other text', () => {
  assert.deepEqual(mediaLink('https://letterboxd.com/film/past-lives-2023/'), { kind: Kind.Film, slug: 'past-lives-2023', url: 'https://letterboxd.com/film/past-lives-2023/' });
  assert.equal(mediaLink('Watched it! https://letterboxd.com/someone/film/arrival-2016/')?.slug, 'arrival-2016', "a member's review of the film");
  assert.deepEqual(mediaLink('https://boxd.it/abc1'), { kind: Kind.Film, url: 'https://boxd.it/abc1' });
  assert.equal(mediaLink('https://app.thestorygraph.com/books/123e4567-e89b')?.kind, Kind.Book);
  assert.equal(mediaLink('https://www.goodreads.com/book/show/12345.Piranesi_Novel')?.slug, 'Piranesi_Novel');
  assert.equal(mediaLink('https://www.goodreads.com/book/show/12345-dune')?.slug, 'dune');
  assert.equal(mediaLink('https://trakt.tv/shows/severance/seasons/2')?.kind, Kind.Series);
  assert.equal(mediaLink('https://app.trakt.tv/movies/dune-2021')?.kind, Kind.Film);
  assert.equal(mediaLink('https://www.themoviedb.org/tv/1399-game-of-thrones')?.slug, 'game-of-thrones');
  assert.equal(mediaLink('https://backloggd.com/games/hades/')?.kind, Kind.Game);
  assert.equal(mediaLink('https://www.igdb.com/games/celeste#about')?.url, 'https://www.igdb.com/games/celeste', 'without its #');

  assert.equal(mediaLink('https://letterboxd.com/someone/'), null, "a member's page isn't a film");
  assert.equal(mediaLink('https://example.com/film/x'), null);
  assert.equal(mediaLink('https://letterboxd.com/film/a/ and https://letterboxd.com/film/b/'), null, 'two links');
  assert.equal(mediaLink('Ideas for the club:\nhttps://letterboxd.com/film/a/\nand more'), null, 'more to say');
  assert.equal(mediaLink(undefined), null);
});

test('a title from a slug, and from a page title without its site', () => {
  assert.deepEqual(slugTitle('past-lives-2023'), { title: 'Past Lives', year: '2023' });
  assert.deepEqual(slugTitle('Piranesi_Novel'), { title: 'Piranesi Novel', year: undefined });
  assert.deepEqual(cleanTitle('Past Lives (2023)', Kind.Film), { title: 'Past Lives', year: '2023', creator: undefined });
  assert.deepEqual(cleanTitle('Piranesi by Susanna Clarke | The StoryGraph', Kind.Book), { title: 'Piranesi', year: undefined, creator: 'Susanna Clarke' });
  assert.equal(cleanTitle('Stand by Me (1986) - Trakt', Kind.Film).title, 'Stand by Me', '"by" splits only a book');
  assert.equal(cleanTitle('Assassin&#39;s Creed | Backloggd', Kind.Game).title, "Assassin's Creed");
  assert.equal(cleanTitle('Arrival &amp; more • Letterboxd', Kind.Film).title, 'Arrival & more');
});

test("a page's title: og:title, else <title>; null when it can't be read", async () => {
  const page = (html: string, ok = true): PageHttp => async () => ({ ok, text: async () => html });
  assert.equal(await pageTitle('https://x', page('<head><meta content="Dune (2021)" property="og:title"><title>Other</title>')), 'Dune (2021)');
  assert.equal(await pageTitle('https://x', page('<title>\n Hades | Backloggd\n</title>')), 'Hades | Backloggd');
  assert.equal(await pageTitle('https://x', page('', false)), null);
  assert.equal(await pageTitle('https://x', async () => { throw new Error('fetch failed'); }), null);
});

// --- On a vault --------------------------------------------------------------------------------------------------

let vault: string;
let config: Config;
let state: State;
const io = () => new VaultIO(false, () => {});
const log = { info() {}, warn() {} };
const write = async (rel: string, text: string) => {
  const f = path.join(vault, ...rel.split('/'));
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, text);
};
const read = (rel: string) => fs.readFile(path.join(vault, ...rel.split('/')), 'utf8');
const TEMPLATE = '---\ntype: \ngenre: \nstatus: want\nstart: \nend: \nrating: \nlink: \n---\n# {{title}}\n\n%% vault-sync:start card %%\n%% vault-sync:end card %%\n';
const noWeb: PageHttp = async () => { throw new Error('no web in tests'); };

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-medialink-'));
  config = { vaultPath: vault, vault: { ...DEFAULT_ROLES, inboxFolder: 'Inbox', mediaFolder: 'Media', mediaTemplate: 'Templates/Media.md', mediaHub: 'Media/Media.md' }, language: 'en' } as unknown as Config;
  state = emptyState();
  await write('Templates/Media.md', TEMPLATE);
  await write('Media/Films/Arrival.md', '---\ntype: film\n---\n# Arrival\n');
  await write('Media/Films/Dune.md', '---\ntype: film\n---\n# Dune\n');
  await write('Media/Books/Dune Messiah.md', '---\ntype: book\nlink: \n---\n# Dune Messiah\n');
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

test('a film link makes a film note next to the other films, from the template, with its link and year', async () => {
  const asked: string[] = [];
  const web: PageHttp = async (url) => (asked.push(url), { ok: true, text: async () => '<meta property="og:title" content="Past Lives (2023)">' });
  const made = await createCaptureNote(config, io(), { text: 'https://boxd.it/abc1' }, NOW, web);
  assert.deepEqual(made, { rel: 'Media/Films/Past Lives.md', what: 'a media note' });
  assert.deepEqual(asked, ['https://boxd.it/abc1']);
  const text = await read('Media/Films/Past Lives.md');
  assert.match(text, /^type: film$/m);
  assert.match(text, /^status: want$/m);
  assert.match(text, /^link: "https:\/\/boxd\.it\/abc1"$/m);
  assert.match(text, /^year: 2023$/m);
  assert.match(text, /^# Past Lives$/m);
  assert.ok(text.includes('%% vault-sync:start card %%'), 'the card, to fill at the refresh');
});

test("the page out of reach: the address's words; a title given wins; a book's author from it; no title at all, the inbox", async () => {
  assert.equal((await createCaptureNote(config, io(), { text: 'https://trakt.tv/shows/the-bear' }, NOW, noWeb))?.rel, 'Media/The Bear.md', 'no series yet: the media folder');
  assert.match(await read('Media/The Bear.md'), /^type: series$/m);
  const made = await createCaptureNote(config, io(), { title: 'Piranesi by Susanna Clarke', text: 'https://app.thestorygraph.com/books/123e4567' }, NOW, noWeb);
  assert.equal(made?.rel, 'Media/Books/Piranesi.md');
  assert.match(await read('Media/Books/Piranesi.md'), /^creator: Susanna Clarke$/m);
  // StoryGraph's address has no title: with its page out of reach, an inbox note, as before.
  assert.equal((await createCaptureNote(config, io(), { text: 'https://app.thestorygraph.com/books/999' }, NOW, noWeb))?.what, 'an inbox note');
  // Not a media link at all.
  assert.deepEqual(await createCaptureNote(config, io(), { text: 'https://example.com/recipes/cake' }, NOW, noWeb), { rel: 'Inbox/example.com – cake.md', what: 'an inbox note' });
});

test('a title with a note already: no second note; its link added when it had none, kept when it had one', async () => {
  const made = await createCaptureNote(config, io(), { text: 'https://www.goodreads.com/book/show/1-dune-messiah' }, NOW, noWeb);
  assert.deepEqual(made, { rel: 'Media/Books/Dune Messiah.md', what: 'the media note there already' });
  assert.match(await read('Media/Books/Dune Messiah.md'), /^link: "https:\/\/www\.goodreads\.com\/book\/show\/1-dune-messiah"$/m);
  await createCaptureNote(config, io(), { text: 'https://app.thestorygraph.com/books/1', title: 'Dune Messiah' }, NOW, noWeb);
  assert.match(await read('Media/Books/Dune Messiah.md'), /goodreads/, 'its link stays');
  assert.equal((await fs.readdir(path.join(vault, 'Media', 'Books'))).length, 1);
});

test('shared on the phone: a media link becomes a media note at the refresh, once', async () => {
  await write(phoneCapturesNote(config), '- {"id":"m1","at":"2026-12-19T15:00:00Z","title":"Hades","text":"https://www.backloggd.com/games/hades/"}\n');
  const run = () => importPhoneCaptures({ config, io: io(), log, now: NOW, state }, noWeb);
  await run();
  assert.match(await read('Media/Hades.md'), /^type: game$/m);
  await fs.rm(path.join(vault, 'Media', 'Hades.md'));
  await run();
  await assert.rejects(read('Media/Hades.md'), 'not made again');
});
