// SPDX-License-Identifier: GPL-3.0-or-later
// The monthly health note: the month as cards, the workouts, the health habits, the medication changes; and the
// month's links in the note next to the monthly notes.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { validateConfig } from '../src/config.ts';
import { healthHabits, medicationChanges, renderHealth, trainingEntries, updateHealthNotes } from '../src/healthMonth.ts';
import { VaultIO } from '../src/vault/io.ts';

test("the training log's entries and the medication note's changes; comments left out", () => {
  assert.deepEqual(trainingEntries('%% example:\n### YYYY-MM-DD · Routine\n%%\n### 2026-12-02 · Routine A\nGood.\n### 2026-12-01\n'), [
    { date: '2026-12-02', routine: 'Routine A' },
    { date: '2026-12-01', routine: '' },
  ]);
  const meds = '## Changes\n%% ### 2026-12-09 · example %%\n### 2026-12-03 · Started vitamin D\n### 2026-11-20 · Stopped X\n';
  assert.deepEqual(medicationChanges(meds, '2026-12'), [{ date: '2026-12-03', text: 'Started vitamin D' }]);
});

test("the section: the month's cards up to today, its numbers, the workouts newest first, the habits, the medication", () => {
  const lines = renderHealth('2026-12', {
    days: [
      { date: '2026-12-01', note: 'Daily/2026-12-01', workouts: ['Routine A', 'Walking 17 min'], steps: 6348, sleep: 7.42 },
      { date: '2026-12-02', workouts: [], steps: 832 },
      { date: '2026-12-03', workouts: ['Walking 31 min'], sleep: 5.4 },
    ],
    habits: [{ name: 'Steps', done: 1, days: 3, strip: '▅▁▃', average: 3590, best: 1 }],
    medication: [{ date: '2026-12-03', text: 'Started vitamin D' }],
  }, 'en');
  assert.deepEqual(lines.slice(0, 6), [
    '> [!calendar] 💪 December 2026',
    '> 🏃 2 days with a workout · 👣 3590 steps a day · 😴 6.4 h a night',
    '>',
    '> | Mon | Tue | Wed | Thu | Fri | Sat | Sun |',
    '> |:-:|:-:|:-:|:-:|:-:|:-:|:-:|',
    '> |  | [[Daily/2026-12-01\\|1 Dec]]<br>🏃2<br>👣6.3k<br>😴7.4 | 2 Dec<br>👣0.8k | 3 Dec<br>🏃<br>😴5.4 | 4 Dec | 5 Dec | 6 Dec |',
  ]);
  assert.equal(lines.filter((l) => /^> \| /.test(l)).length, 6, 'a header and 5 weeks');
  const w = lines.indexOf('> [!example|workouts] 🏋️ Workouts · 2');
  assert.deepEqual(lines.slice(w + 1, w + 3), ['> - **Thu 3 Dec** · Walking 31 min', '> - **Tue 1 Dec** · Routine A · Walking 17 min']);
  assert.ok(lines.includes('> - Steps `▅▁▃` 1/3 · avg 3590'), lines.join('\n'));
  assert.deepEqual(lines.slice(-2), ['> [!note|medication] 💊 Medication · 1', '> - 3 Dec · Started vitamin D']);
  const none = renderHealth('2026-12', { days: [], habits: [], medication: [] }, 'pt');
  assert.deepEqual(none, ['> [!calendar] 💪 Dezembro 2026', '> 🏃 0 dias com treino', '', '> [!example|workouts] 🏋️ Treinos · 0', '> Nenhum treino', '', '> [!note|medication] 💊 Medicação', '> Sem mudanças']);
  assert.ok(!renderHealth('2026-12', { days: [], habits: [] }).some((l) => l.includes('Medica')), 'no medication note: no part');
});

test('the health habits: those the phone or the training log fill in, and the number habits', () => {
  const config = validateConfig({ vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] }).config!;
  const kinds = config.habits.map((h) => `${h.name}:${healthHabits([h]).length}`);
  assert.ok(kinds.length > 0);
  for (const h of config.habits) {
    const health = h.type === 'number' || h.sources.some((s) => s.kind === 'phone' || s.kind === 'vault');
    assert.equal(healthHabits([h]).length, health ? 1 : 0, h.name);
  }
});

