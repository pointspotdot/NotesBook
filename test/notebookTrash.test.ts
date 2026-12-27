// SPDX-License-Identifier: GPL-3.0-or-later
// Deleting a note: to the vault's trash, never over another, and back again.
import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { deleteNote, linksTo, undoDelete } from '../src/notebookTrash.ts';

const NOW = new Date(2026, 11, 23, 12);
let dir: string;
let vault: string;
const c = () => loadConfig(path.join(dir, 'config.json'));
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const there = (note: string) => existsSync(path.join(vault, note));

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-trash-'));
  vault = path.join(dir, 'vault');
  await write('Ideas/Wool.md', '# Wool\r\n\r\nBlue, *soft*.\r\n');
  await write('Crafts/Scarf.md', '[[Wool]] and [w](../Ideas/Wool.md)\n');
  await write('Crafts/Hat.md', '[[Ideas/Wool|the wool]]\n');
  await write('Crafts/Other.md', '[[Woollen]] Wool\n');
  await write('Daily/2026-12-01.md', 'x');
  await write('Templates/Daily.md');
  await fs.writeFile(path.join(dir, 'config.json'), JSON.stringify({ vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', accounts: [], taskLists: [], homeLinks: [] }));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('a note goes to the trash as it is, and comes back to its place', async () => {
  const text = await read('Ideas/Wool.md');
  assert.equal(await linksTo(c(), 'Ideas/Wool.md'), 2);
  assert.equal(await linksTo(c(), 'Crafts/Hat.md'), 0);
  const gone = await deleteNote(c(), { note: 'Ideas/Wool.md' }, NOW);
  assert.deepEqual(gone, { note: 'Ideas/Wool.md', trash: 'Wool.md' });
  assert.equal(there('Ideas/Wool.md'), false);
  assert.equal(await read('.trash/Wool.md'), text);
  assert.equal(await read('Crafts/Hat.md'), '[[Ideas/Wool|the wool]]\n', 'the links stay as they are');
  await fs.rmdir(path.join(vault, 'Ideas'));
  assert.deepEqual(await undoDelete(c(), gone), { note: 'Ideas/Wool.md' });
  assert.equal(await read('Ideas/Wool.md'), text);
  assert.equal(there('.trash/Wool.md'), false);
});

test('nothing is written over, in the trash or on the way back', async () => {
  await write('.trash/wool.md', 'older');
  const gone = await deleteNote(c(), { note: 'Ideas/Wool.md' }, NOW);
  assert.equal(gone.trash, 'Wool 2.md');
  assert.equal(await read('.trash/wool.md'), 'older');
  await write('Ideas/Wool.md', 'new');
  await assert.rejects(undoDelete(c(), gone), /already a note/);
  assert.equal(await read('Ideas/Wool.md'), 'new');
  assert.equal(there('.trash/Wool 2.md'), true);
});

test('what NotesBook finds by its name stays, and only the trash gives a note back', async () => {
  for (const note of ['Daily/2026-12-01.md', 'Templates/Daily.md']) await assert.rejects(deleteNote(c(), { note }, NOW), /keep its name and place/);
  for (const note of ['Ideas/None.md', '../config.json', 'Crafts', undefined]) await assert.rejects(deleteNote(c(), { note }, NOW), /not in the vault/);
  await write('.trash/Wool.md', 'older');
  const wrong = [['../out.md', 'Wool.md'], ['.obsidian/a.md', 'Wool.md'], ['Ideas/a.md', '../Ideas/Wool.md'], ['Ideas/a.md', 'None.md'], ['Ideas\\..\\..\\a.md', 'Wool.md'], [undefined, 'Wool.md']];
  for (const [note, trash] of wrong) await assert.rejects(undoDelete(c(), { note, trash }), /not in the trash/);
  assert.equal(there('.trash/Wool.md'), true);
});
