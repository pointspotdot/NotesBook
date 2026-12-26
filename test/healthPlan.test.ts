// SPDX-License-Identifier: GPL-3.0-or-later
// The training plan, kept in the routines' note: read as anyone writes it, and changed without touching the rest.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planSet, planWeek, readPlan, weekOf } from '../src/healthPlan.ts';

const NOTE = '# Routines\n\n## Current\nSince: March\n\n### Mon, thursday · Legs\nSlowly.\n- Squats · 3 × 10 · 20 kg\n1. Lunges\n\n### Whole body\n- Plank\n\n## Before\n### Friday · Old\n- Rows\n';

test('the workouts under Current, with their days', () => {
  assert.deepEqual(readPlan(NOTE), [{ days: [1, 4], name: 'Legs', exercises: ['Squats · 3 × 10 · 20 kg', 'Lunges'] }, { days: [], name: 'Whole body', exercises: ['Plank'] }]);
  assert.deepEqual(readPlan('## Atual\n### Terça-feira e sábado · Costas\n- Remada\n'), [{ days: [2, 6], name: 'Costas', exercises: ['Remada'] }]);
  assert.deepEqual(readPlan('## Atual\n### Segunda\n'), [{ days: [1], name: 'Segunda', exercises: [] }]);
  assert.deepEqual(readPlan('# Routines\nNothing.'), []);
});

test('one is added, changed and taken out; the rest of the note stays', () => {
  const added = planSet(NOTE, { name: 'Back', days: [0, 2], exercises: '- Rows · 3 × 12\n\nPull-ups' }, 'en');
  assert.ok(added.includes('- Plank\n\n### Tuesday, Sunday · Back\n- Rows · 3 × 12\n- Pull-ups\n\n## Before\n### Friday · Old'), added);
  const changed = planSet(NOTE, { at: 0, was: 'Legs', name: 'Legs', days: [5], exercises: 'Squats · 3 × 12' }, 'pt');
  assert.ok(changed.includes('### Sexta · Legs\nSlowly.\n- Squats · 3 × 12\n\n### Whole body'), changed);
  const out = planSet(NOTE, { at: 1, was: 'Whole body', remove: true }, 'en');
  assert.deepEqual(readPlan(out).map((w) => w.name), ['Legs']);
  assert.ok(out.includes('## Before\n### Friday · Old'));
  assert.equal(planSet('# Rotinas\r\n', { name: 'A', days: [], exercises: '' }, 'pt'), '# Rotinas\r\n\r\n## Atual\r\n### A\r\n');
});

test('a plan changed meanwhile, or a workout with no name, is refused', () => {
  assert.throws(() => planSet(NOTE, { at: 0, was: 'Arms', name: 'x' }, 'en'), /changed/);
  assert.throws(() => planSet(NOTE, { name: ' ' }, 'en'), /name/);
});

test('what of the plan is done this week, Monday to Sunday', () => {
  assert.deepEqual([weekOf('2027-03-10')[0], weekOf('2027-03-07')[0]], ['2027-03-08', '2027-03-01']);
  const log = [{ date: '2027-03-07', routine: 'Legs' }, { date: '2027-03-09', routine: 'legs', energy: 4 }];
  assert.deepEqual(planWeek(readPlan(NOTE), log, '2027-03-10').map((w) => w.done), [{ date: '2027-03-09', energy: 4 }, undefined]);
  assert.deepEqual(planWeek(readPlan(NOTE), log, '2027-03-15').map((w) => w.done), [undefined, undefined]);
});
