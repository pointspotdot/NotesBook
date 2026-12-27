// SPDX-License-Identifier: GPL-3.0-or-later
// A habit that follows a task: ticked by the task's tick in the day's note.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { habitDay, type HabitDef, validateHabits } from '../src/habits.ts';
import { followedTask, repeatingIn, taskTickedIn } from '../src/habitTasks.ts';
import { withTyped } from '../src/notebookDay.ts';
import { readProperty } from '../src/vault/frontmatter.ts';

const DAY = '---\nvitamins: false\n---\n> [!todo] Tasks\n> - [x] 💊: Vitamins · *Health* 🔁 %%t12%%\n> - [ ] Water the plants · *Home* · 3 Dec %%t13%%\n- [x] Old form · Home %%t14%%\n- [x] Not a task of the lists\n';
const habit = (title: string): HabitDef => ({ name: 'Vitamins', property: 'vitamins', type: 'checkbox', sources: [{ kind: 'task', title }], combine: 'any', done: { when: 'ticked' } });

test("a task's tick is found by its title, in either form of the day's list", () => {
  assert.equal(taskTickedIn(DAY, '💊: Vitamins'), true);
  assert.equal(taskTickedIn(DAY, '💊:  vitamins '), true, 'spaces and case');
  assert.equal(taskTickedIn(DAY, 'Water the plants'), false);
  assert.equal(taskTickedIn(DAY, 'Old form'), true);
  assert.equal(taskTickedIn(DAY, 'Water'), undefined, 'part of a title is another task');
  assert.equal(taskTickedIn(DAY, 'Not a task of the lists'), undefined);
  assert.equal(taskTickedIn(DAY, ''), undefined);
  assert.equal(taskTickedIn('- [ ] A · *One* %%t1%%\n- [x] A · *Two* %%t2%%', 'A'), true, 'in two lists, one is enough');
});

test('the tasks that repeat are offered from the day, also once done', () => {
  assert.deepEqual(repeatingIn(DAY), ['💊: Vitamins']);
  assert.deepEqual(repeatingIn('> - [ ] Call \\*Mia\\* · *Home* · 3 Dec 🔁 %%t4%%'), ['Call *Mia*']);
});

test('the habit is ticked with it, at once on the page and by the refresh', () => {
  const h = habit('💊: Vitamins');
  assert.equal(followedTask(h, DAY), true);
  assert.equal(readProperty(withTyped([h], DAY), 'vitamins'), 'true');
  const read = (s: any) => taskTickedIn(DAY, s.title);
  assert.deepEqual(habitDay([h], DAY, '2026-12-02', read, new Map()).values, { vitamins: 'true' });
  assert.deepEqual(habitDay([habit('Water the plants')], DAY, '2026-12-02', read, new Map()).values, { vitamins: 'false' }, 'not ticked');
});

test('the settings keep the task and where the habit shows; one with no task is refused', () => {
  const errs: string[] = [];
  const [h] = validateHabits([{ ...habit('  Take   it '), health: true }], (f) => errs.push(f));
  assert.deepEqual([h.sources, h.health, errs], [[{ kind: 'task', title: 'Take it' }], true, []]);
  validateHabits([habit(' ')], (f) => errs.push(f));
  assert.deepEqual(errs, ['habits[0].sources[0].title']);
});
