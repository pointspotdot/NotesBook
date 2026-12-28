// SPDX-License-Identifier: GPL-3.0-or-later
// The morning summary: the day it sums up, its window, its text, and its setting.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateConfig } from '../src/config.ts';
import { daySummary, minutesOf, morningSummary, morningText, morningWindow } from '../src/morning.ts';

const at = (h: number, m = 0) => new Date(2026, 11, 19, h, m);

test("the day: today's events with the first timed one, and open tasks due today and before", () => {
  const events = [
    { title: 'Holiday', calendar: 'P', allDay: true, startDate: '2026-12-19', endDate: '2026-12-20' },
    { title: 'Lunch', calendar: 'P', allDay: false, start: at(13), end: at(14) },
    { title: 'Standup', calendar: 'W', allDay: false, start: at(9, 30), end: at(9, 45) },
    { title: 'Tomorrow', calendar: 'W', allDay: false, start: new Date(2026, 11, 20, 9), end: new Date(2026, 11, 20, 10) },
  ];
  const tasks = [
    { status: 'needsAction', due: '2026-12-19T00:00:00.000Z' },
    { status: 'needsAction', due: '2026-12-17T00:00:00.000Z' },
    { status: 'needsAction', due: '2026-12-10T00:00:00.000Z' },
    { status: 'completed', due: '2026-12-18T00:00:00.000Z' },
    { status: 'needsAction', due: '2026-12-21T00:00:00.000Z' },
    { status: 'needsAction' },
  ];
  assert.deepEqual(daySummary('2026-12-19', events, tasks), { date: '2026-12-19', events: 3, first: { time: '09:30', title: 'Standup' }, due: 1, overdue: 2 });
  assert.deepEqual(daySummary('2026-12-19', [events[0]], []).first, { title: 'Holiday' }, 'only all-day: the first of those');
  assert.equal(daySummary('2026-12-19', [], []).first, undefined);
});

test('the window: from the time until noon, or an hour when the time is 11:00 or later', () => {
  assert.equal(morningWindow(at(8, 29), '08:30'), false);
  assert.equal(morningWindow(at(8, 30), '08:30'), true);
  assert.equal(morningWindow(at(11, 59), '08:30'), true);
  assert.equal(morningWindow(at(12, 0), '08:30'), false);
  assert.equal(morningWindow(at(13, 59), '13:00'), true);
  assert.equal(morningWindow(at(14, 0), '13:00'), false);
  assert.equal(morningWindow(at(9), 'soon'), false);
  assert.deepEqual([minutesOf('08:30'), minutesOf('23:59'), minutesOf('24:00'), minutesOf('8:30')], [510, 1439, undefined, undefined]);
});

test("the text: events, tasks, attention; a quiet day says so", () => {
  const d = { date: '2026-12-19', events: 3, first: { time: '09:30', title: 'Standup' }, due: 2, overdue: 1 };
  assert.equal(morningText(d, 1), '3 events today, the first at 09:30: Standup. 2 tasks due today, 1 overdue. 1 thing needs attention.');
  assert.equal(morningText({ ...d, events: 1, first: { title: 'Holiday' }, due: 1, overdue: 0 }, 0), '1 event today: Holiday. 1 task due today.');
  assert.equal(morningText({ date: '2026-12-19', events: 0, due: 0, overdue: 0 }, 2), 'Nothing on the calendar today. No tasks due. 2 things need attention.');
  assert.equal(morningText({ ...d, first: { time: '09:30', title: 'A very long meeting title that goes on and on and on' } }, 0).includes('the first at 09:30: A very long meeting title that goes on….'), true);
});

test('the birthdays come first, two at most by name', () => {
  const d = { ...daySummary('2026-12-19', [], [], ['🎂 Ana turns 34']) };
  assert.equal(morningText(d, 0), '🎂 Ana turns 34. Nothing on the calendar today. No tasks due.');
  assert.equal(morningText({ ...d, birthdays: ['🎂 Ana faz 34 anos', '🎂 Rui faz anos', '🎂 Eva faz anos'] }, 0, 'pt'), '🎂 Ana faz 34 anos, 🎂 Rui faz anos +1. Nada no calendário hoje. Nenhuma tarefa por fazer.');
});

test('shown once a day: with a time set, in its window, after a refresh on that day', () => {
  const today = { date: '2026-12-19', events: 0, due: 0, overdue: 0 };
  assert.deepEqual(morningSummary('08:30', at(9), today, 0), { id: 'morning:2026-12-19', text: 'Nothing on the calendar today. No tasks due.' });
  assert.equal(morningSummary(undefined, at(9), today, 0), undefined, 'off');
  assert.equal(morningSummary('08:30', at(8), today, 0), undefined, 'too early');
  assert.equal(morningSummary('08:30', at(9), { ...today, date: '2026-12-18' }, 0), undefined, "yesterday's refresh");
  assert.equal(morningSummary('08:30', at(9), undefined, 0), undefined, 'no refresh read Google yet');
});

test('the setting: a time of day, or left out (off)', () => {
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  assert.equal(validateConfig(base).config!.notifications.morning, undefined);
  assert.equal(validateConfig({ ...base, notifications: { morning: '07:45' } }).config!.notifications.morning, '07:45');
  assert.equal(validateConfig({ ...base, notifications: { morning: '' } }).config!.notifications.morning, undefined);
  assert.deepEqual(validateConfig({ ...base, notifications: { morning: '7.45' } }).errors.map((e) => e.field), ['notifications.morning']);
});
