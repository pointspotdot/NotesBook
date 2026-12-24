// SPDX-License-Identifier: GPL-3.0-or-later
// The dividers as folders: added, renamed, removed to the Archive and put back, with all that names them following.
import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { moveInState, movedLinks, movedPath } from '../src/folderMove.ts';
import * as nb from '../src/notebook.ts';
import { addDivider, archiveDivider, archived, finishMove, renameDivider, restoreDivider } from '../src/notebookFolders.ts';
import { NoteEditor } from '../src/noteEditor.ts';
import { emptyState, loadState, saveState } from '../src/state.ts';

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
const raw = async () => JSON.parse(await fs.readFile(configPath, 'utf8'));
const tops = async () => (await nb.dividers(c())).map((d) => d.folder);

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-folders-'));
  vault = path.join(dir, 'vault');
  configPath = path.join(dir, 'config.json');
  await write('.obsidian/daily-notes.json', JSON.stringify({ folder: 'Daily', format: 'YYYY-MM-DD', template: 'Templates/Daily' }));
  await write('Daily/2026-12-01.md', 'A day.');
  await write('35 🎨 Crafts/Scarf.md', 'Blue.');
  await write('95 📦 Archive/Old.md');
  await fs.writeFile(configPath, JSON.stringify({
    vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', oauth: { clientId: 'abc123', clientSecret: 'GOCSPX-super-secret-value' }, taskLists: [],
    accounts: [{ key: 'personal', calendars: [{ id: 'abc123', name: 'Book Club', notes: { folder: 'Clubs/Books', recurring: 'series' } }] }],
  }));
  tools = { configPath, editor: new NoteEditor(vault, path.join(dir, 'state', 'note-copies')) };
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('a path follows its folder, and only its own', () => {
  const m = { from: 'Health', to: '10 🌿 Body' };
  for (const [a, b] of [['Health', '10 🌿 Body'], ['health/A.md', '10 🌿 Body/A.md'], ['Health\\A.md', '10 🌿 Body/A.md'], ['Healthy/A.md', 'Healthy/A.md'], ['X/Health/A.md', 'X/Health/A.md'], ['', '']]) assert.equal(movedPath(a, m), b);
});

