// SPDX-License-Identifier: GPL-3.0-or-later
// Media: the roles, what the vault needs (the media property, the Dataview blocks), and the vault check's ℹ️ for
// titles without a note.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, validateConfig } from '../src/config.ts';
import { TEXTS } from '../src/i18n.ts';
import { applyFixes, previewFixes } from '../src/settings/fixes.ts';
import { checkVault } from '../src/settings/vaultCheck.ts';
import { analyse, applyInsertions, isoDay, mediaBlocks, mediaEdits, mediaType, noteRequirements, plannedInsertions } from '../src/settings/vaultRequirements.ts';
import { myRoles, ptHabits } from './helpers.ts';

const MEDIA = { mediaFolder: '70 🎬 Media', mediaHub: '70 🎬 Media/🎬 Media.md', mediaTemplate: '80 🧩 Templates/Media.md', peopleFolder: '60 👥 Pessoas' };
let vault: string;
let config: Config;

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-media-'));
  await fs.mkdir(path.join(vault, '.obsidian'));
  config = { vaultPath: vault, vault: { ...myRoles(), ...MEDIA }, habits: ptHabits(), taskLists: [], accounts: [] } as unknown as Config;
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

const write = async (rel: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
  await fs.writeFile(path.join(vault, rel), text);
};
const req = (id: string) => noteRequirements(config).find((r) => r.id === id)!;

test('the media roles: off when left out; a folder needs the hub and the template', () => {
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  const off = validateConfig({ ...base, vault: {} }).config!.vault;
  assert.deepEqual([off.mediaFolder, off.mediaHub, off.mediaTemplate, off.peopleFolder], ['', '', '', '']);
  const on = validateConfig({ ...base, vault: MEDIA }).config!.vault;
  assert.deepEqual([on.mediaFolder, on.mediaHub, on.mediaTemplate, on.peopleFolder], Object.values(MEDIA));
  assert.deepEqual(validateConfig({ ...base, vault: { mediaFolder: 'Media' } }).errors.map((e) => e.field), ['vault.mediaHub', 'vault.mediaTemplate']);
});

test("with media on, the daily template needs the day's media lists (reading, watching, playing, listening), and nothing about media without them", () => {
  for (const key of ['reading', 'watching', 'playing', 'listening']) assert.ok(req('daily-template').properties.some((p) => p.key === key && p.value === '[]'), key);
  assert.ok(!req('daily-template').properties.some((p) => p.key === 'media'), 'the older list is no longer asked for');
  config.vault.mediaFolder = '';
  assert.ok(!req('daily-template').properties.some((p) => ['media', 'reading', 'watching'].includes(p.key)));
  assert.equal(noteRequirements(config).find((r) => r.id.startsWith('media')), undefined);
});

test("a title's note lists its days and the people linked on them; the hub, this week's and this month's", () => {
  const { days, week, month } = mediaBlocks(config.vault);
  assert.deepEqual(days.lines, [
    '',
    '## 📅 Dias',
    '```dataview',
    'TABLE WITHOUT ID file.link AS "Dia", filter(file.outlinks, (l) => startswith(meta(l).path, "60 👥 Pessoas/")) AS "Com quem"',
    'FROM "50 📔 Diário"',
    'WHERE contains(filter(flat(list(media, reading, watching, playing, listening)), (x) => x), this.file.link)',
    'SORT file.day ASC',
    '```',
  ]);
  assert.ok(week.lines.includes('WHERE length(filter(flat(list(media, reading, watching, playing, listening)), (x) => x)) > 0 AND file.day >= date(today) - dur(6 days)'));
  assert.ok(month.lines.includes('WHERE length(filter(flat(list(media, reading, watching, playing, listening)), (x) => x)) > 0 AND file.day.year = date(today).year AND file.day.month = date(today).month'));
  assert.match(mediaBlocks({ ...config.vault, peopleFolder: '' }).days.lines[3], /filter\(file\.outlinks, \(l\) => !contains\(filter\(flat\(list\(media, reading, watching, playing, listening\)\), \(x\) => x\), l\)\) AS "Com quem"/, 'no people folder: the other links');
});

