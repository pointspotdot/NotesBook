// SPDX-License-Identifier: GPL-3.0-or-later
// Who the tasks and the events are with: the words in their lines, and whole refreshes with a fake Google. The phone app
// is tested on the same lines (WhoWithTest.kt), in fixtures/who-with.json, which is made here: after a change that is
// meant, UPDATE_FIXTURES=1 node --test test/whoWith.test.ts
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type GoogleTask, lineKey } from '../src/agenda.ts';
import type { Config } from '../src/config.ts';
import { moveInState } from '../src/folderMove.ts';
import type { GoogleApi, TaskChange } from '../src/google/api.ts';
import { taskTickedIn } from '../src/habitTasks.ts';
import { readPerson, readWith } from '../src/notebookPeople.ts';
import { changeInList, changeWho, listTasks } from '../src/notebookTasks.ts';
import { emptyState, saveState, type State } from '../src/state.ts';
import { refresh } from '../src/sync.ts';
import { readToday } from '../src/today.ts';
import { ownLines, parseTaskLine, taggedLines, updateTaggedLine } from '../src/tasks/lines.ts';
import { VaultIO } from '../src/vault/io.ts';
import { lineWith, splitWith, type With, withOnce, withOne, withoutOne } from '../src/whoWith.ts';
import { myRoles } from './helpers.ts';

const LINES = [
  '- [ ] Return the book @[[Ana]] 📅 2026-12-05 %%t1%%', '- [ ] Return the book 📅 2026-12-05 🔁 %%t1%% @[[Ana]] @[[People/Rui Vale|Rui]]', '- [ ] Return the book @[[Ana]] @[[ana]]',
  '- [ ] Call @[[Ana]] tomorrow 📅 2026-12-05 %%t1%%', '- [ ] Water the plants 🔁 %%t2%%', '- [x] Water the plants @[[Ana]] @1x 🔁 %%t2%%', '- [ ] Water the plants @1× 🔁 %%t2%%',
  '> - [ ] Return the book @[[Ana]] · *Home* · 27 Nov 🔁 %%t1%%', '> - [ ] Return the book · *Home* · 27/11 %%t1%% @[[Ana]]', '> - ▶ **21:00–22:00** · Book Club @[[Ana]] · *personal*',
  '> - ~~**21:00–22:00** · [[Notes/Club|Book Club]] · *personal*~~ @[[Ana]]', '- [ ] Mail ana@example.test @home', '- [ ] Buy wool #gtask/home @[[Ana]] 📅 2026-12-05',
];

test('the people of a line are read wherever its end has them, and written after its words', () => {
  const of = (l: string) => splitWith(l);
  assert.deepEqual(of(LINES[0]), { text: '- [ ] Return the book 📅 2026-12-05 %%t1%%', with: { who: ['[[Ana]]'] } });
  assert.deepEqual(of(LINES[1]).with, { who: ['[[Ana]]', '[[People/Rui Vale|Rui]]'] });
  assert.deepEqual(of(LINES[2]).with, { who: ['[[Ana]]'] }, 'once each');
  assert.deepEqual(of(LINES[3]), { text: LINES[3] }, 'in the middle of the words they are words');
  assert.deepEqual(of(LINES[6]).with, { who: [], once: true });
  assert.deepEqual(of(LINES[11]), { text: LINES[11] });
  for (const l of LINES) {
    const { text, with: w } = splitWith(l);
    const back = splitWith(lineWith(text, w));
    assert.deepEqual([back.text, back.with], [text, w], l);
  }
  assert.equal(lineWith(LINES[4], { who: ['[[Ana]]'] }), '- [ ] Water the plants @[[Ana]] 🔁 %%t2%%');
  assert.equal(lineWith(`${LINES[4]}\r`, { who: ['[[Ana]]'] }), '- [ ] Water the plants @[[Ana]] 🔁 %%t2%%\r');
  assert.equal(lineKey(LINES[9]), lineKey('> - ~~**21:00–22:00** · Book Club · *personal*~~'));
});

test('one more, one less, only this time', () => {
  assert.deepEqual(withOne(undefined, '[[Ana]]'), { who: ['[[Ana]]'] });
  assert.deepEqual(withOne({ who: ['[[Ana]]'], once: true }, '[[ana]]'), { who: ['[[Ana]]'], once: true });
  assert.equal(withoutOne({ who: ['[[Ana]]'] }, '[[Ana]]'), undefined);
  assert.deepEqual(withoutOne({ who: ['[[Ana]]'], once: true }, '[[Ana]]'), { who: [], once: true });
  assert.equal(withOnce({ who: [], once: true }, false), undefined);
});

