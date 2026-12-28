// SPDX-License-Identifier: GPL-3.0-or-later
// A media note's details (Google Books, Open Library, TMDB, IGDB) and its card, with a fake web: what's asked, what's filled, what's shown.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { TEXTS } from '../src/i18n.ts';
import { type Http, cardLines, fillDetails, lookUpBook, lookUpBookAnywhere, lookUpGame, lookUpGoogleBook, lookUpScreen, lookUpTtrpg, mediaQuery, pageDetails, synopsis, updateMediaNotes, wikipediaBook } from '../src/mediaDetails.ts';
import { applyFixes, cardEdits, previewFixes } from '../src/settings/fixes.ts';
import { applyInsertions } from '../src/settings/vaultRequirements.ts';
import { checkVault } from '../src/settings/vaultCheck.ts';
import { type State, emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';
import { myRoles, ptHabits } from './helpers.ts';

const pt = TEXTS.pt;
const en = TEXTS.en;

/** A fake web: each address answered by the first route whose pattern it matches; every address asked is kept. */
function fakeWeb(routes: [RegExp, unknown][]): Http & { asked: { url: string; method: string; headers: Record<string, string>; body?: string }[] } {
  const asked: { url: string; method: string; headers: Record<string, string>; body?: string }[] = [];
  const http = (async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    asked.push({ url, method: init?.method ?? 'GET', headers: init?.headers ?? {}, ...(init?.body !== undefined ? { body: init.body } : {}) });
    const hit = routes.find(([re]) => re.test(url));
    if (!hit) return { ok: false, status: 404, json: async () => ({}) };
    if (hit[1] instanceof Error) throw hit[1];
    return { ok: true, status: 200, json: async () => structuredClone(hit[1]) };
  }) as Http & { asked: typeof asked };
  http.asked = asked;
  return http;
}

const EARTHSEA = { key: '/works/OL59800W', title: 'A Wizard of Earthsea', author_name: ['Ursula K. Le Guin'], first_publish_year: 1968, cover_i: 8231432, number_of_pages_median: 183, edition_count: 120 };

test('a book on Open Library: the one with that title; a far better-known one of two; two alike are ambiguous', async () => {
  const one = fakeWeb([
    [/openlibrary\.org\/search/, { docs: [EARTHSEA, { ...EARTHSEA, title: 'The Earthsea Quartet', key: '/works/x' }] }],
    [/openlibrary\.org\/works\/OL59800W\.json$/, { description: { type: '/type/text', value: 'Ged, a boy with a gift for [magic](https://x), goes to the school on Roke.\r\n\r\n----------\r\nContains:\r\n[1]: https://y' } }],
  ]);
  assert.deepEqual(await lookUpBook({ kind: 'book', title: 'a wizard of earthsea' }, one), {
    found: {
      synopsis: 'Ged, a boy with a gift for magic, goes to the school on Roke.',
      cover: 'https://covers.openlibrary.org/b/id/8231432-M.jpg', creator: 'Ursula K. Le Guin', year: '1968', pages: '183',
      link: 'https://openlibrary.org/works/OL59800W',
    },
  });
  const url = new URL(one.asked[0].url);
  assert.equal(url.searchParams.get('title'), 'a wizard of earthsea');
  assert.match(one.asked[0].headers['User-Agent'], /^NotesBook /);

  const obscure = { ...EARTHSEA, key: '/works/y', author_name: ['Someone'], edition_count: 2 };
  assert.ok('found' in (await lookUpBook({ kind: 'book', title: 'A Wizard of Earthsea' }, fakeWeb([[/search/, { docs: [obscure, EARTHSEA] }]]))));
  const alike = { ...obscure, edition_count: 60 };
  assert.deepEqual(await lookUpBook({ kind: 'book', title: 'A Wizard of Earthsea' }, fakeWeb([[/search/, { docs: [alike, EARTHSEA] }]])), { ambiguous: true });
  // The year settles it.
  assert.ok('found' in (await lookUpBook({ kind: 'book', title: 'A Wizard of Earthsea', year: '1968' }, fakeWeb([[/search/, { docs: [{ ...alike, first_publish_year: 2001 }, EARTHSEA] }]]))));
  assert.deepEqual(await lookUpBook({ kind: 'book', title: 'Nope' }, fakeWeb([[/search/, { docs: [EARTHSEA] }]])), { none: true });
});

test('a book in several entries, or known by the title of a translation', async () => {
  const book = (key: string, title: string, author: string[], edition_count: number, more: object = {}) => ({ key: `/works/${key}`, title, author_name: author, edition_count, ...more });
  const find = (docs: object[], more = {}, all: unknown = { docs }) =>
    lookUpBook({ kind: 'book', title: 'O farol', ...more }, fakeWeb([[/search\.json\?title=/, { docs }], [/search\.json\?q=/, all]]), 'pt') as Promise<any>;
  // The same author, said in other ways, is one book; an entry without one doesn't count.
  const entries = [
    book('a', 'O Farol', ['Rui de Queiroz'], 7, { first_publish_year: 1888 }),
    book('b', 'O farol', ['José Rui de Queirós'], 6, { cover_i: 5 }),
    { key: '/works/c', title: 'O farol', edition_count: 9 },
  ];
  const one = (await find(entries)).found;
  assert.deepEqual([one.creator, one.year, one.cover, one.link], ['Rui de Queiroz', '1888', 'https://covers.openlibrary.org/b/id/5-M.jpg', 'https://openlibrary.org/works/a']);
  const another = book('d', 'O farol', ['Ana Lima'], 4);
  assert.deepEqual(await find([...entries, another]), { ambiguous: true }, 'someone else has one too');
  assert.equal((await find([...entries, another], { creator: 'Lima' })).found.creator, 'Ana Lima');
  // The original's entry has the translation as an edition, with its own cover. Only the search of everything finds it.
  const original = book('o', 'The Lighthouse', ['Mary Example'], 90, { cover_i: 1, first_publish_year: 1927, editions: { docs: [{ title: 'O Farol', cover_i: 2 }] } });
  const translated = (await find([], {}, { docs: [original] })).found;
  assert.deepEqual([translated.creator, translated.year, translated.cover], ['Mary Example', '1927', 'https://covers.openlibrary.org/b/id/2-M.jpg']);
  // That search failing isn't the same as finding nothing: the note is looked up again later.
  await assert.rejects(find([], {}, new Error('fetch failed')), /fetch failed/);
  assert.equal((await find([entries[0]], {}, new Error('fetch failed'))).found.creator, 'Rui de Queiroz');
});

