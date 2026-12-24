// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { NoteEditor } from '../src/noteEditor.ts';

let dir: string;
let vault: string;
let editor: NoteEditor;
const NOTE = 'Journal/Day.md';
const file = () => path.join(vault, NOTE);
const disk = () => fs.readFile(file(), 'utf8');
const copies = async (why: string) => {
  const at = editor.copiesDir(file());
  const names = (await fs.readdir(at).catch(() => [])).filter((f) => f.endsWith(`${why}.md`)).sort();
  return Promise.all(names.map((f) => fs.readFile(path.join(at, f), 'utf8')));
};

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-editor-'));
  vault = path.join(dir, 'vault');
  await fs.mkdir(path.join(vault, 'Journal'), { recursive: true });
  await fs.writeFile(file(), 'one\ntwo\nthree');
  editor = new NoteEditor(vault, path.join(dir, 'kept'));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('saves the text, keeping a copy of the note as it was only once', async () => {
  assert.deepEqual(await editor.sync(NOTE, 'one\ntwo\nthree', 'one!\ntwo\nthree'), { state: 'ok', text: 'one!\ntwo\nthree', wrote: true });
  await editor.sync(NOTE, 'one!\ntwo\nthree', 'one!!\ntwo\nthree');
  assert.equal(await disk(), 'one!!\ntwo\nthree');
  assert.deepEqual(await copies('before'), ['one\ntwo\nthree']);
});

test('a change made elsewhere meanwhile is joined, and one alone is only read', async () => {
  await fs.writeFile(file(), 'one\ntwo\nthree from Obsidian');
  const joined = 'one mine\ntwo\nthree from Obsidian';
  assert.deepEqual(await editor.sync(NOTE, 'one\ntwo\nthree', 'one mine\ntwo\nthree'), { state: 'ok', text: joined, wrote: true });
  assert.equal(await disk(), joined);
  await fs.writeFile(file(), 'new');
  assert.deepEqual(await editor.sync(NOTE, joined, joined), { state: 'ok', text: 'new', wrote: false });
});

test('the same line changed on both sides: nothing is written and both texts are kept', async () => {
  await fs.writeFile(file(), 'one\ntheirs\nthree');
  const r = await editor.sync(NOTE, 'one\ntwo\nthree', 'one\nmine\nthree');
  assert.equal(r.state, 'conflict');
  assert.equal(await disk(), 'one\ntheirs\nthree');
  assert.deepEqual(await copies('unsaved'), ['one\nmine\nthree']);
});

test('a deleted note is not made again by itself, and the text is kept', async () => {
  await fs.rm(file());
  assert.deepEqual(await editor.sync(NOTE, 'one', 'one more'), { state: 'gone' });
  assert.deepEqual(await copies('unsaved'), ['one more']);
  assert.equal(await editor.putBack(NOTE, 'one more'), true);
  assert.equal(await editor.putBack(NOTE, 'other'), false);
  assert.equal(await disk(), 'one more');
});

test('line ends and the byte order mark stay as they were', async () => {
  const cases: [before: string, base: string, mine: string, after: string][] = [
    ['a\r\nb\r\n', 'a\nb\n', 'a\nnew\nb\n', 'a\r\nnew\r\nb\r\n'],
    ['a\r\nb', 'a\nb', 'a\nb\nc', 'a\r\nb\r\nc'],
    ['a\r\nb\r\nc\nd\r\n', 'a\nb\nc\nd\n', 'A\nb\nc\nd\n', 'A\r\nb\r\nc\nd\r\n'],
    ['\uFEFFa\nb', 'a\nb', 'a\nB', '\uFEFFa\nB'],
    ['a', 'a', 'a\nb', 'a\nb'],
    ['a\r\nb\r\n', 'a\nb\n', '', ''],
  ];
  for (const [before, base, mine, after] of cases) {
    await fs.writeFile(file(), before);
    assert.equal(await editor.open(NOTE), base);
    await editor.sync(NOTE, base, mine);
    assert.equal(await disk(), after);
  }
});