test('every way of linking to a note follows, and doing it again changes nothing', () => {
  const m = { from: '35 🎨 Crafts', to: 'My 35 🎨 Crafts' };
  const uri = encodeURIComponent;
  const cases: [string, string][] = [
    ['[[35 🎨 Crafts/Scarf|scarf]] ![[35 🎨 Crafts/a.png|80]]', '[[My 35 🎨 Crafts/Scarf|scarf]] ![[My 35 🎨 Crafts/a.png|80]]'],
    ['[a](35%20🎨%20Crafts/Scarf.md) [b](<35 🎨 Crafts/Scarf.md>) [c](../35%20🎨%20Crafts/S.md)', '[a](My%2035%20🎨%20Crafts/Scarf.md) [b](<My 35 🎨 Crafts/Scarf.md>) [c](../My%2035%20🎨%20Crafts/S.md)'],
    [`[a](${encodeURI(m.from)}/S.md)`, `[a](${encodeURI(m.to)}/S.md)`],
    [`obsidian://open?vault=v&file=${uri(`${m.from}/S`)}`, `obsidian://open?vault=v&file=${uri(`${m.to}/S`)}`],
    ['```dataview\nLIST FROM "35 🎨 Crafts" OR "35 🎨 Crafts/Done"\n```', '```dataview\nLIST FROM "My 35 🎨 Crafts" OR "My 35 🎨 Crafts/Done"\n```'],
    ['> ```tasks\n> path includes 35 🎨 Crafts\n> path does not include 35 🎨 Crafts/Done\n> ```', '> ```tasks\n> path includes My 35 🎨 Crafts\n> path does not include My 35 🎨 Crafts/Done\n> ```'],
    ['`= length(dv.pages(\'"35 🎨 Crafts"\'))`', '`= length(dv.pages(\'"My 35 🎨 Crafts"\'))`'],
    [`obsidian://search?vault=v&query=path%3A%22${uri(m.from)}%2F%22`, `obsidian://search?vault=v&query=path%3A%22${uri(m.to)}%2F%22`],
    ['```heatmap-tracker\npath: "35 🎨 Crafts"\n```', '```heatmap-tracker\npath: "My 35 🎨 Crafts"\n```'],
    // Words, other folders and other code stay.
    ['type: "35 🎨 Crafts"\n35 🎨 Crafts/ is nice. [[X/35 🎨 Crafts/a]] [[35 🎨 Crafts]]', 'type: "35 🎨 Crafts"\n35 🎨 Crafts/ is nice. [[X/35 🎨 Crafts/a]] [[35 🎨 Crafts]]'],
    ['```sh\ncd "35 🎨 Crafts"\n```', '```sh\ncd "35 🎨 Crafts"\n```'],
  ];
  for (const [a, b] of cases) {
    assert.equal(movedLinks(a, m), b);
    assert.equal(movedLinks(b, m), b, 'again');
  }
  const back = { from: 'Archive/A', to: 'A' };
  assert.equal(movedLinks(movedLinks('[[A/n]] [[Archive/n]]', { from: 'A', to: 'Archive/A' }), back), '[[A/n]] [[Archive/n]]');
  assert.equal(movedLinks('{"file":"A/n.md","text":"[[A/m]]"}', { from: 'A', to: 'B' }, 'canvas'), '{"file":"B/n.md","text":"[[B/m]]"}');
  assert.equal(movedLinks('filters: file.inFolder("A")', { from: 'A', to: 'B' }, 'base'), 'filters: file.inFolder("B")');
});

test('a new divider is a folder after the last one, before the Archive', async () => {
  assert.deepEqual(await addDivider(c(), { name: 'Garden', icon: '🌱' }), { folder: '40 🌱 Garden' });
  assert.deepEqual(await addDivider(c(), { name: '🎵 Songs' }), { folder: '45 🎵 Songs' });
  assert.equal((await nb.dividers(c())).find((d) => d.folder === '40 🌱 Garden')?.name, 'Garden');
  for (const [name, icon, why] of [['', '', /a name/], ['garden', '', /already/], ['a/b', '', /can’t have/], ['CON', '', /can’t have/], ['..', '', /can’t have/], ['A.', '', /can’t have/], ['A', 'xx', /emoji/], ['-', '', /letter|name/], ['Archive', '', /already/], ['x'.repeat(61), '', /too long/]] as const) {
    await assert.rejects(addDivider(c(), { name, icon }), why, name);
  }
  assert.equal((await tops()).length, 5);
  // In its place at once, also with many folders, and not behind More for being empty.
  for (let i = 1; i < 9; i++) await write(`0${i} F${i}/a.md`);
  await addDivider(c(), { name: 'Trips' });
  const all = await nb.dividerPages(c());
  assert.deepEqual(all.filter((d) => !d.more).map((d) => d.name).slice(-3), ['Crafts', 'Garden', 'Songs']);
  await nb.showDivider(c(), '01 F1', false);
  assert.equal((await nb.dividerPages(c())).find((d) => d.name === 'Trips')!.more, false);
});