test('a film and a series on TMDB: poster, director or creators, year, runtime or seasons, genres; a key or a token', async () => {
  const film = fakeWeb([
    [/search\/movie/, { results: [{ id: 438631, title: 'Duna', original_title: 'Dune', release_date: '2021-09-15', vote_count: 12000 }, { id: 841, title: 'Duna', original_title: 'Dune', release_date: '1984-12-14', vote_count: 3000 }] }],
    [/movie\/438631\?.*language=en-US/, { overview: 'Paul Atreides travels to Arrakis.' }],
    [/movie\/438631/, { overview: '', poster_path: '/d5NXSklXo0qyIYkgV94XAgMIckC.jpg', release_date: '2021-09-15', runtime: 155, genres: [{ name: 'Ficção científica' }, { name: 'Aventura' }], credits: { crew: [{ job: 'Director', name: 'Denis Villeneuve' }, { job: 'Writer', name: 'X' }] } }],
  ]);
  // Two Dunes, neither 10 times the other: ask for the year.
  assert.deepEqual(await lookUpScreen({ kind: 'film', title: 'Dune' }, 'abc123', 'pt', film), { ambiguous: true });
  assert.deepEqual(await lookUpScreen({ kind: 'film', title: 'Dune', year: '2021' }, 'abc123', 'pt', film), {
    found: {
      cover: 'https://image.tmdb.org/t/p/w342/d5NXSklXo0qyIYkgV94XAgMIckC.jpg', creator: 'Denis Villeneuve', year: '2021', runtime: '155',
      seasons: undefined, genre: 'ficção científica, aventura', synopsis: 'Paul Atreides travels to Arrakis.', link: 'https://www.themoviedb.org/movie/438631',
    },
  });
  const search = new URL(film.asked[0].url);
  assert.equal(search.searchParams.get('api_key'), 'abc123', 'a v3 key in the address');
  assert.equal(search.searchParams.get('language'), 'pt-PT');

  const token = 'eyJ' + 'a'.repeat(80);
  const series = fakeWeb([
    [/search\/tv/, { results: [{ id: 1399, name: 'Game of Thrones', first_air_date: '2011-04-17', vote_count: 20000 }] }],
    [/tv\/1399/, { poster_path: '/p.jpg', first_air_date: '2011-04-17', number_of_seasons: 8, created_by: [{ name: 'David Benioff' }, { name: 'D. B. Weiss' }], genres: [] }],
  ]);
  const r = await lookUpScreen({ kind: 'series', title: 'Game of Thrones' }, token, 'en', series);
  assert.ok('found' in r);
  assert.equal(r.found.creator, 'David Benioff, D. B. Weiss');
  assert.equal(r.found.seasons, '8');
  assert.equal(r.found.runtime, undefined);
  assert.equal(series.asked[0].headers.Authorization, `Bearer ${token}`, 'a token in a header');
  assert.equal(new URL(series.asked[0].url).searchParams.get('api_key'), null);
});

test("what's found fills only the empty properties, quoted where YAML needs it", () => {
  const note = '---\ntipo: livro\ngenero: fantasia\nano: \nlink: \n---\n# A Wizard of Earthsea\n';
  assert.equal(
    fillDetails(note, { cover: 'https://c/1.jpg', creator: 'Ursula K. Le Guin', year: '1968', pages: '183', genre: 'fiction', link: 'https://openlibrary.org/works/1' }, pt),
    '---\ntipo: livro\ngenero: fantasia\nano: 1968\nlink: "https://openlibrary.org/works/1"\ncapa: "https://c/1.jpg"\nautor: Ursula K. Le Guin\npaginas: 183\n---\n# A Wizard of Earthsea\n',
  );
  assert.equal(fillDetails('---\ncapa: mine.jpg\n---\n', { cover: 'https://c/1.jpg' }, pt), null, 'never over a value you wrote');
});

test("the query: the note's name, a year in brackets or the note's year, and its first author", () => {
  assert.deepEqual(mediaQuery('Media/Dune (2021).md', '---\ntipo: filme\n---\n', 'film', pt), { kind: 'film', title: 'Dune', year: '2021', creator: undefined });
  assert.deepEqual(mediaQuery('Media/Dune.md', '---\nyear: 1984\ncreator: "[[David Lynch]], X"\n---\n', 'film', en), { kind: 'film', title: 'Dune', year: '1984', creator: 'David Lynch' });
});

test('the card: the cover beside the details, in the note\'s words; a message; nothing when there is nothing', () => {
  const note = '---\ntipo: filme\ncapa: "https://image.tmdb.org/t/p/w342/p.jpg"\nautor: Denis Villeneuve\nano: 2021\nduracao: 155\ngenero: ficção científica\nlink: "https://www.themoviedb.org/movie/438631"\n---\n';
  assert.deepEqual(cardLines(note, 'film', pt), [
    '> [!info]+ 🎬 Filme',
    '> <img src="https://image.tmdb.org/t/p/w342/p.jpg" alt="" width="110" align="left" style="margin: 0.2em 1em 0.6em 0; border-radius: 6px">**Realização:** Denis Villeneuve',
    '> **Ano:** 2021 · **Duração:** 155 min',
    '> **Género:** ficção científica',
    '> [TMDB ↗](https://www.themoviedb.org/movie/438631)',
  ]);
  // The synopsis, as its own paragraph after the details.
  assert.deepEqual(cardLines(note.replace('---\n', '---\nsinopse: "Uma linguista: e uma nave."\n').replace(/^---\n/, '---\n'), 'film', pt).slice(-2), ['>', '> Uma linguista: e uma nave.']);
  // A game: its developer and platforms, and IGDB's page.
  assert.deepEqual(cardLines('---\ntype: game\ncreator: Supergiant Games\nyear: 2020\nplatforms: PC, Switch\nlink: "https://www.igdb.com/games/hades--1"\n---\n', 'game', en), [
    '> [!info]+ 🎮 Game', '> **Developer:** Supergiant Games', '> **Year:** 2020 · **Platforms:** PC, Switch', '> [IGDB ↗](https://www.igdb.com/games/hades--1)',
  ]);
  assert.deepEqual(cardLines('---\ntype: book\n---\n', 'book', en), []);
  assert.deepEqual(cardLines('---\ntype: film\n---\n', 'film', en, en.mediaCard.needsKey), [
    '> [!info]+ 🎬 Film', '> ', "> *For films and series, set a TMDB key on NotesBook's Apps screen.*",
  ]);
  // A cover that isn't an https address isn't put in HTML.
  assert.ok(!cardLines('---\ntype: book\ncover: \'x" onerror="y\'\nyear: 1\n---\n', 'book', en).join('\n').includes('<img'));
});

