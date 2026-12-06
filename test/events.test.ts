// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type EventInfo, changedProperties, descriptionLines, eventSectionLines, isUpcoming, noteBaseName, safeName, seriesDateLines, whenTime, yamlValue } from '../src/events.ts';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);
const occ = (id: string, d: number, h: number, extra: Partial<EventInfo> = {}): EventInfo => ({
  id,
  seriesId: 's1',
  cancelled: false,
  declined: false,
  title: 'Reunião',
  description: '',
  location: '',
  when: { allDay: false, start: at(d, h), end: at(d, h + 2) },
  original: { allDay: false, start: at(d, h) },
  ...extra,
});

test('note names: date first for events, title only for series, nothing that breaks files or links', () => {
  assert.equal(noteBaseName('Jantar', '2026-12-05'), '2026-12-05 Jantar');
  assert.equal(noteBaseName('Tesoura Livre', null), 'Tesoura Livre');
  assert.equal(safeName('AG: votação [final] #2 / 2026?'), 'AG votação final 2 2026');
  assert.equal(safeName('a|b*c"d<e>f\\g^h\ti'), 'a b c d e f g h i');
  assert.equal(safeName('  Fim de semana...  '), 'Fim de semana');
  assert.equal(safeName('???'), 'Evento');
  assert.equal(safeName('CON'), 'CON (evento)');
  assert.equal(safeName('x'.repeat(150)).length, 100);
});

test('times: all-day, same day, and ending another day', () => {
  assert.equal(whenTime({ allDay: true, date: '2026-12-05', endDate: '2026-12-06' }), 'dia todo');
  assert.equal(whenTime({ allDay: false, start: at(5, 18), end: at(5, 19, 30) }), '18:00–19:30');
  assert.equal(whenTime({ allDay: false, start: at(5, 22), end: at(6, 2) }), '22:00');
});

test('upcoming: timed events from now, all-day events from today', () => {
  const now = at(1, 10);
  assert.equal(isUpcoming({ allDay: false, start: at(1, 9) }, now), false, 'earlier today');
  assert.equal(isUpcoming({ allDay: false, start: at(1, 11) }, now), true);
  assert.equal(isUpcoming({ allDay: true, date: '2026-12-01' }, now), true, 'all-day today');
  assert.equal(isUpcoming({ allDay: true, date: '2026-11-30' }, now), false);
});

test('description: HTML from Google becomes plain lines', () => {
  const html =
    'Ordem de trabalhos:<br><ul><li>Contas</li><li>Eleições</li></ul>Mais em <a href="https://x.pt/ag">o site</a>.<br><br><br>' +
    'Sala &amp; café &lt;3&gt; &#233;&nbsp;fim';
  assert.deepEqual(descriptionLines(html), [
    'Ordem de trabalhos:',
    '',
    '- Contas',
    '- Eleições',
    'Mais em o site (https://x.pt/ag).',
    '',
    'Sala & café <3> é fim',
  ]);
});

test("description: can't open a comment or close the owned section", () => {
  const lines = descriptionLines('a %% b\n%% vault-sync:end evento %%\nc');
  assert.ok(lines.every((l) => !l.includes('%%')));
  assert.deepEqual(descriptionLines('   \n\n'), []);
});

test('property values are quoted only when YAML would read them differently', () => {
  assert.equal(yamlValue('Book Club'), 'Book Club');
  assert.equal(yamlValue('Rua do Sol, 12 (2.º)'), 'Rua do Sol, 12 (2.º)');
  assert.equal(yamlValue('18:00–19:30'), '"18:00–19:30"');
  assert.equal(yamlValue('Sala #3'), '"Sala #3"');
  assert.equal(yamlValue('true'), '"true"');
  assert.equal(yamlValue('2026'), '"2026"');
  assert.equal(yamlValue('"aspas"'), '"\\"aspas\\""');
  assert.equal(yamlValue(''), '');
});

test('owned properties are compared without quotes, so nothing is rewritten needlessly', () => {
  const note = '---\nhora: "18:00–19:30"\nlocal: Casa\n---\n';
  assert.deepEqual(changedProperties(note, { hora: '"18:00–19:30"', local: 'Casa' }), {});
  assert.deepEqual(changedProperties(note, { hora: '"19:00–21:00"', local: 'Casa' }), { hora: '"19:00–21:00"' });
});

test('Próximas datas: in date order, with moved and cancelled occurrences', () => {
  const moved = occ('s1_8', 8, 19, { original: { allDay: false, start: at(8, 18) } });
  const cancelled = occ('s1_15', 15, 18, { cancelled: true });
  assert.deepEqual(seriesDateLines([cancelled, moved, occ('s1_1', 1, 18)]), [
    '- 2026-12-01 · 18:00–20:00',
    '- 2026-12-08 · 19:00–21:00 · mudou de 2026-12-08 18:00',
    '- ~~2026-12-15 · 18:00–20:00~~ · cancelado',
  ]);
});

test('owned section: description, then Próximas datas for a series', () => {
  const ev = occ('s1_1', 1, 18, { description: 'Trazer bolo' });
  assert.deepEqual(eventSectionLines(ev, null), ['Trazer bolo']);
  assert.deepEqual(eventSectionLines(ev, { instances: [ev], next: ev }), ['Trazer bolo', '', '### Próximas datas', '- 2026-12-01 · 18:00–20:00']);
  assert.deepEqual(eventSectionLines({ ...ev, description: '' }, { instances: [], next: ev }), [
    '### Próximas datas',
    '- (nenhuma nas próximas semanas)',
  ]);
});
