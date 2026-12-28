// SPDX-License-Identifier: GPL-3.0-or-later
// The vault's copy of the day: what is in it, which ones are deleted, and what happens when it can't be made.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { backupDue, backupLate, makeBackup, readBackups } from '../src/backup.ts';
import { validateConfig } from '../src/config.ts';

let dir: string;
let c: { vaultPath: string; stateDir: string; backupFolder: string; backupKeep: number };
let logs: string[];
const log = { info: (m: string) => void logs.push(m), warn: (m: string) => void logs.push(`WARN ${m}`) };
const on = (day: number, hour = 9) => new Date(2026, 11, day, hour);
const write = async (rel: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(c.vaultPath, rel)), { recursive: true });
  await fs.writeFile(path.join(c.vaultPath, rel), text);
};
const copy = (day: number) => path.join(c.backupFolder, `Vault 2026-12-${String(day).padStart(2, '0')}`);
const inFolder = async () => (await fs.readdir(c.backupFolder)).sort();
const ino = async (f: string) => (await fs.stat(f, { bigint: true })).ino;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-backup-'));
  c = { vaultPath: path.join(dir, 'Vault'), stateDir: path.join(dir, 'state'), backupFolder: path.join(dir, 'Copies', 'Notes'), backupKeep: 2 };
  logs = [];
  await write('Ideas/Ideia ✨.md', 'one');
  await write('Files/photo.png', 'pixels');
  await write('.obsidian/app.json', '{}');
  await write('.trash/Old.md', 'gone');
  await write('.git/config', 'x');
  await write('.stversions/Ideas/Ideia.md', 'x');
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('the whole vault, in a folder of the day, without the sync\'s own; the vault is as it was', async () => {
  await makeBackup(c, on(1), log);
  assert.deepEqual(await inFolder(), ['Vault 2026-12-01']);
  assert.deepEqual((await fs.readdir(copy(1))).sort(), ['.obsidian', '.trash', 'Files', 'Ideas']);
  assert.equal(await fs.readFile(path.join(copy(1), 'Ideas', 'Ideia ✨.md'), 'utf8'), 'one');
  assert.equal((await readBackups(c.stateDir)).copies[0].files, 4);
  assert.equal((await fs.readdir(c.vaultPath)).length, 6);
});

test('the settings are in it, beside a file of the vault with that name; without them it is still a copy', async () => {
  const settings = (d: number) => fs.readFile(path.join(copy(d), 'NotesBook settings.json'), 'utf8');
  await makeBackup(c, on(1), log, undefined, async () => ({ kind: 'notesbook-settings' }));
  assert.deepEqual(JSON.parse(await settings(1)), { kind: 'notesbook-settings' });
  assert.equal((await readBackups(c.stateDir)).copies[0].files, 4, 'only the vault is counted');

  await write('NotesBook settings.json', 'the vault’s');
  await makeBackup(c, on(2), log, undefined, async () => ({ day: 2 }));
  assert.equal(await settings(2), 'the vault’s');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(copy(2), 'NotesBook settings (2).json'), 'utf8')), { day: 2 });

  await makeBackup(c, on(3), log, undefined, () => Promise.reject(new Error('no settings')));
  assert.ok((await inFolder()).includes('Vault 2026-12-03'));
  assert.match(logs.join('\n'), /WARN .*no settings/);
});

test('a note changed in one copy leaves the others; a picture that did not change is the same file, and a new one is not', async () => {
  await makeBackup(c, on(1), log);
  await makeBackup(c, on(2), log);
  const note = (d: number) => path.join(copy(d), 'Ideas', 'Ideia ✨.md');
  const photo = (d: number) => path.join(copy(d), 'Files', 'photo.png');
  await fs.writeFile(note(2), 'changed');
  assert.equal(await fs.readFile(note(1), 'utf8'), 'one');
  assert.equal(await ino(photo(1)), await ino(photo(2)));
  await write('Files/photo.png', 'other pixels');
  await makeBackup(c, on(3), log);
  assert.equal(await fs.readFile(photo(3), 'utf8'), 'other pixels');
  assert.equal(await fs.readFile(photo(2), 'utf8'), 'pixels', 'also with the first copy deleted');
});

