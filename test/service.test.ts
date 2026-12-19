// SPDX-License-Identifier: GPL-3.0-or-later
// The running service: one instance at a time, refresh, Quit, and the tray icon. With a fake refresh.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, loadConfig } from '../src/config.ts';
import { type ServiceStatus, callService } from '../src/control.ts';
import { lockPath } from '../src/lock.ts';
import { SCOPES } from '../src/google/oauth.ts';
import { type RunningService, type ServiceOptions, nextRefreshMinutes, obsidianUri, previousRunNote, startService, statusPath } from '../src/service.ts';

let dir: string;
let configPath: string;
let logs: string[];
let refreshes: number;
let trays: number;
let exits: number;
let running: RunningService[];

function settings(extra: object = {}) {
  return JSON.stringify({
    vaultPath: path.join(dir, 'NotesBook'),
    stateDir: path.join(dir, 'state'),
    oauth: { clientId: 'x', clientSecret: 'y' },
    accounts: [{ key: 'personal', calendars: [] }],
    refreshMinutes: 60,
    ...extra,
  });
}

function options(config: Config, extra: Partial<ServiceOptions> = {}): ServiceOptions {
  return {
    configPath,
    config,
    background: true,
    log: { info: (m) => logs.push(m), warn: (m) => logs.push(`WARN ${m}`) },
    refresh: async () => {
      refreshes++;
      return { warnings: ['conta "personal" precisa de iniciar sessão'], needsSignIn: ['personal'] };
    },
    signIn: async () => {},
    tokenInfo: async () => ({ signedIn: true, scopes: SCOPES }),
    startTray: () => trays++,
    exit: () => exits++,
    // Never GitHub from a test: as if the repository were private.
    fetch: (async () => new Response('', { status: 404 })) as typeof fetch,
    ...extra,
  };
}

async function start(extra: Partial<ServiceOptions> = {}): Promise<RunningService | null> {
  const s = await startService(options(loadConfig(configPath), extra));
  if (s) {
    running.push(s);
    await s.refreshed();
  }
  return s;
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
  configPath = path.join(dir, 'config.json');
  await fs.writeFile(configPath, settings());
  logs = [];
  refreshes = trays = exits = 0;
  running = [];
});
afterEach(async () => {
  for (const s of running) await s.stop();
  await fs.rm(dir, { recursive: true, force: true });
});

const stateDir = () => path.join(dir, 'state');

test('starts, refreshes, and answers on the control connection with its status', async () => {
  const s = (await start())!;
  assert.equal(refreshes, 1);
  const status = await callService<any>(stateDir(), 'GET', '/status');
  assert.equal(status.pid, process.pid);
  assert.deepEqual(status.needsSignIn, ['personal']);
  assert.ok(status.lastRefresh);
  assert.equal(status.tray, true);
  assert.equal(trays, 1, 'the tray icon is started');
  assert.equal(JSON.parse(await fs.readFile(statusPath(stateDir()), 'utf8')).lastRefresh, status.lastRefresh);
  assert.equal(s.status.pid, process.pid);
});

test('a second start at login logs that it is already running, and exits', async () => {
  await start();
  const second = await start();
  assert.equal(second, null);
  assert.ok(logs.includes(`Not started: NotesBook is already running (pid ${process.pid}).`), logs.join('\n'));
  assert.equal(refreshes, 1);
});

test('a second start by hand (npm start) says so as an error', async () => {
  await start();
  await assert.rejects(start({ background: false }), /already running .* npm run startup:stop/);
});

test('a lock left by a crash, or held by an unrelated program, does not block it', async () => {
  await fs.mkdir(stateDir(), { recursive: true });
  // The parent process is alive but is not notesbook-os (it doesn't answer), and the lock is old.
  await fs.writeFile(lockPath(stateDir()), String(process.ppid));
  const old = new Date(Date.now() - 5 * 60_000);
  await fs.utimes(lockPath(stateDir()), old, old);
  assert.ok(await start());
  assert.equal(await fs.readFile(lockPath(stateDir()), 'utf8'), String(process.pid));
});