test('the vault check adds the card under the title; once', () => {
  const note = '---\ntipo: livro\n---\n# Dune\r\n\r\nGood.\r\n';
  assert.equal(applyInsertions(note, cardEdits(note)), '---\ntipo: livro\n---\n# Dune\r\n%% vault-sync:start card %%\r\n%% vault-sync:end card %%\r\n\r\nGood.\r\n');
  assert.deepEqual(cardEdits(applyInsertions(note, cardEdits(note))), []);
  assert.equal(applyInsertions('---\ntipo: livro\n---\nNo title', cardEdits('---\ntipo: livro\n---\nNo title')), '---\ntipo: livro\n---\n%% vault-sync:start card %%\n%% vault-sync:end card %%\nNo title');
});

// --- On a vault --------------------------------------------------------------------------------------------------

const MEDIA = { mediaFolder: 'Media', mediaHub: 'Media/Media.md', mediaTemplate: 'Templates/Media.md' };
let vault: string;
let config: Config;
let state: State;
const log = { info() {}, warn() {} };
const CARD = '%% vault-sync:start card %%\n%% vault-sync:end card %%\n';

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-mediadetails-'));
  await fs.mkdir(path.join(vault, 'Media'));
  await fs.mkdir(path.join(vault, '.obsidian'));
  config = { vaultPath: vault, vault: { ...myRoles(), ...MEDIA }, habits: ptHabits(), taskLists: [], accounts: [], language: 'pt', tmdbKey: '' } as unknown as Config;
  state = emptyState();
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});
const file = (name: string) => path.join(vault, 'Media', name);
const run = (http: Http, now = new Date(2026, 11, 19, 10)) => updateMediaNotes({ config, io: new VaultIO(false, () => {}), log, now, state }, http);

test('a book note with a card is looked up once, filled, and its card drawn; your corrections show; a new name looks again', async () => {
  await fs.writeFile(file('A Wizard of Earthsea.md'), `---\ntipo: livro\nestado: quero\nano: \n---\n# A Wizard of Earthsea\n${CARD}\n## O que achei\n`);
  await fs.writeFile(file('No card.md'), '---\ntipo: livro\n---\n# No card\n');
  const web = fakeWeb([[/openlibrary\.org\/search/, { docs: [EARTHSEA] }]]);
  await run(web);
  assert.equal(web.asked.length, 5, "only the note with a card: Open Library's search, the work's description and, without one, Google Books and Wikipedia's search (Portuguese, then English)");
  let text = await fs.readFile(file('A Wizard of Earthsea.md'), 'utf8');
  assert.match(text, /^ano: 1968$/m);
  assert.match(text, /^capa: "https:\/\/covers\.openlibrary\.org\/b\/id\/8231432-M\.jpg"$/m);
  assert.ok(text.includes('%% vault-sync:start card %%\n> [!info]+ 📖 Livro\n> <img src="https://covers.openlibrary.org/b/id/8231432-M.jpg" alt="" width="110" align="left" style="margin: 0.2em 1em 0.6em 0; border-radius: 6px">**Autor:** Ursula K. Le Guin\n> **Ano:** 1968 · **Páginas:** 183\n> [Open Library ↗](https://openlibrary.org/works/OL59800W)\n%% vault-sync:end card %%\n\n## O que achei\n'), text);
  assert.equal(await fs.readFile(file('No card.md'), 'utf8'), '---\ntipo: livro\n---\n# No card\n');

  // Corrected by hand: the card follows, and nothing is looked up again.
  await fs.writeFile(file('A Wizard of Earthsea.md'), text.replace('paginas: 183', 'paginas: 200'));
  await run(web);
  assert.equal(web.asked.length, 5);
  text = await fs.readFile(file('A Wizard of Earthsea.md'), 'utf8');
  assert.ok(text.includes('**Páginas:** 200'), text);
});