test('a task keeps its number, its title and its place with people on its line', () => {
  assert.equal(parseTaskLine(LINES[1])!.id, 't1');
  assert.equal(parseTaskLine(LINES[1])!.title, 'Return the book');
  assert.equal(taggedLines('- [ ] Buy wool #gtask/home %%t3%% @[[Ana]]\n').length, 1);
  assert.equal(ownLines(LINES[1], parseTaskLine).length, 1);
  assert.equal(updateTaggedLine(LINES[1], { checked: true }), LINES[1].replace('[ ]', '[x]'), 'only the box');
  assert.equal(updateTaggedLine(LINES[0], { title: 'Give it back' }), '- [ ] Give it back @[[Ana]] 📅 2026-12-05 %%t1%%');
  assert.equal(updateTaggedLine(LINES[0], { due: null }), '- [ ] Return the book @[[Ana]] %%t1%%');
  assert.equal(taskTickedIn(LINES[7].replace('[ ]', '[x]'), 'return the book'), true, 'a habit that follows it');
});

test('what the phone app reads in the same lines', async () => {
  const file = path.join(import.meta.dirname, 'fixtures', 'who-with.json');
  const made = LINES.map((line) => {
    const { text, with: w } = splitWith(line);
    const all: (With | undefined)[] = [undefined, withOne(w, '[[Bia]]'), w && withoutOne(w, w.who[0] ?? ''), withOnce(w, true)];
    return { line, text, who: w?.who ?? [], once: w?.once === true, key: lineKey(line) ?? null, changed: all.map((x) => ({ who: x?.who ?? [], once: x?.once === true, line: lineWith(line, x) })) };
  });
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, `${JSON.stringify(made, null, 1)}\n`);
  assert.deepEqual(made, JSON.parse(await fs.readFile(file, 'utf8')));
});

// --- Whole refreshes ---------------------------------------------------------------------------------------------

