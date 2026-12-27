// SPDX-License-Identifier: GPL-3.0-or-later
// The kinds of project: each a template of the vault, with what its notes need.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { newNote } from '../src/notebook.ts';
import { knownFields } from '../src/notebookFields.ts';
import { projectTextFor } from '../src/notebookTemplates.ts';
import { addProjectType, projectTypes, shapes, shapeText } from '../src/projectTypes.ts';
import { inProgress, leftOffLines, lastUpdate } from '../src/projects.ts';
import { VaultIO } from '../src/vault/io.ts';
import { writeNotesbookFile } from '../src/vault/notesbookFile.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { fieldsIn, withShape } from '../src/settings/static/page/notefields.js';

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
const noteParts = (text: string) => {
  const [, yaml, body] = /^---\n([^]*?)\n---\n([^]*)$/.exec(text)!;
  return { yaml, body };
};
const make = async (title: string, type?: string) => read(await newNote(c(), 'Projects', title, await projectTextFor(c(), 'Projects', now, type)));
const setUp = async (language: 'en' | 'pt') => fs.writeFile(configPath, JSON.stringify({ language, accounts: [], vaultPath: vault, vault: { dailyFolder: 'Daily', templatesFolder: 'Templates' } }));

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-types-'));
  vault = path.join(dir, 'vault');
  configPath = path.join(dir, 'config.json');
  await fs.mkdir(path.join(vault, 'Projects'), { recursive: true });
  await fs.mkdir(path.join(vault, 'Templates'));
  await setUp('en');
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('every shape is a project in progress, in both languages, with fields the note knows how to show', () => {
  for (const language of ['en', 'pt'] as const) {
    for (const s of shapes(language)) {
      const text = shapeText({ ...c(), language }, s.id, 'Kind').replaceAll('{{title}}', 'X').replace('{{date:YYYY-MM-DD}}', '2026-12-05');
      const parts = noteParts(text);
      assert.ok(inProgress(text), s.id);
      assert.deepEqual(leftOffLines(text), [], `${s.id}: nothing is said yet`);
      assert.equal(lastUpdate(text), undefined);
      const fields = fieldsIn(parts.yaml, parts.body);
      assert.deepEqual(fields.map((f: any) => f.name.replaceAll('_', ' ')).filter((n: string) => !['category', 'status', 'started', 'finished'].includes(n)), s.fields);
      assert.equal(fields.find((f: any) => f.name === 'status').options.length, 3);
      assert.ok(fields.filter((f: any) => /^(deadline|prazo|finished)$/.test(f.name)).every((f: any) => f.kind === 'date'));
      const heads = [...text.matchAll(/^## (.*)$/gm)].map((m) => m[1]);
      assert.deepEqual(heads.slice(1, -1), s.parts, s.id);
      assert.match(heads.at(-1)!, language === 'pt' ? /Dias/ : /Days/);
      assert.equal((text.match(/```/g) ?? []).length, 2);
    }
  }
});

test('the kinds are the templates with one, and the ones written in projects', async () => {
  await write('Templates/Project.md', '---\ncategory: \nstatus: in progress\n---\n');
  await write('Templates/Pots.md', '---\ncategory: "Pottery"\nstatus: in progress\n---\n# {{title}}\n');
  await write('Templates/Recipe.md', '---\ncategory: Soup\n---\n');
  await write('Projects/Bowl.md', '---\ncategory: pottery\nstatus: paused\n---\n');
  await write('Projects/Home/Shelf.md', '---\ncategory: Woodwork\nstatus: finished\n---\n');
  await write('Projects/Not one.md', '---\ncategory: Other\n---\n');
  assert.deepEqual(await projectTypes(c(), 'Projects'), [{ name: 'Pottery', template: 'Templates/Pots.md' }, { name: 'Woodwork' }]);
});

test('a kind is added with its shape, and new projects start from it', async () => {
  assert.deepEqual(await addProjectType(c(), { folder: 'Projects', name: '  Short   stories ', shape: 'writing' }), { name: 'Short stories', template: 'Templates/Project - Short stories.md' });
  const text = await make('The lighthouse', 'short stories');
  assert.match(text, /^---\ncategory: Short stories\nstatus: in progress\nformat: \nword_goal: \ndeadline: \nstarted: "?2026-12-05"?\nfinished: \n---\n# The lighthouse\n/);
  assert.match(text, /## Where I left off\nChapter or scene: \nRemember: \n/);
  for (const body of [{ name: 'SHORT STORIES', shape: 'course' }, { name: '', shape: 'course' }, { name: '../x', shape: 'course' }, { name: 'a: b', shape: 'course' }, { name: 'X', shape: 'toString' }]) {
    await assert.rejects(addProjectType(c(), { folder: 'Projects', ...body }));
  }
  await assert.rejects(addProjectType(c(), { folder: 'Nowhere', name: 'X', shape: 'course' }));
  assert.deepEqual(await fs.readdir(path.join(vault, 'Templates')), ['Project - Short stories.md']);
});

test('one only written in projects takes a template and keeps its name; without one, the simple project says it', async () => {
  await write('Projects/Shelf.md', '---\ncategory: Woodwork\nstatus: in progress\n---\n');
  assert.match(await make('Stool', 'Woodwork'), /^---\ncategory: Woodwork\nstatus: in progress\n[^]*## Updates/);
  assert.equal((await addProjectType(c(), { folder: 'Projects', name: 'woodwork', shape: 'woodwork' })).name, 'Woodwork');
  assert.match(await make('Bench', 'Woodwork'), /## Cut list/);
  await assert.rejects(projectTextFor(c(), 'Projects', now, 'Gone'));
  assert.equal(await make('Plain'), '');
});

test('in Portuguese, with its words', async () => {
  await setUp('pt');
  assert.equal((await addProjectType(c(), { folder: 'Projects', name: 'Croché', shape: 'yarn' })).template, 'Templates/Projeto - Croché.md');
  assert.match(await make('Manta', 'Croché'), /category: Croché\nstatus: em curso\nreceita: \nfio: \nagulha: \npara_quem: \n[^]*Carreira: \nLembrar: \n/);
});

test('a project’s field offers the kinds, and the phone gets them', async () => {
  await addProjectType(c(), { folder: 'Projects', name: 'Course', shape: 'course' });
  const text = '---\ncategory: \nstatus: in progress\n---\n# X\n\n%% category: what kind (crochet, woodwork, a course...) %%\n';
  await write('Projects/X.md', text);
  const known = await knownFields(c(), 'Projects/X.md', text);
  assert.deepEqual(known.about.category, { kind: 'choice', options: ['', 'Course'] });
  assert.match(known.types![0].text!, /## Lessons/);
  const { yaml, body } = noteParts(text);
  assert.deepEqual(fieldsIn(yaml, body, known)[0], { name: 'category', value: '', kind: 'choice', options: ['', 'Course'] });
  assert.equal((await knownFields(c(), 'Projects/Y.md', '# Y\n')).types, undefined, 'only in a project');
  await writeNotesbookFile({ ...c(), stateDir: dir } as any, new VaultIO(false, () => {}));
  const its = JSON.parse(await read('NotesBook.json')).dividers.find((d: any) => d.folder === 'Projects');
  assert.deepEqual(its.types, [{ name: 'Course', template: 'Templates/Project - Course.md' }]);
});

test('joining a shape adds what is missing, and touches nothing that was written', () => {
  const template = shapeText(c(), 'yarn', 'Crochet');
  const yaml = 'category: Crochet\nstatus: in progress\npattern: "[[Leaf]]"\nfinished: ';
  const body = '# Scarf\n\n## Where I left off\nStep: the border\n\n## UPDATES\n- 2026-12-01 · cast on\n\n## My own part\nwords\n\n## 📅 Days\n```dataview\n## not a part\n```\n';
  const next = withShape(yaml, body, template);
  assert.deepEqual(next.adds, ['yarn', 'needle', 'for', 'Row', 'Remember', 'Materials', 'Photos']);
  assert.equal(next.yaml, `${yaml}\nyarn: \nneedle: \nfor: `);
  assert.equal(next.body, '# Scarf\n\n## Where I left off\nStep: the border\nRow: \nRemember: \n\n## Materials\n\n## UPDATES\n- 2026-12-01 · cast on\n\n## My own part\nwords\n\n## Photos\n\n## 📅 Days\n```dataview\n## not a part\n```\n');
  const again = withShape(next.yaml, next.body, template);
  assert.deepEqual([again.adds, again.body], [[], next.body], 'once is enough');
  assert.deepEqual(withShape(null, '# X', template), { yaml: null, body: '# X', adds: [] });
  const bare = withShape('status: in progress', '# X', template);
  assert.match(bare.body, /^# X\n\n## Where I left off\nRow: \nRemember: \n\n## Materials\n/);
});
