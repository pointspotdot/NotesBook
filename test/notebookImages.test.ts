// SPDX-License-Identifier: GPL-3.0-or-later
// Images in a note's text: which are shown and how, and where new ones are kept.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { addImage, imageIn, imageKind } from '../src/notebookImages.ts';
import { NotebookApi } from '../src/settings/notebookApi.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { looksOf } from '../src/settings/static/page/noteeditor.js';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const NOW = new Date(2027, 2, 10, 9, 5, 7);
const GIF = Buffer.from('GIF89a one');
const PNG = Buffer.from('\x89PNG\r\n\x1a\n one', 'latin1');
const write = async (note: string, text: string | Buffer) => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-images-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], habits: [], vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily' } } as unknown as Config;
  await write('Crafts/Shawl.md', 'Text\n');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('an image is kept next to its note, by what it is and never over another one', async () => {
  const add = (name: string, bytes = GIF, note = 'Crafts/Shawl.md') => addImage(c, note, name, bytes, NOW);
  assert.equal(await add('My [cat] #1.png'), 'My cat 1.gif');
  assert.deepEqual(await fs.readFile(path.join(vault, 'Crafts/_files/My cat 1.gif')), GIF);
  assert.equal(await add('My cat 1.gif'), 'My cat 1.gif', 'the same one again');
  assert.equal(await add('My cat 1.gif', Buffer.from('GIF89a two')), 'My cat 1 2.gif');
  assert.equal(await add('', PNG), 'Pasted image 20270310090507.png');
  // Another folder's has the name already: the link says which one.
  assert.equal(await add('My cat 1.gif', Buffer.from('GIF89a other'), 'Yarn/Wool.md'), 'Yarn/_files/My cat 1.gif');
  assert.match(await add('..\\..\\..\\out.gif'), /^[^/\\]+\.gif$/);
  for (const bad of ['<svg onload="x">', '%PDF-1.4', '', 'BM']) await assert.rejects(add('a.png', Buffer.from(bad)), /cannot be shown here/);
  assert.deepEqual(['\xff\xd8\xff\xe0', 'RIFF0000WEBP', '\0\0\0 ftypavif', '\0\0\0 ftypheic'].map((s) => imageKind(Buffer.from(s, 'latin1'))), ['.jpg', '.webp', '.avif', null]);
});

test('the requests: an image is sent as it is, and found by its name, by its path or next to the note', async () => {
  const api = new NotebookApi();
  const call = async (route: string, query: Record<string, string>, body: unknown = null) => {
    let got: any;
    await api.handle(route, new URL(`http://x/?${new URLSearchParams(query)}`), body, c, NOW, (code, b) => (got = { code, ...(b as object) }), (type, bytes) => (got = { type, bytes }));
    return got;
  };
  const note = 'Crafts/Shawl.md';
  assert.deepEqual(await call('POST /api/notebook/add-image', { note, name: 'Cat.gif' }, GIF), { code: 200, image: 'Cat.gif' });
  assert.equal(await fs.readFile(path.join(vault, note), 'utf8'), 'Text\n', 'the page writes the link');
  for (const name of ['cat.gif', '_files/Cat.gif', 'Crafts/_files/Cat.gif']) assert.deepEqual(await call('GET /api/notebook/note-image', { note, name }), { type: 'image/gif', bytes: GIF });
  for (const name of ['no.gif', '../../cat.gif.txt', 'Shawl.md']) assert.equal((await call('GET /api/notebook/note-image', { note, name })).code, 422);
  assert.equal((await call('POST /api/notebook/add-image', { note: 'No.md', name: 'Cat.gif' }, GIF)).code, 422);
  assert.equal(await fs.stat(path.join(vault, '_files')).catch(() => null), null);
  assert.equal(await imageIn(c, 'Yarn/Wool.md', 'Cat.gif'), 'Crafts/_files/Cat.gif');
});

test('an image is drawn in place of its signs, with its size, and its signs come back where the cursor is', () => {
  const images = (text: string, cursor = -1) => looksOf(text, cursor).filter((x: any) => x.image).map((x: any) => ({ ...x.image, ...(x.raw ? { raw: true } : {}) }));
  assert.deepEqual(images('x\n\n![[My cat.PNG]]\n'), [{ name: 'My cat.PNG', alt: '' }]);
  assert.deepEqual(images('![[cat.png|300]]'), [{ name: 'cat.png', alt: '', width: 300 }]);
  assert.deepEqual(images('![[cat.png|300]]', 4), [{ name: 'cat.png', alt: '', width: 300, raw: true }]);
  assert.deepEqual(images('![A cat|300x200](_files/my%20cat.png)'), [{ name: '_files/my cat.png', alt: 'A cat', width: 300, height: 200 }]);
  assert.deepEqual(images('| a |\n|---|\n| ![\\|80](https://example.com/c) |'), [{ url: 'https://example.com/c', alt: '', width: 80 }]);
  assert.deepEqual(images('> <img src="https://example.com/c.jpg" alt="" width="110" align="left">**Author:** A'), [{ url: 'https://example.com/c.jpg', alt: '', width: 110, left: true }]);
  for (const no of ['`![[cat.png]]`', '```\n![[cat.png]]\n```', '![a](http://example.com/a.png)', '![a](file:///C:/a.png)', '![a](javascript:x.png)', '<img src="javascript:x.png">', '![[Other note]]']) assert.deepEqual(images(no), [], no);
});

test('a <br> starts another line, but where the cursor is', () => {
  const text = '| a |\n|---|\n| x<br>y |';
  assert.deepEqual([-1, text.indexOf('<br>') + 1].map((at) => looksOf(text, at).filter((x: any) => x.newLine).length), [1, 0]);
});

test('what is not an image is a link: another note, a PDF, and a cover that opens its note', () => {
  const links = (text: string) => looksOf(text).filter((x: any) => x.link).map((x: any) => x.link);
  assert.deepEqual(links('![[Rules.pdf#page=3]] ![[Other note]]'), [{ note: 'Rules.pdf#page=3' }, { note: 'Other note' }]);
  assert.deepEqual(links('[![A|50](https://example.com/a.png)](<Media/Films/A film.md>)'), [{ note: 'Media/Films/A film' }]);
  assert.equal(looksOf('[a](javascript:x.md)').some((x: any) => x.link), false);
});
