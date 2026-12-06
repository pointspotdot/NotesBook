// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ServiceStatus } from '../src/control.ts';
import { type StartupFacts, describeStartup } from '../src/startupStatus.ts';

const now = new Date(2026, 11, 1, 10, 30);
const info = { node: 'C:\\fnm\\v24.22.3\\node.exe', nodeVersion: 'v24.22.3', installedAt: '2026-12-01T09:00:00Z' };
const live: ServiceStatus = {
  pid: 4242,
  startedAt: new Date(2026, 11, 1, 9, 0).toISOString(),
  lastRefresh: new Date(2026, 11, 1, 10, 25).toISOString(),
  lastError: null,
  warnings: [],
  needsSignIn: [],
  accounts: ['personal'],
  accountStates: [],
  todayNoteUri: '',
  homeNoteUri: '',
  logPath: 'L',
  tray: true,
  attention: [],
  attentionLevel: null,
  balloons: true,
};
const facts = (f: Partial<StartupFacts>): StartupFacts => ({
  shortcut: 'C:\\Startup\\NotesBook.lnk',
  info,
  nodeExists: true,
  running: live,
  silentLockPid: null,
  lastStatus: null,
  logPath: 'C:\\log',
  now,
  ...f,
});

test('installed and running', () => {
  const { lines, problems } = describeStartup(facts({}));
  assert.equal(problems, 0);
  assert.deepEqual(lines, [
    'Start at login: installed (C:\\Startup\\NotesBook.lnk)',
    'Node: v24.22.3 at C:\\fnm\\v24.22.3\\node.exe',
    'Service: running (pid 4242, since 2026-12-01 09:00 (90 min ago))',
    'Last refresh: 2026-12-01 10:25 (5 min ago)',
    'Tray icon: on',
    'Log: C:\\log',
  ]);
});

test('not installed, not running, never refreshed', () => {
  const { lines } = describeStartup(facts({ shortcut: null, info: null, running: null }));
  assert.equal(lines[0], 'Start at login: not installed (npm run startup:install)');
  assert.ok(lines.includes('Service: not running (npm run startup:start)'));
  assert.ok(lines.includes('Last refresh: none yet'));
});

test("warns when fnm's Node is gone", () => {
  const { lines, problems } = describeStartup(facts({ nodeExists: false }));
  assert.equal(problems, 1);
  assert.match(lines.join('\n'), /That Node no longer exists .*"npm run startup:install" again/);
});

test('stopped cleanly: when, and the last refresh from status.json', () => {
  const last = { ...live, stoppedAt: new Date(2026, 11, 1, 10, 0).toISOString() };
  const { lines } = describeStartup(facts({ running: null, lastStatus: last }));
  assert.ok(lines.includes('Service: stopped 2026-12-01 10:00 (30 min ago) (npm run startup:start)'));
  assert.ok(lines.includes('Last refresh: 2026-12-01 10:25 (5 min ago)'));
});

test('a lock held by a process that does not answer, and status-line warnings', () => {
  const { lines, problems } = describeStartup(
    facts({ running: null, silentLockPid: 999, lastStatus: { ...live, warnings: ['conta "work" precisa de iniciar sessão'] } }),
  );
  assert.equal(problems, 2);
  assert.match(lines.join('\n'), /process 999 holds the lock but doesn't answer.*taskkill \/PID 999/);
  assert.match(lines.join('\n'), /Status line: conta "work" precisa de iniciar sessão/);
});