test("a film: without a key the card says so; ambiguous, it asks for the year; a year looks again; offline, it's tried later", async () => {
  await fs.writeFile(file('Dune.md'), `---\ntipo: filme\n---\n# Dune\n${CARD}`);
  const web = fakeWeb([
    [/search\/movie/, { results: [{ id: 1, title: 'Dune', release_date: '2021-09-15', vote_count: 100 }, { id: 2, title: 'Dune', release_date: '1984-12-14', vote_count: 50 }] }],
    [/movie\/1\?/, { poster_path: '/p.jpg', release_date: '2021-09-15', runtime: 155, credits: { crew: [] } }],
  ]);
  await run(web);
  assert.equal(web.asked.length, 0);
  assert.ok((await fs.readFile(file('Dune.md'), 'utf8')).includes('> *Para filmes e séries, põe uma chave do TMDB no ecrã Apps do NotesBook.*'));

  config.tmdbKey = 'abc123';
  await run(web);
  let text = await fs.readFile(file('Dune.md'), 'utf8');
  assert.ok(text.includes('> *Há mais de um «Dune»: escreve a realização na propriedade «autor» ou o ano em «ano», e o NotesBook procura outra vez.*'), text);
  assert.match(text, /^autor: *$/m, 'the properties it asks for are there, empty');
  assert.match(text, /^ano: *$/m);
  await run(web);
  assert.equal(web.asked.length, 1, 'not asked again for the same');

  await fs.writeFile(file('Dune.md'), text.replace(/^ano: *$/m, 'ano: 2021'));
  await run(web);
  text = await fs.readFile(file('Dune.md'), 'utf8');
  assert.match(text, /^duracao: 155$/m);
  assert.ok(text.includes('**Ano:** 2021 · **Duração:** 155 min') && !text.includes('Há mais de um'), text);

  // No internet: one failure stops this refresh's lookups, and it's tried again hours later.
  await fs.writeFile(file('Arrival.md'), `---\ntipo: filme\n---\n# Arrival\n${CARD}`);
  await fs.writeFile(file('Blade Runner.md'), `---\ntipo: filme\n---\n# Blade Runner\n${CARD}`);
  const down = fakeWeb([[/./, new Error('fetch failed')]]);
  await run(down);
  assert.equal(down.asked.length, 1);
  await run(down, new Date(2026, 11, 19, 11));
  assert.equal(down.asked.length, 2, 'the next one, not the failed one');
  await run(down, new Date(2026, 11, 19, 18));
  assert.equal(down.asked.length, 3);
});

test('the vault check offers the card to books, films, series and games without one; its Fix adds it', async () => {
  await fs.writeFile(file('Dune.md'), '---\ntipo: livro\n---\n# Dune\n');
  await fs.writeFile(file('Hades.md'), '---\ntipo: jogo\n---\n# Hades\n');
  await fs.writeFile(file('Arrival.md'), `---\ntipo: filme\n---\n# Arrival\n${CARD}`);
  const item = (await checkVault(config)).find((i) => i.fix === 'media|card');
  assert.equal(item?.status, 'info');
  const preview = await previewFixes(config, ['media|card']);
  assert.deepEqual(preview.map((p) => p.path), ['Media/Dune.md', 'Media/Hades.md']);
  const backups = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-backups-'));
  assert.equal((await applyFixes(config, ['media|card'], Object.fromEntries(preview.map((p) => [p.path, p.version])), backups)).ok, true);
  assert.equal(await fs.readFile(file('Dune.md'), 'utf8'), `---\ntipo: livro\n---\n# Dune\n${CARD}`);
  await fs.rm(backups, { recursive: true, force: true });
});

test('a synopsis: one paragraph without markup, cut at the end of a sentence', () => {
  assert.equal(synopsis('  A <i>small</i>\n\n[town](https://x).  '), 'A small town.');
  assert.equal(synopsis({ value: 'Text.' }), 'Text.');
  assert.equal(synopsis(''), undefined);
  assert.equal(synopsis(undefined), undefined);
  const long = 'One sentence here. '.repeat(50);
  const cut = synopsis(long)!;
  assert.ok(cut.length <= 600 && cut.endsWith('here.'), cut);
  assert.ok(synopsis('word '.repeat(200))!.endsWith('…'));
});

const HADES = {
  id: 113112, name: 'Hades', summary: 'Defy the god of the dead.', first_release_date: 1600300800, cover: { image_id: 'co39vc' },
  involved_companies: [{ developer: true, company: { name: 'Supergiant Games' } }, { developer: false, company: { name: 'Private Division' } }],
  platforms: [{ abbreviation: 'PC', name: 'PC (Microsoft Windows)' }, { abbreviation: 'Switch', name: 'Nintendo Switch' }, { name: 'Xbox Series X|S' }],
  genres: [{ name: 'Role-playing (RPG)' }, { name: 'Indie' }, { name: 'Adventure' }], url: 'https://www.igdb.com/games/hades--1', total_rating_count: 900,
};

test("a game on IGDB: a token from Twitch, kept until it's nearly expired; the search; the developer and platforms", async () => {
  const web = fakeWeb([
    [/id\.twitch\.tv\/oauth2\/token/, { access_token: 'tok-1', expires_in: 5_000_000, token_type: 'bearer' }],
    [/api\.igdb\.com\/v4\/games/, [HADES, { ...HADES, name: 'Hades II', total_rating_count: 50 }, { ...HADES, name: 'Hades 2', alternative_names: [{ name: 'Hades' }], total_rating_count: 10 }]],
  ]);
  const store: { igdbToken?: { client: string; token: string; expires: string } } = {};
  const now = new Date(2026, 11, 19, 10);
  assert.deepEqual(await lookUpGame({ kind: 'game', title: 'hades' }, 'client-abc:secret-xyz', store, web, now), {
    found: {
      cover: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co39vc.jpg', creator: 'Supergiant Games', year: '2020',
      platforms: 'PC, Switch, Xbox Series X|S', genre: 'role-playing (rpg), indie', synopsis: 'Defy the god of the dead.', link: 'https://www.igdb.com/games/hades--1',
    },
  }, 'Hades II is another name; "Hades 2" also answers to Hades but is far less known');
  const [token, games] = web.asked;
  assert.equal(token.method, 'POST');
  const q = new URL(token.url).searchParams;
  assert.deepEqual([q.get('client_id'), q.get('client_secret'), q.get('grant_type')], ['client-abc', 'secret-xyz', 'client_credentials']);
  assert.equal(games.method, 'POST');
  assert.equal(games.headers['Client-ID'], 'client-abc');
  assert.equal(games.headers.Authorization, 'Bearer tok-1');
  assert.match(games.body!, /^search "hades"; fields [^;]*cover\.image_id[^;]*; where version_parent = null; limit 50;$/);
  assert.deepEqual(store.igdbToken, { client: 'client-abc', token: 'tok-1', expires: new Date(now.getTime() + 5_000_000_000).toISOString() });

  // The token is kept: the next lookup asks IGDB only. Near its end, or for another client, a new one.
  await lookUpGame({ kind: 'game', title: 'Hades' }, 'client-abc:secret-xyz', store, web, now);
  assert.equal(web.asked.filter((a) => a.url.includes('twitch')).length, 1);
  await lookUpGame({ kind: 'game', title: 'Hades' }, 'client-abc:secret-xyz', store, web, new Date(now.getTime() + 4_950_000_000));
  assert.equal(web.asked.filter((a) => a.url.includes('twitch')).length, 2);

  // A quote in the title doesn't break the query; the year and the developer narrow it; nothing is none.
  const quoted = fakeWeb([[/twitch/, { access_token: 't', expires_in: 1e7 }], [/igdb/, []]]);
  assert.deepEqual(await lookUpGame({ kind: 'game', title: 'The "Best" Game' }, 'a:b', {}, quoted, now), { none: true });
  assert.ok(quoted.asked[1].body!.startsWith('search "The  Best  Game";'));
  const two = fakeWeb([[/twitch/, { access_token: 't', expires_in: 1e7 }], [/igdb/, [{ ...HADES, total_rating_count: 100 }, { ...HADES, first_release_date: 1000000000, involved_companies: [{ developer: true, company: { name: 'Other' } }], total_rating_count: 90 }]]]);
  assert.deepEqual(await lookUpGame({ kind: 'game', title: 'Hades' }, 'a:b', {}, two, now), { ambiguous: true });
  assert.equal(('found' in (await lookUpGame({ kind: 'game', title: 'Hades', year: '2020' }, 'a:b', {}, two, now))), true);
  assert.equal(('found' in (await lookUpGame({ kind: 'game', title: 'Hades', creator: 'supergiant' }, 'a:b', {}, two, now))), true);
});

