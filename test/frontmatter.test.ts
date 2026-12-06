// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readProperty, setProperties } from '../src/vault/frontmatter.ts';

const note =
  '---\nler: true\nagua: 0.75\ntreino: false\npassos: 0\nnivel_atividade: 0\nhumor: "[[Calma]]"\n---\n' +
  '%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n\ntreino: false no corpo\n';

test('changes only the lines of the given properties', () => {
  const out = setProperties(note, { treino: 'true', passos: '7421', nivel_atividade: '1' })!;
  assert.equal(
    out,
    note
      .replace('treino: false\n', 'treino: true\n')
      .replace('passos: 0', 'passos: 7421')
      .replace('nivel_atividade: 0', 'nivel_atividade: 1'),
  );
  assert.ok(out.includes('ler: true\nagua: 0.75\n'), 'manual habits untouched');
  assert.ok(out.includes('humor: "[[Calma]]"'), 'humor untouched');
  assert.ok(out.endsWith('treino: false no corpo\n'), 'the body is not frontmatter');
});

test('no change when the values are already right', () => {
  assert.equal(setProperties(note, { treino: 'false', passos: '0' }), null);
});

test('properties missing from the note are never added', () => {
  const without = '---\nler: false\nhumor: \n---\ncorpo\n';
  assert.equal(setProperties(without, { treino: 'true', passos: '9000', nivel_atividade: '2' }), null);
});

test('a property that only starts with the same name is a different property', () => {
  const other = '---\ntreinos: false\npassos_extra: 1\n---\n';
  assert.equal(setProperties(other, { treino: 'true', passos: '5' }), null);
});

test('keeps CRLF line endings', () => {
  const crlf = note.replaceAll('\n', '\r\n');
  assert.equal(setProperties(crlf, { treino: 'true' }), crlf.replace('treino: false\r\n', 'treino: true\r\n'));
});

test('does nothing without frontmatter, or with frontmatter that never closes', () => {
  assert.equal(setProperties('# Nota\ntreino: false\n', { treino: 'true' }), null);
  assert.equal(setProperties('---\ntreino: false\n', { treino: 'true' }), null);
});

test('reads a property, without quotes', () => {
  const habits = '---\nobjetivo_ativo: 6100\nobjetivo_power: "8400"\nvazio:\n---\n# Hábitos\n';
  assert.equal(readProperty(habits, 'objetivo_ativo'), '6100');
  assert.equal(readProperty(habits, 'objetivo_power'), '8400');
  assert.equal(readProperty(habits, 'vazio'), '');
  assert.equal(readProperty(habits, 'outro'), undefined);
  assert.equal(readProperty('# sem frontmatter\nobjetivo_ativo: 1\n', 'objetivo_ativo'), undefined);
});
