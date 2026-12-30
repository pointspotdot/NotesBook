// SPDX-License-Identifier: GPL-3.0-or-later
// A habit over a run of days: the strip, the average and the streak the reviews show.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { HabitDef } from '../src/habits.ts';
import { bestStreak, countedDays, formatAverage, habitAverage, habitDays, habitStreak, habitStrip } from '../src/habitStats.ts';
import { renderReview, weekFromNotes } from '../src/review.ts';
import { ptHabits } from './helpers.ts';

const note = (props: string) => `---\n${props}\n---\n`;
const steps: HabitDef = {
  name: 'Steps', property: 'steps', type: 'number', sources: [], combine: 'highest',
  done: { when: 'atLeast', target: { property: 'steps_goal', default: 6000 } },
};
const read: HabitDef = { name: 'Read', property: 'read', type: 'checkbox', sources: [], combine: 'any', done: { when: 'ticked' } };

test('a number habit: a bar a day against the highest, · with no value', () => {
  const notes = [note('steps: 2000'), note('steps: 8000'), null, note('steps: 0'), note('steps: 4000'), note('steps:'), note('steps: 7999')];
  const days = habitDays(steps, notes, new Map());
  assert.equal(habitStrip(steps, days), '▂█·▁▄·█');
  assert.deepEqual(days.map((d) => d.done), [false, true, false, false, false, false, true]);
  assert.equal(habitAverage(steps, days), (2000 + 8000 + 4000 + 7999) / 4, 'over the days with a value other than 0');
});

test('a yes/no habit: ✓ or ·; no average', () => {
  const days = habitDays(read, [note('read: true'), note('read: false'), null, note('read: true')], new Map());
  assert.equal(habitStrip(read, days), '✓··✓');
  assert.equal(habitAverage(read, days), undefined);
});

test('all zero or no values: the lowest bar or ·, no average', () => {
  assert.equal(habitStrip(steps, habitDays(steps, [note('steps: 0'), note('steps: 0')], new Map())), '▁▁');
  const none = habitDays(steps, [null, null], new Map());
  assert.equal(habitStrip(steps, none), '··');
  assert.equal(habitAverage(steps, none), undefined);
});

test('the streak runs up to the last day, or the day before while the last is under way', () => {
  const d = (s: string) => [...s].map((c) => ({ done: c === 'x' }));
  assert.equal(habitStreak(d('..xxx')), 3);
  assert.equal(habitStreak(d('.xxx.')), 3, 'today not done yet');
  assert.equal(habitStreak(d('xx..')), 0);
  assert.equal(habitStreak(d('xxxxxxx')), 7);
  assert.equal(habitStreak(d('')), 0);
});

test('a night nothing is known of neither breaks a streak nor adds to it; a night too short does', () => {
  const sleep: HabitDef = { name: 'Sleep', property: 'sleep', type: 'number', sources: [{ kind: 'phone', dataType: 'sleep', summary: 'duration' }, { kind: 'manual' }], combine: 'highest', done: { when: 'atLeast', target: { property: 'sleep_goal', default: 7 } } };
  const nights = (h: HabitDef, ...values: (string | null)[]) => habitDays(h, values.map((v) => (v === null ? null : `---\n${h.property}: ${v}\n---\n`)), new Map());
  assert.equal(habitStreak(nights(sleep, '8', '7.5', '', '8')), 3);
  assert.equal(bestStreak(nights(sleep, '8', '7.5', '', '8', '5')), 3);
  assert.equal(habitStreak(nights(sleep, '8', '7.5', '', '')), 2, 'tonight is not known either');
  assert.equal(habitStreak(nights(sleep, '8', '5', '8')), 1, 'too short');
  assert.equal(habitStreak(nights(sleep, '8', null, '8')), 1, 'no note');
  assert.equal(countedDays(nights(sleep, '8', '', '8')), 3, 'the reviews still count the day');
  // Steps not there most often mean none were taken; hours only typed are the person's to write.
  assert.equal(habitStreak(nights({ ...sleep, sources: [{ kind: 'phone', dataType: 'steps', summary: 'total' }] }, '8', '', '8')), 1);
  assert.equal(habitStreak(nights({ ...sleep, sources: [{ kind: 'manual' }] }, '8', '', '8')), 1);
});

test('averages: whole from 100 up, one decimal below', () => {
  assert.equal(formatAverage(7939.6), '7940');
  assert.equal(formatAverage(6.94), '6.9');
  assert.equal(formatAverage(1.5), '1.5');
});

test("the review's habit lines: the week's strip, days done, average, and a streak of 2 or more", () => {
  const notes = [
    note('ler: true\nagua: 1'),
    note('ler: true\nagua: 2'),
    null,
    note('ler: true\nagua: 0.5'),
    note('ler: true\nagua: 2'),
    note('ler: true\nagua: 1.5'),
    note('ler: false'),
  ];
  const { habits } = weekFromNotes(ptHabits().filter((h) => ['Ler', 'Água'].includes(h.name)), notes, new Map());
  const lines = renderReview({ inboxes: [], overdue: [], nextWeek: [], habits, media: [] });
  const at = lines.indexOf('> [!tip|habits] 🎯 Hábitos');
  assert.deepEqual(lines.slice(at + 1, at + 3), [
    '> - Ler `✓✓·✓✓✓·` 5/7 · 3 dias seguidos',
    '> - Água `▄█·▂█▆·` 5/7 · média 1.4 · 3 dias seguidos',
  ]);
  const en = renderReview({ inboxes: [], overdue: [], nextWeek: [], habits, media: [] }, 'en');
  assert.ok(en.includes('> - Ler `✓✓·✓✓✓·` 5/7 · 3 days in a row'));
  assert.ok(en.includes('> - Água `▄█·▂█▆·` 5/7 · avg 1.4 · 3 days in a row'));
});
