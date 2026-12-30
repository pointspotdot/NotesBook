// SPDX-License-Identifier: GPL-3.0-or-later
// The menstrual cycle: the periods from the daily notes and the phone, the cycle's day, and where they show.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cycleDay, cycleLine, cycleOf, cycleOn, isPeriodValue, parsePeriodFile, periodRanges, readCycle, usualLength } from '../src/cycle.ts';
import { validateConfig } from '../src/config.ts';
import { updateDayNotes } from '../src/dayNote.ts';
import { updateHealthNotes } from '../src/healthMonth.ts';
import { texts } from '../src/i18n.ts';
import { monthCycle, monthPeriod, renderPeriodReview } from '../src/periodReview.ts';
import { addStubs } from '../src/trainingMonth.ts';
import { notesbookFileContent } from '../src/vault/notesbookFile.ts';
import { VaultIO } from '../src/vault/io.ts';
import { HABIT_CATALOG } from '../src/settings/save.ts';

const t = texts('en');
const run = (start: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${start}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));

test('the periods are runs of days, a short gap the same period; the cycle is the average between starts', () => {
  // 5 Oct–9 Oct (8 Oct missing, still one period), 2 Nov–6 Nov, 1 Dec–4 Dec; and a lone day long before (no cycle: too far).
  const c = cycleOf(['2026-06-01', ...run('2026-10-05', 3), '2026-10-09', ...run('2026-11-02', 5), ...run('2026-12-01', 4)]);
  assert.deepEqual(c.periods, [
    { start: '2026-06-01', end: '2026-06-01' },
    { start: '2026-10-05', end: '2026-10-09' },
    { start: '2026-11-02', end: '2026-11-06' },
    { start: '2026-12-01', end: '2026-12-04' },
  ]);
  assert.equal(c.length, (28 + 29) / 2);
  assert.deepEqual(cycleDay(c, '2026-12-03'), { day: 3, periodDay: 3, next: '2026-12-30', lasts: 4 });
  assert.equal(cycleLine(cycleDay(c, '2026-12-03'), '2026-12-03', t), '🩸 Period · day 3 of ~4');
  assert.equal(cycleLine(cycleDay(c, '2026-12-21'), '2026-12-21', t), '🌙 Cycle day 21 · next period ~30 Dec, for ~4 days');
  assert.equal(cycleLine(cycleDay(c, '2027-01-02'), '2027-01-02', t), '🌙 Cycle day 33 · next period ~30 Dec (3 days late)');
  // Before any period, or too long after the last: nothing.
  assert.equal(cycleLine(cycleDay(c, '2026-05-01'), '2026-05-01', t), undefined);
  assert.equal(cycleLine(cycleDay(c, '2027-03-01'), '2027-03-01', t), undefined);
  assert.equal(periodRanges([...c.periods.slice(2), { start: '2026-12-30', end: '2027-01-02' }, { start: '2027-01-29', end: '2027-01-29' }], t), '2–6 Nov, 1–4 Dec, 30 Dec–2 Jan, 29 Jan');
});

test('how long a period usually lasts: the average of those that are over, never of one still going on', () => {
  const c = cycleOf([...run('2026-11-02', 5), ...run('2026-12-01', 4), ...run('2026-12-28', 1)]);
  assert.equal(usualLength(c, '2026-11-04'), undefined, 'the first one, on its days');
  assert.equal(usualLength(c, '2026-11-09'), undefined, 'a day without it may be a gap');
  assert.equal(usualLength(c, '2026-11-10'), 5);
  assert.equal(usualLength(c, '2026-12-29'), 5, '4.5, and not the one that has just started');
  // Longer than usual, it no longer says of how many.
  const long = cycleOf([...run('2026-11-02', 2), ...run('2026-12-01', 4)]);
  assert.equal(cycleLine(cycleDay(long, '2026-12-02'), '2026-12-02', t), '🩸 Period · day 2 of ~2');
  assert.equal(cycleLine(cycleDay(long, '2026-12-03'), '2026-12-03', t), '🩸 Period · day 3');
  assert.equal(cycleLine({ day: 20, next: '2026-12-30', lasts: 1 }, '2026-12-21', texts('pt')), `🌙 Dia 20 do ciclo · próximo período ~${texts('pt').dayMonth('2026-12-30')}, durante ~1 dia`);
});

test("a period day's value, and the phone's Period file", () => {
  for (const v of ['true', 'light', '2', '"heavy"', '🩸']) assert.ok(isPeriodValue(v), v);
  for (const v of [undefined, '', 'false', 'no', 'não', '0', 'null']) assert.ok(!isPeriodValue(v), String(v));
  assert.deepEqual(parsePeriodFile('# Period 2026-12 (phone)\n\n- 2026-12-03 · period 1 · flow 2\n- 2026-12-02 · period 1\n- 2026-12-01 · no data\n'), ['2026-12-03', '2026-12-02']);
});

