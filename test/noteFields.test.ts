// SPDX-License-Identifier: GPL-3.0-or-later
// The fields of a note, read from its properties and changed one line at a time.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
// @ts-expect-error: a page's module, plain JavaScript.
import { fieldSaid, fieldsIn, offersIn, withField, withNewField } from '../src/settings/static/page/notefields.js';
// @ts-expect-error: a page's module, plain JavaScript.
import { WORDS } from '../src/settings/static/page/notebookwords.js';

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
  assert.equal(fieldsIn('taste: 3', '%% taste: 1 to 5 %%')[0].kind, 'stars');
  assert.equal(fieldsIn('rating: 4.5', '')[0].kind, 'text', 'half a star stays as it was written');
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

test('the fields of the examples the phone app reads too (NoteFieldsTest.kt)', () => {
  const { notes, changes, offers, added } = JSON.parse(readFileSync(new URL('./fixtures/note-fields.json', import.meta.url), 'utf8'));
  const parts = (note: string) => /^---\n([^]*?)\n---\n([^]*)$/.exec(note)?.slice(1);
  type F = { value: string; kind: string; options?: string[] };
  const here = (f: F) => ({ ...f, ...(f.options && !f.value ? { options: ['', ...f.options] } : {}) });
  // Nothing chosen is a choice of its own here.
  for (const { note, fields } of notes) assert.deepEqual(parts(note) ? fieldsIn(...parts(note)!) : [], fields.map(here));
  for (const c of changes) assert.equal(withField(parts(notes[0].note)![0], c.name, c.value), parts(notes[0].note)![0]!.replace('status: to try', () => c.line));
  for (const o of offers) {
    const [yaml, body] = parts(o.note) ?? [null, o.note];
    const known = { template: o.template, rating: o.rating };
    assert.deepEqual(offersIn(yaml, body, known).map((f: { name: string; kind: string }) => [f.name, f.kind]), o.offers);
    assert.deepEqual(yaml === null ? [] : fieldsIn(yaml, body, known), o.fields.map(here));
  }
  for (const a of added) {
    const [yaml, body] = parts(a.before) ?? ['', a.before];
    const next = withNewField(yaml, a.name, a.value);
    assert.equal(next === null ? null : `---\n${next}\n---\n${body}`, a.after);
  }
});

test('what NotesBook writes in a note isn’t a field to fill in', () => {
  assert.deepEqual(fieldsIn('date: 2026-12-05\nmood: good', '', { own: ['date'] }).map((f: { name: string }) => f.name), ['mood']);
});

test('a field is read without the _, and with the accents NotesBook leaves out of its own names', () => {
  assert.equal(fieldSaid('Avaliacao', WORDS.pt), 'avaliação');
  assert.equal(fieldSaid('objetivo_agua', WORDS.pt), 'objetivo água');
  assert.equal(fieldSaid('word_goal', WORDS.en), 'word goal');
  assert.equal(fieldSaid('inicio', WORDS.en), 'inicio', 'a name in another language stays');
  assert.equal(fieldSaid('constructor', WORDS.pt), 'constructor');
});
