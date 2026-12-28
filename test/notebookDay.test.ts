// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { type AgendaInput, readTicks, renderAgenda } from '../src/agenda.ts';
import { type HabitDef, habitDay } from '../src/habits.ts';
import { habitChoices, habitGiven, habitInput, linkChosen, noteAgenda, restGiven, taskTicked, withTyped } from '../src/notebookDay.ts';
import { readProperty } from '../src/vault/frontmatter.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';
import { findSection } from '../src/vault/sections.ts';

const TODAY = '2026-12-23';
const at = (h: number, m = 0, d = 23) => new Date(2026, 11, d, h, m);
const input = (language: 'en' | 'pt'): AgendaInput => ({
  today: TODAY, now: at(10, 30), language, warnings: ['personal: sign in again'], kept: [],
  events: [
    { title: 'Holiday · *really*', calendar: 'Book_Club', allDay: true, startDate: TODAY, endDate: '2026-12-24' },
    { title: 'Trip', calendar: 'Personal', allDay: false, start: at(9, 0, 20), end: at(23, 0, 26) },
    { title: 'Dentist', calendar: 'Personal', allDay: false, start: at(9), end: at(10) },
    { title: 'Dinner', calendar: 'Personal', allDay: false, start: at(20), end: at(22), note: 'Inbox/Dinner.md' },
  ],
  tasks: [
    { id: 't1', title: 'Renew [x] · 100%% *now*', list: 'Home', due: '2026-12-20', checked: false },
    { id: 't2', title: 'Water the plants', list: 'Home', due: TODAY, checked: true, recurring: true },
    { id: 't3', title: 'Water the plants', list: 'My · list', due: TODAY, checked: false },
  ],
} as unknown as AgendaInput);
const noteOf = (language: 'en' | 'pt', eol = '\n') =>
  ['---', 'read: false', '---', '%% vault-sync:start agenda %%', ...renderAgenda(input(language)), '%% vault-sync:end agenda %%', 'My day', ''].join(eol);

for (const language of ['en', 'pt'] as const) {
  test(`what the refresh wrote in the note is read back (${language})`, () => {
    const a = noteAgenda(noteOf(language), TODAY, '10:30')!;
    assert.deepEqual(a.events.map(({ key: _, ...e }) => e), [
      { state: 'allDay', title: 'Holiday · *really*', calendar: 'Book_Club' },
      { state: 'next', since: '2026-12-20', title: 'Trip', calendar: 'Personal' },
      { state: 'over', start: '09:00', end: '10:00', title: 'Dentist', calendar: 'Personal' },
      { state: 'later', start: '20:00', end: '22:00', title: 'Dinner', calendar: 'Personal', note: 'Inbox/Dinner.md' },
    ]);
    assert.deepEqual(a.tasks, [
      { id: 't1', title: 'Renew [x] · 100% *now*', list: 'Home', due: '2026-12-20', checked: false },
      { id: 't3', title: 'Water the plants', list: 'My · list', due: TODAY, checked: false },
      { id: 't2', title: 'Water the plants', list: 'Home', due: TODAY, checked: true, recurring: true },
    ]);
    assert.equal(a.says, 'personal: sign in again');
    assert.equal(noteAgenda(noteOf(language), TODAY, '22:00')!.events[3].state, 'over', 'by the time now, not the refresh');
  });
}

test('nothing written yet is not an empty day', () => {
  assert.equal(noteAgenda('My day', TODAY, '10:00'), null);
  assert.equal(noteAgenda('%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n', TODAY, '10:00'), null);
  const empty = ['%% vault-sync:start agenda %%', ...renderAgenda({ ...input('en'), warnings: [], events: [], tasks: [] }), '%% vault-sync:end agenda %%'].join('\n');
  assert.deepEqual(noteAgenda(empty, TODAY, '10:00'), { events: [], tasks: [] });
});

