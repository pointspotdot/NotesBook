// SPDX-License-Identifier: GPL-3.0-or-later
// The tray icon's words with the notebook on, and without it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { attentionItems } from '../src/attention.ts';
import { morningText } from '../src/morning.ts';
import { forTray, trayWords } from '../src/trayWords.ts';

const tray = readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'tray.ps1'), 'utf8');
const attention = attentionItems({
  lastError: null, warnings: [], accountStates: [{ key: 'personal', state: 'signin' }], off: [],
  streaks: [{ name: 'Read', note: 'Daily/2026-12-23.md', days: 12 } as any], review: 'Reviews/W52.md',
});
const status = (notebook: boolean) => ({ attention, ...(notebook ? { notebook: true } : {}) }) as any;

test('without the notebook, the status goes to the tray as it is', () => {
  const s = status(false);
  assert.equal(forTray(s, 'pt'), s);
});

test('with it, the words and the notices are in the language of the notebook, and the status itself stays English', () => {
  const s = status(true);
  assert.equal(forTray(s, 'en').words!.open, 'Open NotesBook');
  const pt = forTray(s, 'pt');
  assert.equal(pt.words!.open, 'Abrir o NotesBook');
  assert.deepEqual(pt.attention.map((a) => a.text).sort(), ['A conta "personal" precisa de iniciar sessão', 'A revisão desta semana está pronta', 'Read: 12 dias seguidos, falta hoje']);
  assert.deepEqual(pt.attention.map((a) => a.id), attention.map((a) => a.id), 'so none is notified twice');
  assert.ok(s.attention.some((a: any) => a.text === "This week's review is ready"));
  assert.ok(forTray(s, 'en').attention.some((a) => a.text === "This week's review is ready"), 'and back');
});

test('the tray asks only for words there are, in both languages, with the same places for values', () => {
  const used = [...tray.matchAll(/(?:\$w|\$script:words)\.(\w+)/g)].map((m) => m[1]);
  const en = trayWords('en') as Record<string, string>;
  const pt = trayWords('pt') as Record<string, string>;
  assert.deepEqual([...new Set(used)].sort(), Object.keys(en).sort());
  for (const k of Object.keys(en)) assert.deepEqual(pt[k].match(/\{\d\}/g), en[k].match(/\{\d\}/g), k);
});

test('the script stays ASCII: Windows PowerShell reads it in the ANSI code page', () => {
  assert.doesNotMatch(tray, /[^\x00-\x7f]/);
});

test('the morning in Portuguese', () => {
  const d = { date: '2026-12-19', events: 3, first: { time: '09:30', title: 'Standup' }, due: 2, overdue: 1 };
  assert.equal(morningText(d, 1, 'pt'), '3 eventos hoje, o primeiro às 09:30: Standup. 2 tarefas para hoje, 1 atrasada. 1 coisa precisa de atenção.');
  assert.equal(morningText({ date: d.date, events: 0, due: 0, overdue: 0 }, 0, 'pt'), 'Nada no calendário hoje. Nenhuma tarefa por fazer.');
});