test('a previous run ended from outside while Windows ran is logged as a warning at the next start', async () => {
  await fs.mkdir(stateDir(), { recursive: true });
  // As left by a process that was ended: no stoppedAt, written just now (after Windows started).
  await fs.writeFile(statusPath(stateDir()), JSON.stringify({ pid: 999_999, startedAt: '2026-12-18T19:06:21.000Z', lastRefresh: '2026-12-18T19:40:00.000Z' }));
  await start();
  const warn = logs.find((l) => l.startsWith('WARN The previous run (pid 999999) ended without stopping'));
  assert.ok(warn, logs.join('\n'));
  assert.match(warn, /after a refresh\.$/);
});

test('how the previous run ended: a clean stop says nothing, Windows shutting down is information only', () => {
  const boot = new Date('2026-12-18T18:41:38Z');
  const after = new Date('2026-12-18T19:42:00Z');
  const before = new Date('2026-12-17T22:40:00Z');
  assert.equal(previousRunNote({ pid: 5, stoppedAt: '2026-12-18T19:06:19Z' }, after, boot, 9), null);
  assert.equal(previousRunNote({ pid: 9 }, after, boot, 9), null); // its own status: nothing about a previous run
  assert.equal(previousRunNote({}, after, boot, 9), null);
  assert.deepEqual(previousRunNote({ pid: 5, lastRefresh: '2026-12-17T22:36:00Z' }, before, boot, 9),
    { level: 'info', text: 'The previous run (pid 5) ended with Windows (a shutdown or restart).' });
  const w = previousRunNote({ pid: 5, lastRefresh: null }, after, boot, 9)!;
  assert.equal(w.level, 'warn');
  assert.match(w.text, /last seen at 2026-12-18T19:42:00\.000Z, before its first refresh\.$/);
});

test('a clean stop leaves nothing to say at the next start', async () => {
  const s = (await start())!;
  await s.stop();
  running.length = 0;
  logs = [];
  await start();
  assert.equal(logs.filter((l) => l.includes('previous run')).length, 0, logs.join('\n'));
});

test('Refresh now wakes it up', async () => {
  const s = (await start())!;
  const next = s.refreshed();
  await callService(stateDir(), 'POST', '/refresh');
  await next;
  assert.equal(refreshes, 2);
});

