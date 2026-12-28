// SPDX-License-Identifier: GPL-3.0-or-later
// The Today screen's data: from the last refresh's events and tasks, and the vault as it is now.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { AgendaDay } from '../src/agenda.ts';
import type { Config } from '../src/config.ts';
import { DEFAULT_HABITS } from '../src/habits.ts';
import { readToday } from '../src/today.ts';
import { VaultIO } from '../src/vault/io.ts';
import { dailyNotePath, habitsNotePath } from '../src/vault/layout.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const TODAY = '2026-11-30';
const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m);
const quiet = { info() {}, warn() {} };
let vault: string;
let config: Config;

const write = async (file: string, text: string) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
};
const read = (day?: AgendaDay, now = at(12)) => readToday({ config, io: new VaultIO(false, () => {}), log: quiet }, day, now);
const day = (extra: Partial<AgendaDay> = {}): AgendaDay => ({
  date: TODAY,
  readAt: at(11, 55),
  events: [
    { title: 'Dinner', calendar: 'Personal', allDay: false, start: at(20), end: at(22), note: 'Inbox/2026-11-30 Dinner.md' },
    { title: 'Dentist', calendar: 'Personal', allDay: false, start: at(9), end: at(10) },
    { title: 'Lunch', calendar: 'Work', allDay: false, start: at(12, 30), end: at(13, 30) },
    { title: 'Holiday', calendar: 'Personal', allDay: true, startDate: TODAY, endDate: '2026-12-01' },
  ],
  tasks: [
    { id: 't1', title: 'Water the plants', list: 'Home', due: TODAY, checked: false },
    { id: 't2', title: 'Renew the passport', list: 'Home', due: '2026-11-28', checked: false },
  ],
  missing: [],
  ...extra,
});

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
  config = { vaultPath: vault, vault: structuredClone(DEFAULT_ROLES), habits: structuredClone(DEFAULT_HABITS), accounts: [], taskLists: [], language: 'en' } as unknown as Config;
  await write(habitsNotePath(config), '---\nwater_goal: 2\nsteps_active: 6100\nsteps_power: 8400\n---\n');
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

test('events in order, over, next or later as of now; those with a note link to it', async () => {
  const g = (await read(day())).google!;
  assert.deepEqual(g.events.map((e) => [e.title, e.state, e.start, e.end]), [
    ['Holiday', 'allDay', undefined, undefined],
    ['Dentist', 'over', '09:00', '10:00'],
    ['Lunch', 'next', '12:30', '13:30'],
    ['Dinner', 'later', '20:00', '22:00'],
  ]);
  assert.match(g.events[3].uri!, /^obsidian:\/\/open\?vault=.*&file=Inbox%2F2026-11-30%20Dinner$/);
  assert.equal(g.events[1].uri, undefined);
  const evening = (await read(day(), at(21))).google!;
  assert.equal(evening.events.find((e) => e.state === 'next')?.title, 'Dinner', 'the same read, later in the day');
});

test("overdue tasks apart; a task ticked in the note since the refresh shows as done", async () => {
  await write(dailyNotePath(config, TODAY), '%% vault-sync:start agenda %%\n> - [x] Water the plants · *Home* %%t1%%\n%% vault-sync:end agenda %%\n');
  const g = (await read(day())).google!;
  assert.deepEqual(g.overdue.map((t) => [t.title, t.checked]), [['Renew the passport', false]]);
  assert.deepEqual(g.dueToday.map((t) => [t.title, t.checked]), [['Water the plants', true]]);
});

test("a task marked to be deleted since the refresh isn't shown", async () => {
  await write(dailyNotePath(config, TODAY), '%% vault-sync:start agenda %%\n> - [-] Water the plants · *Home* %%t1%%\n%% vault-sync:end agenda %%\n');
  const g = (await read(day())).google!;
  assert.ok(![...g.overdue, ...g.dueToday].some((t) => t.title === 'Water the plants'));
});

test("without a read of today (just started, or after midnight), no events or tasks: never yesterday's", async () => {
  assert.equal((await read()).google, null);
  assert.equal((await read(day(), new Date(2026, 11, 1, 0, 5))).google, null);
});

test("habits from today's note, with a number's value and its target from the habits note", async () => {
  assert.equal((await read()).note, null);
  assert.ok((await read()).habits.every((h) => !h.done), 'no note yet');
  await write(dailyNotePath(config, '2026-11-29'), '---\nread: true\n---\n');
  await write(dailyNotePath(config, TODAY), '---\nread: true\nwater: 1.6\nsteps: 7000\n---\n');
  const v = await read();
  assert.ok(v.note);
  const by = Object.fromEntries(v.habits.map((h) => [h.name, h]));
  assert.deepEqual([by.Read.done, by.Read.streak, by.Read.value], [true, 2, undefined]);
  assert.deepEqual([by.Water.done, by.Water.value, by.Water.target], [false, '1.6', '2']);
  assert.equal(by.Steps.done, true);
});

