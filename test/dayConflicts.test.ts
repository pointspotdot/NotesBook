// SPDX-License-Identifier: GPL-3.0-or-later
// A daily note's conflict copy: joined with the note, whichever of the two the sync kept as the note.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { madeApart, mergeDayConflict, ownText } from '../src/dayConflicts.ts';
import { habitDay } from '../src/habits.ts';
import { ptHabits } from './helpers.ts';

const SERVICE = new Set(['read', 'steps', 'sleep']);
interface Day { read?: string; steps?: string; manual?: string; water?: string; watching?: string[]; box?: string; body?: string[] }
const day = ({ read = 'false', steps = '190', manual = '', water = '0', watching = [], box = ' ', body = [] }: Day = {}) =>
  ['---', `read: ${read}`, `steps: ${steps}`, `read_manual:${manual && ` ${manual}`}`, `water: ${water}`, 'watching:', ...watching.map((w) => `  - "[[${w}]]"`), '---',
    '%% vault-sync:start agenda %%', `> - steps ${steps}`, `> - [${box}] Buy yarn %%t1%%`, '%% vault-sync:end agenda %%', '', '## Notes', ...body, ''].join('\n');
const own = (d: Day) => ownText(day(d), SERVICE);
const merge = (note: string, copy: string, versions: string[], ticks?: { id: string; checked: boolean }[]) => mergeDayConflict(note, copy, versions, SERVICE, ticks);

test("the phone's note was kept, the copy is the service's: nothing of yours to bring, and the note stays", () => {
  // The habit was ticked, the PC saw it, and it was unticked on the phone while the PC wrote.
  const note = day({ manual: 'false' });
  assert.equal(merge(note, day({ manual: 'true', read: 'true', steps: '1948' }), [own({}), own({ manual: 'true' })]), note);
});

test("the service's note was kept, the copy is the phone's: what you did there comes in, the service's values stay", () => {
  const note = day({ steps: '1948' });
  const copy = day({ manual: 'true', water: '2', watching: ['A Film'], body: ['A line from the phone'] });
  assert.equal(merge(note, copy, [own({})]), day({ steps: '1948', manual: 'true', water: '2', watching: ['A Film'], body: ['A line from the phone'] }));
});

test('changes on both sides are joined; lines both added at the end are both kept', () => {
  const note = day({ water: '1', body: ['first', 'from the PC'] });
  const copy = day({ manual: 'true', body: ['first', 'from the phone'] });
  assert.equal(merge(note, copy, [own({ body: ['first'] })]), day({ water: '1', manual: 'true', body: ['first', 'from the PC', 'from the phone'] }));
});

test("a line written after the copy was made isn't taken out: the copy starts from the version nearest to it", () => {
  const note = day({ body: ['first', 'later'] });
  const copy = day({ manual: 'true', body: ['first'] });
  assert.equal(merge(note, copy, [own({ body: ['first'] }), own({ body: ['first', 'later'] })]), day({ manual: 'true', body: ['first', 'later'] }));
});

test('a habit put back as it once was, on the phone, after the last refresh: it comes in; an old copy brings nothing', () => {
  const note = day({ manual: 'false', steps: '1948' });
  const versions = [own({}), own({ manual: 'true' }), own({ manual: 'false' })];
  assert.equal(mergeDayConflict(note, day({ manual: 'true' }), versions, SERVICE, [], true), day({ manual: 'true', steps: '1948' }));
  assert.equal(mergeDayConflict(note, day({ manual: 'true' }), versions, SERVICE, [], false), note);
});

test('the same line changed on both sides, nothing to start from, or not a copy of the day: left alone', () => {
  assert.equal(merge(day({ water: '1' }), day({ water: '3' }), [own({})]), null);
  assert.equal(merge(day({ water: '1' }), day({}), []), null);
  assert.equal(merge(day({}), 'ideas for the day', [own({})]), null);
  assert.equal(merge(day({}), day({}).replace(/%%.*%%\n/g, ''), [own({})]), null);
});

test("a task ticked in the copy is ticked in the note; one that isn't in its agenda keeps the copy", () => {
  assert.equal(merge(day({ steps: '1948' }), day({ box: 'x' }), [own({})], [{ id: 't1', checked: true }]), day({ steps: '1948', box: 'x' }));
  assert.equal(merge(day({}), day({}), [own({})], [{ id: 't9', checked: true }]), null);
});

