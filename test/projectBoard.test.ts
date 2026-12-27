// SPDX-License-Identifier: GPL-3.0-or-later
// The projects' board for Obsidian, and the day a project finished when its card was dragged there.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { boardIn, boardText, makeBase } from '../src/notebookFilters.ts';
import { followProjects } from '../src/projectDates.ts';
import { emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';

let dir: string;
let vault: string;
const c = () => loadConfig(path.join(dir, 'config.json'));
const file = (n: string) => path.join(vault, n);
const read = (n: string) => fs.readFile(file(n), 'utf8');
const write = async (n: string, props: string) => {
  await fs.mkdir(path.dirname(file(n)), { recursive: true });
  await fs.writeFile(file(n), `---\n${props}\n---\n# x\n`);
};
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-board-'));
  vault = path.join(dir, 'vault');
  await fs.mkdir(path.join(vault, '.obsidian'), { recursive: true });
  await fs.writeFile(path.join(dir, 'config.json'), JSON.stringify({ vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', oauth: { clientId: 'abc123', clientSecret: 'GOCSPX-super-secret-value' }, accounts: [], vault: { templatesFolder: 'Templates', mediaFolder: 'Media', mediaHub: 'Media/Media.md', mediaTemplate: 'Templates/Media.md' } }));
  await write('Projects/Scarf.md', 'status: in progress\nfinished: ');
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

const columns = (text: string) => /groupOrder:\n((?: {6}- .*\n)+)/.exec(text)![1].trim().split('\n').map((l) => l.trim().slice(2));

test('a column for each status: the words NotesBook writes, always, and the ones the notes have', () => {
  const text = boardText("Tom's", ['---\nstatus: Em curso\n---\n', "---\nstatus: don't know\nprazo: 2027-01-01\n---\n", '---\nstatus: finished\n---\n', 'none'], 'en');
  assert.deepEqual(columns(text), ["'don''t know'", "'in progress'", "'Em curso'", "'paused'", "'finished'", 'null']);
  assert.ok(text.includes(`'file.inFolder("Tom''s")'`));
  assert.match(text, /order:\n      - file\.name\n      - note\.category\n      - note\.deadline\n      - note\.prazo\n$/);
  assert.deepEqual(columns(boardText('P', [], 'pt')), ["'em curso'", "'em pausa'", "'acabado'", 'null']);
});

test('the board is made once, never over a file that’s there, and found under another name', async () => {
  assert.equal(await boardIn(c(), 'Projects'), null);
  await fs.writeFile(file('Projects/Projects.base'), 'views:\n  - type: table\n');
  assert.equal(await makeBase(c(), 'Projects'), 'Projects/Projects - Board.base');
  assert.equal(await read('Projects/Projects.base'), 'views:\n  - type: table\n');
  await fs.rename(file('Projects/Projects - Board.base'), file('Projects/Mine.base'));
  assert.equal(await makeBase(c(), 'Projects'), 'Projects/Mine.base');
  assert.equal(await boardIn(c(), 'Projects'), 'Projects/Mine.base');
});

test('a card dragged to finished gets the day it was dragged, and loses it when it goes on again', async () => {
  const state = emptyState();
  const now = new Date(2026, 11, 27, 9);
  const run = () => followProjects({ config: c(), io: new VaultIO(false, () => {}), log: { info() {}, warn() {} } as any, state, now });
  await write('Projects/Old.md', 'status: finished\nfinished: ');
  await write('Projects/Hat.md', 'status: paused');
  await write('Projects/Dated.md', 'status: in progress\nfinished: ');
  await write('Recipes/Soup.md', 'status: to try');
  await write('Media/Dune.md', 'type: book\nstatus: in progress');
  await run();
  assert.deepEqual(Object.keys(state.projectStates!).sort(), ['Projects/Dated.md', 'Projects/Hat.md', 'Projects/Old.md', 'Projects/Scarf.md']);

  await write('Projects/Scarf.md', 'status: finished\nfinished: ');
  await write('Projects/Hat.md', 'status: acabado');
  await write('Projects/Dated.md', 'status: finished\nfinished: 2026-12-01');
  await write('Recipes/Soup.md', 'status: done');
  await write('Media/Dune.md', 'type: book\nstatus: finished');
  const dragged = new Date(2026, 11, 26, 22);
  for (const n of ['Scarf', 'Hat']) await fs.utimes(file(`Projects/${n}.md`), dragged, dragged);
  await run();
  assert.match(await read('Projects/Scarf.md'), /\nfinished: 2026-12-26\n/);
  assert.match(await read('Projects/Hat.md'), /\nfinished: 2026-12-26\n/, 'also without the property');
  assert.match(await read('Projects/Dated.md'), /\nfinished: 2026-12-01\n/, 'a day of the person’s own stays');
  assert.match(await read('Projects/Old.md'), /\nfinished: \n/, 'finished before it was first seen');
  for (const n of ['Recipes/Soup.md', 'Media/Dune.md']) assert.doesNotMatch(await read(n), /finished:/);

  await fs.writeFile(file('Projects/Scarf.md'), (await read('Projects/Scarf.md')).replace('status: finished', 'status: in progress'));
  await run();
  assert.match(await read('Projects/Scarf.md'), /status: in progress\nfinished: \n/);
});
