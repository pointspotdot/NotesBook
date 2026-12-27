// SPDX-License-Identifier: GPL-3.0-or-later
// A divider kept as an area: what's coming, the inbox, projects, roles, events and texts.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import * as nb from '../src/notebook.ts';
import { addToArea, addToRole, phoneAreas, readArea, sortInArea } from '../src/notebookArea.ts';
import { openTasks, taskSaid, withTask } from '../src/roleTasks.ts';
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

test('what went by says the first thing written in it, and the events have their folder', async () => {
  await write(`${CLUB}/📅 Events/2027-03-09 Open day.md`, '---\ndate: 2027-03-09\n---\n%% vault-sync:start evento %%\nFrom Google\n%% vault-sync:end evento %%\n\n## Notes\nForty people **came**.\nMore.\n');
  const a = await area();
  assert.deepEqual(a.events.map((n) => n.says), ['Forty people came.', undefined]);
  assert.equal(a.eventsIn, `${CLUB}/📅 Events`);
  await write('Work/Projects/One.md');
  assert.equal((await readArea(c, 'Work', NOW)).areas[0].eventsIn, undefined);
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

test('the phone app shows the same page', async () => {
  const D = '10 ✊ Community';
  await write(`${D}/Loose.md`);
  await write(`${D}/Other/Thing.md`);
  await write(`${D}/Choir/Reuniões/2027-02-01 Voices.md`);
  await write(`${D}/Choir/Reuniões/No day.md`, '# No day\n\n## Notes\n- We **sang**.\n');
  await write(`${D}/Choir/Reuniões/2027-03-20.md`, '---\ntime: "9:00"\n---\n');
  await write(`${D}/Choir/Ideias/Tour.md`, '- a list\n');
  await write(`${CLUB}/🔁 Projects/Empty of words/Notes/One.md`);
  await fs.mkdir(path.join(vault, CLUB, '🔁 Projects', 'Nothing yet'));
  const says = [
    '# Says 0\n## Head\nx', '---\na: b\n---\n%% hint %%\n![[x.png]]\n---\n| a |\nThe [[Hall|hall]] one.\nTwo.', '- item\nafter', '> [!note] Titled\n> in',
    '```\ncode\n```\n%% vault-sync:start x %%\nmine\n%% vault-sync:end x %%\n1. n', 'word '.repeat(90), '# Another\ntext', '# Says 7\r\n\r\nWith **returns**.\r\n',
    '## To do\n- [ ] One\n- [x] Two\n- [ ] Three\n',
  ];
  for (const [i, text] of says.entries()) await write(`${CLUB}/🧭 Roles/Says ${i}.md`, text);
  c.taskLists = ['Community', 'Seed Library', 'Choir', 'Home'].map((n) => ({ key: n, note: n })) as Config['taskLists'];
  const list = (lines: string) => `%% vault-sync:start tarefas %%\n${lines}\n%% vault-sync:end tarefas %%\n`;
  await write('Tasks/Community.md', list('- [ ] One %%t1%%\n- [x] Two %%t2%%'));
  await write('Tasks/Seed Library.md', list('- [ ] Three 📅 2027-03-01 %%t3%%\n- [ ] Four 📅 2027-05-01 %%t4%%'));
  await write('Tasks/Choir.md', list('- [x] Five %%t5%%'));
  await write('Tasks/Home.md', list('- [ ] Six %%t6%%'));

  const all = (await fs.readdir(vault, { recursive: true, withFileTypes: true })).map((e) => ({ dir: e.isDirectory(), at: path.relative(vault, path.join(e.parentPath, e.name)).replaceAll('\\', '/') }));
  const paths = (dir: boolean) => all.filter((e) => e.dir === dir).map((e) => e.at).sort();
  const files: Record<string, string> = {};
  const changed: Record<string, number> = {};
  for (const [i, at] of paths(false).entries()) {
    files[at] = await read(at);
    changed[at] = Date.UTC(2027, 0, 1 + i, 12);
    await fs.utimes(path.join(vault, at), new Date(changed[at]), new Date(changed[at]));
  }
  const p = await readArea(c, D, NOW);
  const dated = (l: { note: string; name: string; date?: string; time?: string; place?: string; cancelled?: boolean }[]) =>
    l.map((n) => [n.note, n.name, n.date ?? null, n.time ?? '', n.place ?? '', Boolean(n.cancelled)]);
  const cards = (l: (typeof p.areas)[0]['projects']) => l.map((x) => [x.name, x.note ?? null, x.says ?? null, x.changed ? Date.parse(x.changed) : null, x.notes.map((n) => n.note), x.folder ?? null, x.toDo ?? 0]);
  const said = {
    divider: D, today: '2027-03-10', files, folders: paths(true), changed, areas: await phoneAreas(c, D),
    others: p.others.flatMap((o) => o.notes.map((n) => n.note)).sort(),
    tasks: p.tasks.map((t) => [t.name, t.open]),
    page: p.areas.map((a) => ({
      folder: a.folder, name: a.name, main: a.main ?? null, notes: a.notes.map((n) => n.note), coming: dated(a.coming), inbox: dated(a.inbox),
      projects: cards(a.projects), roles: cards(a.roles), events: dated(a.events), meetings: dated(a.meetings), writing: dated(a.writing), ideas: dated(a.ideas),
      says: Object.fromEntries([...a.events, ...a.meetings, ...a.writing, ...a.ideas].flatMap((n) => (n.says ? [[n.note, n.says]] : []))),
    })),
  };
  const file = new URL('./fixtures/area-page.json', import.meta.url);
  const json = `${JSON.stringify(said, null, 1)}\n`;
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, json);
  assert.deepEqual(JSON.parse(json), JSON.parse(await fs.readFile(file, 'utf8')), 'run it with UPDATE_FIXTURES=1, then the tests of the app');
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

test('a task goes to the to do of a note', async () => {
  for (const x of JSON.parse(await fs.readFile(new URL('./fixtures/role-tasks.json', import.meta.url), 'utf8'))) {
    const after = withTask(x.text, 'Call Ana', x.language);
    assert.deepEqual([after, openTasks(after)], [x.after, x.open], x.what);
  }
  assert.deepEqual(['- [ ] One\n two ', ' %%x%% ', null].map(taskSaid), ['One two', '%x%', '']);
});

test('a role gets notes in its folder and tasks in its own note', async () => {
  const roles = `${CLUB}/🧭 Roles`;
  const edit = async (note: string, to: (now: string) => string) => write(note, to(await read(note)));
  const add = (body: object) => addToRole(c, { divider: '10 ✊ Community', area: CLUB, ...body }, edit);
  const web = `${roles}/💻 Website`;
  assert.equal(await add({ role: web, kind: 'note', title: 'Plan: spring' }), `${web}/Plan spring.md`);
  assert.equal(await add({ role: web, kind: 'note', title: 'Plan spring' }), `${web}/Plan spring 2.md`);
  assert.equal(await add({ role: web, kind: 'task', title: 'Renew the name' }), `${web}/Website.md`);
  assert.equal(await read(`${web}/Website.md`), '## Inventory\nwords\n\n## To do\n- [ ] Renew the name\n');
  assert.deepEqual((await area()).roles.map((r) => [r.name, r.folder, r.toDo, r.notes.length]), [['Website', web, 1, 2]]);
  // A role without a note of its own gets one; one that is only a note has no folder for others.
  await fs.mkdir(path.join(vault, roles, '📣 News'));
  await write(`${roles}/Keys.md`);
  assert.equal(await add({ role: `${roles}/📣 News`, kind: 'task', title: 'Write' }), `${roles}/📣 News/News.md`);
  assert.equal(await add({ role: `${roles}/Keys.md`, kind: 'task', title: 'Copy them' }), `${roles}/Keys.md`);
  await assert.rejects(add({ role: `${roles}/Keys.md`, kind: 'note', title: 'x' }), /not in the vault/);
  for (const role of [CLUB, '..', undefined, `${CLUB}/📖 About.md`]) await assert.rejects(add({ role, kind: 'task', title: 'x' }), /not in the vault/);
  await assert.rejects(add({ role: web, kind: 'note', title: ' ' }), /name/);
  await assert.rejects(add({ role: web, kind: 'task', title: ' ' }), /Write something/);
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