test('Windows line endings are kept', () => {
  const crlf = (s: string) => s.replace(/\n/g, '\r\n');
  assert.equal(merge(crlf(day({ steps: '1948' })), day({ water: '2' }), [own({})]), crlf(day({ steps: '1948', water: '2' })));
});

test("an earlier value of the service's put back by a conflict isn't taken as typed; any other is", () => {
  const habits = ptHabits().filter((h) => h.property === 'passos');
  const note = (n: number) => `---\npassos: ${n}\npassos_manual:\n---\n`;
  const run = (n: number, earlier?: Record<string, string[]>) => habitDay(habits, note(n), '2026-12-01', () => 1948, new Map(), { passos: '1948' }, undefined, earlier);
  const back = run(190, { passos: ['190', '1948'] });
  assert.equal(back.values.passos, '1948');
  assert.ok(!('passos_manual' in back.values));
  assert.deepEqual(back.warnings, []);
  assert.equal(run(500, { passos: ['190', '1948'] }).values.passos_manual, '500');
  assert.equal(run(190).values.passos_manual, '190');
});

// The phone and the PC each made the note before they synced: the phone's has the sections still empty.
const empty = (text: string) => text.replace(/(start agenda %%\n)[\s\S]*?(%% vault-sync:end)/, '$1$2');
const FRESH = empty(day({ steps: '' }));
const join = (note: string, copy: string, versions: string[], newer = false, made = [FRESH], ticks: { id: string; checked: boolean }[] = []) => {
  const apart = madeApart(note, copy, versions, SERVICE, made);
  return { apart, text: mergeDayConflict(note, copy, versions, SERVICE, ticks, newer, apart, made) };
};
/** The value the service writes, still to be written. */
const unset = (text: string) => text.replace('steps: 190\n', 'steps: \n');
const PC = { water: '1', body: ['from the PC'] };
const SEEN = [ownText(FRESH, SERVICE), own(PC)];

test("a note made on the phone before the PC's reached it takes nothing out, whichever of the two was kept", () => {
  assert.deepEqual(join(FRESH, day(PC), SEEN), { apart: 'note', text: unset(day(PC)) });
  assert.deepEqual(join(day(PC), FRESH, SEEN, true), { apart: 'copy', text: day(PC) });
});

test('what was written on each side stays, and what was ticked in the copy', () => {
  const phone = empty(day({ steps: '', manual: 'true', body: ['from the phone'] }));
  assert.deepEqual(join(phone, day(PC), SEEN).text, unset(day({ water: '1', manual: 'true', body: ['from the phone', 'from the PC'] })));
  assert.deepEqual(join(day(PC), phone, SEEN, true).text, day({ water: '1', manual: 'true', body: ['from the PC', 'from the phone'] }));
  assert.deepEqual(join(phone, day({ ...PC, box: 'x' }), SEEN, false, [FRESH], [{ id: 't1', checked: true }]).text, unset(day({ water: '1', manual: 'true', box: 'x', body: ['from the phone', 'from the PC'] })));
});

test('written in again on the phone before it got the joined note: nothing twice, nothing lost', () => {
  const phone = empty(day({ steps: '', body: ['from the phone'] }));
  const again = empty(day({ steps: '', body: ['from the phone', 'and more'] }));
  const joined = day({ ...PC, body: ['from the PC', 'from the phone'] });
  assert.equal(join(joined, again, [...SEEN, own({ ...PC, body: ['from the PC', 'from the phone'] })], true, [FRESH, phone]).text, day({ ...PC, body: ['from the PC', 'from the phone', 'and more'] }));
});

test("without sections to tell them apart, the PC's writing still stays; a note known to both sides is joined as before", () => {
  const plain = (...body: string[]) => ['---', 'water: 0', '---', '## Notes', ...body, ''].join('\n');
  const seen = [plain(), plain('from the PC')];
  assert.equal(join(plain(), plain('from the PC'), seen, false, [plain()]).text, plain('from the PC'));
  assert.equal(join(plain('from the phone'), plain('from the PC'), seen, false, [plain()]).text, plain('from the phone', 'from the PC'));
  assert.equal(join(plain('from the PC'), plain(), seen, true, [plain()]).text, plain('from the PC'));
  assert.equal(madeApart(day(PC), day({ ...PC, water: '3' }), SEEN, SERVICE, [FRESH]), undefined);
});
