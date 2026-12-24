// SPDX-License-Identifier: GPL-3.0-or-later
// Short notes to look things up in, and the encrypted ones, which are never read.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { dividerPages } from '../src/notebook.ts';
import { addMisc, lockedLinks, readMisc } from '../src/notebookMisc.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const D = '72 🗂️ Misc';
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-misc-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), taskLists: [], vault: { ...DEFAULT_ROLES } } as unknown as Config;
  await write(`${D}/Window size.md`, '120 × 90 cm\n');
  await write(`${D}/🔑 Accounts.md`, 'Where each one is\n\n| Service | Login |\n|---|---|\n| Library | reader-one |\n');
  await write(`${D}/📖 How.md`, '---\ntype: guide\n---\nWindow\n');
  await write(`${D}/🔐 Secrets.mdenc`, 'SEALED window');
  await write(`${D}/🏠 Home/Lâmpada.md`, 'E27, warm\n');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('the page: by folder and by name, the guide apart, an encrypted note only a name', async () => {
  assert.equal((await dividerPages(c)).find((d) => d.folder === D)!.kind, 'misc');
  const p = await readMisc(c, D);
  assert.deepEqual(p.groups.map((g) => [g.name, g.notes.map((n) => n.name), g.locked.map((l) => l.name)]), [['', ['🔑 Accounts', 'Window size'], ['🔐 Secrets']], ['Home', ['Lâmpada'], []]]);
  assert.deepEqual([p.guides.map((n) => n.name), p.all], [['📖 How'], 4]);
  const said = JSON.stringify(p);
  assert.ok(said.includes('120 × 90 cm') && !said.includes('SEALED') && !said.includes('reader-one'), 'neither what is encrypted nor a table is on the page');
});

test('looking finds words of the title and the text, without accents, and never inside an encrypted note', async () => {
  const names = async (q: string) => (await readMisc(c, D, q)).groups.flatMap((g) => [...g.notes, ...g.locked].map((n) => n.name));
  assert.deepEqual(await names('lampada WARM'), ['Lâmpada']);
  assert.deepEqual(await names('reader'), ['🔑 Accounts']);
  assert.deepEqual(await names('window'), ['Window size']);
  assert.deepEqual(await names('sealed'), []);
  assert.deepEqual(await names('secr'), ['🔐 Secrets']);
});

test('a link to an encrypted note is found by its file’s name, or by its path', async () => {
  const its = [{ file: `${D}/🔐 Secrets.mdenc`, name: '🔐 Secrets' }];
  assert.deepEqual(await lockedLinks(c, 'in [[🔐 Secrets.mdenc|🔐 Secrets]]'), its);
  assert.deepEqual(await lockedLinks(c, `[[${D}/🔐 secrets.mdenc]]`), its);
  assert.deepEqual(await lockedLinks(c, '[[🔐 Secrets]] [[Other.mdenc]]'), []);
});

test('a new note with its text, in the divider or a folder of it, and never over another', async () => {
  assert.equal(await addMisc(c, { divider: D, title: ' Bulb: hall ', text: 'E14\r\n' }), `${D}/${(await fs.readdir(path.join(vault, D))).find((n) => n.startsWith('Bulb'))}`);
  const note = await addMisc(c, { divider: D, folder: `${D}/🏠 Home`, title: 'Lâmpada', text: 'E14' });
  assert.equal(note, `${D}/🏠 Home/Lâmpada 2.md`);
  assert.equal(await fs.readFile(path.join(vault, note), 'utf8'), 'E14\n');
  await assert.rejects(addMisc(c, { divider: D, title: ' ' }), /name/);
  await assert.rejects(addMisc(c, { divider: D, folder: '../out', title: 'x' }), /not in the vault/);
});
