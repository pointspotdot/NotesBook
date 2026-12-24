// SPDX-License-Identifier: GPL-3.0-or-later
// Connecting the vault to Obsidian: what is missing, and what NotesBook writes of it.
import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { connect, obsidianState } from '../src/obsidian.ts';

let dir: string;
let vault: string;
let configPath: string;
let running = false;
const c = () => loadConfig(configPath);
const world = () => ({ env: { APPDATA: dir }, running: async () => running });
const state = () => obsidianState(c(), world());
const write = async (file: string, text: unknown) => {
  await fs.mkdir(path.dirname(path.join(vault, file)), { recursive: true });
  await fs.writeFile(path.join(vault, file), typeof text === 'string' ? text : JSON.stringify(text));
};
const settings = async (file: string) => JSON.parse(await fs.readFile(path.join(vault, '.obsidian', file), 'utf8'));
const inObsidian = async (open: boolean, at = vault) => {
  await fs.mkdir(path.join(dir, 'obsidian'), { recursive: true });
  await fs.writeFile(path.join(dir, 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: { abc123: { path: at, ts: 1, ...(open ? { open: true } : {}) } } }));
};
const save = async (ids?: string[]) => {
  const s = await state();
  return connect(c(), ids ?? s.settings.map((x) => x.id), s.version, world(), path.join(dir, 'backups'));
};

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-obsidian-'));
  vault = path.join(dir, 'Book');
  configPath = path.join(dir, 'config.json');
  running = false;
  await fs.mkdir(vault);
  await fs.writeFile(configPath, JSON.stringify({ vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', accounts: [], taskLists: [], habits: [] }));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('a folder Obsidian never opened: its settings are written before, and then nothing is left of them', async () => {
  const s = await state();
  assert.deepEqual([s.here, s.known, s.open, s.vaultName], [false, false, false, 'Book']);
  // Daily notes and Templates are on in Obsidian by itself.
  assert.deepEqual(s.settings.map((x) => x.id), ['dailyFolder', 'dailyTemplate', 'templatesFolder', 'newNotes', 'links', 'look']);
  assert.deepEqual(await save(), { ok: true, backupDir: null });
  assert.deepEqual(await settings('daily-notes.json'), { folder: 'Daily', template: 'Templates/Daily' });
  assert.deepEqual(await settings('templates.json'), { folder: 'Templates' });
  assert.deepEqual(await settings('app.json'), { newFileLocation: 'folder', newFileFolderPath: 'Inbox', alwaysUpdateLinks: true });
  assert.deepEqual(await settings('appearance.json'), { enabledCssSnippets: ['notesbook-calendar'] });
  assert.match(await fs.readFile(path.join(vault, '.obsidian', 'snippets', 'notesbook-calendar.css'), 'utf8'), /data-callout-metadata~="linked"/);
  assert.ok(!existsSync(path.join(vault, '.obsidian', 'core-plugins.json')), 'nothing to say there');
  assert.deepEqual((await state()).settings, []);
});

test('what the person has in Obsidian stays, with a copy of it, and only what was chosen changes', async () => {
  await write('.obsidian/app.json', { vimMode: true, newFileLocation: 'current' });
  await write('.obsidian/core-plugins.json', { graph: false, 'daily-notes': false });
  await write('.obsidian/daily-notes.json', { folder: 'Days', autorun: true });
  const s = await state();
  assert.deepEqual(s.settings.find((x) => x.id === 'dailyFolder'), { id: 'dailyFolder', now: 'Days', want: 'Daily' });
  const done = await save(['dailyOn', 'dailyStart', 'links', 'nonsense']);
  assert.ok(done.ok && done.backupDir);
  assert.deepEqual(await settings('core-plugins.json'), { graph: false, 'daily-notes': true });
  assert.deepEqual(await settings('daily-notes.json'), { folder: 'Days', autorun: false });
  assert.deepEqual(await settings('app.json'), { vimMode: true, newFileLocation: 'current', alwaysUpdateLinks: true });
  assert.ok(!existsSync(path.join(vault, '.obsidian', 'templates.json')));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(done.ok ? done.backupDir! : '', 'app.json'), 'utf8')), { vimMode: true, newFileLocation: 'current' });
  // The older kind of list, with only the ones on.
  await write('.obsidian/core-plugins.json', ['graph']);
  await save(['templatesOn']);
  assert.deepEqual(await settings('core-plugins.json'), ['graph', 'templates']);
});