test('another name: the folder, its links, the settings, the state, the page and Obsidian follow', async () => {
  await write('Note.md', 'See [[Daily/2026-12-01|that day]].\r\nMore.\r\n');
  await saveState(c().stateDir, { ...emptyState(), eventNotes: { k: { path: 'Clubs/Books/A.md' } as any }, mediaDates: { 'Daily/x.md': {} } });
  await nb.showDivider(c(), 'Daily', false);
  const done = await renameDivider(c(), { folder: 'Daily', name: 'Journal', icon: '📓' }, tools);
  assert.deepEqual(done, { folder: '📓 Journal', links: 1, left: [] });
  assert.equal(await read('📓 Journal/2026-12-01.md'), 'A day.');
  assert.equal(await read('Note.md'), 'See [[📓 Journal/2026-12-01|that day]].\r\nMore.\r\n');
  assert.equal(c().vault.dailyFolder, '📓 Journal');
  assert.equal((await raw()).oauth.clientSecret, 'GOCSPX-super-secret-value');
  assert.deepEqual(JSON.parse(await read('.obsidian/daily-notes.json')), { folder: '📓 Journal', format: 'YYYY-MM-DD', template: 'Templates/Daily' });
  const state = await loadState(c().stateDir);
  assert.deepEqual([state.eventNotes.k.path, Object.keys(state.mediaDates!)], ['Clubs/Books/A.md', ['📓 Journal/x.md']]);
  const [page] = (await nb.dividerPages(c())).filter((d) => d.folder === '📓 Journal');
  assert.deepEqual([page.kind, page.hidden, page.used], ['calendar', true, true]);
  // The emoji doesn't take it to the front.
  assert.deepEqual((await nb.dividers(c())).map((d) => d.name).slice(0, 3), ['Crafts', 'Archive', 'Journal']);
  // Only the capitals.
  assert.equal((await renameDivider(c(), { folder: '📓 Journal', name: 'journal', icon: '📓' }, tools)).folder, '📓 journal');
  assert.ok((await tops()).includes('📓 journal'));
  await assert.rejects(renameDivider(c(), { folder: '📓 journal', name: 'Crafts' }, tools), /already/);
  await assert.rejects(renameDivider(c(), { folder: '95 📦 Archive', name: 'Attic' }, tools), /keeps its name/);
  await assert.rejects(renameDivider(c(), { folder: '..', name: 'Attic' }, tools), /not in the vault/);
});

test('the number stays, and so does the page a name gave', async () => {
  await write('40 💡 Projects/a.md');
  const before = (await nb.dividerPages(c())).find((d) => d.name === 'Projects')!.kind;
  assert.equal(before, 'projects');
  assert.equal((await renameDivider(c(), { folder: '40 💡 Projects', name: 'Makes', icon: '' }, tools)).folder, '40 Makes');
  assert.equal((await nb.dividerPages(c())).find((d) => d.name === 'Makes')!.kind, 'projects');
});

test('a removed one goes to the Archive with its notes, and comes back', async () => {
  await write('Note.md', '[[35 🎨 Crafts/Scarf]]');
  await nb.setPageKind(c(), '35 🎨 Crafts', 'shelf');
  assert.equal((await archiveDivider(c(), { folder: '35 🎨 Crafts' }, tools)).folder, '95 📦 Archive/35 🎨 Crafts');
  assert.ok(!(await tops()).includes('35 🎨 Crafts'));
  assert.equal(await read('Note.md'), '[[95 📦 Archive/35 🎨 Crafts/Scarf]]');
  assert.deepEqual(await archived(c()), [{ folder: '95 📦 Archive/35 🎨 Crafts', name: 'Crafts', icon: '🎨' }]);
  // Another of the same name, removed too, doesn't replace it.
  await write('35 🎨 Crafts/Hat.md', 'Red.');
  assert.equal((await archiveDivider(c(), { folder: '35 🎨 Crafts' }, tools)).folder, '95 📦 Archive/35 🎨 Crafts 2');
  await restoreDivider(c(), { folder: '95 📦 Archive/35 🎨 Crafts' }, tools);
  assert.equal(await read('35 🎨 Crafts/Scarf.md'), 'Blue.');
  assert.equal(await read('Note.md'), '[[35 🎨 Crafts/Scarf]]');
  assert.equal((await nb.dividerPages(c())).find((d) => d.name === 'Crafts')!.kind, 'shelf');
  for (const folder of ['95 📦 Archive', '35 🎨 Crafts', '95 📦 Archive/..', undefined]) await assert.rejects(restoreDivider(c(), { folder }, tools), /not in the vault/);
});