test("a game note: without IGDB's ID and secret the card says so; with them, it's looked up and filled", async () => {
  await fs.writeFile(file('Hades.md'), `---\ntipo: jogo\n---\n# Hades\n${CARD}`);
  const web = fakeWeb([[/twitch/, { access_token: 'tok', expires_in: 5_000_000 }], [/igdb/, [HADES]]]);
  await run(web);
  assert.equal(web.asked.length, 0);
  assert.ok((await fs.readFile(file('Hades.md'), 'utf8')).includes('> *Para jogos, põe o Client ID e o Client Secret do IGDB (uma app da Twitch) no ecrã Apps do NotesBook.*'));
  (config as any).igdbKey = 'client-abc:secret-xyz';
  await run(web);
  const text = await fs.readFile(file('Hades.md'), 'utf8');
  assert.match(text, /^autor: Supergiant Games$/m);
  assert.match(text, /^plataformas: PC, Switch, Xbox Series X\|S$/m);
  assert.match(text, /^sinopse: Defy the god of the dead\.$/m);
  assert.ok(text.includes('> [!info]+ 🎮 Jogo') && text.includes('**Plataformas:** PC, Switch') && text.includes('> Defy the god of the dead.'), text);
  assert.equal(state.igdbToken?.token, 'tok', "the token is kept in the service's state");
});

test("a note looked up before synopses gets one at the next refresh, once; what's written stays", async () => {
  await fs.writeFile(file('A Wizard of Earthsea.md'), `---\ntipo: livro\ncapa: mine.jpg\nano: 1968\n---\n# A Wizard of Earthsea\n${CARD}`);
  state.mediaLookups = { 'Media/A Wizard of Earthsea.md': { query: 'book|A Wizard of Earthsea|1968|', result: 'found', at: '2026-12-01T10:00:00.000Z' } };
  const web = fakeWeb([[/search/, { docs: [EARTHSEA] }], [/works\/OL59800W\.json$/, { description: 'Ged goes to Roke.' }]]);
  await run(web);
  let text = await fs.readFile(file('A Wizard of Earthsea.md'), 'utf8');
  assert.match(text, /^sinopse: Ged goes to Roke\.$/m);
  assert.match(text, /^capa: mine\.jpg$/m);
  assert.equal(web.asked.length, 2);
  await run(web);
  assert.equal(web.asked.length, 2, 'not again');
  // A note with a cover and no synopsis to be found isn't asked again either.
  await fs.writeFile(file('Old.md'), `---\ntipo: livro\ncapa: mine.jpg\n---\n# Old\n${CARD}`);
  await run(web);
  await run(web);
  assert.equal(web.asked.filter((a) => a.url.includes('title=Old')).length, 1);
});

const ed = (over: Record<string, unknown>) => ({ volumeInfo: { title: 'Dune', authors: ['Frank Herbert'], ...over } });

test('a book on Google Books: its editions as one work, the earliest year, an edition in the vault\'s language with a cover', async () => {
  const web = fakeWeb([[/googleapis\.com\/books/, { items: [
    ed({ publishedDate: '2015-03-01', language: 'en', pageCount: 600, imageLinks: { thumbnail: 'http://books.google.com/books/content?id=en1&zoom=1&edge=curl&source=gbs_api' }, description: 'English.', canonicalVolumeLink: 'https://books.google.com/books/about/Dune.html?id=en1' }),
    ed({ publishedDate: '1965', language: 'en' }),
    ed({ title: 'Duna', publishedDate: '2010', language: 'pt' }),
    ed({ publishedDate: '2021-10-01', language: 'pt', pageCount: 712, imageLinks: { thumbnail: 'http://books.google.com/books/content?id=pt1&zoom=1&edge=curl' }, description: '<p>Paul Atreides.</p>', infoLink: 'http://books.google.pt/books?id=pt1' }),
    ed({ title: 'Dune Messiah', publishedDate: '1969' }),
  ] }]]);
  assert.deepEqual(await lookUpGoogleBook({ kind: 'book', title: 'Dune' }, 'pt', web), {
    found: {
      cover: 'https://books.google.com/books/content?id=pt1&zoom=1', creator: 'Frank Herbert', year: '1965', pages: '712',
      synopsis: 'Paul Atreides.', link: 'https://books.google.pt/books?id=pt1',
    },
  });
  assert.equal(new URL(web.asked[0].url).searchParams.get('q'), 'intitle:"Dune"');
  assert.equal((await lookUpGoogleBook({ kind: 'book', title: 'Dune' }, 'en', web) as any).found.synopsis, 'English.', 'in English, the English edition');

  // Two authors with the same title, alike: ambiguous; the author or the year settles it.
  const two = fakeWeb([[/googleapis/, { items: [ed({ publishedDate: '1965' }), ed({ authors: ['Someone Else'], publishedDate: '2001' })] }]]);
  assert.deepEqual(await lookUpGoogleBook({ kind: 'book', title: 'Dune' }, 'en', two), { ambiguous: true });
  assert.equal((await lookUpGoogleBook({ kind: 'book', title: 'Dune', year: '2001' }, 'en', two) as any).found.creator, 'Someone Else');
  assert.equal((await lookUpGoogleBook({ kind: 'book', title: 'Dune', creator: 'Herbert' }, 'en', two) as any).found.creator, 'Frank Herbert');
  assert.match(new URL(two.asked.at(-1)!.url).searchParams.get('q')!, /inauthor:"Herbert"/);
  assert.deepEqual(await lookUpGoogleBook({ kind: 'book', title: 'Nope' }, 'en', two), { none: true });
});

