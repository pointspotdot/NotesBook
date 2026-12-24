// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { renderAgenda } from '../src/agenda.ts';
import { NoteError } from '../src/noteEditor.ts';
import { addToList, listAdded, listTasks, listTicked, readTaskPage, taskPage, tickInDay, tickInList } from '../src/notebookTasks.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const TODAY = '2026-12-23';
const now = new Date(2026, 11, 23, 10);
const NOTE = [
  '# ✅ Home', '', '%% about %%', '', '%% vault-sync:start tarefas %%',
  '- [ ] Call [[Sam|Sam]] 📅 2026-12-20 %%t1%%', '    > Bring the papers', '    >', '    > - [ ] not a task',
  '- [ ] 🍽️🫧 📅 2026-12-10 🔁 %%t2%%', '- [ ] 🍽️🫧 📅 2026-12-12 🔁 %%t3%%', '- [ ] 🍽️🫧 📅 2026-12-23 🔁 %%t4%%',
  '- [ ] Old chore 📅 2026-12-04 🔁 %%t5%%', '- [ ] Old chore 📅 2026-12-06 🔁 %%t6%%',
  '- [ ] Paint 📅 2027-01-02 %%t7%%', '- [ ] Someday %%t8%%', '- [ ] Just added', '- [x] Sent 📅 2026-12-21 %%t9%%',
  '%% vault-sync:end tarefas %%', '', '## From other notes', '%% vault-sync:start outras %%',
  '- [ ] Buy wool · [[Projects/Scarf|Scarf]] %%t10%%', '%% vault-sync:end outras %%', '',
].join('\n');
const agendaTasks = [
  { id: 't1', title: 'Call [[Sam|Sam]]', list: 'Home', due: '2026-12-20', checked: false },
  { id: 't4', title: '🍽️🫧', list: 'Home', due: TODAY, checked: false, recurring: true },
];
const agenda = ['%% vault-sync:start agenda %%', ...renderAgenda({ today: TODAY, now, language: 'en', warnings: [], kept: [], events: [], tasks: agendaTasks } as any), '%% vault-sync:end agenda %%', ''].join('\n');
const ids = (l: { id?: string; title: string }[]) => l.map((t) => t.id ?? t.title);

test("a list's note is read with its details and the tasks written in other notes", () => {
  const all = listTasks(NOTE, 'home');
  assert.deepEqual(all[0], { id: 't1', title: 'Call Sam', list: 'home', due: '2026-12-20', checked: false, details: 'Bring the papers\n\n- [ ] not a task' });
  assert.deepEqual(all.at(-1), { id: 't10', title: 'Buy wool', list: 'home', checked: false, from: { note: 'Projects/Scarf.md', name: 'Scarf' } });
  assert.equal(all.length, 11);
});

test('what Google no longer lists goes under the newest of its title, or apart when there is none', () => {
  const p = taskPage([], listTasks(NOTE, 'home'), agendaTasks, TODAY);
  assert.deepEqual([p.overdue, p.today, p.next, p.noDate, p.old, p.done].map(ids), [['t1'], ['t4'], ['t7'], ['t10', 'Just added', 't8'], ['t6'], ['t9']]);
  assert.deepEqual(p.today[0].older, ['2026-12-12', '2026-12-10']);
  assert.deepEqual(p.old[0].older, ['2026-12-04']);
  const none = taskPage([], listTasks(NOTE, 'home'), null, TODAY);
  assert.deepEqual([none.overdue, none.today, none.old].map(ids), [['t6', 't1'], ['t4'], []], "without the day's agenda, only the repeats are put together");
});

test('one still to do is never hidden under one that is done, and a tick waiting in the day counts', () => {
  const t = (id: string, due: string, checked: boolean) => ({ id, title: 'Vitamins', list: 'h', due, checked });
  const inDay = (id: string, checked: boolean) => ({ id, title: 'Vitamins', list: 'Health', due: TODAY, checked });
  const p = taskPage([], [t('a', '2026-12-10', false), t('b', '2026-12-22', false), t('c', TODAY, true)], [inDay('b', false), inDay('c', true)], TODAY);
  assert.deepEqual([ids(p.overdue), p.overdue[0].older, ids(p.today)], [['b'], ['2026-12-10'], ['c']]);
  assert.equal(taskPage([], [t('c', TODAY, false)], [inDay('c', true)], TODAY).today[0].checked, true);
  assert.deepEqual(taskPage([], [], [inDay('z', false)], TODAY).today, [{ id: 'z', title: 'Vitamins', list: '', listName: 'Health', due: TODAY, checked: false }], 'from a list without a note');
});

