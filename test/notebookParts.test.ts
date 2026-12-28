// SPDX-License-Identifier: GPL-3.0-or-later
// The pieces the notebook's pages share, each drawn by itself.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FakeElement } from './fakePage.ts';
import './fakePage.ts';

// @ts-expect-error: a page's module, plain JavaScript.
const { sheet } = await import('../src/settings/static/page/notebookparts.js');
// @ts-expect-error: a page's module, plain JavaScript.
const app = await import('../src/settings/static/page/notebookapp.js');

test('every sheet of a list says its day, the first one too; without it only when asked', () => {
  app.setBook({ language: 'en', dividers: [], own: [], closed: [] });
  const notes = ['Hat', 'Bag'].map((name) => ({ note: `Ideas/${name}.md`, name, changed: '2020-02-03T10:00:00Z', lines: [{ text: 'A green one' }], cut: false }));
  const days = (all: FakeElement[]) => all.map((x) => x.querySelector('.small')?.textContent ?? '');
  assert.deepEqual(days(notes.map(sheet)), ['3 Feb 2020', '3 Feb 2020']);
  assert.deepEqual(days(notes.map((n) => sheet(n, { dated: false }))), ['', '']);
});