test("a folder NotesBook writes in isn't removed, nor the Archive", async () => {
  await write('Clubs/Books/A.md');
  for (const folder of ['Daily', 'Clubs']) await assert.rejects(archiveDivider(c(), { folder }, tools), /of its own/);
  await assert.rejects(archiveDivider(c(), { folder: '95 📦 Archive' }, tools), /removed dividers go/);
  await write('Loose.md');
  await assert.rejects(archiveDivider(c(), { folder: '' }, tools), /no folder/);
  // A calendar's folder keeps its notes with another name.
  await renameDivider(c(), { folder: 'Clubs', name: 'Groups' }, tools);
  assert.deepEqual((await raw()).accounts[0].calendars[0].notes, { folder: 'Groups/Books', recurring: 'series' });
});

test('without an Archive, one is made', async () => {
  await fs.rm(path.join(vault, '95 📦 Archive'), { recursive: true });
  assert.equal((await archiveDivider(c(), { folder: '35 🎨 Crafts' }, tools)).folder, 'Archive/35 🎨 Crafts');
});

test('a move that was cut short is finished, and one that never began is forgotten', async () => {
  const journal = path.join(c().stateDir, 'folder-move.json');
  await write('Note.md', '[[Daily/2026-12-01]]');
  await fs.mkdir(c().stateDir, { recursive: true });
  await fs.writeFile(journal, JSON.stringify({ from: 'Daily', to: 'Journal' }));
  assert.equal(await finishMove(c(), tools), null);
  assert.equal(c().vault.dailyFolder, 'Daily');
  await fs.writeFile(journal, JSON.stringify({ from: 'Daily', to: 'Journal', kind: 'calendar' }));
  await fs.rename(path.join(vault, 'Daily'), path.join(vault, 'Journal'));
  assert.equal((await finishMove(c(), tools))?.links, 1);
  assert.equal(c().vault.dailyFolder, 'Journal');
  assert.equal(await read('Note.md'), '[[Journal/2026-12-01]]');
  assert.equal(existsSync(journal), false);
  await fs.writeFile(journal, '{"fro');
  assert.equal(await finishMove(c(), tools), null);
});

test('when the settings refuse it, the folder goes back; a note that cannot be read is named', async () => {
  const good = await fs.readFile(configPath, 'utf8');
  const now = c();
  await fs.writeFile(configPath, JSON.stringify({ ...JSON.parse(good), refreshMinutes: 'x' }));
  await assert.rejects(renameDivider(now, { folder: 'Daily', name: 'Journal' }, tools), /could not be changed/);
  assert.ok(existsSync(path.join(vault, 'Daily', '2026-12-01.md')) && !existsSync(path.join(vault, 'Journal')));
  await fs.writeFile(configPath, good);
  await fs.writeFile(path.join(vault, 'Odd.md'), Buffer.concat([Buffer.from('[[Daily/2026-12-01]] '), Buffer.from([0xff])]));
  assert.deepEqual(await renameDivider(c(), { folder: 'Daily', name: 'Journal' }, tools), { folder: 'Journal', links: 0, left: ['Odd.md'] });
});

test("the service's memory of its notes follows", () => {
  const s = moveInState({ ...emptyState(), eventNotes: { a: { path: 'A/x.md' } as any }, taskSync: { tasks: { t1: { home: 'A/y.md' } as any, t2: { home: 'mirror' } as any }, dropped: [], recurringTitles: {} } }, { from: 'A', to: 'B' });
  assert.deepEqual([s.eventNotes.a.path, s.taskSync!.tasks.t1.home, s.taskSync!.tasks.t2.home], ['B/x.md', 'B/y.md', 'mirror']);
});
