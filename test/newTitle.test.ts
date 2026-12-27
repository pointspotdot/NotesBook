// SPDX-License-Identifier: GPL-3.0-or-later
// A new title on a shelf: with its type, on the shelf at once.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { MEDIA_KINDS, saveTemplate, shelves } from '../src/notebook.ts';
import { newTitle } from '../src/notebookMedia.ts';
import { readProperty } from '../src/vault/frontmatter.ts';

let dir: string;
let vault: string;
const now = new Date(2026, 11, 5, 9, 30);
const setUp = async (language: 'en' | 'pt' = 'en') => {
  const file = path.join(dir, 'config.json');
  await fs.writeFile(file, JSON.stringify({ language, accounts: [], vaultPath: vault, vault: { mediaFolder: 'Media', mediaHub: 'Media/Media.md', templatesFolder: 'Templates', mediaTemplate: 'Templates/Media.md' } }));
  return { ...loadConfig(file), stateDir: dir };
};
const write = async (note: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-title-'));
  vault = path.join(dir, 'vault');
  for (const d of ['Media', 'Comics', 'Templates']) await fs.mkdir(path.join(vault, d), { recursive: true });
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('a new title of every kind is on the shelf, in both languages, and not with the other notes', async () => {
  for (const language of ['en', 'pt'] as const) {
    const c = await setUp(language);
    for (const kind of MEDIA_KINDS) {
      const text = await read(await newTitle(c, 'Media', `${language} ${kind}`, kind, now));
      assert.equal(text.match(/^---$/gm)?.length, 2, 'its properties once');
    }
    const got = await shelves(c, 'Media');
    assert.deepEqual(got.others, []);
    const items = got.shelves.flatMap((s) => s.items.map((i) => ({ shelf: s.shelf, name: i.name, kind: i.kind })));
    assert.deepEqual(items.map((i) => i.kind).sort(), [...MEDIA_KINDS].sort());
    for (const i of items) {
      assert.equal(i.name, `${language} ${i.kind}`);
      assert.equal(i.shelf, i.kind === 'artist' ? 'none' : 'want', i.name);
    }
    await fs.rm(path.join(vault, 'Media'), { recursive: true });
    await fs.mkdir(path.join(vault, 'Media'));
  }
});

test('it starts from the Media template, goes with the others of its type, and never over another', async () => {
  const c = await setUp();
  await write('Templates/Media.md', '---\ntype: \nstatus: \nrating: \n---\n# {{title}}\n\n## Notes\n');
  await write('Media/Books/Emma.md', '---\ntype: book\n---\n');
  const note = await newTitle(c, 'Media', 'Piranesi', 'book', now);
  assert.equal(note, 'Media/Books/Piranesi.md');
  assert.equal(await read(note), '---\ntype: book\nstatus: want\nrating: \n---\n# Piranesi\n\n## Notes\n');
  assert.equal(await newTitle(c, 'Media', 'Piranesi', 'book', now), 'Media/Books/Piranesi 2.md');
});

test('the title of another shelf stays in its section, from the template of that section', async () => {
  const c = await setUp();
  await write('Templates/Comic.md', '# {{title}}\n\nPages:\n');
  await saveTemplate(dir, 'Comics', 'Templates/Comic.md');
  const note = await newTitle(c, 'Comics', 'Little Nemo', 'book', now);
  assert.equal(note, 'Comics/Little Nemo.md');
  const text = await read(note);
  assert.equal(readProperty(text, 'type'), 'book');
  assert.match(text, /# Little Nemo\n\nPages:\n$/);
});

test('an unknown kind, no name, or a folder that is no section makes nothing', async () => {
  const c = await setUp();
  await assert.rejects(newTitle(c, 'Media', 'X', '', now), /Unknown kind of media/);
  await assert.rejects(newTitle(c, 'Media', ' ', 'book', now), /name/);
  await assert.rejects(newTitle(c, '../Media', 'X', 'book', now));
  assert.deepEqual(await fs.readdir(path.join(vault, 'Media')), []);
});
