// SPDX-License-Identifier: GPL-3.0-or-later
// Deleting a note: to the vault's trash, never over another, and back again.
import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { deleteNote, linksTo, restoreNote, trashed, trashedText, undoDelete } from '../src/notebookTrash.ts';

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

test('the trash says where each note was, and gives it back later, there or in another folder', async () => {
  const text = await read('Ideas/Wool.md');
  await deleteNote(c(), { note: 'Ideas/Wool.md' }, NOW);
  await deleteNote(c(), { note: 'Crafts/Hat.md' }, new Date(2026, 11, 24, 12));
  // The phone's, one Obsidian put there with its folder, and what isn't a note.
  await write('.trash/Yarn 2.md', 'yarn');
  await write('.trash/notesbook-from-phone.txt', '2026-12-25T10:00:00Z\tYarn 2.md\tCrafts/Yarn.md\nbroken\n2026-12-25T10:00:00Z\tWool.md\t../out.md\n');
  await write('.trash/Old/Loose.md', 'loose');
  await write('.trash/photo.png', 'x');
  assert.deepEqual((await trashed(c())).map((n) => [n.name, n.trash, n.note]), [['Yarn', 'Yarn 2.md', 'Crafts/Yarn.md'], ['Hat', 'Hat.md', 'Crafts/Hat.md'], ['Wool', 'Wool.md', 'Ideas/Wool.md'], ['Loose', 'Old/Loose.md', null]]);
  assert.equal(await trashedText(c(), 'Wool.md'), text);

  await fs.rmdir(path.join(vault, 'Ideas'));
  assert.deepEqual(await restoreNote(c(), { trash: 'Wool.md' }), { note: 'Ideas/Wool.md' });
  assert.equal(await read('Ideas/Wool.md'), text);
  assert.deepEqual(await restoreNote(c(), { trash: 'Yarn 2.md' }), { note: 'Crafts/Yarn.md' });
  await assert.rejects(restoreNote(c(), { trash: 'Old/Loose.md' }), /Choose where/);
  for (const folder of ['..', 'Templates', 'None', '']) await assert.rejects(restoreNote(c(), { trash: 'Old/Loose.md', folder }), /folder is not in the vault/, folder);
  assert.deepEqual(await restoreNote(c(), { trash: 'Old/Loose.md', folder: 'Ideas' }), { note: 'Ideas/Loose.md' });
  assert.deepEqual((await trashed(c())).map((n) => n.name), ['Hat']);
  for (const trash of ['Wool.md', '../Ideas/Wool.md', 'photo.png', undefined]) {
    await assert.rejects(restoreNote(c(), { trash }), /not in the trash/);
    await assert.rejects(trashedText(c(), trash), /not in the trash/);
  }
});

test('put back beside a new note with its name, it gets a number; a note of no folder goes back to none', async () => {
  await write('Top.md', 'top');
  for (const note of ['Ideas/Wool.md', 'Top.md']) await deleteNote(c(), { note }, NOW);
  await write('Ideas/Wool.md', 'new');
  assert.deepEqual(await restoreNote(c(), { trash: 'Wool.md' }), { note: 'Ideas/Wool 2.md' });
  assert.equal(await read('Ideas/Wool.md'), 'new');
  assert.deepEqual(await restoreNote(c(), { trash: 'Top.md' }), { note: 'Top.md' });
  assert.deepEqual(await fs.readdir(path.join(vault, '.trash')), [], 'nothing of NotesBook’s is left there');
  await fs.rmdir(path.join(vault, '.trash'));
  assert.deepEqual(await trashed(c()), []);
});