test('a tick changes its box and nothing else', () => {
  for (const eol of ['\n', '\r\n']) {
    const note = NOTE.replaceAll('\n', eol);
    assert.equal(listTicked(note, 't4', '🍽️🫧', true), note.replace('- [ ] 🍽️🫧 📅 2026-12-23', '- [x] 🍽️🫧 📅 2026-12-23'));
    assert.equal(listTicked(note, 't10', 'Buy wool', true), note.replace('- [ ] Buy wool', '- [x] Buy wool'));
  }
  assert.throws(() => listTicked(NOTE, 't4', 'Another', true), NoteError);
  assert.throws(() => listTicked(NOTE, undefined, 'Just added', true), NoteError);
  assert.throws(() => listTicked(NOTE, 't4', '🍽️🫧', 'yes'), NoteError);
});

test('a task added is one line at the end of the list', () => {
  const end = '%% vault-sync:end tarefas %%';
  assert.equal(listAdded(NOTE, '  Buy\n bread ', '2026-12-24'), NOTE.replace(end, `- [ ] Buy bread 📅 2026-12-24\n${end}`));
  assert.equal(listAdded(NOTE, '50%% off', ''), NOTE.replace(end, `- [ ] 50% off\n${end}`));
  for (const [title, due] of [['', ''], ['a', '2026-13-40'], ['a', 'soon'], ['a 📅 2026-12-01', ''], ['a 🔁', ''], ['a #gtask/home', '']]) assert.throws(() => listAdded(NOTE, title, due), NoteError, title);
  assert.throws(() => listAdded('no markers', 'a', ''), NoteError);
});

let vault: string;
let c: any;
before(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-tasks-'));
  c = { vaultPath: vault, vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', tasksFolder: 'Tasks' }, taskLists: [{ key: 'home', note: 'Home' }, { key: 'none', note: 'None' }] };
  await fs.mkdir(path.join(vault, 'Tasks'));
  await fs.mkdir(path.join(vault, 'Daily'));
});
after(() => fs.rm(vault, { recursive: true, force: true }));
const file = (note: string) => path.join(vault, note);
const edit = async (note: string, to: (now: string) => string) => fs.writeFile(file(note), to(await fs.readFile(file(note), 'utf8')));

test('a tick is in the list and in the day, whichever it was made in; a list without a note is left out', async () => {
  const start = async () => {
    await fs.writeFile(file('Tasks/Home.md'), NOTE);
    await fs.writeFile(file(`Daily/${TODAY}.md`), agenda);
  };
  const ticked = async () => [/- \[x\] 🍽️🫧 📅 2026-12-23/u.test(await fs.readFile(file('Tasks/Home.md'), 'utf8')), /- \[x\] 🍽️🫧/u.test(await fs.readFile(file(`Daily/${TODAY}.md`), 'utf8'))];
  const task = { id: 't4', title: '🍽️🫧', checked: true };
  await start();
  await tickInList(c, { list: 'home', ...task }, now, edit);
  assert.deepEqual(await ticked(), [true, true]);
  await tickInList(c, { list: 'home', ...task, checked: false }, now, edit);
  assert.deepEqual(await ticked(), [false, false]);
  await tickInDay(c, task, `Daily/${TODAY}.md`, edit);
  assert.deepEqual(await ticked(), [true, true]);
  await addToList(c, { list: 'home', title: 'Buy bread' }, edit);
  const page = await readTaskPage(c, now);
  assert.deepEqual(page.lists, [{ key: 'home', name: 'Home' }]);
  assert.ok(page.noDate.some((t) => t.title === 'Buy bread' && !t.id));
  await assert.rejects(tickInList(c, { list: 'other', ...task }, now, edit), NoteError);
});
