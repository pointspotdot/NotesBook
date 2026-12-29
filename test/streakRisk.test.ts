// SPDX-License-Identifier: GPL-3.0-or-later
// A habit's streak at risk today: the window, the streak, the phone's habits, the attention item and the settings.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attentionItems } from '../src/attention.ts';
import { validateConfig } from '../src/config.ts';
import { DEFAULT_HABITS } from '../src/habits.ts';
import { streaksAtRisk, streakWindow } from '../src/streakRisk.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const at = (h: number, m = 0) => new Date(2026, 11, 19, h, m);
const read = DEFAULT_HABITS.find((h) => h.name === 'Read')!;
const steps = DEFAULT_HABITS.find((h) => h.name === 'Steps')!;

/** A vault of daily notes, by date: each note's properties. */
function vault(days: Record<string, Record<string, unknown>>) {
  const files = new Map(Object.entries(days).map(([d, p]) => [
    `V/Daily/${d}.md`,
    `---\n${Object.entries(p).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`,
  ]));
  return async (f: string) => files.get(f.replaceAll('\\', '/')) ?? null;
}
const config = (n: { streakFrom?: string; streakDays?: number } = {}) => ({ vaultPath: 'V', vault: DEFAULT_ROLES, habits: [read, steps], notifications: n });
const run = (days: string[], props: Record<string, unknown>, extra: Record<string, Record<string, unknown>> = {}) =>
  Object.fromEntries([...days.map((d) => [d, props] as const), ...Object.entries(extra)]);

test('the window: from the time set until midnight', () => {
  assert.equal(streakWindow(at(18, 59), '19:00'), false);
  assert.equal(streakWindow(at(19), '19:00'), true);
  assert.equal(streakWindow(at(23, 59), '19:00'), true);
  assert.equal(streakWindow(at(8), '07:30'), true);
  assert.equal(streakWindow(at(20), 'later'), false);
});

test("a streak of 3 days or more, not done today: at risk; done today, or a shorter streak, or before the time: not", async () => {
  const days = { ...run(['2026-12-16', '2026-12-17', '2026-12-18'], { read: true }), '2026-12-19': { read: false } };
  assert.deepEqual(await streaksAtRisk(config(), at(20), vault(days), false), [{ name: 'Read', days: 3, note: 'Daily/2026-12-19.md' }]);
  assert.deepEqual(await streaksAtRisk(config(), at(18), vault(days), false), [], 'before 19:00');
  assert.deepEqual(await streaksAtRisk(config({ streakDays: 4 }), at(20), vault(days), false), [], 'shorter than set');
  assert.deepEqual(await streaksAtRisk(config({ streakFrom: '17:30' }), at(18), vault(days), false), [{ name: 'Read', days: 3, note: 'Daily/2026-12-19.md' }]);
  assert.deepEqual(await streaksAtRisk(config(), at(20), vault({ ...days, '2026-12-19': { read: true } }), false), [], 'done today');
  // No note today yet counts as not done; a missing day breaks the streak.
  const gap = run(['2026-12-14', '2026-12-15', '2026-12-17', '2026-12-18'], { read: true });
  assert.deepEqual(await streaksAtRisk(config(), at(20), vault(gap), false), []);
});

test("a habit from the phone only waits for the phone's sync of today; then its own done rule counts", async () => {
  const days = { ...run(['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'], { steps: 9000, read: false }), '2026-12-19': { steps: 2100 } };
  assert.deepEqual(await streaksAtRisk(config(), at(21), vault(days), false), [], 'no phone sync today');
  assert.deepEqual(await streaksAtRisk(config(), at(21), vault(days), true), [{ name: 'Steps', days: 4, note: 'Daily/2026-12-19.md' }]);
  assert.deepEqual(await streaksAtRisk(config(), at(21), vault({ ...days, '2026-12-19': { steps: 7000 } }), true), [], 'over the goal (6100)');
});

test('sleep is never at risk: by the evening its night is over', async () => {
  const sleep = { ...steps, name: 'Sleep', property: 'sleep', sources: [{ kind: 'phone' as const, dataType: 'sleep' as const, summary: 'duration' as const }], done: { when: 'filled' as const } };
  const days = { ...run(['2026-12-16', '2026-12-17', '2026-12-18'], { sleep: 7.5 }), '2026-12-19': { sleep: '' } };
  assert.deepEqual(await streaksAtRisk({ ...config(), habits: [sleep] }, at(20), vault(days), true), []);
});

test('the attention item: amber, once a day per habit, opens today\'s note; off when the kind is off', () => {
  const streaks = [{ name: 'Read', days: 12, note: 'Daily/2026-12-19.md' }];
  const items = attentionItems({ lastError: null, warnings: [], accountStates: [], streaks, off: [] });
  assert.deepEqual(items, [{ id: 'streak:Daily/2026-12-19.md:Read', kind: 'streak', level: 'amber', text: 'Read: 12 days in a row, not done yet today', open: { note: 'Daily/2026-12-19.md' } }]);
  assert.deepEqual(attentionItems({ lastError: null, warnings: [], accountStates: [], streaks, off: ['streak'] }), []);
});

test('the settings: a time and a number of days, or left out (19:00, 3)', () => {
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  const n = validateConfig(base).config!.notifications;
  assert.equal(n.streakFrom, undefined);
  assert.equal(n.streakDays, undefined);
  assert.deepEqual(validateConfig({ ...base, notifications: { streakFrom: '20:30', streakDays: 7 } }).config!.notifications, { off: [], balloons: true, streakFrom: '20:30', streakDays: 7 });
  assert.deepEqual(validateConfig({ ...base, notifications: { streakFrom: '8pm', streakDays: 0 } }).errors.map((e) => e.field), ['notifications.streakFrom', 'notifications.streakDays']);
  assert.deepEqual(validateConfig({ ...base, notifications: { off: ['streak'] } }).config!.notifications.off, ['streak']);
});