test('Quit stops it cleanly: lock released, control closed, stoppedAt recorded', async () => {
  await start();
  await callService(stateDir(), 'POST', '/quit');
  for (let i = 0; i < 50 && exits === 0; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(exits, 1);
  await assert.rejects(fs.stat(lockPath(stateDir())));
  assert.equal(await callService(stateDir(), 'GET', '/status'), null);
  assert.ok(JSON.parse(await fs.readFile(statusPath(stateDir()), 'utf8')).stoppedAt);
});

test('the tray icon can be turned off and on in the settings, without affecting the service', async () => {
  await fs.writeFile(configPath, settings({ tray: false }));
  const s = (await start())!;
  assert.equal(trays, 0);
  assert.equal((await callService<any>(stateDir(), 'GET', '/status')).tray, false);

  await fs.writeFile(configPath, settings({ tray: true }));
  const next = s.refreshed();
  await callService(stateDir(), 'POST', '/refresh');
  await next;
  assert.equal(trays, 1, 'started when turned back on');
  assert.equal(refreshes, 2, 'the service kept running');
});

test("today's note as an obsidian:// link", () => {
  const vault = path.join('C:', 'Users', 'me', 'NotesBook');
  assert.equal(
    obsidianUri(vault, path.join(vault, '50 📔 Diário', '2026', '12', '2026-12-01.md')),
    'obsidian://open?vault=NotesBook&file=50%20%F0%9F%93%94%20Di%C3%A1rio%2F2026%2F12%2F2026-12-01',
  );
});

test('the status has what needs attention, most urgent first, and the tray dot; the vault check runs once an hour', async () => {
  let checks = 0;
  await fs.mkdir(path.join(dir, 'NotesBook', '.obsidian'), { recursive: true });
  const s = (await start({ vaultCheck: async () => (checks++, [{ status: 'warn', title: 'Dataview is not installed' }, { status: 'ok', title: 'x' }]) }))!;
  const status = await callService<any>(stateDir(), 'GET', '/status');
  assert.deepEqual(status.attention.map((a: any) => [a.kind, a.level]), [['signIn', 'amber'], ['warnings', 'amber'], ['vaultCheck', 'amber']]);
  assert.equal(status.attentionLevel, 'amber');
  assert.equal(status.balloons, true);
  await callService(stateDir(), 'POST', '/refresh');
  await s.refreshed();
  assert.equal(checks, 1, 'not again within the hour');
  // The phone app gets them too.
  const nb = JSON.parse(await fs.readFile(path.join(dir, 'NotesBook', 'NotesBook.json'), 'utf8'));
  assert.deepEqual(nb.attention.map((a: any) => a.kind), ['signIn', 'warnings', 'vaultCheck']);
});

test("files changed under it (a git pull): the status says so, and /restart stops it and starts a new one", async () => {
  let stamp = 1000;
  let t = new Date('2026-12-10T10:00:00Z').getTime();
  const order: string[] = [];
  const s = await start({ codeStamp: () => stamp, now: () => new Date(t), restart: () => order.push('restart'), exit: () => order.push('exit') });
  assert.ok(s);
  const changed = async () => (await callService<ServiceStatus>(stateDir(), 'GET', '/status'))!.filesChanged;
  assert.equal(await changed(), undefined);
  stamp = 2000;
  t += 30_000;
  assert.equal(await changed(), undefined, 'looked at once a minute at most');
  t += 31_000;
  assert.equal(await changed(), true);
  assert.ok(logs.some((m) => m.includes('Restart NotesBook')));
  assert.ok(await callService(stateDir(), 'POST', '/restart'));
  for (let i = 0; i < 50 && order.length < 2; i++) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(order, ['restart', 'exit'], 'the new one starts after this one let go of its lock');
  assert.equal(await callService(stateDir(), 'GET', '/status'), null);
});

test('without a restart handler, /restart is refused', async () => {
  assert.ok(await start());
  assert.equal(await callService(stateDir(), 'POST', '/restart'), null);
});

test('after failed refreshes the next one comes sooner: 1, 2, 4… minutes, never later than usual', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => nextRefreshMinutes(5, n)), [5, 1, 2, 4, 5, 5]);
  assert.equal(nextRefreshMinutes(60, 50), 60);
  assert.equal(nextRefreshMinutes(1, 1), 1);
});

test('the morning summary: in the status for the tray, from what the refresh read today, when its time is set', async () => {
  await fs.writeFile(configPath, settings({ notifications: { morning: '08:30' } }));
  const today = { date: '2026-12-19', events: 2, first: { time: '10:00', title: 'Dentist' }, due: 1, overdue: 0 };
  let clock = new Date(2026, 11, 19, 8, 0);
  const s = (await start({
    now: () => clock,
    vaultCheck: async () => [],
    refresh: async () => (refreshes++, { warnings: [], needsSignIn: [], today }),
  }))!;
  assert.equal(s.status.morning, undefined, 'before its time');
  clock = new Date(2026, 11, 19, 9, 15);
  await callService(stateDir(), 'POST', '/refresh');
  await s.refreshed();
  const status = await callService<any>(stateDir(), 'GET', '/status');
  assert.deepEqual(status.morning, { id: 'morning:2026-12-19', text: '2 events today, the first at 10:00: Dentist. 1 task due today.' });
});
