// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { renderAgenda } from '../src/agenda.ts';
import { noteAgenda } from '../src/notebookDay.ts';
import { NoteError } from '../src/noteEditor.ts';
import { addToList, changeInList, deleteTask, listAdded, listChanged, listedTasks, listTasks, tasksNow, listTicked, readTaskPage, taskPage, tickInDay, tickInList } from '../src/notebookTasks.ts';
import { parseTaskLine, updateTaggedLine } from '../src/tasks/lines.ts';
import { todayNote } from '../src/notebook.ts';
import { DEFAULT_ROLES, mirrorNote } from '../src/vault/roles.ts';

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
  assert.deepEqual(all[0], { id: 't1', title: 'Call Sam', list: 'home', due: '2026-12-20', checked: false, details: 'Bring the papers\n\n- [ ] not a task', raw: 'Call [[Sam|Sam]]' });
  assert.deepEqual(all.at(-1), { id: 't10', title: 'Buy wool', list: 'home', checked: false, from: { note: 'Projects/Scarf.md', name: 'Scarf' } });
  assert.equal(all.length, 11);
});

test('a deleted task is marked in its list and in the day, and no longer shown; one that repeats is not', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-delete-'));
  try {
    const c = { vaultPath: vault, vault: DEFAULT_ROLES, taskLists: [{ key: 'home', account: 'personal', listId: 'L', note: 'Home', recurring: false }] };
    const files = new Map([[mirrorNote(c.vault, 'Home'), NOTE], [todayNote(c, now), agenda]]);
    for (const [note, text] of files) {
      await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
      await fs.writeFile(path.join(vault, note), text);
    }
    const edit = async (note: string, to: (t: string) => string) => fs.writeFile(path.join(vault, note), to(await fs.readFile(path.join(vault, note), 'utf8')));
    const [list, day] = await Promise.all([...files.keys()].map(async (note) => () => fs.readFile(path.join(vault, note), 'utf8')));
    await deleteTask(c, { list: 'home', id: 't1', title: 'Call Sam' }, now, edit);
    assert.match(await list(), /^- \[-\] Call \[\[Sam\|Sam\]\] 📅 2026-12-20 %%t1%%$/m);
    assert.match(await day(), /- \[-\] Call .*%%t1%%/);
    const all = listTasks(await list(), 'home');
    assert.equal(all[0].id, 't2');
    assert.equal(all[0].details, undefined, "the deleted one's details are not another's");
    await deleteTask(c, { list: 'home', id: 't10', title: 'Buy wool' }, now, edit);
    assert.match(await list(), /^- \[-\] Buy wool · /m);
    await assert.rejects(deleteTask(c, { list: 'home', id: 't4', title: '🍽️🫧' }, now, edit), NoteError);
    await assert.rejects(deleteTask(c, { id: 't4', title: '🍽️🫧' }, now, edit), NoteError);
    assert.match(await list(), /- \[ \] 🍽️🫧 📅 2026-12-23/);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});

test('what Google no longer lists goes under the newest of its title, or apart when there is none', () => {
  const p = taskPage([], listTasks(NOTE, 'home'), agendaTasks, TODAY);
  assert.deepEqual([p.overdue, p.today, p.next, p.noDate, p.old, p.done].map(ids), [['t1'], ['t4'], ['t7'], ['t10', 'Just added', 't8'], ['t6'], ['t9']]);
  assert.deepEqual(p.today[0].older, ['2026-12-12', '2026-12-10']);
  assert.deepEqual(p.old[0].older, ['2026-12-04']);
  const none = taskPage([], listTasks(NOTE, 'home'), null, TODAY);
  assert.deepEqual([none.overdue, none.today, none.old].map(ids), [['t6', 't1'], ['t4'], []], "without the day's agenda, only the repeats are put together");
});

