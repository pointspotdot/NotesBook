// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type TaskFields, mergeTask } from '../src/tasks/merge.ts';

const base: TaskFields = { title: 'Comprar fio', due: '2026-12-05', done: false };
const merge = (google: Partial<TaskFields>, home: Partial<TaskFields> = {}, extra = {}) =>
  mergeTask({ base, google: { ...base, ...google }, home: { ...base, ...home }, recurring: false, ...extra });

test('nothing changed: nothing to do', () => {
  assert.deepEqual(merge({}), { result: base, toGoogle: {}, conflicts: [], ignoredRecurring: false });
});

test('a change on one side wins', () => {
  assert.deepEqual(merge({}, { title: 'Comprar fio azul' }).toGoogle, { title: 'Comprar fio azul' });
  assert.deepEqual(merge({ due: '2026-12-09' }).result, { ...base, due: '2026-12-09' });
  assert.deepEqual(merge({ due: '2026-12-09' }).toGoogle, {});
  assert.deepEqual(merge({}, { due: null }).toGoogle, { due: null });
});

test('text and date changed on both sides: Google wins, reported', () => {
  const r = merge({ title: 'G', due: '2026-12-10' }, { title: 'V', due: '2026-12-11' });
  assert.deepEqual(r.result, { title: 'G', due: '2026-12-10', done: false });
  assert.deepEqual(r.conflicts, ['title', 'due']);
  assert.deepEqual(r.toGoogle, {});
});

test('both sides made the same change: no conflict', () => {
  assert.deepEqual(merge({ title: 'X' }, { title: 'X' }).conflicts, []);
});

test('ticks: a tick or untick in any one place is taken', () => {
  const doneBase = { ...base, done: true };
  assert.deepEqual(merge({}, { done: true }).toGoogle, { done: true }, 'ticked in the vault');
  assert.equal(merge({ done: true }).result.done, true, 'ticked in Google');
  assert.deepEqual(mergeTask({ base: doneBase, google: doneBase, home: { ...doneBase, done: false }, recurring: false }).toGoogle, { done: false }, 'unticked in the vault');
  assert.equal(mergeTask({ base: doneBase, google: { ...doneBase, done: false }, home: doneBase, recurring: false }).result.done, false, 'reopened in Google');
});

test('completed wins when places disagree', () => {
  // The places' ticks are compared with the last sync; if any says completed, it's completed.
  const r = mergeTask({ base, google: base, home: { ...base, done: true }, otherTicks: [false], recurring: false });
  assert.equal(r.result.done, true);
  assert.deepEqual(r.toGoogle, { done: true });
});

test('a tick in another place (De outras notas) counts', () => {
  const r = mergeTask({ base, google: base, home: base, otherTicks: [true], recurring: false });
  assert.deepEqual(r.toGoogle, { done: true });
});

test('recurring: vault text and date edits are not taken, ticks are', () => {
  const r = merge({}, { title: 'Novo', due: '2026-12-20', done: true }, { recurring: true });
  assert.deepEqual(r.result, { ...base, done: true });
  assert.deepEqual(r.toGoogle, { done: true });
  assert.equal(r.ignoredRecurring, true);
});
