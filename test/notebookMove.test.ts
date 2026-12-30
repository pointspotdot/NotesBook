// SPDX-License-Identifier: GPL-3.0-or-later
// One note's name and place: renamed, moved, archived and put back, with the links to it following.
import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { NoteLinks } from '../src/noteLinks.ts';
import { finishMove, renameDivider } from '../src/notebookFolders.ts';
import { archiveNote, moveNoteTo, noteFolders, placeOf, putNoteBack, renameNote, staysPut } from '../src/notebookMove.ts';
import { NoteEditor } from '../src/noteEditor.ts';
import { emptyState, loadState, saveState } from '../src/state.ts';

const NOW = new Date(2026, 11, 23, 12);
let dir: string;
let vault: string;
let configPath: string;
let tools: { configPath: string; editor: NoteEditor };
const c = () => loadConfig(configPath);
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const there = (note: string) => existsSync(path.join(vault, note));

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-move-'));
  vault = path.join(dir, 'vault');
  configPath = path.join(dir, 'config.json');
  await write('Crafts/Scarf.md', '---\nstatus: active\n---\n# 🧣 Scarf\n\n![](./img/a.png) [[Wool]] [w](../Ideas/Wool.md)\n');
  await write('Crafts/img/a.png');
  await write('Crafts/Winter/Hat.md');
  await write('Ideas/Wool.md');
  await write('Daily/2026-12-01.md', '---\r\nmaking:\r\n  - "[[Scarf]]"\r\n---\r\nKnitted [[scarf|it]] and ![[Crafts/Scarf.md#Rows]].\r\n');
  await write('Templates/Daily.md');
  await fs.writeFile(configPath, JSON.stringify({ vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', accounts: [], taskLists: [], homeLinks: [] }));
  tools = { configPath, editor: new NoteEditor(vault, path.join(dir, 'state', 'note-copies')) };
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('each way of linking to a note follows it, and doing it again changes nothing', () => {
  const files = ['B/New name.md', 'A/Other.md', 'Old.png', 'C/a.md'];
  const links = new NoteLinks(files, { from: 'A/Old.md', to: 'B/New name.md' });
  const cases: [string, string][] = [
    ['[[Old]] ![[old#Part|x]] [[Old\\|in a table]] [[A/Old]] [[A/Old.md|x]]', '[[New name]] ![[New name#Part|x]] [[New name\\|in a table]] [[B/New name]] [[B/New name.md|x]]'],
    ['[a](A/Old.md) [b](<Old.md#Part>) [c](../A/Old.md#x) [d](Old)', '[a](B/New%20name.md) [b](<New name.md#Part>) [c](B/New%20name.md#x) [d](New%20name)'],
    ['obsidian://open?vault=v&file=A%2FOld obsidian://open?file=Old%23Part', 'obsidian://open?vault=v&file=B%2FNew%20name obsidian://open?file=New%20name%23Part'],
    ['```dataview\nLIST FROM "A/Old"\nWHERE x = "Old"\n```', '```dataview\nLIST FROM "B/New name"\nWHERE x = "Old"\n```'],
    ['```tasks\npath includes A/Old.md\n```', '```tasks\npath includes B/New name.md\n```'],
    // Other notes, files and addresses stay.
    ['[[Other]] [[Older]] ![[Old.png]] [x](https://a.example/Old.md) [[#Old]] Old "A/Old"', '[[Other]] [[Older]] ![[Old.png]] [x](https://a.example/Old.md) [[#Old]] Old "A/Old"'],
  ];
  for (const [a, b] of cases) {
    assert.equal(links.text(a, 'C/a.md'), b);
    assert.equal(links.text(b, 'C/a.md'), b, 'again');
  }
  assert.equal(links.canvas('{"file":"A/Old.md","text":"[[Old]] [[Old\\\\|x]]"}'), '{"file":"B/New name.md","text":"[[New name]] [[New name\\\\|x]]"}');
});

test('with two notes of the same name, a link goes on leading to the same one', () => {
  // [[Log]] near A leads to A/Log; the other one is linked by its whole path once A/Log isn't alone.
  const away = new NoteLinks(['C/Long folder/Log.md', 'B/Log.md', 'A/x.md', 'B/y.md'], { from: 'A/Log.md', to: 'C/Long folder/Log.md' });
  assert.equal(away.text('[[Log]]', 'A/x.md'), '[[C/Long folder/Log]]');
  assert.equal(away.text('[[Log]]', 'B/y.md'), '[[Log]]');
  // Another note gets the name of one that was linked by its name alone.
  const mixed = new NoteLinks(['A/Log.md', 'Long/Log.md', 'A/x.md'], { from: 'A/Old.md', to: 'A/Log.md' });
  assert.equal(mixed.text('[[Log]] [[Old]]', 'A/x.md'), '[[Long/Log]] [[A/Log]]');
  assert.equal(mixed.text('[[Long/Log]] [[A/Log]]', 'A/x.md'), '[[Long/Log]] [[A/Log]]');
});

test('another name: the links, the heading and what the service remembers follow; nothing is written over', async () => {
  await saveState(c().stateDir, { ...emptyState(), mediaDates: { 'Crafts/Scarf.md': { start: '2026-12-01' } } } as any);
  const before = await fs.readFile(configPath, 'utf8');
  assert.deepEqual(await renameNote(c(), { note: 'Crafts/Scarf.md', name: 'Blue scarf' }, tools, NOW), { folder: 'Crafts/Blue scarf.md', links: 1, left: [] });
  assert.equal(await read('Crafts/Blue scarf.md'), '---\nstatus: active\n---\n# 🧣 Blue scarf\n\n![](./img/a.png) [[Wool]] [w](../Ideas/Wool.md)\n');
  assert.equal(await read('Daily/2026-12-01.md'), '---\r\nmaking:\r\n  - "[[Blue scarf]]"\r\n---\r\nKnitted [[Blue scarf|it]] and ![[Crafts/Blue scarf.md#Rows]].\r\n');
  assert.deepEqual(Object.keys((await loadState(c().stateDir)).mediaDates!), ['Crafts/Blue scarf.md']);
  assert.equal(await fs.readFile(configPath, 'utf8'), before, 'the settings say nothing of it, so they stay');
  assert.ok(!there('Crafts/Scarf.md') && !existsSync(path.join(c().stateDir, 'folder-move.json')));

  // Only a capital: the same file.
  assert.equal((await renameNote(c(), { note: 'Crafts/Blue scarf.md', name: 'Blue Scarf' }, tools, NOW)).folder, 'Crafts/Blue Scarf.md');
  assert.ok((await fs.readdir(path.join(vault, 'Crafts'))).includes('Blue Scarf.md'));

  await write('Crafts/Glove.md', 'mine');
  const rename = (name: unknown, note = 'Crafts/Blue Scarf.md') => renameNote(c(), { note, name }, tools, NOW);
  await assert.rejects(rename('glove'), /already a note/);
  assert.equal(await read('Crafts/Glove.md'), 'mine');
  for (const bad of ['a/b', 'a#b', 'end.', 'con', '../x', '.x']) await assert.rejects(rename(bad), /can’t have this name/, bad);
  await assert.rejects(rename('  '), /Give the note a name/);
  for (const gone of ['Crafts/No.md', '../x.md', 'Crafts/img/a.png', '.obsidian/x.md']) await assert.rejects(rename('x', gone), /not in the vault/, gone);
});

test('another folder: what the note links to still opens, and a name that is taken stops it', async () => {
  const folders = await noteFolders(c());
  assert.deepEqual(folders.find((d) => d.folder === 'Crafts')?.inside.map((f) => [f.folder, f.deep]), [['Crafts/img', 0], ['Crafts/Winter', 0]]);
  assert.ok(!folders.some((d) => d.folder === 'Templates'));
  assert.equal((await moveNoteTo(c(), { note: 'Crafts/Scarf.md', folder: 'Crafts/Winter' }, tools, NOW)).folder, 'Crafts/Winter/Scarf.md');
  assert.match(await read('Crafts/Winter/Scarf.md'), /# 🧣 Scarf\n\n!\[\]\(Crafts\/img\/a\.png\) \[\[Wool\]\] \[w\]\(Ideas\/Wool\.md\)/);
  assert.match(await read('Daily/2026-12-01.md'), /\[\[Scarf\]\]"[^]*\[\[scarf\|it\]\] and !\[\[Crafts\/Winter\/Scarf\.md#Rows\]\]/);
  await write('Ideas/Scarf.md', 'another');
  await assert.rejects(moveNoteTo(c(), { note: 'Crafts/Winter/Scarf.md', folder: 'Ideas' }, tools, NOW), /already a note/);
  await assert.rejects(moveNoteTo(c(), { note: 'Crafts/Winter/Scarf.md', folder: 'Templates' }, tools, NOW), /not in the vault/);
  await assert.rejects(moveNoteTo(c(), { note: 'Crafts/Winter/Scarf.md', folder: '..' }, tools, NOW), /not in the vault/);
});

test('to the Archive and back, also after its divider or the note itself got another name', async () => {
  await write('Archive/Scarf.md', 'an older one');
  assert.equal((await archiveNote(c(), { note: 'Crafts/Scarf.md' }, tools, NOW)).folder, 'Archive/Scarf 2.md');
  assert.deepEqual(await placeOf(c(), 'Archive/Scarf 2.md', NOW), { stays: false, day: false, archived: true, from: 'Crafts/Scarf.md' });
  assert.match(await read('Daily/2026-12-01.md'), /\[\[Scarf 2\]\]/);
  await assert.rejects(archiveNote(c(), { note: 'Archive/Scarf 2.md' }, tools, NOW), /already/);
  // One that was put there by hand.
  assert.equal((await placeOf(c(), 'Archive/Scarf.md', NOW)).from, null);
  assert.deepEqual(await Promise.all(['Inner/Runes/Fehu.md', 'Inner/Tarot/Cups/Ace of Cups.md', 'Inner/Tarot/Readings/One.md', 'Inner/Study/Fehu.md'].map(async (n) => (await placeOf(c(), n, NOW)).drawn)), [true, true, undefined, undefined]);
  await assert.rejects(putNoteBack(c(), { note: 'Archive/Scarf.md' }, tools, NOW), /doesn’t know/);

  await renameDivider(c(), { folder: 'Crafts', name: 'Makes' }, tools);
  assert.equal((await placeOf(c(), 'Archive/Scarf 2.md', NOW)).from, 'Makes/Scarf.md');
  assert.equal((await putNoteBack(c(), { note: 'Archive/Scarf 2.md' }, tools, NOW)).folder, 'Makes/Scarf.md');
  assert.match(await read('Daily/2026-12-01.md'), /!\[\[Makes\/Scarf\.md#Rows\]\]/);

  await archiveNote(c(), { note: 'Makes/Scarf.md' }, tools, NOW);
  await renameNote(c(), { note: 'Archive/Scarf 2.md', name: 'Old scarf' }, tools, NOW);
  assert.equal((await placeOf(c(), 'Archive/Old scarf.md', NOW)).from, 'Makes/Old scarf.md');
  await fs.rename(path.join(vault, 'Makes'), path.join(vault, 'Elsewhere'));
  await assert.rejects(putNoteBack(c(), { note: 'Archive/Old scarf.md' }, tools, NOW), /not there any more/);
  assert.ok(there('Archive/Old scarf.md'));
});

test('what is found by its name and place keeps them', async () => {
  await write('Games/Lantern/Lantern.md', '---\nsystem: Lantern\n---\n');
  await write('Games/Lantern/Session.md');
  const stays = async (note: string) => staysPut(c(), note, NOW);
  for (const note of ['Daily/2026-12-01.md', 'Templates/Daily.md', 'Templates/Mine.md', 'Habits.md', 'Home.md', 'Health/2026-12 Health.md', 'Media/Media.md', 'Games/Lantern/Lantern.md']) assert.equal(await stays(note), true, note);
  for (const note of ['Crafts/Scarf.md', 'Daily/A thought.md', 'Daily/2026-12-01 dinner.md', 'Games/Lantern/Session.md', 'Media/A book.md']) assert.equal(await stays(note), false, note);
  await assert.rejects(renameNote(c(), { note: 'Daily/2026-12-01.md', name: 'x' }, tools, NOW), /keep its name and place/);
  await assert.rejects(archiveNote(c(), { note: 'Templates/Daily.md' }, tools, NOW), /keep its name and place/);
});

test('a move that was cut short is finished at the next start', async () => {
  await fs.mkdir(c().stateDir, { recursive: true });
  const journal = path.join(c().stateDir, 'folder-move.json');
  await fs.writeFile(journal, JSON.stringify({ from: 'Crafts/Scarf.md', to: 'Crafts/Shawl.md', note: true }));
  // Between the second name and the end of the first: both are the same file.
  await fs.link(path.join(vault, 'Crafts/Scarf.md'), path.join(vault, 'Crafts/Shawl.md'));
  assert.equal((await finishMove(c(), tools))?.links, 1);
  assert.ok(!there('Crafts/Scarf.md') && !existsSync(journal));
  assert.match(await read('Daily/2026-12-01.md'), /\[\[Shawl\]\]/);
  // Another note made since with the old name is never touched.
  await write('Crafts/Scarf.md', 'new');
  await fs.writeFile(journal, JSON.stringify({ from: 'Crafts/Scarf.md', to: 'Crafts/Shawl.md', note: true }));
  await finishMove(c(), tools);
  assert.equal(await read('Crafts/Scarf.md'), 'new');
});