test('a note that would not survive editing is refused, untouched', async () => {
  for (const bytes of [Buffer.from([0x61, 0xe9, 0x62]), Buffer.from('a\rb')]) {
    await fs.writeFile(file(), bytes);
    await assert.rejects(editor.open(NOTE), /UTF-8|line ends/);
    await assert.rejects(editor.sync(NOTE, 'a', 'b'), /UTF-8|line ends/);
    assert.deepEqual(await fs.readFile(file()), bytes);
  }
});

test('only notes inside the vault', async () => {
  await fs.writeFile(path.join(dir, 'outside.md'), 'x');
  await fs.symlink(dir, path.join(vault, 'link'), 'junction');
  for (const bad of ['../outside.md', path.join(dir, 'outside.md'), 'link/outside.md', '.obsidian/a.md', 'NotesBook.json', 'Journal/Day.md:x.md']) {
    await assert.rejects(editor.open(bad), /not a note|Only \.md/, bad);
  }
});

test('a write cut short at any byte is finished the next time the note is opened', async () => {
  const before = Buffer.from('one\ntwo\nthree and more');
  for (const after of [Buffer.from('one\nTWO\nthree, and é more and more'), Buffer.from('one\nshort')]) {
    const pending = path.join(editor.copiesDir(file()), 'pending.json');
    for (let k = 0; k <= after.length; k++) {
      await fs.mkdir(path.dirname(pending), { recursive: true });
      await fs.writeFile(pending, JSON.stringify({ before: before.toString('base64'), after: after.toString('base64') }));
      await fs.writeFile(file(), Buffer.concat([after.subarray(0, k), before.subarray(k)]));
      assert.equal(await editor.open(NOTE), after.toString(), `cut at ${k}`);
    }
    // Changed by someone since: their text stays.
    await fs.writeFile(pending, JSON.stringify({ before: before.toString('base64'), after: after.toString('base64') }));
    await fs.writeFile(file(), 'something else');
    assert.equal(await editor.open(NOTE), 'something else');
  }
});

test('the note keeps its creation date', async () => {
  const born = (await fs.stat(file())).birthtimeMs;
  await new Promise((done) => setTimeout(done, 30));
  await editor.sync(NOTE, 'one\ntwo\nthree', 'changed');
  assert.equal((await fs.stat(file())).birthtimeMs, born);
});

test('half a write of another program is never taken for its change', async () => {
  await editor.open(NOTE);
  await fs.writeFile(file(), '');
  setTimeout(() => void fs.writeFile(file(), 'one\ntwo\nthree\nfour'), 15);
  const r = await editor.sync(NOTE, 'one\ntwo\nthree', 'one mine\ntwo\nthree');
  assert.deepEqual(r, { state: 'ok', text: 'one mine\ntwo\nthree\nfour', wrote: true });
});

test('another program that writes the old text back over a save does not undo it', async () => {
  const saved = 'one\ntwo mine\nthree';
  await editor.sync(NOTE, 'one\ntwo\nthree', saved);
  await fs.writeFile(file(), 'one\ntwo\nthree\nadded'); // It had read the note before the save.
  // Nobody is typing any more: without knowing about it, the words would just vanish.
  assert.deepEqual(await editor.sync(NOTE, saved, saved), { state: 'ok', text: `${saved}\nadded`, wrote: true });
  assert.equal(await disk(), `${saved}\nadded`);
});

test('taking the words out later on is a change like any other', async () => {
  const saved = 'one\ntwo mine\nthree';
  await editor.sync(NOTE, 'one\ntwo\nthree', saved);
  await fs.writeFile(file(), 'one\ntwo\nthree');
  const later = new Date(Date.now() + 5000);
  await fs.utimes(file(), later, later);
  assert.deepEqual(await editor.sync(NOTE, saved, saved), { state: 'ok', text: 'one\ntwo\nthree', wrote: false });
});
