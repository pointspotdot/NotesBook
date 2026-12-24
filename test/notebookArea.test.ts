// SPDX-License-Identifier: GPL-3.0-or-later
// A divider kept as an area: what's coming, the inbox, projects, roles, events and texts.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import * as nb from '../src/notebook.ts';
import { addToArea, readArea, sortInArea } from '../src/notebookArea.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const NOW = new Date(2027, 2, 10, 12);
const CLUB = '10 ✊ Community/🌳 Garden Club';
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const names = (list: { name: string }[]) => list.map((x) => x.name);
const area = async () => (await readArea(c, '10 ✊ Community', NOW)).areas[0];

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-area-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], vault: { ...DEFAULT_ROLES, templatesFolder: 'Templates', tasksFolder: 'Tasks' } } as unknown as Config;
  await write(`${CLUB}/📖 About.md`);
  await write(`${CLUB}/🌳 Garden Club.md`);
  await write(`${CLUB}/📥 Inbox/2027-04-01 Lunch.md`, '---\nlocation: "The hall"\n---\n');
  await write(`${CLUB}/🔁 Projects/Seed library/Seed library.md`, '# Seed library\n\n> Seeds to **borrow**.\n\n## Rules\n');
  await write(`${CLUB}/🔁 Projects/Seed library/Sessions/2027-03-10 Sorting.md`, '---\ntime: "10:00"\nevent_status: cancelled\n---\n');
  await write(`${CLUB}/🔁 Projects/Map.md`, 'Open gardens.\n');
  await write(`${CLUB}/🧭 Roles/💻 Website/Website.md`, '## Inventory\nwords\n');
  await write(`${CLUB}/📅 Events/2027-03-09 Open day.md`);
  await write(`${CLUB}/📅 Events/Workshop.md`, '---\ndate: 2027-01-05\n---\n');
  await fs.mkdir(path.join(vault, CLUB, '🗣️ Meetings'));
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('an area says what is coming, from any of its folders, and what is past', async () => {
  const a = await area();
  assert.deepEqual([a.folder, a.name, a.main, names(a.notes)], [CLUB, 'Garden Club', `${CLUB}/🌳 Garden Club.md`, ['📖 About']]);
  assert.deepEqual(a.coming.map((n) => [n.date, n.name, n.time, n.place, n.cancelled]), [['2027-03-10', 'Sorting', '10:00', undefined, true], ['2027-04-01', 'Lunch', undefined, 'The hall', undefined]]);
  assert.deepEqual(a.events.map((n) => [n.date, n.name]), [['2027-03-09', 'Open day'], ['2027-01-05', 'Workshop']]);
  assert.deepEqual([names(a.inbox), a.meetings, a.makes], [['Lunch'], [], ['events', 'meetings']]);
});

test('a project is a folder or a note, with what its main note says before its headings', async () => {
  const a = await area();
  assert.deepEqual(a.projects.map((p) => [p.name, p.says, names(p.notes)]), [['Seed library', 'Seeds to borrow.', ['2027-03-10 Sorting']], ['Map', 'Open gardens.', []]]);
  assert.deepEqual(a.roles.map((r) => [r.name, r.note, r.says]), [['Website', `${CLUB}/🧭 Roles/💻 Website/Website.md`, undefined]]);
});

test('the notes outside an area come apart, and a divider can be the area itself', async () => {
  await write('10 ✊ Community/Loose.md');
  await write('10 ✊ Community/Other/Thing.md');
  assert.deepEqual((await readArea(c, '10 ✊ Community', NOW)).others.map((o) => [o.name, names(o.notes)]), [['', ['Loose']], ['Other', ['Thing']]]);
  await write('Work/Projetos/Um.md');
  await write('Work/Reuniões/2027-03-01 Equipa.md');
  const [work] = (await readArea(c, 'Work', NOW)).areas;
  assert.deepEqual([work.name, names(work.projects), names(work.meetings)], ['', ['Um'], ['Equipa']]);
  await assert.rejects(readArea(c, '..', NOW), /not in the vault/);
});

