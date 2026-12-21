// SPDX-License-Identifier: GPL-3.0-or-later
// A habit's weekly goal (perWeek): its weeks, the reviews' lines, the streak at risk and the settings.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attentionItems } from '../src/attention.ts';
import { bestWeekStreak, habitWeeks, weekStart, weekStreak } from '../src/habitStats.ts';
import { DEFAULT_HABITS, type HabitDef, validateHabits } from '../src/habits.ts';
import { monthPeriod, periodHabits, renderPeriodReview } from '../src/periodReview.ts';
import { renderReview, weekFromNotes } from '../src/review.ts';
import { streaksAtRisk } from '../src/streakRisk.ts';
import { addDays } from '../src/dates.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const craft: HabitDef = { name: 'Craft', property: 'craft', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' }, perWeek: 3 };
const note = (done: boolean) => `---\ncraft: ${done}\n---\n`;
/** Days from `from`, each done or not by the pattern (1 done, 0 not), and their notes. */
const days = (from: string, pattern: string) => {
  const dates = [...pattern].map((_, i) => addDays(from, i));
  return { dates, notes: [...pattern].map((c) => note(c === '1')) };
};

test('the Monday of a day\'s week', () => {
  assert.equal(weekStart('2026-12-21'), '2026-12-21'); // Monday
  assert.equal(weekStart('2026-12-20'), '2026-12-14'); // Sunday
  assert.equal(weekStart('2027-01-01'), '2026-12-28');
});

test('weeks: the days done in each, reached or not, whole or not; in a row and the best run', () => {
  // From Wednesday 2 Dec: a part week, then three whole weeks, then Monday 28 Dec under way.
  const { dates, notes } = days('2026-12-02', '11100' + '1010100' + '1100000' + '0101010' + '1');
  const w = habitWeeks(3, dates, notes.map((n) => ({ done: n.includes('true') })));
  assert.deepEqual(w.map((x) => [x.monday, x.done, x.reached, x.whole]), [
    ['2026-11-30', 3, true, false], ['2026-12-07', 3, true, true], ['2026-12-14', 2, false, true], ['2026-12-21', 3, true, true], ['2026-12-28', 1, false, false],
  ]);
  assert.equal(weekStreak(w), 1, 'the week under way not reached yet: up to the week before');
  assert.equal(bestWeekStreak(w), 2);
});

test('a weekly goal is checked: 1 to 6 days', () => {
  const errs: string[] = [];
  const habit = (perWeek: unknown) => ({ name: 'Craft', property: 'craft', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' }, perWeek });
  assert.equal(validateHabits([habit(3)], (f, m) => errs.push(`${f}: ${m}`))[0].perWeek, 3);
  assert.equal(validateHabits([habit(undefined)], (f, m) => errs.push(`${f}: ${m}`))[0].perWeek, undefined);
  assert.deepEqual(errs, []);
  const bad: string[] = [];
  validateHabits([habit(7)], (f) => bad.push(f));
  validateHabits([habit(2.5)], (f) => bad.push(f));
  assert.deepEqual(bad, ['habits[0].perWeek', 'habits[0].perWeek']);
});

test('the weekly review: the goal reached or not, and its weeks in a row instead of days', () => {
  // Three weeks to Sunday 20 Dec, the goal met in each.
  const history = days('2026-11-30', '1110000' + '1010100' + '0000111');
  const week = { dates: history.dates.slice(-7), notes: history.notes.slice(-7) };
  const r = weekFromNotes([craft], week.notes, new Map(), week.dates, history);
  assert.deepEqual(r.habits[0], { name: 'Craft', done: 3, days: 7, strip: '····✓✓✓', average: undefined, streak: 3, goal: 3, reached: true, weeks: 3 });
  const lines = renderReview({ inboxes: [], overdue: [], nextWeek: [], media: [], habits: r.habits }, 'en');
  assert.ok(lines.includes('> - Craft `····✓✓✓` 3/7 · goal 3 a week ✓ · 3 weeks in a row'), lines.join('\n'));
  const short = renderReview({ inboxes: [], overdue: [], nextWeek: [], media: [], habits: [{ name: 'Craft', done: 2, days: 7, goal: 3, reached: false, weeks: 0 }] }, 'pt');
  assert.ok(short.includes('> - Craft 2/7 · objetivo 3 por semana'));
});

test('the monthly review: the whole weeks in the month that met the goal, and the longest run', () => {
  const nov = monthPeriod('2026-11');
  // 2 to 29 Nov are four whole weeks: met, met, not, met.
  const pattern = '0' + '1110000' + '1010100' + '1000000' + '0000111';
  const notes = nov.dates.map((_, i) => note(pattern[i] === '1'));
  const habits = periodHabits(nov, [craft], notes, new Map());
  assert.deepEqual(habits[0].weeks, { goal: 3, reached: 3, total: 4, best: 2 });
  const lines = renderPeriodReview(nov, { habits, media: [], projects: { started: [], finished: [], inProgress: 0 }, events: { count: 0, busiest: [] } }, 'en');
  assert.match(lines[lines.indexOf('> [!tip|strips] 🎯 Habits') + 1], / · goal 3 a week · met 3\/4 weeks · best 2 weeks in a row$/);
});

test('at risk: every day left this week is needed, after weeks that met it', async () => {
  const read = (pattern: string) => {
    const { dates, notes } = days('2026-12-07', pattern);
    const files = new Map(dates.map((d, i) => [`V/Daily/${d}.md`, notes[i]]));
    return async (f: string) => files.get(f.replaceAll('\\', '/')) ?? null;
  };
  const c = { vaultPath: 'V', vault: DEFAULT_ROLES, habits: [craft], notifications: {} };
  // Friday 18 Dec at 20:00: one day done this week, two needed, three days left (Fri, Sat, Sun): not yet.
  const fri = new Date(2026, 11, 18, 20);
  assert.deepEqual(await streaksAtRisk(c, fri, read('1110000' + '1000'), false), []);
  // Saturday: still one done, two needed, two days left: at risk.
  const sat = new Date(2026, 11, 19, 20);
  const risk = await streaksAtRisk(c, sat, read('1110000' + '10000'), false);
  assert.deepEqual(risk, [{ name: 'Craft', days: 1, needed: 2, note: 'Daily/2026-12-19.md' }]);
  assert.equal(attentionItems({ lastError: null, warnings: [], accountStates: [], streaks: risk, off: [] })[0].text, 'Craft: 1 week in a row, 2 more days this week');
  // No week before that met it: nothing to lose.
  assert.deepEqual(await streaksAtRisk(c, sat, read('1000000' + '10000'), false), []);
  // A daily habit beside it is as before.
  assert.ok(DEFAULT_HABITS.every((h) => h.perWeek === undefined));
});