test('a book anywhere: Open Library first; Google Books when Open Library finds nothing or is out of reach; neither, a failure', async () => {
  const q = { kind: 'book' as const, title: 'A Wizard of Earthsea' };
  const google = { items: [ed({ title: 'A Wizard of Earthsea', authors: ['Ursula K. Le Guin'], publishedDate: '1968', pageCount: 205 })] };
  const blocked = fakeWeb([[/openlibrary/, new Error('fetch failed')], [/googleapis/, google]]);
  assert.equal(((await lookUpBookAnywhere(q, 'en', blocked)) as any).found.pages, '205', 'Open Library out of reach: Google');
  const openNone = fakeWeb([[/openlibrary\.org\/search/, { docs: [] }], [/googleapis/, google]]);
  assert.equal(((await lookUpBookAnywhere(q, 'en', openNone)) as any).found.pages, '205', 'Open Library has nothing: Google');
  const open = fakeWeb([[/openlibrary\.org\/search/, { docs: [EARTHSEA] }], [/openlibrary\.org\/works/, { description: 'A boy mage.' }], [/googleapis/, google]]);
  assert.equal(((await lookUpBookAnywhere(q, 'en', open)) as any).found.pages, '183');
  assert.ok(!open.asked.some((a) => a.url.includes('googleapis')), 'Open Library found it, synopsis and cover: Google not asked');
  // Open Library without a description: Google Books gives the synopsis (only what's missing), asked with the author.
  const googleAbout = { items: [ed({ title: 'A Wizard of Earthsea', authors: ['Ursula K. Le Guin'], publishedDate: '1968', pageCount: 205, description: 'Ged, a young wizard.' })] };
  const bare = fakeWeb([[/openlibrary\.org\/search/, { docs: [EARTHSEA] }], [/openlibrary\.org\/works/, {}], [/googleapis/, googleAbout]]);
  const both = ((await lookUpBookAnywhere(q, 'en', bare)) as any).found;
  assert.equal(both.synopsis, 'Ged, a young wizard.');
  assert.equal(both.pages, '183', "the rest stays Open Library's");
  assert.match(both.link, /openlibrary/);
  assert.match(new URL(bare.asked.find((a) => a.url.includes('googleapis'))!.url).searchParams.get('q')!, /inauthor:"Ursula K. Le Guin"/);
  // Google out of reach, or not the same book: Open Library's as it is.
  const noGoogle = fakeWeb([[/openlibrary\.org\/search/, { docs: [EARTHSEA] }], [/openlibrary\.org\/works/, {}], [/googleapis/, new Error('fetch failed')]]);
  assert.equal(((await lookUpBookAnywhere(q, 'en', noGoogle)) as any).found.synopsis, undefined);
  assert.equal(((await lookUpBookAnywhere(q, 'en', noGoogle)) as any).found.pages, '183');
  const noneAnywhere = fakeWeb([[/openlibrary\.org\/search/, { docs: [] }], [/googleapis/, new Error('fetch failed')]]);
  assert.deepEqual(await lookUpBookAnywhere(q, 'en', noneAnywhere), { none: true });
  await assert.rejects(lookUpBookAnywhere(q, 'en', fakeWeb([[/./, new Error('fetch failed')]])), /fetch failed/);
});

test("a site out of reach holds back only its own lookups: the books wait, a film is still looked up", async () => {
  config.tmdbKey = 'abc123';
  await fs.writeFile(file('A Book.md'), `---\ntipo: livro\n---\n# A Book\n${CARD}`);
  await fs.writeFile(file('Another Book.md'), `---\ntipo: livro\n---\n# Another Book\n${CARD}`);
  await fs.writeFile(file('Arrival.md'), `---\ntipo: filme\n---\n# Arrival\n${CARD}`);
  const web = fakeWeb([
    [/googleapis|openlibrary/, new Error('fetch failed')],
    [/search\/movie/, { results: [{ id: 329865, title: 'Arrival', release_date: '2016-11-10', vote_count: 9000 }] }],
    [/movie\/329865/, { poster_path: '/a.jpg', release_date: '2016-11-10', overview: 'Linguistics.', credits: { crew: [] } }],
  ]);
  await run(web);
  assert.equal(web.asked.filter((a) => /Another/.test(decodeURIComponent(a.url))).length, 0, 'the second book waits');
  assert.match(await fs.readFile(file('Arrival.md'), 'utf8'), /^sinopse: Linguistics\.$/m);
});

