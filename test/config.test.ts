// SPDX-License-Identifier: GPL-3.0-or-later
import { DEFAULT_HABITS } from '../src/habits.ts';
import { PT_PROPERTIES } from '../src/vault/propertyNames.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { defaultApkFolder, loadConfig, reloadConfig, validateConfig } from '../src/config.ts';

let dir: string;
let file: string;
const base = {
  vaultPath: 'C:\\vault',
  stateDir: 'C:\\state',
  oauth: { clientId: 'id', clientSecret: 'secret' },
  accounts: [{ key: 'personal', calendars: [{ id: 'primary', name: 'Personal' }] }],
};

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
  file = path.join(dir, 'config.json');
  await fs.writeFile(file, JSON.stringify(base));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

test("defaults: without a vault block, habits or language, a new user's (English); habits over the past 7 days", async () => {
  const c = loadConfig(file);
  assert.equal(c.language, 'en');
  assert.deepEqual(c.vault, DEFAULT_ROLES);
  assert.deepEqual(c.habits, DEFAULT_HABITS);
  assert.equal(c.treinoLookbackDays, 7);
  await fs.writeFile(file, JSON.stringify({ ...base, language: 'pt' }));
  assert.deepEqual(loadConfig(file).vault.propertyNames, PT_PROPERTIES, 'the property names follow the language');
});

test('the habits note: default, a custom one, and paths that are not a note in the vault', async () => {
  assert.equal(loadConfig(file).vault.habitsNote, 'Habits.md');
  const withNote = (habitsNote: unknown) => JSON.stringify({ ...base, vault: { habitsNote } });
  await fs.writeFile(file, withNote('60 Other/My habits.md'));
  assert.equal(loadConfig(file).vault.habitsNote, '60 Other/My habits.md');
  for (const bad of ['C:\\vault\\Habits.md', '/Habits.md', '../Habits.md', 'Daily/..\\x.md', 'Habits', '', 7]) {
    await fs.writeFile(file, withNote(bad));
    assert.throws(() => loadConfig(file), /habitsNote/, String(bad));
  }
});

test('a changed habits note takes effect on the next refresh', async () => {
  const first = loadConfig(file);
  await fs.writeFile(file, JSON.stringify({ ...base, vault: { habitsNote: 'Daily/Habits.md' } }));
  assert.equal(reloadConfig(file, first).config.vault.habitsNote, 'Daily/Habits.md');
});

test('calendar notes rules: inbox by default, ignore, or a folder with series/occurrence', async () => {
  const calendars = [
    { id: 'a', name: 'Events' },
    { id: 'b', name: 'Health', notes: 'ignore' },
    { id: 'c', name: 'To Do', notes: 'inbox' },
    { id: 'd', name: 'Book Club', notes: { folder: 'Clubs/Book Club/Inbox', recurring: 'occurrence' } },
  ];
  await fs.writeFile(file, JSON.stringify({ ...base, accounts: [{ key: 'personal', calendars }] }));
  const c = loadConfig(file);
  assert.deepEqual(
    c.accounts[0].calendars.map((x) => x.notes),
    [
      { kind: 'folder', folder: 'Inbox', perSeries: true, inbox: true },
      { kind: 'ignore' },
      { kind: 'folder', folder: 'Inbox', perSeries: true, inbox: true },
      { kind: 'folder', folder: 'Clubs/Book Club/Inbox', perSeries: false },
    ],
  );
  assert.equal(c.eventWindowDays, 14);
  assert.equal(c.seriesListDays, 56);
});

test('invalid calendar notes rules are refused', async () => {
  for (const notes of ['sometimes', { folder: 'X' }, { folder: 'X', recurring: 'weekly' }, { folder: '../fora', recurring: 'series' }, { folder: 'C:\\x', recurring: 'series' }, 3]) {
    await fs.writeFile(file, JSON.stringify({ ...base, accounts: [{ key: 'p', calendars: [{ id: 'a', name: 'A', notes }] }] }));
    assert.throws(() => loadConfig(file), /notes/, JSON.stringify(notes));
  }
});

test('edits to the settings take effect on the next refresh', async () => {
  const first = loadConfig(file);
  await fs.writeFile(file, JSON.stringify({ ...base, refreshMinutes: 2, tickLookbackDays: 10 }));
  const { config, warning } = reloadConfig(file, first);
  assert.equal(warning, undefined);
  assert.equal(config.refreshMinutes, 2);
  assert.equal(config.tickLookbackDays, 10);
});

test('invalid settings keep the last valid ones, with a warning', async () => {
  const first = loadConfig(file);
  for (const bad of ['{ not json', JSON.stringify({ ...base, accounts: 'none' }), 'null']) {
    await fs.writeFile(file, bad);
    const { config, warning } = reloadConfig(file, first);
    assert.equal(config, first);
    assert.match(warning!, /^settings not valid, using the last valid ones: /);
  }
  await fs.rm(file);
  assert.equal(reloadConfig(file, first).config, first, 'deleted file');
});

