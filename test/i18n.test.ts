// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountsHeading, ACCOUNTS_HEADINGS, renderApps } from '../src/apps.ts';
import { TEXTS, texts } from '../src/i18n.ts';
import { reviewNote } from '../src/review.ts';
import { mirrorNoteContent } from '../src/tasks/sync.ts';
import { EN_PROPERTIES, parsePropertyNames, PT_PROPERTIES } from '../src/vault/propertyNames.ts';

test('every text exists in both languages, with the same kind of value', () => {
  assert.deepEqual(Object.keys(TEXTS.en).sort(), Object.keys(TEXTS.pt).sort());
  for (const k of Object.keys(TEXTS.pt) as (keyof typeof TEXTS.pt)[]) assert.equal(typeof TEXTS.en[k], typeof TEXTS.pt[k], k);
  assert.equal(texts(undefined), TEXTS.pt, 'left out: Portuguese');
  assert.equal(TEXTS.en.weekdays.length, 7);
});

test("the event property names: left out, the language's; given, checked", () => {
  const errors: string[] = [];
  const err = (_f: string, m: string) => errors.push(m);
  assert.deepEqual(parsePropertyNames(undefined, err), EN_PROPERTIES);
  assert.deepEqual(parsePropertyNames(undefined, err, 'pt'), PT_PROPERTIES);
  assert.deepEqual(parsePropertyNames({ eventId: 'id' }, err, 'pt'), { ...PT_PROPERTIES, eventId: 'id' });
  assert.deepEqual(parsePropertyNames(EN_PROPERTIES, err), EN_PROPERTIES);
  assert.deepEqual(errors, []);
  parsePropertyNames({ ...EN_PROPERTIES, eventTime: 'date' }, err);
  parsePropertyNames({ ...EN_PROPERTIES, eventId: 'has space' }, err);
  assert.equal(errors.length, 2);
});

test('what the service names and writes follows the language; the Fix finds the accounts heading in either', () => {
  assert.equal(reviewNote('Reviews', '2026-12-06', 'en'), 'Reviews/2026-W49 Review.md');
  assert.equal(reviewNote('Revisões', '2026-12-06'), 'Revisões/2026-W49 Revisão.md');
  assert.equal(accountsHeading('en'), '## My accounts');
  assert.deepEqual(ACCOUNTS_HEADINGS.sort(), ['## As minhas contas', '## My accounts']);
  assert.deepEqual(renderApps([], 'en'), [TEXTS.en.noAccounts]);
  assert.deepEqual(renderApps([{ name: 'SG', type: 'books', url: 'https://x.test/' }], 'en'), ['- 📚 Books: [SG](https://x.test/)']);
  const mirror = mirrorNoteContent({ key: 'home', account: 'a', listId: 'x', note: 'Home', recurring: false }, 'en');
  assert.match(mirror, /A Google Tasks list, synced by NotesBook/);
  assert.match(mirror, /\n## From other notes\n/);
});
