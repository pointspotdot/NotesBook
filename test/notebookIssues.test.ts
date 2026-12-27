// SPDX-License-Identifier: GPL-3.0-or-later
// The Linear issues' page: what it reads from the notes, and changing a state there.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { dividerPages, pagesAsColumns, pagesAsList, setPageAs } from '../src/notebook.ts';
import { issueLine } from '../src/linearNew.ts';
import { issueChanged, issuesPage, phoneLinear } from '../src/notebookIssues.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const NOW = new Date(2027, 2, 20, 9);
let dir: string;
let c: any;
const note = (name: string, props: string) => fs.writeFile(path.join(dir, name), `---\n${props}\n---\nMine.\n`);
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-issues-'));
  for (const d of ['.state', 'Linear/Old', 'Work/Linear']) await fs.mkdir(path.join(dir, d), { recursive: true });
  c = { vaultPath: dir, stateDir: path.join(dir, '.state'), vault: { ...structuredClone(DEFAULT_ROLES), linearFolder: 'Linear' }, accounts: [], taskLists: [], language: 'en' };
  await fs.writeFile(path.join(dir, '.state', 'state.json'), JSON.stringify({ nextId: 1, tasks: {}, notes: {}, linear: {
    folder: 'Linear', board: true, columns: ['Todo', 'In Progress', 'Done', 'Ideas', 'Renamed'],
    notes: { u1: { issue: 'ENG-1', team: 'eng', state: 'Todo', assignee: '' }, u2: { issue: 'DES-2', team: 'des', state: 'Ideas', assignee: '' } },
    states: { eng: ['Todo', 'In Progress', 'Done'], des: ['Ideas', 'Done'] },
  } }));
  await note('Linear/ENG-1 One.md', 'issue: ENG-1\ntitle: "One: \\"a\\""\nstate: Todo\nassignee: Ana\ndue:\nclosed:\nurl: "https://linear.app/example/issue/ENG-1/one"');
  await note('Linear/Old/DES-2 Two.md', 'issue: DES-2\ntitle: Two\nstate: Ideas\ndue: 2027-03-22\nurl: "javascript:alert(1)"');
  await note('Linear/ENG-3 Three.md', 'issue: ENG-3\ntitle: Three\nstate: Done\nclosed: 2027-03-18');
  await note('Linear/ENG-4 Four.md', 'issue: ENG-4\ntitle: Four\nstate: Done\nclosed: 2027-01-02');
  await note('Linear/Ideas.md', 'tags: x');
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('the open issues and those done lately, with the states their teams have; other notes after', async () => {
  const p = await issuesPage(c, 'Linear', NOW);
  assert.deepEqual(p.columns, ['Todo', 'In Progress', 'Done', 'Ideas'], 'without one Linear no longer has');
  assert.deepEqual(p.items.map((i) => [i.issue, i.title, i.state, i.due ?? '']), [['DES-2', 'Two', 'Ideas', '2027-03-22'], ['ENG-1', 'One: "a"', 'Todo', ''], ['ENG-3', 'Three', 'Done', '']]);
  assert.deepEqual(p.items[0].states, ['Ideas', 'Done']);
  assert.equal(p.items[0].url, undefined);
  assert.equal(p.items[1].assignee, 'Ana');
  assert.deepEqual(p.others.flatMap((ch) => ch.notes.map((n) => n.name)).sort(), ['ENG-4 Four', 'Ideas']);
});

test('a state is written in the note, and only one its team has', async () => {
  const file = path.join(dir, 'Linear/ENG-1 One.md');
  const text = await fs.readFile(file, 'utf8');
  assert.equal((await issueChanged(c, 'state', 'In Progress'))(text), text.replace('state: Todo', 'state: In Progress'));
  await assert.rejects(async () => (await issueChanged(c, 'state', 'Ideas'))(text), /no such state/);
  await assert.rejects(async () => (await issueChanged(c, 'state', 'Todo'))('---\ntags: x\n---\n'), /not an issue/);
});