test("a book's synopsis from Wikipedia: the article its search finds that starts with the title and names the author", async () => {
  const search = { query: { search: [{ title: 'The Long Roads' }, { title: 'The Long Road: New Paths' }, { title: 'Someone (author)' }] } };
  const web = fakeWeb([
    [/en\.wikipedia\.org\/w\/api\.php/, search],
    [/summary\/The_Long_Roads$/, { type: 'standard', description: '1990 film', extract: 'A film by someone else.' }],
    [/summary\/The_Long_Road%3A_New_Paths$/, { type: 'standard', description: '2000 book by Jane Writer', extract: 'The Long Road: New Paths is a book by Jane Writer about roads.' }],
  ]);
  assert.equal(await wikipediaBook('The Long Road', 'Jane Writer', 'en', web), 'The Long Road: New Paths is a book by Jane Writer about roads.');
  const q = new URL(web.asked[0].url).searchParams.get('srsearch');
  assert.equal(q, '"The Long Road" writer');
  assert.ok(!web.asked.some((a) => a.url.includes('Someone')), "an article whose name doesn't start with the title isn't read");
  // Not the author's: nothing. Portuguese first, then English.
  assert.equal(await wikipediaBook('The Long Road', 'Other Person', 'en', web), undefined);
  const pt = fakeWeb([[/pt\.wikipedia\.org\/w\/api\.php/, { query: { search: [] } }], [/en\.wikipedia\.org\/w\/api\.php/, search], [/summary\/The_Long_Road%3A/, { type: 'standard', description: 'book', extract: 'By Jane Writer.' }]]);
  assert.equal(await wikipediaBook('The Long Road', 'Jane Writer', 'pt', pt), 'By Jane Writer.');
  assert.match(pt.asked[0].url, /pt\.wikipedia/);

  // In the book lookup: only when Open Library and Google Books have no synopsis, and only the synopsis.
  const book = { kind: 'book' as const, title: 'A Wizard of Earthsea' };
  const wiki = fakeWeb([
    [/openlibrary\.org\/search/, { docs: [EARTHSEA] }], [/openlibrary\.org\/works/, {}], [/googleapis/, new Error('429')],
    [/en\.wikipedia\.org\/w\/api\.php/, { query: { search: [{ title: 'A Wizard of Earthsea' }] } }],
    [/summary\/A_Wizard_of_Earthsea$/, { type: 'standard', description: '1968 novel by Ursula K. Le Guin', extract: 'A fantasy novel by Ursula K. Le Guin.' }],
  ]);
  const found = ((await lookUpBookAnywhere(book, 'en', wiki)) as any).found;
  assert.equal(found.synopsis, 'A fantasy novel by Ursula K. Le Guin.');
  assert.equal(found.pages, '183');
  const withAbout = fakeWeb([[/openlibrary\.org\/search/, { docs: [EARTHSEA] }], [/openlibrary\.org\/works/, { description: 'From Open Library.' }]]);
  await lookUpBookAnywhere(book, 'en', withAbout);
  assert.ok(!withAbout.asked.some((a) => a.url.includes('wikipedia')), 'a synopsis already: Wikipedia not asked');
});

