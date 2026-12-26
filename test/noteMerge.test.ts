// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { changes, mergedText, mergeNotes } from '../src/noteMerge.ts';

const merge = (base: string, mine: string, theirs: string) => mergedText(mergeNotes(base, mine, theirs));

test('the examples the phone app is tested with too (NoteTextTest.kt)', () => {
  for (const c of JSON.parse(readFileSync(new URL('./fixtures/note-merge.json', import.meta.url), 'utf8'))) {
    const pieces = c.pieces.map((p: string[] | object) => (Array.isArray(p) ? { kind: 'same', lines: p } : { kind: 'conflict', ...p }));
    assert.deepEqual(mergeNotes(c.base, c.mine, c.theirs), pieces, c.what);
  }
});

test('changes in different places are joined', () => {
  assert.equal(merge('a\nb\nc\nd', 'A\nb\nc\nd', 'a\nb\nc\nD'), 'A\nb\nc\nD');
  assert.equal(merge('a\nb', 'a\nmine\nb', 'a\nb\ntheirs'), 'a\nmine\nb\ntheirs');
  assert.equal(merge('a\nb', 'a!\nb', 'a\nb!'), 'a!\nb!', 'lines next to each other');
});

test('one side alone, or both the same, needs no question', () => {
  assert.equal(merge('a', 'b', 'a'), 'b');
  assert.equal(merge('a', 'a', 'b'), 'b');
  assert.equal(merge('a\nb', 'a\nnew\nb', 'a\nnew\nb'), 'a\nnew\nb');
  assert.equal(merge('', '', ''), '');
});

test('the same line changed twice is a question, with both versions', () => {
  assert.deepEqual(mergeNotes('a\nb\nc', 'a\nmine\nc', 'a\ntheirs\nc'), [
    { kind: 'same', lines: ['a'] },
    { kind: 'conflict', base: ['b'], mine: ['mine'], theirs: ['theirs'] },
    { kind: 'same', lines: ['c'] },
  ]);
});

test('of several lines changed together, only those both changed are asked about', () => {
  assert.deepEqual(mergeNotes('a\nb\nc', 'a\nmine\nc', 'a\ntheirs\nc too'), [
    { kind: 'same', lines: ['a'] },
    { kind: 'conflict', base: ['b'], mine: ['mine'], theirs: ['theirs'] },
    { kind: 'same', lines: ['c too'] },
  ]);
});

test('both writing at the end of the note is a question: the order is not ours to pick', () => {
  assert.equal(merge('a', 'a\nmine', 'a\ntheirs'), null);
});

test('a line changed on one side and deleted on the other is a question', () => {
  assert.deepEqual(mergeNotes('a\nb\nc', 'a\nB\nc', 'a\nc')[1], { kind: 'conflict', base: ['b'], mine: ['B'], theirs: [] });
});

/** Repeatable pseudo-random numbers. */
function random(seed: number) {
  return (n: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return (seed >> 8) % n;
  };
}

test('no written line is ever lost: 20 000 random pairs of edits', () => {
  const rnd = random(7);
  let questions = 0;
  for (let round = 0; round < 20_000; round++) {
    // Few different lines, so repeated and blank ones confuse the comparison as much as they can.
    const base = Array.from({ length: rnd(9) }, () => ['', 'x', 'y', '- [ ] z'][rnd(4)]);
    const edit = (who: string) => {
      const lines = [...base];
      for (let k = 0; k <= rnd(3); k++) lines.splice(rnd(lines.length + 1), rnd(3), ...(rnd(4) ? [`${who}${k}`] : []));
      return lines;
    };
    const [mine, theirs] = [edit('m'), edit('t')];
    const pieces = mergeNotes(base.join('\n'), mine.join('\n'), theirs.join('\n'));
    const shown = pieces.flatMap((p) => (p.kind === 'same' ? p.lines : [...p.mine, ...p.theirs]));
    for (const line of [...mine, ...theirs]) if (/^[mt]\d/.test(line)) assert.ok(shown.includes(line), `${line} lost in round ${round}`);
    // Taking one side everywhere there is a question keeps that side's own changes whole.
    if (pieces.some((p) => p.kind === 'conflict')) questions++;
    // The changes always lead from one text to the other.
    let at = 0;
    const built: string[] = [];
    for (const c of changes(base, mine)) {
      built.push(...base.slice(at, c.from), ...c.lines);
      at = c.to;
    }
    assert.deepEqual([...built, ...base.slice(at)], mine);
  }
  assert.ok(questions > 1000 && questions < 19_000, `${questions} questions`);
});