test('a day and a priority are written, or emptied, and shown', async () => {
  const file = path.join(dir, 'Linear/ENG-1 One.md');
  let text = await fs.readFile(file, 'utf8');
  for (const [what, value] of [['due', '2027-03-25'], ['priority', 'High']]) text = (await issueChanged(c, what, value))(text);
  await fs.writeFile(file, text);
  const one = async () => (await issuesPage(c, 'Linear', NOW)).items.find((i) => i.issue === 'ENG-1')!;
  assert.deepEqual([(await one()).due, (await one()).priority], ['2027-03-25', 'High']);
  assert.equal((await issueChanged(c, 'priority', 'High'))(text), text);
  for (const what of ['due', 'priority']) text = (await issueChanged(c, what, ''))(text);
  await fs.writeFile(file, text);
  assert.deepEqual([(await one()).due, (await one()).priority], [undefined, undefined]);
  for (const [what, value] of [['due', '2027-02-31'], ['priority', 'Huge'], ['title', 'x']]) await assert.rejects(async () => (await issueChanged(c, what, value))(text));
});

test('only the issues’ own folder has this page, unless another is chosen for it', async () => {
  const kinds = async () => Object.fromEntries((await dividerPages(c)).map((d) => [d.folder, d.kind]));
  assert.equal((await kinds()).Linear, 'issues');
  c.vault.linearFolder = 'Work/Linear';
  assert.notEqual((await kinds()).Work, 'issues');
  assert.notEqual((await kinds()).Linear, 'issues');
});

test('groups, a list or columns: the one chosen stays', async () => {
  const now = async () => [await pagesAsList(c.stateDir), await pagesAsColumns(c.stateDir)];
  await setPageAs(c.stateDir, 'Linear', 'columns');
  assert.deepEqual(await now(), [[], ['Linear']]);
  await setPageAs(c.stateDir, 'Linear', 'list');
  assert.deepEqual(await now(), [['Linear'], []]);
  await setPageAs(c.stateDir, 'Linear', 'cards');
  assert.deepEqual(await now(), [[], []]);
  await assert.rejects(setPageAs(c.stateDir, 'Linear', 'x'));
});

test('the phone app reads the same issues, and its lines are read here (test/fixtures/issues-page.json)', async () => {
  const f = JSON.parse(await fs.readFile(path.join(import.meta.dirname, 'fixtures', 'issues-page.json'), 'utf8'));
  await fs.rm(path.join(dir, 'Linear'), { recursive: true });
  for (const [name, text] of Object.entries<string>(f.notes)) {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), text);
  }
  const file = path.join(dir, '.state', 'state.json');
  const state = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.equal(await phoneLinear(c), undefined, 'without Linear');
  state.linearTeams = [{ id: 'eng', key: 'ENG', name: 'Engineering' }, { id: 'des', key: 'DES', name: 'Design' }, { id: 'ops', key: 'OPS', name: 'Operations' }];
  state.linear.notes = Object.fromEntries(['ENG-1', 'DES-2', 'ENG-10', 'ENG-3', 'ENG-4', 'ENG-5'].map((issue) => [issue, { issue, team: issue.slice(0, 3).toLowerCase(), state: '', assignee: '' }]));
  await fs.writeFile(file, JSON.stringify(state));
  assert.deepEqual(await phoneLinear(c), f.linear);
  assert.deepEqual(await phoneLinear({ ...c, vault: { ...c.vault, linearFolder: '' } }), { teams: f.linear.teams.map(({ key, name }: any) => ({ key, name })) }, 'without notes, only to make them');
  const { items } = await issuesPage(c, 'Linear', new Date(`${f.today}T09:00`));
  assert.deepEqual(items.map(({ note: _, ...i }) => i), f.items);
  const one = f.notes['Linear/ENG-1 One.md'];
  for (const { what, value } of f.changes) assert.equal((await issueChanged(c, what, value))(one).replace(/ +$/gm, ''), one.replace(new RegExp(`^${what}:.*$`, 'm'), `${what}: ${value}`.trimEnd()));
  for (const l of f.lines) assert.deepEqual(issueLine(l.line), l.says);
});