test("a refresh fills the monthly note's health part and the hub's links, from the vault", async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-health-'));
  try {
    const write = async (rel: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
      await fs.writeFile(path.join(vault, rel), text);
    };
    const markers = (s: string) => `%% vault-sync:start ${s} %%\n%% vault-sync:end ${s} %%\n`;
    await write('Health/2026-12 Health.md', `# 2026-12 Health\n\n${markers('health')}\n## How I felt\nFine.\n`);
    await write('Health/Health.md', `# Health\n\n${markers('health-now')}\n## This month\n${markers('month-links')}`);
    await write('Health/Training/2026-12 Training.md', '# Training\n### 2026-12-02 · Routine A\n');
    await write('Health/Phone/2026-12 Phone log.md', '### 2026-12-02\n- Steps: 9000\n- 18:00–19:00 · Walking · Health · 60 min\n');
    await write('Health/Phone/2026-12 Sleep (phone).md', '- 2026-12-02 · duration 7.5 h\n- 2026-12-01 · no data\n');
    await write('Health/Medication.md', '## Changes\n### 2026-12-01 · Started vitamin D\n');
    const config = validateConfig({
      vaultPath: vault, language: 'en', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }],
      vault: { medicationNote: 'Health/Medication.md' },
    }).config!;
    const logs: string[] = [];
    const ctx = { config, io: new VaultIO(false, () => {}), log: { info: (m: string) => logs.push(m), warn: (m: string) => logs.push(m), error: () => {} } };
    await updateHealthNotes(ctx as any, '2026-12-03');
    const note = await fs.readFile(path.join(vault, 'Health/2026-12 Health.md'), 'utf8');
    assert.ok(note.includes('> 🏃 1 day with a workout · 👣 9000 steps a day · 😴 7.5 h a night\n'), note);
    assert.ok(note.includes('> - **Wed 2 Dec** · Routine A · Walking 60 min\n'), note);
    assert.ok(note.includes('> - 1 Dec · Started vitamin D\n%% vault-sync:end health %%\n\n## How I felt\nFine.\n'), note);
    const hub = await fs.readFile(path.join(vault, 'Health/Health.md'), 'utf8');
    assert.ok(hub.includes([
      '%% vault-sync:start month-links %%',
      '> [!abstract|areas] 📅 December 2026',
      '> |  |  |  |  |',
      '> |:-:|:-:|:-:|:-:|',
      '> | 📓<br>**[[Health/2026-12 Health\\|Health]]**<br>🏃 1 day with a workout | 🏋️<br>**[[Health/Training/2026-12 Training\\|Training]]**<br>1 session · 1 h | 👣<br>**[[Health/Phone/2026-12 Phone log\\|Phone log]]**<br>9000 steps a day | 😴<br>**[[Health/Phone/2026-12 Sleep (phone)\\|Sleep (phone)]]**<br>7.5 h a night |',
      '%% vault-sync:end month-links %%',
    ].join('\n')), hub);
    assert.ok(hub.includes([
      '%% vault-sync:start health-now %%',
      '> [!calendar] 💪 Last 7 days (27 Nov–3 Dec)',
      '> 🏃 1 day with a workout · 👣 9000 steps a day · 😴 7.5 h a night',
      '>',
      '> | Fri | Sat | Sun | Mon | Tue | Wed | Thu |',
      '> |:-:|:-:|:-:|:-:|:-:|:-:|:-:|',
      '> | 27 Nov | 28 Nov | 29 Nov | 30 Nov | 1 Dec | 2 Dec<br>🏃2<br>👣9k<br>😴7.5 | **3 Dec** |',
    ].join('\n')), hub);
    assert.match(hub, /> \[!tip\|today\] 🎯 Habits\n> - <span class="nb-habit">○ /);
    // Nothing changed: nothing written again.
    const before = logs.length;
    await updateHealthNotes(ctx as any, '2026-12-03');
    assert.equal(logs.length, before);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});
