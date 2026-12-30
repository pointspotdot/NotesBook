// SPDX-License-Identifier: GPL-3.0-or-later
// Each habit's streak now and its best, in the Home's habits section.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { addDays } from '../src/dates.ts';
import { habitRecords, readHabitRecords, recordLines } from '../src/habitRecords.ts';
import { type HabitDef, mayBeUnknown } from '../src/habits.ts';
import { habitDays } from '../src/habitStats.ts';
import { homeNoteText, updateHome } from '../src/home.ts';
import { TEXTS } from '../src/i18n.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';
import { VaultIO } from '../src/vault/io.ts';

const habit = (name: string, extra: Partial<HabitDef> = {}): HabitDef => ({ name, property: name.toLowerCase(), type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' }, ...extra });
const read = habit('Read');
const craft = habit('Craft', { perWeek: 2 });
/** From Monday 30 Nov, a day a character for each habit's property: 1 ticked, 0 not. */
const days = (patterns: Record<string, string>) => {
  const n = Math.max(...Object.values(patterns).map((p) => p.length));
  const dates = Array.from({ length: n }, (_, i) => addDays('2026-11-30', i));
  const notes = dates.map((_, i) => `---\n${Object.entries(patterns).map(([k, p]) => `${k}: ${p[i] === '1'}`).join('\n')}\n---\n`);
  return { dates, notes };
};

test('the streak now and the best: days, or weeks for a weekly goal', () => {
  // 22 days to Monday 21 Dec. Read: 4 in a row, a gap, then 3 up to yesterday, today not yet. Craft: 2 a week, met in
  // the 3 whole weeks, this one under way.
  const { dates, notes } = days({ read: '1111' + '0'.repeat(14) + '111' + '0', craft: '1100000' + '0011000' + '1000010' + '0' });
  const r = habitRecords([read, craft], dates, notes, new Map());
  assert.deepEqual(r, [
    { name: 'Read', current: 3, best: 4, weeks: false },
    { name: 'Craft', current: 3, best: 3, weeks: true },
  ]);
});

test('the lines: a callout, 🔥 when there is a streak, 🏆 when it is the best', () => {
  const lines = recordLines([
    { name: 'Read', current: 12, best: 30, weeks: false },
    { name: 'Craft', current: 4, best: 4, weeks: true },
    { name: 'Water', current: 0, best: 0, weeks: false },
    { name: 'Run', current: 1, best: 1, weeks: false },
  ], TEXTS.en);
  assert.deepEqual(lines, [
    '> [!success] 🔥 Streaks',
    '> - **Read** · 🔥 12 days · best 30 days',
    '> - **Craft** · 🔥 4 weeks · best 4 weeks 🏆',
    '> - **Water** · —',
    '> - **Run** · 🔥 1 day · best 1 day',
  ]);
  assert.deepEqual(recordLines([], TEXTS.en), []);
  assert.equal(recordLines([{ name: 'Ler', current: 2, best: 5, weeks: false }], TEXTS.pt)[1], '> - **Ler** · 🔥 2 dias · recorde 5 dias');
});

test("the Home's habits section is filled from the daily notes; a new Home has it", async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-records-'));
  const config = { vaultPath: vault, vault: DEFAULT_ROLES, habits: [read], language: 'en' as const };
  const today = '2026-12-21';
  for (const d of [addDays(today, -2), addDays(today, -1), today]) {
    const file = path.join(vault, 'Daily', `${d}.md`);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '---\nread: true\n---\n');
  }
  const home = path.join(vault, DEFAULT_ROLES.homeNote);
  await fs.mkdir(path.dirname(home), { recursive: true });
  await fs.writeFile(home, '# Home\n\n%% vault-sync:start habits %%\n%% vault-sync:end habits %%\n');
  const io = new VaultIO(false, () => {});
  await updateHome({ config: config as any, io, log: { info() {}, warn() {} } as any }, today, undefined, undefined, () => readHabitRecords(config, io, today));
  assert.equal(await fs.readFile(home, 'utf8'), '# Home\n\n%% vault-sync:start habits %%\n> [!success] 🔥 Streaks\n> - **Read** · 🔥 3 days · best 3 days 🏆\n%% vault-sync:end habits %%\n');
  assert.match(homeNoteText(config), /%% vault-sync:start habits %%\n%% vault-sync:end habits %%/);
  assert.doesNotMatch(homeNoteText({ ...config, habits: [] }), /habits %%/);
});

test("the phone app's Home counts the same", async () => {
  const kinds: HabitDef[] = [
    read, craft, habit('Run', { restDays: [0, 6] }), habit('Swim', { restDays: [0], perWeek: 1 }),
    habit('Steps', { type: 'number', done: { when: 'atLeast', target: { property: 'steps_goal', default: 5000 } } }), habit('Sweets', { done: { when: 'unticked' } }),
    habit('Sleep', { type: 'number', sources: [{ kind: 'phone', dataType: 'sleep', summary: 'duration' }, { kind: 'manual' }], done: { when: 'filled' } }),
  ];
  // Always the same days: no note on some, a day of rest on others, and nights nothing is known of.
  let seed = 7;
  const next = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % 1000 < n;
  const dates = Array.from({ length: 70 }, (_, i) => addDays('2026-10-16', i));
  const notes = dates.map((_, i) => (i % 23 === 11 ? null
    : `---\nread: ${next(850)}\ncraft: ${next(400)}\nrun: ${next(800)}\nswim: ${next(250)}\nsteps: ${next(700) ? 6200 : 900}\nsweets: ${next(200)}\nsleep: ${i % 9 === 4 ? '' : 7.5}\n${i % 17 === 5 ? 'rest: true\n' : ''}---\n`));
  const goals = new Map([['steps_goal', 6000]]);
  const marks = kinds.map((h) => habitDays(h, notes, goals, dates));
  const said = {
    habits: kinds.map((h) => ({ name: h.name, property: h.property, type: h.type, when: h.done.when, target: h.done.target ?? null, restDays: h.restDays ?? [], perWeek: h.perWeek ?? null, gaps: mayBeUnknown(h) })),
    goals: Object.fromEntries(goals), first: dates[0], notes,
    records: habitRecords(kinds, dates, notes, goals),
    days: dates.map((_, i) => (notes[i] === null ? null : { done: marks.filter((m) => m[i].done).length, of: marks.filter((m) => m[i].done || !m[i].rest).length })),
  };
  const file = new URL('./fixtures/home-page.json', import.meta.url);
  const json = `${JSON.stringify(said, null, 1)}\n`;
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, json);
  assert.deepEqual(JSON.parse(json), JSON.parse(await fs.readFile(file, 'utf8')), 'run it with UPDATE_FIXTURES=1, then the tests of the app');
});