test("a text that links a note shows what the note says of itself", async () => {
  config.habits.push({ name: 'Rune', property: 'rune', type: 'text', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'filled' } });
  await write(path.join(vault, 'Runes', 'Algiz.md'), '---\nrune: ᛉ\n---\n# ᛉ Algiz\n\nThe **elk**: protection.\n\n## More\nNot this\n');
  await write(dailyNotePath(config, TODAY), '---\nrune: "[[Algiz]]"\n---\n');
  const rune = (await read()).habits.at(-1)!;
  assert.deepEqual([rune.typed, rune.card?.title, rune.card?.summary], ['[[Algiz]]', 'ᛉ Algiz', 'The elk: protection.']);
  assert.match(rune.card!.uri, /file=Runes%2FAlgiz$/);
  await write(dailyNotePath(config, TODAY), '---\nrune: Algiz\n---\n');
  assert.equal((await read()).habits.at(-1)!.card, undefined);
});

test("a task says which synced list it's in, by its number or by the list's name", async () => {
  config.taskLists = [{ key: 'home', account: 'a', listId: 'H', note: 'Home', recurring: false }, { key: 'club', account: 'a', listId: 'C', note: 'Club', recurring: false }];
  await write(path.join(vault, config.vault.tasksFolder, 'Club.md'), `%% vault-sync:start tarefas %%\n- [ ] Renew the passport 📅 2026-11-28 %%t2%%\n%% vault-sync:end tarefas %%\n`);
  const tasks = [{ id: 't1', title: 'Water the plants', list: '🏠: Home', due: TODAY, checked: false }, { id: 't2', title: 'Renew the passport', list: 'Another name', due: '2026-11-28', checked: false }, { id: 't3', title: 'Read', list: 'Not synced', due: TODAY, checked: false }];
  const g = (await read(day({ tasks })))!.google!;
  await write(dailyNotePath(config, TODAY), '%% vault-sync:start agenda %%\n> - [ ] a · *b* %%t1%%\n> - [ ] a · *b* %%t2%%\n%% vault-sync:end agenda %%\n');
  const noted = (await read(day({ tasks })))!.google!;
  assert.deepEqual(noted.dueToday.map((t) => t.key), ['home', undefined]);
  assert.equal(noted.overdue[0].key, 'club');
  assert.equal(g.dueToday.find((t) => t.title === 'Read')?.key, undefined);
});

test('projects in progress, the inbox count, and nothing written to the vault', async () => {
  await write(path.join(vault, 'Projects', 'Scarf.md'), '---\nstatus: in progress\n---\n# Scarf\n\n## Where I left off\nStep: 12\n');
  await write(path.join(vault, config.vault.inboxFolder, 'Idea.md'), 'x');
  const files = async () => (await fs.readdir(vault, { recursive: true })).sort();
  const before = await files();
  const v = await read(day());
  assert.deepEqual(v.projects.map((p) => [p.name, p.leftOff]), [['Scarf', ['Step: 12']]]);
  assert.equal(v.inbox, 1);
  assert.deepEqual(await files(), before);
});

test("another day is as its note has it: nothing over or next, and no task taken out by its list", async () => {
  const of = (date: string) => readToday({ config, io: new VaultIO(false, () => {}), log: quiet }, day(), at(12), false, date);
  await write(dailyNotePath(config, '2026-11-20'), `---\nread: true\n---\n%% vault-sync:start agenda %%\n> [!calendar|agenda] 📅 Agenda\n> ⚠️ NotesBook: sign in again\n> - ~~**09:00–10:00** · Dentist · *Personal*~~\n> - **20:00–22:00** · Dinner · *Personal*\n>\n> - [ ] Call · *Home* %%t1%%\n> - [x] Post · *Home* · 18 Nov %%t2%%\n%% vault-sync:end agenda %%\n`);
  const v = await of('2026-11-20');
  assert.equal(v.date, '2026-11-20');
  assert.equal(v.habits.find((h) => h.name === 'Read')?.done, true);
  assert.deepEqual(v.google?.events.map((e) => [e.title, e.state]), [['Dentist', 'later'], ['Dinner', 'later']]);
  assert.deepEqual([v.google?.dueToday.map((t) => [t.id, t.checked]), v.google?.overdue.map((t) => [t.id, t.due, t.checked]), v.google?.says], [[['t1', false]], [['t2', '2026-11-18', true]], undefined]);
  const none = await of('2026-11-19');
  assert.deepEqual([none.note, none.google], [null, null]);
});
