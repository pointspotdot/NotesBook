// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { addDayMedia } from '../src/dailyMedia.ts';
import { addMedia, dayMedia, type Seen } from '../src/notebookMedia.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const NOW = new Date(2026, 11, 23, 21);
const DAY = 'Daily/2026-12-23.md';
let vault: string;
let c: any;
const write = async (note: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const add = (seen: Seen) => addMedia(c, seen, NOW, async (note, to) => write(note, to(await read(note))));

beforeEach(async () => {
  vault = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'nb-media-')));
  c = { vaultPath: vault, language: 'en', vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', mediaFolder: 'Media', mediaTemplate: 'Templates/Media.md' } };
  await write(DAY, '---\nread: false\nwatching: []\n---\nMy day\n');
  await write('Templates/Media.md', '---\ntype:\nstatus: want\nstart:\nend:\nrating:\nlink:\n---\n# {{title}}\n');
  await write('Media/Books/Dune.md', '---\ntype: book\nstatus: want\nstart:\nend:\n---\nMine\n');
  await write('Media/Films/Emma.md', '---\ntype: film\nstatus: watched\nstart: 2026-01-02\nend: 2026-01-02\n---\n');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('a film watched: its note from the template, finished, with stars, and in the day', async () => {
  assert.deepEqual(await add({ kind: 'film', title: ' Past: Lives ', finished: true, rating: 4 }), { note: 'Media/Films/Past Lives.md', made: true });
  assert.equal(await read('Media/Films/Past Lives.md'), '---\ntype: film\nstatus: watched\nstart: 2026-12-23\nend: 2026-12-23\nrating: 4\nlink:\n---\n# Past Lives\n');
  assert.equal(await read(DAY), '---\nread: false\nwatching:\n  - "[[Past Lives]]"\n---\nMy day\n');
  assert.deepEqual((await dayMedia(c, NOW)).today, [{ note: 'Media/Films/Past Lives.md', name: 'Past Lives', kind: 'film', status: 'watched', rating: 4 }]);
  await write('Media/Films/Past Lives.md', (await read('Media/Films/Past Lives.md')).replace('link:', 'cover: https://covers.example.com/1.jpg'));
  assert.deepEqual((await dayMedia(c, NOW)).today[0].cover, { url: 'https://covers.example.com/1.jpg' });
});

test('one there already goes on, or is finished, and keeps its text', async () => {
  assert.deepEqual(await add({ kind: 'book', title: 'dune' }), { note: 'Media/Books/Dune.md', made: false });
  assert.match(await read('Media/Books/Dune.md'), /status: reading\nstart: 2026-12-23\nend:\s*\n---\nMine/);
  await add({ kind: 'book', title: 'Dune', finished: true });
  assert.match(await read('Media/Books/Dune.md'), /status: read\nstart: 2026-12-23\nend: 2026-12-23\n---\nMine/);
  assert.equal(await read(DAY), '---\nread: false\nwatching: []\nreading:\n  - "[[Dune]]"\n---\nMy day\n', 'once');
});

test('again: the day it was finished first stays, and a new rating is written', async () => {
  await add({ kind: 'film', title: 'Emma', finished: true, rating: 5 });
  assert.match(await read('Media/Films/Emma.md'), /status: watched\nstart: 2026-01-02\nend: 2026-01-02\nrating: 5\n/);
});

test("a film with a book's name has a name of its own", async () => {
  assert.equal((await add({ kind: 'film', title: 'Dune', finished: true })).note, 'Media/Films/Dune (film).md');
  assert.equal((await add({ kind: 'film', title: 'Dune', finished: true })).made, false);
  assert.match(await read(DAY), /watching:\n {2}- "\[\[Dune \(film\)\]\]"\n---/);
  assert.match(await read('Media/Books/Dune.md'), /status: want/);
});

test('an album is listened to in a day, and an artist has no status', async () => {
  await add({ kind: 'music', title: 'Blue' });
  await add({ kind: 'artist', title: 'Quartet', finished: true });
  const { known } = await dayMedia(c, NOW);
  const text = async (name: string) => read(known.find((k) => k.name === name)!.note);
  assert.match(await text('Blue'), /status: listened\nstart: 2026-12-23\nend: 2026-12-23/);
  assert.doesNotMatch(await text('Quartet'), /status:|2026-12-23/);
});

test('a project worked on goes to the day, and its note stays as it is', async () => {
  const scarf = '---\nstatus: in progress\n---\n![[scarf.png]]\n';
  await write('Crafts/Scarf.md', scarf);
  await write('Crafts/scarf.png', 'png');
  await write('Crafts/Hat.md', '---\nstatus: paused\n---\n');
  await write('Media/Books/Hat.md', '---\ntype: book\n---\n');
  await write('Crafts/Old.md', '---\nstatus: finished\n---\n');
  assert.deepEqual(await add({ kind: 'project', title: 'scarf', finished: true, rating: 5 }), { note: 'Crafts/Scarf.md', made: false });
  await add({ kind: 'project', title: 'Hat' });
  await add({ kind: 'project', title: 'Scarf' });
  assert.equal(await read('Crafts/Scarf.md'), scarf);
  assert.match(await read(DAY), /making:\n {2}- "\[\[Scarf\]\]"\n {2}- "\[\[Crafts\/Hat\|Hat\]\]"\n---/);
  const { known, today } = await dayMedia(c, NOW);
  assert.deepEqual(known.filter((k) => k.kind === 'project').map((k) => k.name), ['Hat', 'Scarf']);
  assert.deepEqual(today, [{ name: 'Scarf', kind: 'project', note: 'Crafts/Scarf.md', cover: { image: 'Crafts/scarf.png' } }, { name: 'Hat', kind: 'project', note: 'Crafts/Hat.md' }]);
  await assert.rejects(add({ kind: 'project', title: 'Old' }), /no project/);
  await write('Other/Scarf.md', scarf);
  await assert.rejects(add({ kind: 'project', title: 'Scarf' }), /More than one/);
});

test('what cannot be written is said, and nothing is made', async () => {
  const files = async () => (await fs.readdir(vault, { recursive: true })).sort();
  const had = await files();
  await assert.rejects(add({ kind: 'film', title: ' / ' }), /title/);
  await assert.rejects(add({ kind: 'other', title: 'X' }), /kind/);
  await assert.rejects(add({ kind: 'film', title: 'X', rating: 9 }), /rating/);
  await write(DAY, 'no properties');
  await assert.rejects(add({ kind: 'film', title: 'X' }), /no properties/);
  await fs.rm(path.join(vault, DAY));
  await assert.rejects(add({ kind: 'film', title: 'X' }), /isn’t there/);
  assert.deepEqual(await files(), had.filter((f) => f.replace(/\\/g, '/') !== DAY));
});

test('an item goes to its list, in the line endings of the note', () => {
  assert.equal(addDayMedia('---\r\nreading: ["[[A]]"]\r\nx: 1\r\n---\r\n', 'reading', '[[B]]'), '---\r\nreading:\r\n  - "[[A]]"\r\n  - "[[B]]"\r\nx: 1\r\n---\r\n');
  const same = '---\nreading: ["[[Books/A|a]]"]\n---\n';
  assert.equal(addDayMedia(same, 'reading', '[[A]]'), same);
});
