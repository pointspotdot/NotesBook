// SPDX-License-Identifier: GPL-3.0-or-later
// A new divider with its page, its folders and the template of its notes.
import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import * as nb from '../src/notebook.ts';
import { readArea } from '../src/notebookArea.ts';
import { keptAsCrafts } from '../src/notebookCrafts.ts';
import { addDivider, archiveDivider, renameDivider, restoreDivider } from '../src/notebookFolders.ts';
import { knownFields } from '../src/notebookFields.ts';
import { addMisc } from '../src/notebookMisc.ts';
import { deckNamed } from '../src/notebookDecks.ts';
import { keptAsSpirit } from '../src/notebookSpirit.ts';
import { addFolders, askedFor, chooseTemplate, dividerChoices, foldersFor, templateChoices, textFor } from '../src/notebookTemplates.ts';
import { NoteEditor } from '../src/noteEditor.ts';

let dir: string;
let vault: string;
let configPath: string;
const now = new Date(2026, 11, 5, 9, 30);
const c = () => loadConfig(configPath);
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const make = async (folder: string, title: string) => read(await nb.newNote(c(), folder, title, await textFor(c(), folder, now)));

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-templates-'));
  vault = path.join(dir, 'vault');
  configPath = path.join(dir, 'config.json');
  await fs.mkdir(path.join(vault, '.obsidian'), { recursive: true });
  await write('Templates/Daily.md', 'day');
  await write('Templates/📄 Recipe.md', '---\nserves: \n---\n# {{title}}\n{{date}} {{time}}\n');
  await write('Notes/a.md');
  await fs.writeFile(configPath, JSON.stringify({ vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', oauth: { clientId: 'abc123', clientSecret: 'GOCSPX-super-secret-value' }, accounts: [{ key: 'personal', calendars: [] }], taskLists: [] }));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('the templates to choose, without the ones of NotesBook’s own notes', async () => {
  assert.deepEqual(await templateChoices(c()), [{ template: 'Templates/📄 Recipe.md', name: 'Recipe' }]);
});

test('a new divider has its page, its folders and its template at once', async () => {
  const { folder } = await addDivider(c(), { name: 'Cooking', icon: '🍲', kind: 'sheets', template: 'Templates/📄 Recipe.md' });
  const page = (await nb.dividerPages(c())).find((d) => d.folder === folder)!;
  assert.deepEqual([page.kind, page.template], ['sheets', 'Templates/📄 Recipe.md']);
  assert.equal(await make(folder, 'Soup'), '---\nserves: \n---\n# Soup\n2026-12-05 09:30\n');
  assert.equal(await make('Notes', 'Plain'), '');

  await addDivider(c(), { name: 'Club', kind: 'area', folders: ['Events', 'Meetings', 'Ideas'] });
  assert.deepEqual((await fs.readdir(path.join(vault, 'Club'))).sort(), ['Events', 'Ideas', 'Meetings']);
  assert.equal((await readArea(c(), 'Club', now)).areas.length, 1);
});

test('what is known of a note’s fields: its section’s template, a title’s words, and what NotesBook writes', async () => {
  const { folder } = await addDivider(c(), { name: 'Cooking', kind: 'sheets', template: 'Templates/📄 Recipe.md' });
  const soup = await knownFields(c(), `${folder}/Soup.md`, '---\nserves: 4\n---\n');
  assert.match(soup.template, /^---\nserves: \n---/);
  assert.deepEqual([soup.about, soup.own, soup.rating], [{}, [], 'rating']);
  assert.equal((await knownFields(c(), 'Notes/a.md', '')).template, '', 'no template, nothing to offer');

  const { folder: shelf } = await addDivider(c(), { name: 'Shelf', kind: 'shelf' });
  const film = await knownFields(c(), `${shelf}/X.md`, '---\ntype: film\n---\n');
  assert.deepEqual(film.about.status, { kind: 'choice', options: ['want', 'watching', 'watched', 'dropped'] });
  assert.equal(film.about.rating.kind, 'stars');
  assert.match(film.template, /^---\n/);
  assert.equal((await knownFields(c(), `${shelf}/X.md`, '---\ntype: \n---\n')).about.status.options!.length, 10);

  assert.ok((await knownFields(c(), 'Notes/a.md', '---\nevent_id: abc123\n---\n')).own.includes('date'));
});

test('nothing is made when a choice is wrong', async () => {
  for (const [body, why] of [
    [{ kind: 'tasks' }, /kind of page/], [{ kind: 'x' }, /kind of page/], [{ kind: 'area', folders: ['../Out'] }, /no folder/], [{ kind: 'list', folders: ['Events'] }, /no folder/], [{ kind: 'area', folders: 'Events' }, /no folder/],
    [{ template: 'Notes/a.md' }, /template/], [{ template: '../x.md' }, /template/],
  ] as const) await assert.rejects(addDivider(c(), { name: 'Bad', ...body }), why);
  assert.equal(existsSync(path.join(vault, 'Bad')), false);
});

test('the pages know the folders made for them, in both languages', () => {
  for (const language of ['en', 'pt'] as const) {
    assert.ok(foldersFor('area', language).every((f) => nb.sectionOf(f)), language);
    assert.ok(keptAsCrafts(foldersFor('crafts', language)) && keptAsSpirit(foldersFor('spirit', language)), language);
    assert.deepEqual(askedFor('spirit', language).map(deckNamed), ['runes', 'tarot', 'cards', undefined], language);
    assert.deepEqual(askedFor('crafts', language), []);
  }
});

test('a simple project shows among the projects', async () => {
  const { folder } = await addDivider(c(), { name: 'Makes', kind: 'projects', template: 'project' });
  await make(folder, 'Shelf');
  const { groups } = await nb.projects(c(), folder, now);
  assert.deepEqual(groups.map((g) => [g.state, g.items.map((i) => i.name)]), [['now', ['Shelf']]]);
});

test('the template of a divider there already: chosen, changed, taken away, and gone from the vault', async () => {
  await chooseTemplate(c(), 'Notes', 'Templates/📄 Recipe.md');
  assert.match(await make('Notes', 'Bread'), /# Bread/);
  await fs.rm(path.join(vault, 'Templates/📄 Recipe.md'));
  await assert.rejects(textFor(c(), 'Notes', now), /Choose another one in Settings/);
  await assert.rejects(chooseTemplate(c(), 'Notes', 'Templates/📄 Recipe.md'), /not in the vault/);
  await chooseTemplate(c(), 'Notes', '');
  assert.equal(await make('Notes', 'Empty'), '');
  await assert.rejects(chooseTemplate(c(), '..', ''), /not in the vault/);
});

test('it follows the divider to another name, to the Archive and back', async () => {
  const tools = { configPath, editor: new NoteEditor(vault, path.join(dir, 'copies')) };
  const its = async (folder: string) => (await nb.dividerPages(c())).find((d) => d.folder === folder)?.template;
  await chooseTemplate(c(), 'Notes', 'project');
  await renameDivider(c(), { folder: 'Notes', name: 'Pages' }, tools);
  assert.equal(await its('Pages'), 'project');
  const { folder } = await archiveDivider(c(), { folder: 'Pages' }, tools);
  await restoreDivider(c(), { folder }, tools);
  assert.equal(await its('Pages'), 'project');
});

test('what is written on the reference page goes after the template', async () => {
  const body = { divider: 'Notes', title: 'Wifi', text: 'Under the router.' };
  assert.equal(await read(await addMisc(c(), body, (n) => `# ${n}\n\n`)), '# Wifi\n\nUnder the router.\n');
  assert.equal(await read(await addMisc(c(), body)), 'Under the router.\n');
});

test('the folders of a page, for a divider with none yet', async () => {
  await write('Full/Sub/a.md');
  const { bare } = await dividerChoices(c(), ['Notes', 'Full', '']);
  assert.deepEqual(bare, ['Notes']);
  await write('Inner/🔮 Runas/Fehu.md');
  await write('Inner/Wheel of the Year/Yule.md');
  await write('Inner/Projects/Shawl.md');
  const { missing } = await dividerChoices(c(), ['Notes', 'Inner', '']);
  assert.deepEqual(missing, { Inner: { crafts: ['Patterns', 'Ideas', 'Materials'], spirit: ['Tarot', 'Oracle cards', 'Practices', 'Study'] } }, 'known by any of their names');
  await addFolders(c(), 'Notes', 'crafts', ['Projects', 'Patterns']);
  assert.ok(existsSync(path.join(vault, 'Notes/Projects')) && existsSync(path.join(vault, 'Notes/a.md')));
  await assert.rejects(addFolders(c(), 'Notes', 'crafts', ['Meetings']), /no folder/);
});