test('a divider with two of its folders gets this page by itself, and one does not', async () => {
  await write('Crafts/Projects/Scarf.md');
  await write('Crafts/Ideas/Hat.md');
  const kinds = Object.fromEntries((await nb.dividerPages(c)).map((d) => [d.name, d.kind]));
  assert.deepEqual([kinds.Community, kinds.Crafts], ['area', 'list']);
  await nb.setPageKind(c, '10 ✊ Community', 'list');
  assert.equal((await nb.dividerPages(c)).find((d) => d.name === 'Community')?.kind, 'list');
});

test('the task lists with the name of the area or a project are counted while they have something to do', async () => {
  c.taskLists = ['Community', 'Seed Library', 'Garden Club', 'Home'].map((n) => ({ key: n, note: n })) as Config['taskLists'];
  const list = (lines: string) => `%% vault-sync:start tarefas %%\n${lines}\n%% vault-sync:end tarefas %%\n`;
  await write('Tasks/Community.md', list('- [ ] One %%t1%%\n- [x] Two %%t2%%'));
  await write('Tasks/Seed Library.md', list('- [ ] Three 📅 2027-03-01 %%t3%%\n- [ ] Four 📅 2027-05-01 %%t4%%'));
  await write('Tasks/Garden Club.md', list('- [x] Five %%t5%%'));
  await write('Tasks/Home.md', list('- [ ] Six %%t6%%'));
  const { tasks } = await readArea(c, '10 ✊ Community', NOW);
  assert.deepEqual(tasks.map((t) => [t.name, t.open]), [['Community', 1], ['Seed Library', 2]]);
});

test('an event and a meeting are made from their templates, with their day, and never replace one', async () => {
  await write('Templates/📅 Event.md', '---\ndate: \nrole: \n---\n# {{title}}\n');
  const make = (body: object) => addToArea(c, { divider: '10 ✊ Community', area: CLUB, ...body }, NOW);
  const first = await make({ kind: 'events', title: 'Plant: swap', date: '2027-05-02' });
  assert.equal(first, `${CLUB}/📅 Events/2027-05-02 Plant swap.md`);
  assert.equal(await read(first), '---\ndate: 2027-05-02\nrole: \n---\n# 2027-05-02 Plant swap\n');
  assert.equal(await make({ kind: 'events', title: 'Plant swap', date: '2027-05-02' }), `${CLUB}/📅 Events/2027-05-02 Plant swap 2.md`);
  // Without a template, only the day.
  assert.equal(await read(await make({ kind: 'meetings', title: 'Board', date: '2027-05-03' })), '---\ndate: 2027-05-03\n---\n');
  await assert.rejects(make({ kind: 'events', title: 'x', date: '2027-02-30' }), /Choose the day/);
  await assert.rejects(make({ kind: 'events', title: ' ', date: '2027-05-02' }), /name/);
  await assert.rejects(make({ kind: 'writing', title: 'x' }), /not in the vault/);
  await assert.rejects(make({ kind: 'events', title: 'x', date: '2027-05-02', area: '../out' }), /not in the vault/);
});

test("a note of the area's inbox goes only to the area's folders, and never replaces one", async () => {
  const lunch = `${CLUB}/📥 Inbox/2027-04-01 Lunch.md`;
  const sort = (note: string, to: string) => sortInArea(c, { divider: '10 ✊ Community', area: CLUB, note, to });
  assert.deepEqual(names((await area()).places).sort(), ['Events', 'Meetings', 'Projects', 'Projects / Seed library', 'Projects / Seed library / Sessions', 'Roles', 'Roles / Website']);
  for (const bad of ['..', 'Templates', `${CLUB}/📥 Inbox`, CLUB]) await assert.rejects(sort(lunch, bad), /not in the vault/);
  await assert.rejects(sort(`${CLUB}/📖 About.md`, `${CLUB}/📅 Events`), /inbox/);
  await write(`${CLUB}/📅 Events/2027-04-01 Lunch.md`, 'another');
  assert.equal(await sort(lunch, `${CLUB}/📅 Events`), `${CLUB}/📅 Events/2027-04-01 Lunch 2.md`);
  assert.equal(await read(`${CLUB}/📅 Events/2027-04-01 Lunch.md`), 'another');
  assert.deepEqual((await area()).inbox, []);
});
