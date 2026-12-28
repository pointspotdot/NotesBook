// SPDX-License-Identifier: GPL-3.0-or-later
// The notes that link to one: what a person wrote, with the words around the link.
import assert from 'node:assert/strict';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { Config } from '../src/config.ts';
import { linksHere, writtenLinks } from '../src/noteBacklinks.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

test('the links in a text, with what is said around them (the phone finds the same)', () => {
  for (const { about, text, links } of JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures', 'links-here.json'), 'utf8'))) {
    assert.deepEqual(writtenLinks(text).map((l) => [l.link, l.says]), links, about);
  }
});

test('the notes that link to one, and not to another with its name; the made ones apart', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-backlinks-'));
  try {
    const write = async (note: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
      await fs.writeFile(path.join(vault, note), text);
    };
    const c = { vaultPath: vault, vault: { ...DEFAULT_ROLES, templatesFolder: 'Templates' } } as unknown as Config;
    await write('Ideas/Wool.md', 'About [[Wool]] itself');
    await write('Archive/Old/Wool.md', '');
    await write('Crafts/Scarf.md', 'Made with [[ideas/wool|it]].');
    await write('Crafts/Hat.md', '[[Archive/Old/Wool]] and [[Woollen]]');
    await write('Daily/2026-12-01.md', '---\nmaking: "[[Ideas/Wool]]"\n---\n');
    for (const made of ['Home.md', 'Templates/Craft.md', `${DEFAULT_ROLES.phone.folder}/Notes.md`, '.trash/Gone.md']) await write(made, '[[Ideas/Wool]]');
    const now = Date.now() / 1000;
    await fs.utimes(path.join(vault, 'Daily/2026-12-01.md'), now - 100, now - 100);
    assert.deepEqual((await linksHere(c, 'Ideas/Wool.md')).map((n) => [n.note, n.folder, n.says]), [['Crafts/Scarf.md', 'Crafts', 'Made with it.'], ['Daily/2026-12-01.md', 'Daily', '']]);
    assert.deepEqual((await linksHere(c, 'Archive/Old/Wool.md')).map((n) => n.note), ['Crafts/Hat.md']);
    assert.deepEqual(await linksHere(c, 'Crafts/Hat.md'), []);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});