// The phone app makes the same page of the same notes (TaskPageTest.kt).
// After a change that is meant: UPDATE_FIXTURES=1 node --test test/notebookTasks.test.ts
test('the page the phone app has to make too', async () => {
  const day = agenda;
  const work = ['# Work', '%% vault-sync:start tarefas %%', '- [ ] Vitamins 📅 2026-12-10 %%t20%%', '- [ ] Vitamins 📅 2026-12-22 %%t21%%', '- [x] Vitamins 📅 2026-12-23 %%t22%%', '- [ ] **Write** #urgent #gtask/work ⏳ soon %%t23%%', '%% vault-sync:end tarefas %%', ''].join('\n');
  const lists = [{ key: 'home', name: 'Home' }, { key: 'work', name: 'Work' }];
  const tasks = [...listTasks(NOTE, 'home'), ...listTasks(work, 'work')];
  const page = (withDay: boolean) => {
    const p = taskPage(lists, tasks, withDay ? noteAgenda(day, TODAY, '00:00')!.tasks : null, TODAY);
    return Object.fromEntries((['overdue', 'today', 'next', 'noDate', 'old', 'done'] as const).map((g) => [g, p[g].map((t) =>
      ({ id: t.id ?? null, title: t.title, list: t.list, due: t.due ?? null, checked: t.checked, details: t.details ?? null, from: t.from?.name ?? null, older: t.older ?? [] }))]));
  };
  const ticks = [['home', 't4', '🍽️🫧'], ['home', 't10', 'Buy wool'], ['work', 't23', 'Write #urgent ⏳ soon']].map(([list, id, title]) => ({ list, id, title, text: listTicked(list === 'home' ? NOTE : work, id, title, true) }));
  // A task changed on the phone: the line the sync itself would write.
  const changes = ([['home', 't1', 'Call [[Sam|Sam]]', '2026-12-28'], ['home', 't1', 'Call Sam at noon', '2026-12-20'], ['home', 't7', 'Paint', null], ['home', 't8', 'Someday', '2027-02-01'],
    ['home', 't8', 'Some  day', null], ['work', 't23', '**Write** #urgent ⏳ soon', '2027-01-04'], ['work', 't23', 'Write ⏳ later', '2027-01-04'], ['work', 't20', 'Vitamins D', '2026-12-31']] as const).map(([list, id, title, due]) => {
    const note = list === 'home' ? NOTE : work;
    const line = note.split('\n').find((l) => l.endsWith(`%%${id}%%`))!;
    assert.ok(parseTaskLine(line)?.title);
    return { list, id, title, due, text: note.replace(line, updateTaggedLine(line, { title: title.replace(/\s+/g, ' '), due })) };
  });
  const now = { today: TODAY, changes, notes: { home: NOTE, work }, day, withDay: page(true), withoutDay: page(false), ticks, added: listAdded(work, 'Call  the bank', '2027-01-05') };
  const file = new URL('./fixtures/task-page.json', import.meta.url);
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, `${JSON.stringify(now, null, 1)}\n`);
  assert.deepEqual(JSON.parse(JSON.stringify(now)), JSON.parse(await fs.readFile(file, 'utf8')));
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

test('a task changed is its line, as the sync would write it; not one that repeats, or that has changed meanwhile', () => {
  const was = { title: 'Call [[Sam|Sam]]', due: '2026-12-20' };
  const old = '- [ ] Call [[Sam|Sam]] 📅 2026-12-20 %%t1%%';
  assert.ok(NOTE.includes(old));
  for (const [title, due, line] of [[was.title, '2026-12-28', '- [ ] Call [[Sam|Sam]] 📅 2026-12-28 %%t1%%'], [' Call  Sam ', '', '- [ ] Call Sam %%t1%%'], [was.title, '', '- [ ] Call [[Sam|Sam]] %%t1%%']]) {
    assert.equal(listChanged(NOTE, 't1', was, title, due), NOTE.replace(old, line));
  }
  assert.equal(listChanged(NOTE, 't8', { title: 'Someday', due: '' }, 'Someday', '2027-02-01'), NOTE.replace('Someday %%t8%%', 'Someday 📅 2027-02-01 %%t8%%'));
  for (const [title, due] of [['', ''], ['a', '2026-13-40'], ['a 📅 2026-12-01', ''], ['a 🔁', ''], ['a #gtask/home', '']]) assert.throws(() => listChanged(NOTE, 't1', was, title, due), NoteError, title);
  assert.throws(() => listChanged(NOTE, 't1', { ...was, due: '' }, 'a', ''), /just changed/);
  assert.throws(() => listChanged(NOTE, undefined, { title: 'Just added' }, 'a', ''), /just changed/);
  assert.throws(() => listChanged(NOTE, 't4', { title: '🍽️🫧', due: '2026-12-23' }, 'a', ''), /repeats/);
});

test('today says what the lists say now, and its ticks still find the task in both', async () => {
  const day = noteAgenda(agenda, TODAY, '00:00')!.tasks;
  const now1 = (over: object) => tasksNow(day, new Map(listTasks(NOTE, 'home').filter((t) => t.id).map((t) => [t.id!, t.id === 't1' ? { ...t, ...over } : t])), TODAY);
  assert.deepEqual(now1({}).map((t) => [t.id, t.due, t.said, t.pen]), [['t1', '2026-12-20', 'Call [[Sam|Sam]]', { list: 'home', title: 'Call [[Sam|Sam]]', due: '2026-12-20' }], ['t4', TODAY, undefined, { list: 'home', title: '🍽️🫧', due: TODAY, repeats: true }]]);
  assert.deepEqual([now1({ due: '2026-12-28' }), now1({ due: undefined })].map((p) => p.map((t) => t.id)), [['t4'], ['t4']]);
  assert.deepEqual([now1({ title: 'Call Ann', due: TODAY })[0]].map((t) => [t.title, t.said, t.due]), [['Call Ann', 'Call [[Sam|Sam]]', TODAY]]);

  await fs.writeFile(file('Tasks/Home.md'), NOTE);
  await fs.writeFile(file(`Daily/${TODAY}.md`), agenda);
  await changeInList(c, { list: 'home', id: 't1', was: { title: 'Call [[Sam|Sam]]', due: '2026-12-20' }, title: 'Call Ann', due: TODAY }, edit);
  assert.equal((await listedTasks(c)).get('t1')?.title, 'Call Ann');
  const both = async () => [await fs.readFile(file('Tasks/Home.md'), 'utf8'), await fs.readFile(file(`Daily/${TODAY}.md`), 'utf8')].map((t) => /\[x\] Call/.test(t));
  await tickInList(c, { list: 'home', id: 't1', title: 'Call Ann', checked: true }, now, edit);
  assert.deepEqual(await both(), [true, true]);
  await tickInDay(c, { id: 't1', title: 'Call [[Sam|Sam]]', checked: false }, `Daily/${TODAY}.md`, edit);
  assert.deepEqual(await both(), [false, false]);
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

test("a past day's tick reaches the list only when the number is still that task's", async () => {
  const day = 'Daily/2026-12-01.md';
  const list = path.join(c.vaultPath, 'Tasks/Home.md');
  const kept = await fs.readFile(list, 'utf8');
  await fs.writeFile(list, NOTE);
  const lines = (title: string) => ['%% vault-sync:start agenda %%', ...renderAgenda({ today: '2026-12-01', now, language: 'en', warnings: [], kept: [], events: [], tasks: [{ id: 't7', title, list: 'Home', due: '2026-12-01', checked: false }] } as any), '%% vault-sync:end agenda %%', ''].join('\n');
  const edit = async (note: string, to: (t: string) => string) => fs.writeFile(path.join(c.vaultPath, note), to(await fs.readFile(path.join(c.vaultPath, note), 'utf8')));
  for (const [title, reaches] of [['Something else', false], ['Paint', true]] as const) {
    await fs.writeFile(path.join(c.vaultPath, day), lines(title));
    await tickInDay(c, { id: 't7', title, checked: true }, day, edit, true);
    assert.match(await fs.readFile(path.join(c.vaultPath, day), 'utf8'), /\[x\]/);
    assert.equal(/\[x\] Paint/.test(await fs.readFile(list, 'utf8')), reaches);
  }
  await fs.writeFile(list, kept);
});
