// SPDX-License-Identifier: GPL-3.0-or-later
// Finding a section's notes by their fields, here and in the phone app (NoteFiltersTest.kt reads the same examples), and
// the same lists for Obsidian.
import assert from 'node:assert/strict';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { setFilters } from '../src/notebook.ts';
import { baseText, makeBase, readFilters } from '../src/notebookFilters.ts';
import { addDivider, renameDivider } from '../src/notebookFolders.ts';
import { NoteEditor } from '../src/noteEditor.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { factsOf, left } from '../src/settings/static/page/notefilters.js';

const x = JSON.parse(readFileSync(new URL('./fixtures/note-filters.json', import.meta.url), 'utf8'));
const notes = x.notes.map((n: { path: string; text: string }) => ({ note: n.path, name: path.posix.basename(n.path, '.md'), text: n.text }));

test('the fields to find notes by, and the notes left', () => {
  const facts = factsOf(notes, x.template) as any;
  assert.deepEqual(facts.fields, x.fields);
  for (const c of x.cases) assert.deepEqual(left(notes, facts, c).map((n: { name: string }) => n.name), c.left, JSON.stringify(c));
  assert.deepEqual(factsOf(notes.slice(0, 1), x.template).fields, [], 'one note alone has nothing to choose between');
});

let dir: string;
let vault: string;
let configPath: string;
const c = () => loadConfig(configPath);
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-filters-'));
  vault = path.join(dir, 'vault');
  configPath = path.join(dir, 'config.json');
  await fs.mkdir(path.join(vault, '.obsidian'), { recursive: true });
  await fs.mkdir(path.join(vault, 'Templates'));
  await fs.writeFile(path.join(vault, 'Templates/Recipe.md'), x.template);
  await fs.writeFile(configPath, JSON.stringify({ vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', oauth: { clientId: 'abc123', clientSecret: 'GOCSPX-super-secret-value' }, accounts: [], vault: { templatesFolder: 'Templates' } }));
  await addDivider(c(), { name: 'Recipes', kind: 'sheets', template: 'Templates/Recipe.md' });
  for (const n of notes) await fs.writeFile(path.join(vault, n.note), n.text);
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('what was chosen stays, also after the section got another name', async () => {
  const names = (f: { name: string }[]) => f.map((y) => y.name).sort();
  assert.deepEqual(names((await readFilters(c(), 'Recipes')).fields), ['fast', 'made_on', 'rating', 'status']);
  await setFilters(c(), { folder: 'Recipes', by: { status: 'made', rating: '' }, sort: 'name' });
  const chosen = { by: { status: 'made' }, sort: 'name' };
  assert.deepEqual((await readFilters(c(), 'Recipes')).chosen, chosen);
  await assert.rejects(setFilters(c(), { folder: '../x' }));
  await renameDivider(c(), { folder: 'Recipes', name: 'Food' }, { configPath, editor: new NoteEditor(vault, path.join(dir, 'copies')) });
  assert.deepEqual((await readFilters(c(), 'Food')).chosen, chosen);
});

test('a Base for Obsidian, only when it’s asked for and never over one that’s there', async () => {
  const before = await readFilters(c(), 'Recipes');
  assert.deepEqual([before.base, before.takesBase], [null, true]);
  assert.equal(await makeBase(c(), 'Recipes'), 'Recipes/Recipes.base');
  const file = path.join(vault, 'Recipes/Recipes.base');
  const text = await fs.readFile(file, 'utf8');
  assert.match(text, /file\.inFolder\("Recipes"\)/);
  assert.match(text, /name: "made"\n    filters:\n      and:\n        - 'note\["status"\] == "made"'/);
  await fs.writeFile(file, 'mine');
  assert.equal(await makeBase(c(), 'Recipes'), 'Recipes/Recipes.base');
  assert.equal(await fs.readFile(file, 'utf8'), 'mine');
  assert.equal((await readFilters(c(), 'Recipes')).base, 'Recipes/Recipes.base');
  await assert.rejects(makeBase(c(), 'Templates'));
});

test('names with quotes and spaces stay whole in the Base', () => {
  const text = baseText("Tom's", [{ name: 'made on', kind: 'choice', options: ['it’s "it"', "don't"] }], 'All');
  assert.ok(text.includes(`'file.inFolder("Tom''s")'`));
  assert.ok(text.includes(`'note["made on"] == "don''t"'`));
});
