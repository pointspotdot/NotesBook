// SPDX-License-Identifier: GPL-3.0-or-later
// The training log's month: its sessions and time by type and week, and the entries made for the phone's workouts.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { validateConfig } from '../src/config.ts';
import { texts } from '../src/i18n.ts';
import { addStubs, duration, monthSessions, renderTraining, stubTitle, updateTrainingLogs } from '../src/trainingMonth.ts';
import { parsePhoneLog } from '../src/vault/phoneLog.ts';
import { VaultIO } from '../src/vault/io.ts';

const PHONE = '### 2026-12-09\n- Steps: 9000\n- 18:00–19:00 · Walking · Health · 60 min\n\n### 2026-12-02\n- Steps: 800\n- 10:00–10:20 · Walking · Health · 20 min\n- 19:00–19:45 · Strength · Hevy · 45 min\n\n### 2026-12-01\n- Steps: 300\n';

test('a duration: minutes, hours, both', () => {
  assert.deepEqual([duration(45), duration(60), duration(125)], ['45 min', '1 h', '2 h 5 min']);
});

test("the month's sessions: the phone's on the days it recorded, the log's on the others", () => {
  const log = [{ date: '2026-12-02', routine: 'Routine A' }, { date: '2026-12-05', routine: 'Routine B' }, { date: '2026-12-20', routine: 'Later' }];
  const s = monthSessions('2026-12', '2026-12-10', parsePhoneLog(PHONE), log);
  assert.deepEqual(s.map((x) => `${x.date} ${x.name} ${x.minutes ?? '-'}`), ['2026-12-02 Walking 20', '2026-12-02 Strength 45', '2026-12-05 Routine B -', '2026-12-09 Walking 60']);
  assert.equal(stubTitle(s.slice(0, 2)), 'Walking 20 min · Strength 45 min');
});

test('the section: the month by type (most first) and by week up to the last session, and last month', () => {
  const s = monthSessions('2026-12', '2026-12-10', parsePhoneLog(PHONE), [{ date: '2026-12-05', routine: 'Routine B' }]);
  assert.deepEqual(renderTraining('2026-12', s, [{ date: '2026-11-03', name: 'Walking', minutes: 30 }], 'en'), [
    '> [!example|training] 🏋️ December 2026 · 4 sessions · 2 h 5 min',
    '> - Walking · 2 sessions · 1 h 20 min',
    '> - Strength · 1 session · 45 min',
    '> - Routine B · 1 session',
    '> 📈 November: 1 session · 30 min',
    '>',
    '> | Week | Sessions | Time |',
    '> |:-|:-:|:-:|',
    '> | 1 Dec–6 Dec | 3 | 1 h 5 min |',
    '> | 7 Dec–13 Dec | 1 | 1 h |',
  ]);
  assert.deepEqual(renderTraining('2026-12', [], [], 'pt'), ['> [!example|training] 🏋️ Dezembro 2026 · 0 sessões', '> Ainda nenhuma sessão', '> 📈 Novembro: 0 sessões']);
});

test("entries go in the log's order, newest first; the template's example isn't an entry", () => {
  const log = '# 2026-12 Training\n\n%% One entry per workout:\n### 2026-01-01 · Example\n%%\n\n### 2026-12-05 · Routine B\nGood.\n';
  const out = addStubs(log, [{ date: '2026-12-02', title: 'Walking 20 min' }, { date: '2026-12-09', title: 'Walking 60 min' }], texts('en'));
  assert.equal(out, '# 2026-12 Training\n\n%% One entry per workout:\n### 2026-01-01 · Example\n%%\n\n### 2026-12-09 · Walking 60 min\nEnergy: /5 · Cycle: day \n\n### 2026-12-05 · Routine B\nGood.\n\n### 2026-12-02 · Walking 20 min\nEnergy: /5 · Cycle: day \n');
});

test('a refresh fills the section and adds each past day the phone recorded once; one deleted stays deleted', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-training-'));
  try {
    const write = async (rel: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
      await fs.writeFile(path.join(vault, rel), text);
    };
    const file = path.join(vault, 'Health/Training/2026-12 Training.md');
    await write('Health/Training/2026-12 Training.md', '# 2026-12 Training\n\n%% vault-sync:start training %%\n%% vault-sync:end training %%\n\n### 2026-12-05 · Routine B\n');
    await write('Health/Phone/2026-12 Phone log.md', PHONE.replace('### 2026-12-09', '### 2026-12-10\n- 08:00–08:30 · Walking · Health · 30 min\n\n### 2026-12-09'));
    const config = validateConfig({ vaultPath: vault, language: 'en', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] }).config!;
    const state: { trainingStubs?: string[] } = {};
    const logs: string[] = [];
    const ctx = { config, io: new VaultIO(false, () => {}), state, log: { info: (m: string) => logs.push(m), warn: (m: string) => logs.push(m), error: () => {} } };
    await updateTrainingLogs(ctx as any, '2026-12-10');
    let text = await fs.readFile(file, 'utf8');
    assert.ok(text.startsWith('# 2026-12 Training\n\n%% vault-sync:start training %%\n> [!example|training] 🏋️ December 2026 · 5 sessions · 2 h 35 min\n'), text);
    assert.ok(text.endsWith('%% vault-sync:end training %%\n\n### 2026-12-09 · Walking 60 min\nEnergy: /5 · Cycle: day \n\n### 2026-12-05 · Routine B\n\n### 2026-12-02 · Walking 20 min · Strength 45 min\nEnergy: /5 · Cycle: day \n'), text);
    assert.ok(!text.includes('2026-12-10 ·'), "today's isn't made until the day is over");
    assert.deepEqual(state.trainingStubs, ['2026-12-02', '2026-12-09']);

    // Deleted: not made again. Nothing else changed: nothing written.
    await fs.writeFile(file, text.replace('### 2026-12-09 · Walking 60 min\nEnergy: /5 · Cycle: day \n\n', ''));
    const before = logs.length;
    await updateTrainingLogs(ctx as any, '2026-12-10');
    text = await fs.readFile(file, 'utf8');
    assert.ok(!text.includes('2026-12-09 ·'), text);
    assert.equal(logs.length, before);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});
