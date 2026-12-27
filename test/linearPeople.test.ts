// SPDX-License-Identifier: GPL-3.0-or-later
// Who a typed name says, and where it is in a line.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { givenTo, personNamed } from '../src/linearPeople.ts';

const people = [['Ana Silva', 'ana'], ['Anabela Reis', 'bela'], ['José Costa', 'zc'], ['José Pires', 'zp'], ['Rui', 'rui'], ['Rui Lima', 'rl']].map(([name, displayName]) => ({ id: name, name, displayName }));
const who = (said: string) => {
  const r = personNamed(people, said);
  return 'person' in r ? r.person.name : r.many.map((p) => p.name);
};

test('a whole name, a short name, or a first name only one person has', () => {
  assert.equal(who('@Ana'), 'Ana Silva');
  assert.equal(who('ana silva'), 'Ana Silva');
  assert.equal(who('@BELA'), 'Anabela Reis');
  assert.deepEqual(who('Jose'), ['José Costa', 'José Pires']);
  assert.equal(who('jose pires'), 'José Pires');
  assert.equal(who('Rui'), 'Rui', 'the whole name wins');
  assert.equal(who('[[People/Rui Lima|Rui]]'), 'Rui Lima');
  assert.deepEqual(who('An'), []);
  assert.deepEqual(who('@'), []);
});

test('the name is taken from the end of the line, never from the title', () => {
  const line = '> - [ ] [ENG-1](https://linear.app/e/issue/ENG-1/x) Ask @Rui · *Linear ENG* · 28/11 %%t4%%';
  assert.equal(givenTo(line), null);
  assert.deepEqual(givenTo(`${line} @Ana Silva `), { name: 'Ana Silva', line });
  assert.deepEqual(givenTo(`${line}@Ana`), { name: 'Ana', line });
  assert.deepEqual(givenTo(line.replace(' %%', ' @Ana %%')), { name: 'Ana', line });
  assert.equal(givenTo(`${line} @`), null);
});