test('the oldest are deleted, and never what NotesBook did not make', async () => {
  await fs.mkdir(copy(1), { recursive: true });
  await fs.writeFile(path.join(copy(1), 'mine.txt'), 'mine');
  for (const d of [1, 2, 3, 4]) await makeBackup(c, on(d), log);
  assert.deepEqual(await inFolder(), ['Vault 2026-12-01', 'Vault 2026-12-03', 'Vault 2026-12-04']);
  assert.deepEqual(await fs.readdir(copy(1)), ['mine.txt']);
});

test('a vault that lost most of its files: the last copy from before is kept', async () => {
  for (let i = 0; i < 10; i++) await write(`Ideas/${i}.md`, 'x');
  await makeBackup(c, on(1), log);
  await makeBackup(c, on(2), log);
  await fs.rm(path.join(c.vaultPath, 'Ideas'), { recursive: true });
  for (const d of [3, 4, 5, 6]) await makeBackup(c, on(d), log);
  assert.deepEqual(await inFolder(), ['Vault 2026-12-02', 'Vault 2026-12-05', 'Vault 2026-12-06']);
});

test('one cut short is not a copy: it is cleared away, and made again', async () => {
  let asked = 0;
  await makeBackup(c, on(1), log, () => ++asked > 3);
  assert.deepEqual(await inFolder(), ['Vault 2026-12-01 (unfinished)']);
  assert.equal(backupDue(c, await readBackups(c.stateDir), on(1)), true);
  await makeBackup(c, on(1), log);
  assert.deepEqual(await inFolder(), ['Vault 2026-12-01']);
});

test('once a day; a failure is tried again in an hour, or at once in another folder, and warned of', async () => {
  const state = () => readBackups(c.stateDir);
  assert.equal(backupDue(c, await state(), on(1)), true);
  await makeBackup(c, on(1), log);
  assert.equal(backupDue(c, await state(), on(1, 23)), false);
  assert.equal(backupDue(c, await state(), on(2, 0)), true);
  assert.equal(backupDue({ ...c, backupFolder: undefined }, await state(), on(2)), false);

  // The folder is gone, and a file has its place.
  await fs.rename(c.backupFolder, `${c.backupFolder} away`);
  await fs.writeFile(c.backupFolder, '');
  await makeBackup(c, on(2), log);
  assert.ok((await state()).failed, logs.join('\n'));
  assert.equal(backupDue(c, await state(), on(2, 9)), false);
  assert.equal(backupDue(c, await state(), on(2, 10)), true);
  assert.equal(backupDue({ ...c, backupFolder: path.join(dir, 'Other') }, await state(), on(2, 9)), true);
  assert.equal(backupLate(c, await state(), on(2)), undefined, 'yesterday’s is still good');
  assert.equal(backupLate(c, await state(), on(4)), '2026-12-01');
  await makeBackup({ ...c, backupFolder: path.join(c.backupFolder, 'x') }, on(4), log);
  assert.equal(backupLate({ ...c, backupFolder: path.join(c.backupFolder, 'x') }, await state(), on(4)), '', 'never one there');

  await fs.rm(c.backupFolder);
  await makeBackup(c, on(4), log);
  assert.equal((await state()).failed, undefined);
});

test('an empty vault is not copied over the good ones', async () => {
  await makeBackup(c, on(1), log);
  await fs.rm(c.vaultPath, { recursive: true });
  await fs.mkdir(c.vaultPath);
  await makeBackup(c, on(2), log);
  assert.deepEqual(await inFolder(), ['Vault 2026-12-01']);
  assert.equal((await readBackups(c.stateDir)).failed?.reason, 'emptyVault');
});

test('the settings: off unless there is a folder, a full path outside the vault', () => {
  const v = (extra: object) => validateConfig({ vaultPath: 'C:\\Vault', accounts: [], ...extra });
  assert.deepEqual([v({}).config!.backupFolder, v({}).config!.backupKeep], [undefined, 14]);
  assert.equal(v({ backupFolder: ' D:\\Backups ', backupKeep: 5 }).config!.backupFolder, 'D:\\Backups');
  for (const backupFolder of ['Backups', 'C:\\Vault', 'C:\\Vault\\Backups', 3]) assert.deepEqual(v({ backupFolder }).errors.map((e) => e.field), ['backupFolder'], String(backupFolder));
  assert.deepEqual(v({ backupKeep: 0 }).errors.map((e) => e.field), ['backupKeep']);
});
