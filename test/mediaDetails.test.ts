// SPDX-License-Identifier: GPL-3.0-or-later
// A media note's details (Open Library, TMDB) and its card, with a fake web: what's asked, what's filled, what's shown.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { TEXTS } from '../src/i18n.ts';
import { type Http, cardLines, fillDetails, lookUpBook, lookUpScreen, mediaQuery, updateMediaNotes } from '../src/mediaDetails.ts';
import { applyFixes, cardEdits, previewFixes } from '../src/settings/fixes.ts';
import { applyInsertions } from '../src/settings/vaultRequirements.ts';
import { checkVault } from '../src/settings/vaultCheck.ts';
import { type State, emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';
import { myRoles, ptHabits } from './helpers.ts';

const pt = TEXTS.pt;
const en = TEXTS.en;

/** A fake web: each address answered by the first route whose pattern it matches; every address asked is kept. */
function fakeWeb(routes: [RegExp, unknown][]): Http & { asked: { url: string; headers: Record<string, string> }[] } {
  const asked: { url: string; headers: Record<string, string> }[] = [];
  const http = (async (url: string, init?: { headers?: Record<string, string> }) => {
    asked.push({ url, headers: init?.headers ?? {} });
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
  const one = fakeWeb([[/openlibrary\.org\/search/, { docs: [EARTHSEA, { ...EARTHSEA, title: 'The Earthsea Quartet', key: '/works/x' }] }]]);
  assert.deepEqual(await lookUpBook({ kind: 'book', title: 'a wizard of earthsea' }, one), {
    found: {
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

test('a film and a series on TMDB: poster, director or creators, year, runtime or seasons, genres; a key or a token', async () => {
  const film = fakeWeb([
    [/search\/movie/, { results: [{ id: 438631, title: 'Duna', original_title: 'Dune', release_date: '2021-09-15', vote_count: 12000 }, { id: 841, title: 'Duna', original_title: 'Dune', release_date: '1984-12-14', vote_count: 3000 }] }],
    [/movie\/438631/, { poster_path: '/d5NXSklXo0qyIYkgV94XAgMIckC.jpg', release_date: '2021-09-15', runtime: 155, genres: [{ name: 'Ficção científica' }, { name: 'Aventura' }], credits: { crew: [{ job: 'Director', name: 'Denis Villeneuve' }, { job: 'Writer', name: 'X' }] } }],
  ]);
  // Two Dunes, neither 10 times the other: ask for the year.
  assert.deepEqual(await lookUpScreen({ kind: 'film', title: 'Dune' }, 'abc123', 'pt', film), { ambiguous: true });
  assert.deepEqual(await lookUpScreen({ kind: 'film', title: 'Dune', year: '2021' }, 'abc123', 'pt', film), {
    found: {
      cover: 'https://image.tmdb.org/t/p/w342/d5NXSklXo0qyIYkgV94XAgMIckC.jpg', creator: 'Denis Villeneuve', year: '2021', runtime: '155',
      seasons: undefined, genre: 'ficção científica, aventura', link: 'https://www.themoviedb.org/movie/438631',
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
    '> <img src="https://image.tmdb.org/t/p/w342/p.jpg" alt="" width="110" align="left">**Realização:** Denis Villeneuve',
    '> **Ano:** 2021 · **Duração:** 155 min',
    '> **Género:** ficção científica',
    '> [TMDB ↗](https://www.themoviedb.org/movie/438631)',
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
  assert.equal(web.asked.length, 1, 'only the note with a card');
  let text = await fs.readFile(file('A Wizard of Earthsea.md'), 'utf8');
  assert.match(text, /^ano: 1968$/m);
  assert.match(text, /^capa: "https:\/\/covers\.openlibrary\.org\/b\/id\/8231432-M\.jpg"$/m);
  assert.ok(text.includes('%% vault-sync:start card %%\n> [!info]+ 📖 Livro\n> <img src="https://covers.openlibrary.org/b/id/8231432-M.jpg" alt="" width="110" align="left">**Autor:** Ursula K. Le Guin\n> **Ano:** 1968 · **Páginas:** 183\n> [Open Library ↗](https://openlibrary.org/works/OL59800W)\n%% vault-sync:end card %%\n\n## O que achei\n'), text);
  assert.equal(await fs.readFile(file('No card.md'), 'utf8'), '---\ntipo: livro\n---\n# No card\n');

  // Corrected by hand: the card follows, and nothing is looked up again.
  await fs.writeFile(file('A Wizard of Earthsea.md'), text.replace('paginas: 183', 'paginas: 200'));
  await run(web);
  assert.equal(web.asked.length, 1);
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
  assert.ok(text.includes('> *Há mais de um «Dune»: escreve o ano (ano) ou o autor (autor) e o NotesBook procura outra vez.*'), text);
  await run(web);
  assert.equal(web.asked.length, 1, 'not asked again for the same');

  await fs.writeFile(file('Dune.md'), text.replace('tipo: filme\n', 'tipo: filme\nano: 2021\n'));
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

test('the vault check offers the card to books, films and series without one; its Fix adds it', async () => {
  await fs.writeFile(file('Dune.md'), '---\ntipo: livro\n---\n# Dune\n');
  await fs.writeFile(file('Hades.md'), '---\ntipo: jogo\n---\n# Hades\n');
  await fs.writeFile(file('Arrival.md'), `---\ntipo: filme\n---\n# Arrival\n${CARD}`);
  const item = (await checkVault(config)).find((i) => i.fix === 'media|card');
  assert.equal(item?.status, 'info');
  const preview = await previewFixes(config, ['media|card']);
  assert.deepEqual(preview.map((p) => p.path), ['Media/Dune.md']);
  const backups = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-backups-'));
  assert.equal((await applyFixes(config, ['media|card'], Object.fromEntries(preview.map((p) => [p.path, p.version])), backups)).ok, true);
  assert.equal(await fs.readFile(file('Dune.md'), 'utf8'), `---\ntipo: livro\n---\n# Dune\n${CARD}`);
  await fs.rm(backups, { recursive: true, force: true });
});
