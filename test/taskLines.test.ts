// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mirrorLines, mirrorSectionTasks, parseTaskLine, taggedLines, updateTaggedLine } from '../src/tasks/lines.ts';

const line = '- [ ] Ligar ao [[João Silva|João]] sobre o #urgente orçamento 🔧 #gtask/casa 📅 2026-12-05 %%t41%%';

test('a tagged line with a wikilink and a second tag: everything else is the title, exactly', () => {
  assert.deepEqual(parseTaskLine(line), {
    checked: false,
    title: 'Ligar ao [[João Silva|João]] sobre o #urgente orçamento 🔧',
    due: '2026-12-05',
    id: 't41',
    tag: 'casa',
    recurring: false,
  });
});

test('the tag can be anywhere; the title keeps its words in place', () => {
  const t = parseTaskLine('- [x] Comprar #gtask/casa [[Lâmpadas]] #loja e pilhas')!;
  assert.equal(t.title, 'Comprar [[Lâmpadas]] #loja e pilhas');
  assert.equal(t.checked, true);
  assert.equal(t.id, null);
});

test('ticking, dating and adding the ID change only those parts, in place', () => {
  assert.equal(updateTaggedLine(line, { checked: true }), line.replace('- [ ]', '- [x]'));
  assert.equal(updateTaggedLine(line, { due: '2026-12-09' }), line.replace('2026-12-05', '2026-12-09'));
  assert.equal(updateTaggedLine(line, { due: null }), line.replace(' 📅 2026-12-05', ''));
  const plain = '- [ ] Ligar ao [[João]] #urgente #gtask/casa';
  assert.equal(updateTaggedLine(plain, { id: 't7' }), `${plain} %%t7%%`);
  assert.equal(updateTaggedLine(plain, { due: '2026-12-09', id: 't7' }), `${plain} 📅 2026-12-09 %%t7%%`);
  const middle = '- [ ] Ligar #gtask/casa ao [[João]] #urgente %%t8%%';
  assert.equal(updateTaggedLine(middle, { checked: true, due: '2026-12-09' }), '- [x] Ligar #gtask/casa ao [[João]] #urgente 📅 2026-12-09 %%t8%%');
});

test('the same title is not a change: the line stays byte for byte', () => {
  const t = parseTaskLine(line)!;
  assert.equal(updateTaggedLine(line, { checked: false, due: t.due, title: t.title }), line);
  // The tag in the middle stays in the middle.
  const middle = '- [ ] Ligar #gtask/casa ao [[João]] #urgente 📅 2026-12-05 %%t8%%';
  const m = parseTaskLine(middle)!;
  assert.equal(m.title, 'Ligar ao [[João]] #urgente');
  assert.equal(updateTaggedLine(middle, { checked: true, due: '2026-12-06', title: m.title }), '- [x] Ligar #gtask/casa ao [[João]] #urgente 📅 2026-12-06 %%t8%%');
});

test('a title changed in Google rewrites the line as title, tag, date, ID', () => {
  assert.equal(
    updateTaggedLine(line, { title: 'Ligar ao [[João Silva|João]] #urgente amanhã' }),
    '- [ ] Ligar ao [[João Silva|João]] #urgente amanhã #gtask/casa 📅 2026-12-05 %%t41%%',
  );
});

test('indentation, other bullets and CRLF are kept', () => {
  assert.equal(updateTaggedLine('    * [ ] Sub #gtask/casa\r', { checked: true, id: 't9' }), '    * [x] Sub #gtask/casa %%t9%%\r');
});

test('tagged lines: not inside comments, owned sections or untagged', () => {
  const note = [
    '- [ ] Real #gtask/casa',
    '- [ ] Sem etiqueta',
    '%% Para enviar uma tarefa: - [ ] tarefa #gtask/lista %%',
    '%% começa aqui',
    '- [ ] Dentro de um comentário #gtask/casa',
    'e acaba aqui %%',
    '%% vault-sync:start agenda %%',
    '- [ ] Na agenda #gtask/casa %%t3%%',
    '%% vault-sync:end agenda %%',
    '- [x] Outra real #gtask/saude 📅 2026-12-02 %%t4%%',
  ].join('\n');
  assert.deepEqual(
    taggedLines(note).map((l) => [l.index, l.task.title, l.task.id]),
    [
      [0, 'Real', null],
      [9, 'Outra real', 't4'],
    ],
  );
});

test('mirror lines: date, 🔁, ID, and the notes as a read-only quote', () => {
  assert.deepEqual(mirrorLines({ id: 't1', checked: false, title: 'Lavar\nloiça %% já', due: '2026-12-01', recurring: true, notes: 'Primeira linha\n\nterceira' }), [
    '- [ ] Lavar loiça % já 📅 2026-12-01 🔁 %%t1%%',
    '    > Primeira linha',
    '    >',
    '    > terceira',
  ]);
  assert.deepEqual(
    mirrorSectionTasks(['- [x] Feita %%t2%%', '    > nota', '- [ ] Nova tarefa 📅 2026-12-03', 'texto solto']).map((t) => [t.title, t.id, t.due, t.checked]),
    [
      ['Feita', 't2', null, true],
      ['Nova tarefa', null, '2026-12-03', false],
    ],
  );
});
