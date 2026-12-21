// SPDX-License-Identifier: GPL-3.0-or-later
// Rest days: a habit's days of the week off, and a daily note marked rest, which don't break a streak.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays } from '../src/dates.ts';
import { habitDays, habitStreak, habitStrip, isRestDay } from '../src/habitStats.ts';
import { type HabitDef, validateHabits } from '../src/habits.ts';
import { bestStreak, monthPeriod, periodHabits } from '../src/periodReview.ts';
import { weekFromNotes } from '../src/review.ts';
import { streaksAtRisk } from '../src/streakRisk.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

// Weekends off.
const run: HabitDef = { name: 'Run', property: 'run', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' }, restDays: [0, 6] };
const note = (done: boolean, rest = false) => `---\nrun: ${done}${rest ? '\nrest: true' : ''}\n---\n`;
/** From Monday 14 Dec, a day a character: 1 done, 0 not, r a note marked rest. */
const week = (pattern: string) => ({
  dates: [...pattern].map((_, i) => addDays('2026-12-14', i)),
  notes: [...pattern].map((c) => note(c === '1', c === 'r')),
});

test('a rest day: one of the habit\'s days of the week, or a note with rest ticked', () => {
  assert.equal(isRestDay(run, note(false), '2026-12-19'), true, 'Saturday');
  assert.equal(isRestDay(run, note(false), '2026-12-18'), false, 'Friday');
  assert.equal(isRestDay({}, note(false, true), '2026-12-18'), true, 'rest: true');
  assert.equal(isRestDay({}, '---\nrest: false\n---\n', '2026-12-18'), false);
  assert.equal(isRestDay(run, null), false, 'no date, no note');
});

test("a rest day not done doesn't break a streak or count; done, it counts", () => {
  // Mon–Fri done, the weekend off, Monday done: 6 in a row.
  const { dates, notes } = week('11111001');
  const days = habitDays(run, notes, new Map(), dates);
  assert.equal(habitStreak(days), 6);
  assert.equal(habitStrip(run, days), '11111--1'.replaceAll('1', '✓'));
  assert.equal(bestStreak(days), 6);
  // A weekday missed still breaks it; a note marked rest doesn't.
  assert.equal(habitStreak(habitDays(run, week('11011001').notes, new Map(), dates)), 3);
  assert.equal(habitStreak(habitDays(run, week('11r11001').notes, new Map(), dates)), 5);
  // A Saturday run counts.
  assert.equal(habitStreak(habitDays(run, week('11111101').notes, new Map(), dates)), 7);
});

test('the reviews: the days that count are out of the days not off', () => {
  const { dates, notes } = week('1111100');
  assert.deepEqual(weekFromNotes([run], notes, new Map(), dates).habits[0], { name: 'Run', done: 5, days: 5, strip: '✓✓✓✓✓--', average: undefined, streak: 5 });
  const nov = monthPeriod('2026-11');
  const h = periodHabits(nov, [run], nov.dates.map(() => note(true)), new Map())[0];
  assert.deepEqual([h.done, h.days, h.best], [30, 30, 30]);
  const off = periodHabits(nov, [run], nov.dates.map(() => note(false)), new Map())[0];
  assert.deepEqual([off.done, off.days], [0, 21], '30 days, 9 of them weekend days');
});

test("at risk: a rest day today has nothing to keep; the weekend before doesn't break the streak", async () => {
  const files = new Map<string, string>();
  const set = (date: string, text: string) => files.set(`V/Daily/${date}.md`, text);
  for (const d of ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14']) set(d, note(true));
  set('2026-12-15', note(false));
  const read = async (f: string) => files.get(f.replaceAll('\\', '/')) ?? null;
  const c = { vaultPath: 'V', vault: DEFAULT_ROLES, habits: [run], notifications: {} };
  assert.deepEqual(await streaksAtRisk(c, new Date(2026, 11, 15, 20), read, false), [{ name: 'Run', days: 4, note: 'Daily/2026-12-15.md' }]);
  set('2026-12-15', note(false, true));
  assert.deepEqual(await streaksAtRisk(c, new Date(2026, 11, 15, 20), read, false), [], 'today marked rest');
});

test('rest days are checked: days of the week, not all of them', () => {
  const habit = (restDays: unknown) => ({ name: 'Run', property: 'run', type: 'checkbox', sources: [{ kind: 'manual' }], done: { when: 'ticked' }, restDays });
  const ok: string[] = [];
  assert.deepEqual(validateHabits([habit([6, 0, 6])], (f) => ok.push(f))[0].restDays, [0, 6]);
  assert.equal(validateHabits([habit([])], (f) => ok.push(f))[0].restDays, undefined);
  assert.deepEqual(ok, []);
  const bad: string[] = [];
  validateHabits([habit([7])], (f) => bad.push(f));
  validateHabits([habit([0, 1, 2, 3, 4, 5, 6])], (f) => bad.push(f));
  assert.deepEqual(bad, ['habits[0].restDays', 'habits[0].restDays']);
});