test('the look: an older one is replaced, with a copy of it, and the person’s own snippets and theme stay', async () => {
  await write('.obsidian/appearance.json', { cssTheme: 'Mine', enabledCssSnippets: ['own', 'notesbook-calendar'] });
  await write('.obsidian/snippets/notesbook-calendar.css', '/* older */');
  await write('.obsidian/snippets/own.css', '/* own */');
  const done = await save(['look']);
  assert.ok(done.ok && done.backupDir);
  assert.equal(await fs.readFile(path.join(done.ok ? done.backupDir! : '', 'snippets', 'notesbook-calendar.css'), 'utf8'), '/* older */');
  assert.deepEqual(await settings('appearance.json'), { cssTheme: 'Mine', enabledCssSnippets: ['own', 'notesbook-calendar'] });
  assert.equal(await fs.readFile(path.join(vault, '.obsidian/snippets/own.css'), 'utf8'), '/* own */');
  assert.ok(!(await state()).settings.some((x) => x.id === 'look'));
  await write('.obsidian/appearance.json', { cssTheme: 'Mine', enabledCssSnippets: ['own'] });
  await save(['look']);
  assert.deepEqual(await settings('appearance.json'), { cssTheme: 'Mine', enabledCssSnippets: ['own', 'notesbook-calendar'] });
});

test('nothing is written while Obsidian has it open, nor over something newer', async () => {
  await inObsidian(true);
  assert.equal((await state()).open, false, 'open the last time, but not running');
  running = true;
  assert.deepEqual([(await state()).known, (await state()).open], [true, true]);
  assert.deepEqual(await save(), { ok: false, why: 'open' });
  assert.ok(!existsSync(path.join(vault, '.obsidian')));
  await inObsidian(true, path.join(dir, 'Another'));
  const s = await state();
  assert.deepEqual([s.known, s.open], [false, false], 'another vault open is no matter');
  await write('.obsidian/app.json', { vimMode: true });
  assert.deepEqual(await connect(c(), ['links'], s.version, world(), dir), { ok: false, why: 'changed' });
  assert.deepEqual(await settings('app.json'), { vimMode: true });
});

test('only the plugins the notes use, and one that is installed can be turned on', async () => {
  const ids = async () => (await state()).plugins.map((p) => [p.id, p.state]);
  const before = await ids();
  assert.ok(!before.some(([id]) => id === 'heatmap-tracker' || id === 'homepage'), 'no habits and no Home note');
  await write('Home.md', '# Home');
  await write('Notes/A.md', '```heatmap-tracker\nproperty: read\n```\n\n`= this.file.name`');
  assert.deepEqual(await ids(), [['dataview', 'missing'], ['heatmap-tracker', 'missing'], ['homepage', 'missing']]);
  await write('.obsidian/plugins/dataview/manifest.json', {});
  await write('.obsidian/plugins/dataview/data.json', { mine: 1 });
  await write('.obsidian/community-plugins.json', ['calendar']);
  assert.deepEqual((await ids())[0], ['dataview', 'off']);
  await save(['plugin:dataview', 'plugin:homepage']);
  assert.deepEqual(await settings('community-plugins.json'), ['calendar', 'dataview'], 'one that is not installed is never turned on');
  assert.deepEqual(await settings('plugins/dataview/data.json'), { mine: 1 });
  assert.deepEqual((await ids())[0], ['dataview', 'on']);
});

test('settings that cannot be read are named and left alone', async () => {
  await write('.obsidian/app.json', '{ "vimMode": tr');
  const s = await state();
  assert.deepEqual(s.damaged, ['app.json']);
  assert.ok(!s.settings.some((x) => x.id === 'links' || x.id === 'newNotes'));
  await save([...s.settings.map((x) => x.id), 'links']);
  assert.equal(await fs.readFile(path.join(vault, '.obsidian/app.json'), 'utf8'), '{ "vimMode": tr');
  assert.deepEqual(await settings('templates.json'), { folder: 'Templates' });
});