test('a task ticked changes its box only, and is the tick the refresh sends', () => {
  for (const eol of ['\n', '\r\n']) {
    const note = noteOf('en', eol);
    const next = taskTicked(note, 't1', 'Renew [x] · 100% *now*', true);
    assert.deepEqual([...readTicks(findSection(next, 'agenda')!.lines)], [['t1', true], ['t3', false], ['t2', true]]);
    assert.equal(taskTicked(next, 't1', 'Renew [x] · 100% *now*', false), note);
  }
});

test("a number that is another task's by now is never ticked", () => {
  assert.throws(() => taskTicked(noteOf('en'), 't1', 'Water the plants', true), /just changed/);
  assert.throws(() => taskTicked(noteOf('en'), 't9', 'Water the plants', true), /just changed/);
  assert.throws(() => taskTicked(noteOf('en'), 't3', 'Water the plants', 'yes'), /just changed/);
});

const habit = (h: Partial<HabitDef>) => ({ name: 'H', property: 'h', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' }, ...h }) as HabitDef;
const both = [{ kind: 'manual' }, { kind: 'making' }] as HabitDef['sources'];
const day = (...lines: string[]) => ['---', ...lines, '---', 'My day', ''].join('\n');
/** The service's next refresh, with what its own source says. */
const refreshed = (h: HabitDef, note: string, auto: any, last: string) => habitDay([h], note, TODAY, () => auto, new Map(), { [h.property]: last });

test('a habit only yours: ticked, unticked, typed and cleared in its own property', () => {
  const h = habit({});
  assert.equal(habitGiven(day('h: false'), [h], 'h', 'true'), day('h: true'));
  assert.equal(habitGiven(day('h: true'), [h], 'h', 'false'), day('h: false'));
  assert.equal(habitGiven(day('x: 1'), [h], 'h', 'true'), day('x: 1', 'h: true'));
  const n = habit({ type: 'number' });
  assert.equal(habitGiven(day('h:'), [n], 'h', ' 1,5 '), day('h: 1.5'));
  assert.equal(readProperty(habitGiven(day('h: 2'), [n], 'h', ''), 'h'), '');
  for (const bad of ['much', '-1']) assert.throws(() => habitGiven(day('h: 2'), [n], 'h', bad), /number/);
  const t = habit({ type: 'text' });
  for (const text of ['Fehu', 'a: b # c', 'true', '[x]', "it's", 'say "so"']) assert.equal(readProperty(habitGiven(day('h:'), [t], 'h', text), 'h'), text);
  assert.equal(habitGiven(day('h: "[x]"'), [t], 'h', '[x]'), day('h: "[x]"'), 'the same is not written again');
});

test('a rest day is said in the note, and taken back', () => {
  assert.equal(restGiven(day('h: false'), true), day('h: false', 'rest: true'));
  assert.equal(restGiven(day('rest: true', 'h: 1'), false), day('rest: false', 'h: 1'));
  assert.equal(restGiven(day('rest: yes'), true), day('rest: yes'));
  assert.equal(restGiven(day('h: 1'), false), day('h: 1'), 'nothing is written when it was none');
  assert.throws(() => restGiven('No properties', true), /no properties/);
  assert.throws(() => restGiven(day('h: 1'), 'true'), /rest day/);
});

test('one filled in by itself too: typed beside it, shown at once, and the refresh takes it without a warning', () => {
  const h = habit({ sources: both });
  const ticked = habitGiven(day('h: false', 'h_manual:'), [h], 'h', 'true');
  assert.equal(ticked, day('h: false', 'h_manual: true'));
  assert.equal(readProperty(withTyped([h], ticked), 'h'), 'true');
  const r = refreshed(h, ticked, false, 'false');
  assert.deepEqual([r.values.h, r.warnings], ['true', []]);
  const un = habitGiven(day('h: true', 'h_manual: true'), [h], 'h', 'false');
  assert.equal(readProperty(withTyped([h], un), 'h'), 'false');
  assert.deepEqual([refreshed(h, un, false, 'true').values.h, refreshed(h, un, false, 'true').warnings], ['false', []]);
  assert.equal(refreshed(h, un, true, 'true').values.h, 'true', 'what its own source says stays');
  const n = habit({ type: 'number', combine: 'highest', sources: both });
  const lower = habitGiven(day('h: 8', 'h_manual: 8'), [n], 'h', '6');
  assert.equal(readProperty(withTyped([n], lower), 'h'), '6');
  assert.deepEqual([refreshed(n, lower, 7, '8').values.h, refreshed(n, lower, 7, '8').warnings], ['7', []]);
  assert.deepEqual(habitInput(n, lower), { input: 'number', property: 'h', typed: '6' });
  const sum = habit({ type: 'number', combine: 'sum', sources: both });
  assert.equal(habitGiven(day('h: 3', 'h_manual: 1'), [sum], 'h', '2'), day('h: 3', 'h_manual: 2'));
  assert.equal(readProperty(withTyped([sum], day('h: 3', 'h_manual: 2')), 'h'), '3');
});

test('one filled in only by itself is not given anything', () => {
  const h = habit({ sources: [{ kind: 'making' }] });
  assert.deepEqual(habitInput(h, day('h: true')), {});
  assert.throws(() => habitGiven(day('h: true'), [h], 'h', 'false'), /not filled in by hand/);
  assert.throws(() => habitGiven(day('h: true'), [h], 'other', 'x'), /not filled in by hand/);
});

test('a text habit whose days link a note: the notes of its folder to choose, written as links', async () => {
  const vault = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'nb-choices-')));
  try {
    const write = async (note: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
      await fs.writeFile(path.join(vault, note), text);
    };
    const h = habit({ name: 'Rune', property: 'rune', type: 'text', done: { when: 'filled' } });
    const c = { vaultPath: vault, habits: [h], vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD' } } as any;
    await write('Runes/Algiz.md', day('rune: ᛉ'));
    await write('Runes/Isa.md', 'Ice');
    await write('Projects/Isa.md', 'Someone else');
    await write('Daily/2026-12-22.md', day('rune: Isa'));
    assert.deepEqual(await habitChoices(c, at(10)), {}, 'never linked');
    await write('Daily/2026-12-20.md', day('rune: "[[Algiz]]"'));
    const { rune } = await habitChoices(c, at(10));
    assert.deepEqual(rune, [{ name: 'Algiz', note: 'Runes/Algiz.md', mark: 'ᛉ', link: '[[Algiz]]' }, { name: 'Isa', note: 'Runes/Isa.md', link: '[[Runes/Isa|Isa]]' }]);
    const given = (text: string) => habitGiven(day('rune:'), [h], 'rune', linkChosen(text, rune));
    assert.equal(given(' algiz '), day('rune: "[[Algiz]]"'));
    assert.equal(given('Isa'), day('rune: "[[Runes/Isa|Isa]]"'));
    assert.equal(given('Algiz, reversed'), day('rune: Algiz, reversed'));
    assert.equal(given(''), day('rune:'));
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});

test("a book in the day's list ticks the habit that follows books at once, without the refresh", () => {
  const h: HabitDef = { name: 'Read', property: 'read', type: 'checkbox', combine: 'any', done: { when: 'ticked' }, sources: [{ kind: 'manual' }, { kind: 'media', mediaType: 'book' }] };
  const alone: HabitDef = { ...h, name: 'Craft', property: 'craft', sources: [{ kind: 'making' }] };
  const note = (lists: string) => `---\nread: false\nread_manual: false\ncraft:\n${lists}---\n`;
  const said = (text: string) => [h, alone].map((x) => readProperty(withTyped([h, alone], text), x.property));
  assert.deepEqual(said(note('reading:\n  - "[[Dune]]"\n')), ['true', '']);
  assert.deepEqual(said(note('watching:\n  - "[[Dune]]"\nmaking:\n  - Scarf\n')), ['false', 'true']);
  assert.deepEqual(said(note('reading: []\n')), ['false', '']);
});