test("the fix adds the block at the end of the user's Media template, once", () => {
  const mine = '---\ntipo: \nestado: quero\n---\n# {{title}}\n\n## O que achei\n';
  const r = req('media-template');
  assert.equal(analyse(r, mine).missingBlocks.length, 1);
  const [x] = plannedInsertions(r, mine, { blocks: true })!;
  const fixed = mine.slice(0, x.at) + x.text + mine.slice(x.at);
  assert.ok(fixed.startsWith(mine + '\n## 📅 Dias\n```dataview\n'), fixed);
  assert.equal(analyse(r, fixed).missingBlocks.length, 0);
  assert.equal(plannedInsertions(r, fixed, { blocks: true }), null);
  // A hub that doesn't exist is created with the accounts' markers and both blocks.
  assert.match(req('media-hub').create!, /^# 🎬 Media\n\n## As minhas contas\n%% vault-sync:start accounts %%\n%% vault-sync:end accounts %%\n\n## 📅 Esta semana\n```dataview\n[\s\S]*\n## ▶️ Agora\n[\s\S]*\n## 📋 Quero\n[\s\S]*\n## 🗓️ Este mês\n```dataview\n[\s\S]*\n## ⭐ Acabados este ano\n[\s\S]*\n## 🗂️ Por tipo\n```dataview\n/);
});

test("the hub lists the media notes by status: now (any medium), wanted, finished this year; in the template's words", () => {
  const pt = mediaBlocks(config.vault);
  assert.ok(pt.now.lines.includes('WHERE contains(list("a ler", "a ver", "a jogar", "a ouvir"), estado)'));
  assert.ok(pt.now.lines.includes('FROM "70 🎬 Media"'));
  assert.ok(pt.want.lines.includes('WHERE estado = "quero"'));
  const en = mediaBlocks(config.vault, TEXTS.en);
  assert.ok(en.finished.lines.includes('WHERE contains(list("read", "watched", "played", "listened"), status) AND end AND end.year = date(today).year'));
  assert.ok(en.finished.lines.includes('SORT end DESC'));
  // The index: every title with a type, by type; in each, the ones you're on first, then the wanted, then the rest.
  assert.deepEqual(en.byType.lines.slice(3), [
    'TABLE WITHOUT ID key AS "Type", map(rows, (r) => link(r.file.path, choice(r.type = "music" and r.creator, replace(replace(r.file.name, " - " + r.creator, ""), r.creator + " - ", ""), r.file.name))) AS "Title", rows.genre AS "Genre", rows.status AS "Status", rows.rating AS "Rating"',
    'FROM "70 🎬 Media"',
    'WHERE type',
    'SORT choice(contains(list("reading", "watching", "playing", "listening"), status), 0, choice(status = "want", 1, 2)) ASC, file.name ASC',
    'GROUP BY type',
    'SORT key ASC',
    '```',
  ]);
  assert.ok(pt.byType.lines.includes('GROUP BY tipo'));
  // The template says what its properties take, and has a place for your own words above the days.
  const template = req('media-template').create!;
  assert.match(template, /^---\ntipo: \ngenero: \nestado: quero\ninicio: \nfim: \navaliacao: \nlink: \n---\n# \{\{title\}\}\n%% vault-sync:start card %%\n%% vault-sync:end card %%\n\n%% tipo: livro, filme[^\n]*%%\n\n## O que achei\n\n## 📅 Dias\n/);
});

test('known type words become the fixed types; dd/mm/yyyy days become YYYY-MM-DD', () => {
  const en = TEXTS.en;
  assert.deepEqual(['Movie', '"TV Show"', 'Poetry', 'Video game', 'Album', 'zine', 'guide', ''].map((v) => mediaType(v, en)), ['film', 'series', 'book', 'game', 'music', null, null, null]);
  assert.equal(mediaType('Filme', TEXTS.pt), 'filme');
  // Tabletop roleplaying games are their own type; "game" stays a video game (or a board game).
  assert.deepEqual(['TTRPG', 'RPG de mesa', 'Tabletop RPG', 'role-playing game', 'Jogo', 'Música', 'outro'].map((v) => mediaType(v, TEXTS.pt)), ['rpg', 'rpg', 'rpg', 'rpg', 'jogo', 'música', 'outro']);
  assert.deepEqual(['rpg', 'Board game', 'Podcast'].map((v) => mediaType(v, en)), ['ttrpg', 'game', 'podcast']);
  assert.deepEqual(['16/12/2026', '1.2.2027', '31/02/2026', '2026-12-16', '12/2026'].map(isoDay), ['2026-12-16', '2027-02-01', null, null, null]);
});

test('a type word that says more than the type (Poetry) stays as the genre; the template gets genre', () => {
  const en = TEXTS.en;
  const fix = (text: string, isTemplate = false) => applyInsertions(text, mediaEdits(text, en, isTemplate));
  assert.equal(fix('---\ntype: Poetry\nstatus: read\n---\n'), '---\ntype: book\ngenre: poetry\nstatus: read\n---\n');
  assert.equal(fix('---\r\ntype: Poetry\r\ngenre: \r\n---\r\n'), '---\r\ntype: book\r\ngenre: poetry\r\n---\r\n', 'an empty genre is filled (Windows line endings)');
  assert.equal(fix('---\r\ntype: Poetry\r\n---\r\n'), '---\r\ntype: book\r\ngenre: poetry\r\n---\r\n');
  assert.equal(fix('---\ntype: Poetry\ngenre: sonnets\n---\n'), '---\ntype: book\ngenre: sonnets\n---\n', 'a genre already there stays');
  assert.equal(fix('---\ntype: Movie\n---\n'), '---\ntype: film\n---\n', 'Movie says nothing more than film');
  // An older Media template: genre is a property it needs (the Fix adds it), and its values line isn't added twice.
  config.language = 'en';
  assert.deepEqual(analyse(req('media-template'), '---\ntype: \n---\n# {{title}}\n').missingProperties.map((p) => p.key), ['genre']);
  assert.deepEqual(mediaEdits('---\ntype: \n---\n# {{title}}\n\n%% type: book, film or other %%\n', en, true), [], "a line of the user's own stays");
  // NotesBook's own older line (no games, no TTRPGs) becomes the current one, in the template only.
  const old = '%% type: book, film, series, game, music or other · genre: anything (poetry, horror…) · status: want %%';
  assert.equal(fix(`---\r\ntype: \r\ngenre: \r\n---\r\n# {{title}}\r\n\r\n${old}\r\n\r\n## What I thought\r\n`, true),
    `---\r\ntype: \r\ngenre: \r\n---\r\n# {{title}}\r\n\r\n${en.mediaHint}\r\n\r\n## What I thought\r\n`);
  assert.deepEqual(mediaEdits(`---\ntype: \ngenre: \n---\n# {{title}}\n\n${en.mediaHint}\n`, en, true), [], 'the current one stays');
  assert.deepEqual(mediaEdits(`---\ntype: book\ngenre: \n---\n# Dune\n\n${old}\n`, en), [], "a note's copy stays");
});

test('the media Fix sets known types and dates in the media notes, and the hint in the template; nothing else', async () => {
  const note = (type: string, start: string, end: string) => `---\ntipo: ${type}\nestado: visto\ninicio: ${start}\nfim: ${end}\navaliacao: "5"\nlink: \n---\n# X\n\n## O que achei\nBom.\n`;
  await write('70 🎬 Media/Dune.md', note('Movie', '14/12/2026', '16/12/2026'));
  await write('70 🎬 Media/Séries/Severance.md', note('"TV Show"', '', ''));
  await write('70 🎬 Media/Zine.md', note('zine', '2026-12-01', ''));
  await write('70 🎬 Media/🎬 Media.md', '---\ntipo: Movie\n---\n# 🎬 Media\n');
  await write('80 🧩 Templates/Media.md', '---\ntipo: \nestado: quero\n---\n# {{title}}\n\n## O que achei\n');

  const items = await checkVault(config);
  assert.ok(items.some((i) => i.fix === 'media|update'));
  assert.match(items.find((i) => i.title === 'Media notes have a type the hub knows')!.detail!, /^"zine": /);
  const preview = await previewFixes(config, ['media|update']);
  assert.deepEqual(preview.map((p) => p.path).sort(), ['70 🎬 Media/Dune.md', '70 🎬 Media/Séries/Severance.md', '80 🧩 Templates/Media.md']);
  const r = await applyFixes(config, ['media|update'], Object.fromEntries(preview.map((p) => [p.path, p.version])), path.join(vault, '.backups'));
  assert.equal(r.ok, true);
  const read = (rel: string) => fs.readFile(path.join(vault, rel), 'utf8');
  assert.equal(await read('70 🎬 Media/Dune.md'), note('filme', '2026-12-14', '2026-12-16'));
  assert.equal(await read('70 🎬 Media/Séries/Severance.md'), note('série', '', ''));
  assert.equal(await read('70 🎬 Media/Zine.md'), note('zine', '2026-12-01', ''), 'an unknown type is left for you');
  assert.equal(await read('70 🎬 Media/🎬 Media.md'), '---\ntipo: Movie\n---\n# 🎬 Media\n', 'the hub is not a media note');
  assert.equal(await read('80 🧩 Templates/Media.md'), `---\ntipo: \nestado: quero\n---\n# {{title}}\n\n${TEXTS.pt.mediaHint}\n\n## O que achei\n`);
  assert.ok(!(await checkVault(config)).some((i) => i.fix === 'media|update'));
});

test('the vault check lists media links without a note, as information', async () => {
  await write('50 📔 Diário/2026/12/2026-12-05.md', '---\nmedia:\n  - "[[Dune]]"\n  - "[[Severance|a série]]"\n  - Podcast\n---\n');
  await write('50 📔 Diário/2026/12/2026-12-06.md', '---\nmedia: ["[[Dune]]", "[[70 🎬 Media/Livros/Arrival]]"]\n---\n');
  await write('70 🎬 Media/Filmes/Dune.md', '');
  await write('00 📥 Inbox/x.md', '---\nmedia: ["[[Fora do diário]]"]\n---\n');
  const item = (await checkVault(config)).find((i) => /media/i.test(i.title) && i.title.includes('note'))!;
  assert.equal(item.status, 'info');
  assert.equal(item.title, "2 titles in the daily notes' media have no note yet");
  assert.match(item.detail!, /^Severance, 70 🎬 Media\/Livros\/Arrival\. /);
  await write('70 🎬 Media/Séries/Severance.md', '');
  await write('70 🎬 Media/Livros/Arrival.md', '');
  assert.equal((await checkVault(config)).find((i) => /media/i.test(i.title) && i.title.includes('note'))!.status, 'ok');
});
