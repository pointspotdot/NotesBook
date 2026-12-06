// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSection, replaceSection } from '../src/vault/sections.ts';

const START = '%% vault-sync:start agenda %%';
const END = '%% vault-sync:end agenda %%';

const before = '---\nler: true\n---\nantes\n';
const after = '\n## O que fiz\nescrevi isto à mão\n';
const note = `${before}${START}\n- velho\n${END}${after}`;

test('replaces only the lines between the markers', () => {
  const out = replaceSection(note, 'agenda', ['- novo 1', '- novo 2'])!;
  assert.equal(out, `${before}${START}\n- novo 1\n- novo 2\n${END}${after}`);
  assert.ok(out.startsWith(before + START + '\n'));
  assert.ok(out.endsWith(END + after));
});

test('fills an empty section (as in the template)', () => {
  const empty = `${START}\n${END}\n\n## O que fiz\n`;
  assert.equal(replaceSection(empty, 'agenda', ['- a']), `${START}\n- a\n${END}\n\n## O que fiz\n`);
  assert.deepEqual(findSection(empty, 'agenda')!.lines, []);
});

test('can empty a section again', () => {
  assert.equal(replaceSection(note, 'agenda', []), `${before}${START}\n${END}${after}`);
});

test('keeps CRLF line endings and leaves everything outside byte for byte', () => {
  const crlf = note.replaceAll('\n', '\r\n');
  const out = replaceSection(crlf, 'agenda', ['- novo'])!;
  const sec = findSection(crlf, 'agenda')!;
  assert.equal(out.slice(0, sec.innerStart), crlf.slice(0, sec.innerStart));
  assert.ok(out.endsWith(crlf.slice(sec.innerEnd)));
  assert.equal(out.slice(sec.innerStart, out.length - (crlf.length - sec.innerEnd)), '- novo\r\n');
});

test('reads the section lines', () => {
  assert.deepEqual(findSection(note, 'agenda')!.lines, ['- velho']);
});

test('does not write when the markers are missing, duplicated or out of order', () => {
  assert.equal(replaceSection('sem marcadores\n', 'agenda', ['x']), null);
  assert.equal(replaceSection(`${START}\nsem fim\n`, 'agenda', ['x']), null);
  assert.equal(replaceSection(`${END}\n${START}\n`, 'agenda', ['x']), null);
  assert.equal(replaceSection(`${START}\n${END}\n${START}\n${END}\n`, 'agenda', ['x']), null);
  assert.equal(replaceSection(`${START} texto\n${END}\n`, 'agenda', ['x']), null);
  assert.equal(replaceSection(`${START}\n- a ${END}\n`, 'agenda', ['x']), null);
});

test('other sections are not confused with this one', () => {
  const two = `%% vault-sync:start outra %%\nfica\n%% vault-sync:end outra %%\n${note}`;
  const out = replaceSection(two, 'agenda', ['- novo'])!;
  assert.ok(out.startsWith('%% vault-sync:start outra %%\nfica\n%% vault-sync:end outra %%\n'));
});
