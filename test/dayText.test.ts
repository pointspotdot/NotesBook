// SPDX-License-Identifier: GPL-3.0-or-later
// Which part of a daily note the Today page writes in: what's below the agenda, or the Notes above it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error: a page's module, plain JavaScript.
import { agendaIn, besides, dayParts } from '../src/settings/static/page/dayparts.js';

const TOP = '---\nread: true\n---\n%% vault-sync:start day %%\n# Notes\n%% vault-sync:end day %%\n';
const AGENDA = '%% vault-sync:start agenda %%\n> x\n%% vault-sync:end agenda %%\n';
const whole = (p: any) => p.before + p.between + p.body + (p.after ?? '');

test("the day's text is below the agenda, or in the Notes above it", () => {
  for (const [text, body] of [
    [`${TOP}\n${AGENDA}\n## Notes\nFine.\n`, '## Notes\nFine.\n'],
    [`${TOP}\n## Notes\n\n${AGENDA}`, '## Notes'],
    [`${TOP}\n## 📝 Notas\nBom dia.\n\n## Mais\nx\n\n${AGENDA}\n## Vazio\n`, '## 📝 Notas\nBom dia.\n\n## Mais\nx'],
    // Something written below, and nothing in the Notes: that is what there is to go on with.
    [`${TOP}\n## Notes\n\n${AGENDA}\nBelow.\n`, 'Below.\n'],
    // Another heading above the agenda isn't the day's text.
    [`${TOP}\n## Agenda\n${AGENDA}\n## What I did\n`, '## What I did\n'],
    ['---\na: 1\n---\nNo agenda.\n', 'No agenda.\n'],
  ]) {
    const p = dayParts(text);
    assert.equal(p.body, body);
    assert.equal(whole(p), text, 'nothing is lost');
  }
  const p = dayParts(`${TOP}\n## Notes\n\n${AGENDA}`);
  assert.equal(whole({ ...p, body: `${p.body}\nHi` }), `${TOP}\n## Notes\nHi\n\n${AGENDA}`, 'the agenda keeps a line of its own');
});

test('an agenda is seen in its first form too', () => {
  const agenda = (lines: string) => `${TOP}%% vault-sync:start agenda %%\n${lines}\n%% vault-sync:end agenda %%\n- mine\n`;
  assert.equal(agendaIn(agenda('## Events\n- 09:00 · Dentist · Home')), true);
  assert.equal(agendaIn(agenda('> [!calendar|day] Agenda\n> - **09:00** · Dentist · *Home*')), true);
  assert.equal(agendaIn(agenda('')), false);
  assert.equal(agendaIn('- mine\n'), false);
});

test('words the page leaves out are told of', () => {
  for (const text of [`${TOP}\n## Notes\nFine.\n\n${AGENDA}`, `${TOP}\n${AGENDA}\nBelow.\n`, 'Only words.\n', `${TOP}\n## Notes\nFine.\n\n${AGENDA}\n## With\n- \n`]) assert.equal(besides(text), false, text);
  assert.equal(besides(`${TOP}\n## Notes\nFine.\n\n${AGENDA}\nBelow.\n`), true);
  assert.equal(besides(`${TOP}\nAbove.\n${AGENDA}\nBelow.\n`), true);
});
