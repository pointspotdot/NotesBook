// SPDX-License-Identifier: GPL-3.0-or-later
// The fields of a note, read from its properties and changed one line at a time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error: a page's module, plain JavaScript.
import { fieldsIn, withField } from '../src/settings/static/page/notefields.js';

const yaml = 'serves: \nstatus: to try\nmade_on: \ntried: false\nfrom: "a: b"\ntags:\n  - one\naliases: [x]\nlast: 2026-12-05';
const body = '# Soup\n\n%% status: to try, made, favourite · made_on: YYYY-MM-DD %%\n\ntext, status: a, b\n';

test('the simple fields, with what the note says they take; lists stay out', () => {
  assert.deepEqual(fieldsIn(yaml, body), [
    { name: 'serves', value: '', kind: 'text' },
    { name: 'status', value: 'to try', kind: 'choice', options: ['to try', 'made', 'favourite'] },
    { name: 'made_on', value: '', kind: 'date' },
    { name: 'tried', value: 'false', kind: 'check' },
    { name: 'from', value: 'a: b', kind: 'text' },
    { name: 'last', value: '2026-12-05', kind: 'date' },
  ]);
});

test('a value that isn’t one of the choices, and words before the last choice', () => {
  const [f] = fieldsIn('status: lost', '%% status: em curso, em pausa ou acabado %%');
  assert.deepEqual(f.options, ['lost', 'em curso', 'em pausa', 'acabado']);
  assert.equal(fieldsIn('rating: 3', '%% rating: 1 to 5 %%')[0].kind, 'text');
});

test('only the field’s own line changes, and what YAML would read otherwise is quoted', () => {
  assert.equal(withField(yaml, 'status', 'made'), yaml.replace('status: to try', 'status: made'));
  assert.equal(withField('a: x\nb: 1', 'a', ''), 'a: \nb: 1');
  for (const v of ['[[Ana]]', 'a: b', 'no', '- x', '"hi"', "it's # here"]) {
    const now = withField('a: \nb: 1', 'a', `${v}\n`);
    assert.equal(now.split('\n').length, 2);
    assert.equal(fieldsIn(now, '')[0].value, v);
  }
});
