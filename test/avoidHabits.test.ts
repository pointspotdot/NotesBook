// SPDX-License-Identifier: GPL-3.0-or-later
// A habit to avoid: a checkbox ticked on a day you did it, done on the days it isn't.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays } from '../src/dates.ts';
import { habitRecords } from '../src/habitRecords.ts';
import { habitDays, habitStreak, habitStrip } from '../src/habitStats.ts';
import { type HabitDef, validateHabits } from '../src/habits.ts';
import { streaksAtRisk } from '../src/streakRisk.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const sugar: HabitDef = { name: 'No sugar', property: 'sugar', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'unticked' } };
const note = (v: string) => `---\nsugar: ${v}\n---\n`;

test('done on a day not ticked, an empty box included; a day ticked, or with no note, is not', () => {
  const days = habitDays(sugar, [note('false'), note(''), '---\nother: 1\n---\n', note('true'), null, note('false')], new Map());
  assert.deepEqual(days.map((d) => d.done), [true, true, true, false, false, true]);
  assert.equal(habitStrip(sugar, days), '✓✓✓··✓');
});

test('days in a row without it: today counts once its note is there; the record too', () => {
  const dates = Array.from({ length: 6 }, (_, i) => addDays('2026-12-16', i));
  const notes = [note('true'), note('false'), note('false'), note('false'), note('false'), note('false')];
  assert.equal(habitStreak(habitDays(sugar, notes, new Map())), 5);
  assert.deepEqual(habitRecords([sugar], dates, notes, new Map()), [{ name: 'No sugar', current: 5, best: 5, weeks: false }]);
});

test('never at risk: not ticked by the evening, the day is already done', async () => {
  const files = new Map(Array.from({ length: 5 }, (_, i) => [`V/Daily/${addDays('2026-12-15', i)}.md`, note('false')]));
  const read = async (f: string) => files.get(f.replaceAll('\\', '/')) ?? null;
  assert.deepEqual(await streaksAtRisk({ vaultPath: 'V', vault: DEFAULT_ROLES, habits: [sugar], notifications: {} }, new Date(2026, 11, 19, 21), read, false), []);
});

test('only a checkbox can be a habit to avoid', () => {
  const ok: string[] = [];
  assert.equal(validateHabits([{ ...sugar }], (f) => ok.push(f))[0].done.when, 'unticked');
  assert.deepEqual(ok, []);
  const bad: string[] = [];
  validateHabits([{ ...sugar, type: 'number' }], (f) => bad.push(f));
  assert.ok(bad.includes('habits[0].done.when'));
});