test('the cycle settings: off by default, a property and the phone; the phone app is asked for the periods', async () => {
  const base = { vaultPath: 'C:\\v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  assert.deepEqual(validateConfig(base).config!.vault.cycle, { property: '', phone: false });
  const on = validateConfig({ ...base, vault: { cycle: { property: 'period', phone: true } } }).config!;
  assert.deepEqual(on.vault.cycle, { property: 'period', phone: true });
  // Hidden: nothing reads it, and the settings keep the choices for when it is shown again.
  assert.deepEqual(validateConfig({ ...base, vault: { cycle: { property: 'period', phone: true, hidden: true } } }).config!.vault.cycle, { property: 'period', phone: true, hidden: true });
  const hidden = validateConfig({ ...base, vault: { cycle: { property: 'period', phone: true, hidden: true } } }).config!;
  assert.deepEqual([cycleOn(on), cycleOn(hidden)], [true, false]);
  assert.equal(await readCycle(hidden, { read: async () => '---\nperiod: true\n---\n' }, '2026-12-28'), undefined);
  const told = JSON.parse(notesbookFileContent(hidden, undefined, undefined, {}, undefined, [{ folder: 'Health', name: 'Health', icon: '', kind: 'health' }]));
  assert.equal(told.health.cycle, undefined);
  assert.ok(!JSON.stringify(told).includes('"period"'), 'nor is the phone asked to read it');
  assert.ok(validateConfig({ ...base, vault: { cycle: { hidden: 'yes' } } }).errors.length === 1);
  assert.ok(validateConfig({ ...base, vault: { cycle: { property: 'a: b', phone: 'yes' } } }).errors.length >= 2);
  const json = JSON.parse(notesbookFileContent(on));
  assert.ok(json.phone.dataTypes.includes('period'));
  assert.equal(json.phone.dataFiles.period, 'YYYY-MM Period (phone).md');
  assert.ok(!JSON.parse(notesbookFileContent(validateConfig(base).config!)).phone.dataTypes.includes('period'));
  // Not a habit's type.
  assert.ok(!('period' in HABIT_CATALOG.phoneTypes));
});

test('a training entry gets the cycle day; the monthly review the periods and the cycle they closed', () => {
  const text = addStubs('# Training\n', [{ date: '2026-12-20', title: 'Walking 30 min', cycleDay: 20 }, { date: '2026-12-19', title: 'Yoga 20 min', cycleDay: '' }, { date: '2026-12-18', title: 'Swim' }], t);
  assert.equal(text, '# Training\n\n### 2026-12-20 · Walking 30 min\nEnergy: /5 · Cycle: day 20\n\n### 2026-12-19 · Yoga 20 min\nEnergy: /5 · Cycle: day \n\n### 2026-12-18 · Swim\nEnergy: /5\n', 'nothing of it when the cycle is not read');
  const c = cycleOf([...run('2026-11-02', 5), ...run('2026-11-30', 4)]);
  const dec = monthPeriod('2026-12');
  const cycle = monthCycle(c, dec.dates[0], dec.dates.at(-1)!);
  assert.deepEqual(cycle, { periods: [{ start: '2026-11-30', end: '2026-12-03' }], cycles: [] });
  const nov = monthPeriod('2026-11');
  assert.deepEqual(monthCycle(c, nov.dates[0], nov.dates.at(-1)!).cycles, [28]);
  const lines = renderPeriodReview(nov, { habits: [], tasks: null, events: null, projects: { started: [], finished: [], inProgress: 0, moved: [] }, making: [], media: [], sessions: [], cycle: monthCycle(c, nov.dates[0], nov.dates.at(-1)!) } as any, 'en');
  assert.ok(lines.includes('> 🩸 Period 2–6 Nov, 30 Nov–3 Dec · cycle of 28 days'), lines.join('\n'));
});

test('a refresh shows the cycle in the daily note and the health cards, from the notes and the phone', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-cycle-'));
  try {
    const write = async (rel: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
      await fs.writeFile(path.join(vault, rel), text);
    };
    const markers = (s: string) => `%% vault-sync:start ${s} %%\n%% vault-sync:end ${s} %%\n`;
    // November's period from the notes; December's from the phone, its first day in a note too.
    for (const d of run('2026-11-04', 4)) await write(`Daily/${d}.md`, '---\nperiod: medium\n---\n');
    await write('Daily/2026-12-02.md', '---\nperiod: true\n---\n');
    await write('Health/Phone/2026-12 Period (phone).md', '- 2026-12-04 · period 1\n- 2026-12-03 · period 1 · flow 3\n- 2026-12-02 · period 1\n- 2026-12-01 · no data\n');
    await write('Daily/2026-12-21.md', `---\nperiod: false\n---\n${markers('day')}`);
    await write('Health/2026-12 Health.md', `# Health\n${markers('health')}`);
    await write('Health/Health.md', `# Health\n${markers('health-now')}`);
    const config = validateConfig({
      vaultPath: vault, language: 'en', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }],
      vault: { cycle: { property: 'period', phone: true } },
    }).config!;
    const io = new VaultIO(false, () => {});
    const c = (await readCycle(config, io, '2026-12-21'))!;
    assert.deepEqual(c.periods, [{ start: '2026-11-04', end: '2026-11-07' }, { start: '2026-12-02', end: '2026-12-04' }]);

    const log = { info: () => {}, warn: () => {}, error: () => {} };
    await updateDayNotes({ config, io, log } as any, '2026-12-21', async () => []);
    assert.match(await fs.readFile(path.join(vault, 'Daily/2026-12-21.md'), 'utf8'), /\n> - 🌙 Cycle day 20 · next period ~30 Dec, for ~4 days\n/);

    await updateHealthNotes({ config, io, log } as any, '2026-12-21');
    const month = await fs.readFile(path.join(vault, 'Health/2026-12 Health.md'), 'utf8');
    assert.ok(month.includes('> 🩸 Period 2–4 Dec · cycles ~28 days\n'), month);
    assert.ok(month.includes('| 3 Dec<br>🩸 |'), month);
    assert.ok(month.includes('*🏃 workout · 👣 thousands of steps · 😴 hours of sleep · 🩸 period*'), month);
    const hub = await fs.readFile(path.join(vault, 'Health/Health.md'), 'utf8');
    assert.ok(hub.includes('> 🌙 Cycle day 20 · next period ~30 Dec, for ~4 days\n>\n'), hub);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});