test("a tabletop game's cover comes from the article with its name, and is never another picture", async () => {
  const page = (title: string, description: string, source?: string) => ({ title, description, ...(source ? { thumbnail: { source } } : {}) });
  const cover = 'https://upload.wikimedia.org/wikipedia/en/0/08/Cover.jpg';
  const asked: string[] = [];
  const web = (direct: object[], searched: object[] = []): Http => async (url) => {
    asked.push(url);
    return { ok: true, status: 200, json: async () => ({ query: { pages: url.includes('generator=search') ? searched : direct } }) };
  };
  const rpg = 'Tabletop role-playing game';
  assert.deepEqual(await lookUpTtrpg('Paper Moons (ttrpg)', web([page('Paper Moons', '1973 film', cover), page('Paper Moons (role-playing game)', rpg, `${cover}?utm_source=x`)])), { found: { cover } });
  assert.equal(asked.length, 1);
  assert.match(decodeURIComponent(asked[0].replace(/\+/g, ' ')), /titles=Paper Moons\|/);
  // Found by searching, with the words that aren't its name.
  assert.deepEqual(await lookUpTtrpg('Paper Moons', web([], [page('Paper Moons Module 3', rpg, cover), page('Paper Moons: The Roleplaying Game', 'Horror role-playing game', cover)])), { found: { cover } });
  // Another game, a video game, a photo of its author, and nothing at all.
  for (const p of [page('Paper Moons Module 3', rpg, cover), page('Paper Moons', 'Role-playing video game', cover), page('Paper Moons', rpg, 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/44/Author.jpg/500px-Author.jpg'), page('Paper Moons', rpg)]) {
    assert.deepEqual(await lookUpTtrpg('Paper Moons', web([p], [p])), { none: true });
  }
});

/** A web of pages and pictures: an address with text is a page, `true` a picture; any other says "not found". */
function pagesWeb(pages: Record<string, string | true>, more: [RegExp, unknown][] = []): Http & { asked: string[] } {
  const asked: string[] = [];
  const http = (async (url: string, init?: { method?: string }) => {
    asked.push(`${init?.method ?? 'GET'} ${url}`);
    const said = pages[url];
    if (said !== undefined) return { ok: true, status: 200, json: async () => ({}), text: async () => String(said) };
    const hit = more.find(([re]) => re.test(url));
    if (hit?.[1] instanceof Error) throw hit[1];
    return hit ? { ok: true, status: 200, json: async () => structuredClone(hit[1]) } : { ok: false, status: 404, json: async () => ({}) };
  }) as Http & { asked: string[] };
  http.asked = asked;
  return http;
}
const NO_BOOKS: [RegExp, unknown][] = [[/openlibrary\.org/, { docs: [] }], [/googleapis/, { items: [] }], [/wikipedia/, { query: { search: [] } }]];
const PAGE = `<meta property="og:title" content="Um rio / A river by Ana Exemplo" /><meta content='https://img.example/a?x=1&amp;y=2' property='og:image'>
<meta property="og:description" content="Um livro d&#39;&#xE1;gua." />`;

test("a page's cover and synopsis: only when its title starts with the note's, and never a synopsis cut short", async () => {
  const at = (html: string, title: string) => pageDetails('https://site.example/1', title, pagesWeb({ 'https://site.example/1': html }));
  assert.deepEqual(await at(PAGE, 'Um rio A river'), { cover: 'https://img.example/a?x=1&y=2', synopsis: "Um livro d'água." });
  assert.deepEqual(await at(PAGE, 'A river'), {}, 'another title');
  assert.deepEqual(await at(PAGE, 'Um ri'), {}, 'part of a word');
  assert.deepEqual(await at('<title>Um rio</title>', 'Um rio'), {});
  assert.deepEqual(await at(PAGE.replace("d&#39;&#xE1;gua.", 'e ...').replace('https://img', 'http://img'), 'Um rio'), { cover: undefined, synopsis: undefined });
  await assert.rejects(pageDetails('https://site.example/2', 'Um rio', pagesWeb({})), /answered 404/);
});

test("a book no site has gets the cover in its link's page; a link written later is read; once", async () => {
  await fs.writeFile(file('Um rio A river.md'), `---\ntipo: livro\nlink: \n---\n# Um rio\n${CARD}`);
  const web = pagesWeb({ 'https://books.example/1': PAGE }, NO_BOOKS);
  await run(web);
  let text = await fs.readFile(file('Um rio A river.md'), 'utf8');
  assert.match(text, /Nada encontrado para «Um rio A river».*«link»/);
  await fs.writeFile(file('Um rio A river.md'), text.replace(/^link: *$/m, 'link: "https://books.example/1"'));
  await run(web);
  text = await fs.readFile(file('Um rio A river.md'), 'utf8');
  assert.match(text, /^capa: "https:\/\/img\.example\/a\?x=1&y=2"$/m);
  assert.match(text, /^link: "https:\/\/books\.example\/1"$/m);
  assert.doesNotMatch(text, /Nada encontrado/);
  const asked = web.asked.length;
  await run(web);
  assert.equal(web.asked.length, asked, 'not again, and a cover just found is not checked');
});

test('a cover no longer at its address is looked for again; with no other, or a site that fails, the note stays', async () => {
  const old = 'https://img.example/old.jpg';
  const note = (cover: string) => `---\ntipo: livro\ncapa: ${cover}\nsinopse: Minha.\nlink: "https://books.example/1"\n---\n# Um rio\n${CARD}`;
  await fs.writeFile(file('Um rio.md'), note(old));
  await run(pagesWeb({}, [[/img\.example/, new Error('no internet')], ...NO_BOOKS]));
  assert.ok((await fs.readFile(file('Um rio.md'), 'utf8')).includes(`capa: ${old}\n`), 'no answer: kept');

  const nothing = pagesWeb({}, NO_BOOKS);
  const later = (days: number) => new Date(2026, 11, 19 + days, 10);
  await run(nothing, later(2));
  const kept = await fs.readFile(file('Um rio.md'), 'utf8');
  assert.ok(kept.includes(`capa: ${old}\n`) && !/Nada encontrado/.test(kept), 'no other: kept as it was written');
  assert.deepEqual(nothing.asked.slice(0, 2), [`HEAD ${old}`, `GET ${old}`]);
  const asked = nothing.asked.length;
  await run(nothing, later(3));
  assert.equal(nothing.asked.length, asked, 'not every day');

  // The books' sites can't be reached: tried again hours later, not in a month.
  await run(pagesWeb({}, [[/openlibrary|googleapis/, new Error('no internet')]]), later(40));
  assert.ok((await fs.readFile(file('Um rio.md'), 'utf8')).includes(`capa: ${old}\n`));
  const found = pagesWeb({ 'https://books.example/1': PAGE }, NO_BOOKS);
  await run(found, later(41));
  const text = await fs.readFile(file('Um rio.md'), 'utf8');
  assert.match(text, /^capa: "https:\/\/img\.example\/a\?x=1&y=2"$/m);
  assert.match(text, /^sinopse: Minha\.$/m);

  // One that is there is only checked.
  await fs.writeFile(file('Um rio.md'), note('https://img.example/there.jpg'));
  const there = pagesWeb({ 'https://img.example/there.jpg': true });
  await run(there, later(42));
  assert.deepEqual(there.asked, ['HEAD https://img.example/there.jpg']);
});

test("a book's cover comes from its link's page first, and the rest from the sites; a podcast's from the sites", async () => {
  const note = (type: string) => `---\ntipo: ${type}\nlink: "https://books.example/1"\n---\n# Um rio\n${CARD}`;
  const book = { ...EARTHSEA, title: 'Um rio', author_name: ['Ana Exemplo'] };
  await fs.writeFile(file('Um rio.md'), note('livro'));
  await run(pagesWeb({ 'https://books.example/1': PAGE }, [[/openlibrary\.org\/search/, { docs: [book] }]]));
  let text = await fs.readFile(file('Um rio.md'), 'utf8');
  assert.match(text, /^capa: "https:\/\/img\.example\/a\?x=1&y=2"$/m);
  assert.match(text, /^paginas: 183$/m);
  assert.match(text, /^autor: Ana Exemplo$/m);

  // The page has none: the site's.
  state = emptyState();
  await fs.writeFile(file('Um rio.md'), note('livro'));
  await run(pagesWeb({}, [[/openlibrary\.org\/search/, { docs: [book] }]]));
  assert.match(await fs.readFile(file('Um rio.md'), 'utf8'), /^capa: "https:\/\/covers\.openlibrary\.org/m);

  // The sites can't be reached: the page's cover is kept all the same.
  state = emptyState();
  await fs.writeFile(file('Um rio.md'), note('livro'));
  await run(pagesWeb({ 'https://books.example/1': PAGE }, [[/openlibrary|googleapis/, new Error('no internet')]]));
  text = await fs.readFile(file('Um rio.md'), 'utf8');
  assert.match(text, /^capa: "https:\/\/img\.example\//m);

  state = emptyState();
  await fs.writeFile(file('Um rio.md'), note('podcast'));
  await run(pagesWeb({ 'https://books.example/1': PAGE }, [[/itunes/, { results: [{ collectionName: 'Um rio', artistName: 'Ana Exemplo', artworkUrl600: 'https://img.example/square.jpg' }] }]]));
  assert.match(await fs.readFile(file('Um rio.md'), 'utf8'), /^capa: "https:\/\/img\.example\/square\.jpg"$/m);
});