test('the extra check (e.g. --dev) can reject new settings', async () => {
  const first = loadConfig(file);
  await fs.writeFile(file, JSON.stringify({ ...base, vaultPath: 'C:\\real\\vault' }));
  const { config, warning } = reloadConfig(file, first, (c) => {
    if (c.vaultPath === 'C:\\real\\vault') throw new Error('not in the temp folder');
  });
  assert.equal(config, first);
  assert.match(warning!, /not in the temp folder/);
});

test('the state folder never changes while running', async () => {
  const first = loadConfig(file);
  await fs.writeFile(file, JSON.stringify({ ...base, stateDir: 'C:\\outro' }));
  assert.equal(reloadConfig(file, first).config.stateDir, 'C:\\state');
});

// --- Validation for the settings page: every error, with its field --------------------------

const valid = () => ({
  vaultPath: 'C:\\vault',
  oauth: { clientId: 'id', clientSecret: 'secret' },
  accounts: [
    { key: 'personal', calendars: [{ id: 'primary', name: 'Events' }] },
    { key: 'work', taskSync: false, calendars: [] },
  ],
  taskLists: [
    { key: 'casa', account: 'personal', listId: 'L1', note: 'Casa' },
    { key: 'tarefas', account: 'personal', listId: 'L2', note: 'Tarefas' },
  ],
});

test('valid settings: defaults filled in, no errors', () => {
  const { config, errors } = validateConfig(valid());
  assert.deepEqual(errors, []);
  assert.equal(config!.accounts[0].calendars[0].agenda, true, 'calendars show in the agenda by default');
  assert.equal(config!.accounts[0].taskSync, true);
  assert.equal(config!.accounts[1].taskSync, false);
  assert.equal(config!.phoneStaleHours, 12);
  assert.equal(config!.apkFolder, defaultApkFolder(config!.vaultPath));
  assert.equal(config!.apkFolder, path.join(path.dirname(path.resolve(config!.vaultPath)), 'NotesBook-os'), 'next to the vault');
});

test('every problem is reported, each with its field', () => {
  const s: any = valid();
  s.vaultPath = '';
  s.refreshMinutes = 0;
  s.tray = 'yes';
  s.accounts[0].calendars[0].name = '';
  s.accounts[0].calendars[0].notes = { folder: '../fora', recurring: 'weekly' };
  s.taskLists[1].key = 'casa';
  s.taskLists[0].note = 'Casa/Nova';
  const { config, errors } = validateConfig(s);
  assert.equal(config, null);
  assert.deepEqual(errors.map((e) => e.field).sort(), [
    'accounts[0].calendars[0].name',
    'accounts[0].calendars[0].notes.folder',
    'accounts[0].calendars[0].notes.recurring',
    'refreshMinutes',
    'taskLists[0].key',
    'taskLists[0].note',
    'taskLists[1].key',
    'tray',
    'vaultPath',
  ]);
  assert.ok(errors.every((e) => e.message.length > 10));
});

test('tags must be valid Obsidian tags, and unique', () => {
  for (const key of ['1234', 'com espaço', 'casa/sub', 'ação']) {
    const s: any = valid();
    s.taskLists[0].key = key;
    assert.deepEqual(validateConfig(s).errors.map((e) => e.field), ['taskLists[0].key'], key);
  }
  const ok: any = valid();
  ok.taskLists[0].key = '2026-casa_1';
  assert.deepEqual(validateConfig(ok).errors, []);
});

test("an account closed to task sync (work) can't have synced lists", () => {
  const s: any = valid();
  s.taskLists[0].account = 'work';
  assert.deepEqual(validateConfig(s).errors.map((e) => e.field), ['taskLists[0].account']);
});

test('the APK folder: a full path, outside the vault', () => {
  for (const [apkFolder, ok] of [
    ['C:\\Users\\me\\Documents\\NotesBook-os', true],
    ['NotesBook-os', false],
    ['C:\\vault\\apk', false],
  ] as const) {
    const s: any = { ...valid(), apkFolder };
    assert.equal(validateConfig(s).errors.length === 0, ok, apkFolder);
  }
});

test('config.example.json is valid settings', () => {
  const c = loadConfig(new URL('../config.example.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  assert.equal(c.taskLists.length, 4);
  assert.ok(c.accounts.length > 0);
});

test('the notebook is off until the settings turn it on', () => {
  const on = (notebook?: unknown) => validateConfig({ ...valid(), ...(notebook === undefined ? {} : { notebook }) });
  assert.equal(on().config?.notebook, false);
  assert.equal(on(true).config?.notebook, true);
  assert.ok(on('yes').errors.some((e) => e.field === 'notebook'));
});