const DAILY = '---\nread: false\n---\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n';
let vault: string;
let config: Config;
let state: State;
let now: Date;
let lists: Record<string, GoogleTask[]>;
let writes: string[];
let asked: number;
const event = (title: string, date: string, h: number, seriesId?: string) => ({
  id: `${seriesId ?? title}_${date}`, seriesId, title, allDay: false, start: new Date(`${date}T${String(h).padStart(2, '0')}:00:00`), end: new Date(`${date}T${String(h + 1).padStart(2, '0')}:00:00`),
});
const EVENTS = [event('Book Club', '2026-12-01', 21, 'club'), event('Dentist', '2026-12-01', 9), event('Book Club', '2026-12-08', 21, 'club'), event('Book Club', '2026-12-15', 21, 'club'), event('Book Club', '2026-12-22', 21, 'club'), event('Book Club', '2026-12-29', 21, 'club'), event('Dentist', '2026-12-09', 9)];
const google = {
  async events(_a: string, _c: string, from: Date, to: Date) { asked++; return structuredClone(EVENTS.filter((e) => e.start < to && e.end > from)); },
  async taskLists() { return [{ id: 'L_home', title: 'Home' }, { id: 'L_other', title: 'Other' }]; },
  async tasks(_a: string, list: string) { return structuredClone(lists[list].filter((t) => !t.deleted)); },
  async getTask(_a: string, list: string, id: string) { return structuredClone(lists[list].find((t) => t.id === id && !t.deleted) ?? null); },
  async patchTask(_a: string, _l: string, id: string, f: TaskChange) { writes.push(`${id} ${JSON.stringify(f)}`); },
  async insertTask(_a: string, list: string, f: { title: string; due: string | null }) {
    writes.push(`new ${f.title}`);
    const t: GoogleTask = { id: `n${writes.length}`, title: f.title, status: 'needsAction', ...(f.due ? { due: `${f.due}T00:00:00.000Z` } : {}) };
    lists[list].push(t);
    return t;
  },
  async setTaskDone() {}, async upcomingEvents() { return []; }, async getEvent() { return null; }, async series() { return null; }, async deleteTask() {},
} as unknown as GoogleApi;
const HOME = '05 ✅ Tarefas/Home.md';
const DAY = '50 📔 Diário/2026/12/2026-12-01.md';
const read = (rel: string) => fs.readFile(path.join(vault, rel), 'utf8');
const write = async (rel: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
  await fs.writeFile(path.join(vault, rel), text);
};
const edit = async (rel: string, to: (t: string) => string) => write(rel, to(await read(rel)));
const put = (rel: string, from: string, to: string) => edit(rel, (t) => {
  assert.ok(t.includes(from), `${from} in ${t}`);
  return t.replace(from, to);
});
const log = { info() {}, warn: (m: string) => assert.fail(m) };
const run = async () => {
  await refresh({ config, google, state, io: new VaultIO(false, () => {}), log, now, report: { warnings: [], needsSignIn: [] } });
  await saveState(config.stateDir, state);
  state = JSON.parse(JSON.stringify(state));
};
const task = (id: string, title: string, due: string): GoogleTask => ({ id, title, status: 'needsAction', due: `${due}T00:00:00.000Z` });

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-who-'));
  now = new Date(2026, 11, 1, 10);
  [writes, asked] = [[], 0];
  lists = { L_home: [task('a', 'Water the plants', '2026-12-01'), task('b', 'Return the book', '2026-12-01')], L_other: [task('c', 'Post a letter', '2026-12-01')] };
  config = {
    vaultPath: vault, stateDir: path.join(vault, '.state'), oauth: { clientId: 'x', clientSecret: 'y' }, refreshMinutes: 5, tickLookbackDays: 14, treinoLookbackDays: 7, habits: [],
    accounts: [{ key: 'personal', taskSync: true, calendars: [{ id: 'cal', name: 'personal', agenda: true, notes: { kind: 'none' } }] }],
    vault: { ...myRoles(), peopleFolder: 'People' }, eventWindowDays: 14, seriesListDays: 56, tray: false, apps: [], tmdbKey: '', igdbKey: '', notifications: { off: [], balloons: true }, language: 'en',
    phoneStaleHours: 12, phoneFilesStaleHours: 6, apkFolder: path.join(os.tmpdir(), 'nb-apk'), vaultSync: 'syncthing', syncCommand: '', notebook: false, notesIn: 'notesbook', openIn: 'window', theme: 'system',
    taskLists: [{ key: 'home', account: 'personal', listId: 'L_home', note: 'Home', recurring: false }],
  } as unknown as Config;
  state = { ...emptyState(), taskSync: { tasks: {}, dropped: [], recurringTitles: { home: ['Water the plants'] } } };
  await write(config.vault.dailyTemplate, DAILY);
  await write(config.vault.habitsNote, '---\n---\n');
  await write(config.vault.phone.folder + '/x.md', '');
  await write(HOME.replace('Home', 'x'), '');
  await write('People/Ana.md', '# Ana\n');
  await write('People/Rui.md', '# Rui\n');
  await run();
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('someone written in the list reaches the day, stays, and Google is told nothing', async () => {
  await put(HOME, 'Return the book', 'Return the book @[[Ana]]');
  await run();
  await run();
  assert.match(await read(HOME), /- \[ \] Return the book @\[\[Ana\]\] 📅 2026-12-01 %%t\d+%%\n/);
  assert.match(await read(DAY), /- \[ \] Return the book @\[\[Ana\]\] · \*Home\* %%t\d+%%\n/);
  await put(HOME, ' @[[Ana]]', '');
  await run();
  assert.doesNotMatch(await read(HOME) + await read(DAY), /@\[\[/);
  assert.deepEqual(writes, []);
});

test('someone written after the number in the day reaches the list; taken out there, it leaves both', async () => {
  const line = /.*Return the book.*%%t\d+%%/.exec(await read(DAY))![0];
  await put(DAY, line, `${line} @[[Ana]]`);
  await run();
  assert.match(await read(HOME), /Return the book @\[\[Ana\]\]/);
  await put(DAY, ' @[[Ana]]', '');
  await run();
  assert.doesNotMatch(await read(HOME) + await read(DAY), /@\[\[/);
  assert.deepEqual(writes, [], 'and no task was made again');
});

test('one that repeats has its people the next time, unless they were only for this one', async () => {
  await put(HOME, 'Water the plants', 'Water the plants @[[Ana]]');
  await run();
  const next = async (id: string, day: number) => {
    lists.L_home = lists.L_home.filter((t) => t.title !== 'Water the plants');
    lists.L_home.push(task(id, 'Water the plants', `2026-12-0${day}`));
    now = new Date(2026, 11, day, 10);
    await run();
    return /Water the plants.*/.exec(await read(HOME))![0];
  };
  assert.match(await next('a2', 2), /^Water the plants @\[\[Ana\]\] 📅 2026-12-02 🔁/);
  await put(HOME, 'Water the plants @[[Ana]]', 'Water the plants @[[Rui]] @1x');
  await run();
  assert.match(await read(HOME), /Water the plants @\[\[Rui\]\] @1× 📅/);
  assert.match(await next('a3', 3), /^Water the plants @\[\[Ana\]\] 📅 2026-12-03 🔁/);
});

test('a task of a list without a note, and one written in another note', async () => {
  await put(DAY, 'Post a letter', 'Post a letter @[[Ana]]');
  await write('Projects/Scarf.md', '- [ ] Buy wool @[[Rui]] #gtask/home 📅 2026-12-01\n');
  await run();
  await run();
  assert.match(await read(DAY), /Post a letter @\[\[Ana\]\] · \*Other\*/);
  assert.match(await read(DAY), /Buy wool @\[\[Rui\]\] · \*Home\*/);
  assert.match(await read('Projects/Scarf.md'), /^- \[ \] Buy wool @\[\[Rui\]\] #gtask\/home 📅 2026-12-01 %%t\d+%%\n$/);
  assert.deepEqual(writes, ['new Buy wool']);
  const from = listTasks(await read(HOME), 'home').find((t) => t.from)!;
  assert.deepEqual([from.title, from.with], ['Buy wool', { who: ['[[Rui]]'] }]);
});

test('an event that repeats has its people the next times; one that does not, only that day', async () => {
  await put(DAY, 'Book Club', 'Book Club @[[Ana]]');
  await put(DAY, 'Dentist', 'Dentist @[[Rui]]');
  await run();
  assert.match(await read(DAY), /\*\*21:00–22:00\*\* · Book Club @\[\[Ana\]\] · \*personal\*/);
  assert.match(await read(DAY), /Dentist @\[\[Rui\]\]/);
  assert.deepEqual(state.whoAhead!.events.map((e) => [e.date, e.start, e.title, e.who]), ['08', '15', '22'].map((d) => [`2026-12-${d}`, '21:00', 'Book Club', ['[[Ana]]']]));
  const before = asked;
  await run();
  assert.equal(asked - before, 1, 'only the day: the next ones were asked for just now');
  now = new Date(2026, 11, 1, 23);
  await run();
  assert.match(await read(DAY), /~~\*\*21:00–22:00\*\* · Book Club @\[\[Ana\]\] · \*personal\*~~/, 'still when it is over');
  now = new Date(2026, 11, 8, 10);
  await run();
  assert.match(await read(DAY.replace('12-01', '12-08')), /Book Club @\[\[Ana\]\]/);
  const json = JSON.parse(await read('NotesBook.json'));
  assert.deepEqual(json.who.ahead[0].who, ['[[Ana]]']);
});

test('chosen in the notebook, for a task and an event: the list and the day at once, and the page says it', async () => {
  const io = { config, io: new VaultIO(false, () => {}), log };
  const today = () => readToday(io, undefined, now, true);
  const club = (await today()).google!.events.find((e) => e.title === 'Book Club')!;
  assert.equal(club.repeats, true);
  const add = (w: With | undefined) => withOne(w, '[[Ana]]');
  assert.deepEqual(await changeWho(config, { event: club.key }, DAY, now, edit, add), { who: ['[[Ana]]'] });
  const book = (await today()).google!.dueToday.find((t) => t.title === 'Return the book')!;
  await changeWho(config, { id: book.id, title: book.title }, DAY, now, edit, add);
  assert.match(await read(HOME), /Return the book @\[\[Ana\]\]/);
  assert.match(await read(DAY), /Return the book @\[\[Ana\]\]/);
  const seen = (await today()).google!;
  const ana = { who: [{ name: 'Ana', link: '[[Ana]]', note: 'People/Ana.md' }] };
  assert.deepEqual([seen.events.find((e) => e.title === 'Book Club')!.with, seen.dueToday.find((t) => t.title === 'Return the book')!.with], [ana, ana]);
  assert.deepEqual((await readWith(config, DAY)).planned, ['Ana'], 'in the events, and not said to have been there');
  await changeInList(config, { list: 'home', id: book.id, was: { title: 'Return the book', due: '2026-12-01' }, title: 'Give the book back @[[Rui]]', due: '2026-12-02' }, edit);
  assert.match(await read(HOME), /Give the book back @\[\[Ana\]\] @\[\[Rui\]\] 📅 2026-12-02/);
  await run();
  const p = (await readPerson(config, 'People/Ana.md', '# Ana\n', now))!;
  assert.deepEqual(p.tasks!.map((t) => [t.title, t.due, t.listName]), [['Give the book back', '2026-12-02', 'Home']]);
  assert.deepEqual(p.events!.map((e) => [e.date, e.start, e.title]), ['01', '08', '15', '22'].map((d) => [`2026-12-${d}`, '21:00', 'Book Club']));
  assert.deepEqual(p.mentions, [], 'the list and the day say it above already');
});

test("a person's note with another name keeps what repeats", () => {
  const s = { ...emptyState(), who: { 'series:x': { who: ['[[Ana]]', '[[People/Ana|Ana]]', '[[Rui]]'], seen: '2026-12-01' } } };
  assert.deepEqual(moveInState(s, { from: 'People/Ana.md', to: 'People/Ana Vale.md' }).who!['series:x'].who, ['[[Ana Vale]]', '[[People/Ana Vale|Ana Vale]]', '[[Rui]]']);
});
