// SPDX-License-Identifier: GPL-3.0-or-later
// The running service: one instance at a time, refresh, Quit, and the tray icon. With a fake refresh.

import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, loadConfig } from '../src/config.ts';
import { type ServiceStatus, callService } from '../src/control.ts';
import { lockPath } from '../src/lock.ts';
import { SCOPES } from '../src/google/oauth.ts';
import { obsidianUri } from '../src/vault/obsidianUri.ts';
import { type RunningService, type ServiceOptions, nextRefreshMinutes, previousRunNote, startService, statusPath } from '../src/service.ts';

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
  // A refresh the test didn't wait for may still be writing: try again.
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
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

test('with the notes in Obsidian, the tray is told at once', async () => {
  await fs.writeFile(configPath, settings({ notesIn: 'obsidian' }));
  await start({ notebook: true, readOnly: true, vaultCheck: async () => [] });
  const where = async () => (await callService<any>(stateDir(), 'GET', '/status')).notesIn;
  assert.equal(await where(), 'obsidian');
  await fs.writeFile(configPath, settings());
  const until = Date.now() + 5000;
  while ((await where()) !== 'notesbook' && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
  assert.equal(await where(), 'notesbook');
});

test("the theme is in the status for the tray's menu, and a change of it comes without a refresh", async () => {
  await fs.writeFile(configPath, settings({ theme: 'dark' }));
  await start();
  const theme = async () => (await callService<any>(stateDir(), 'GET', '/status')).theme;
  assert.equal(await theme(), 'dark');
  await fs.writeFile(configPath, settings({ theme: 'light' }));
  const until = Date.now() + 5000;
  while ((await theme()) !== 'light' && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
  assert.equal(await theme(), 'light');
  assert.equal(refreshes, 1);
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

test('what the phone asked for its notes is done before the refresh', async () => {
  const vault = path.join(dir, 'asked');
  const phone = path.join(vault, 'Health', 'Phone');
  for (const d of [path.join(vault, '.obsidian'), path.join(vault, 'Ideas'), phone]) await fs.mkdir(d, { recursive: true });
  await fs.writeFile(path.join(vault, 'Ideas', 'Wool.md'), 'x');
  await fs.writeFile(path.join(phone, 'Changes to notes (phone).md'), '- {"id":"a","do":"rename","note":"Ideas/Wool.md","name":"Yarn"}\n');
  await fs.writeFile(configPath, JSON.stringify({ ...JSON.parse(await fs.readFile(configPath, 'utf8')), vaultPath: vault, vault: undefined, language: 'en' }));
  let there = false;
  await start({ notebook: true, vaultCheck: async () => [], refresh: async () => (there = existsSync(path.join(vault, 'Ideas', 'Yarn.md')), { warnings: [], needsSignIn: [] }) as any });
  assert.ok(there);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(vault, 'NotesBook.json'), 'utf8')).moves.done, [{ id: 'a', note: 'Ideas/Yarn.md' }]);
});

test('a divider gets another name between two refreshes, and the next one has the new folder', async () => {
  const vault = path.join(dir, 'moving');
  await fs.mkdir(path.join(vault, '.obsidian'), { recursive: true });
  await fs.mkdir(path.join(vault, 'Daily'));
  await fs.writeFile(configPath, JSON.stringify({ ...JSON.parse(await fs.readFile(configPath, 'utf8')), vaultPath: vault, vault: undefined }));
  const seen: string[] = [];
  let release = () => {};
  const s = (await start({
    notebook: true,
    vaultCheck: async () => [],
    refresh: async (config) => {
      seen.push(config.vault.dailyFolder);
      if (seen.length === 2) await new Promise<void>((done) => { release = done; });
      return { warnings: [], needsSignIn: [] } as any;
    },
  }))!;
  const url = new URL(s.pageUrl('/notebook'));
  const page = await fetch(url, { redirect: 'manual' });
  const cookie = page.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const post = (what: string, body: object) => fetch(new URL(`/api/${what}`, url), { method: 'POST', headers: { cookie, origin: url.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  await callService(loadConfig(configPath).stateDir, 'POST', '/refresh');
  while (seen.length < 2) await new Promise((r) => setTimeout(r, 10));
  const renamed = post('notebook/rename-divider', { folder: 'Daily', name: 'Journal' });
  await new Promise((r) => setTimeout(r, 150));
  const waited = existsSync(path.join(vault, 'Daily'));
  release();
  assert.ok(waited, 'it waits for the refresh');
  const res = await renamed;
  assert.deepEqual([res.status, ((await res.json()) as any).folder], [200, 'Journal']);
  while (seen.at(-1) !== 'Journal') await new Promise((r) => setTimeout(r, 10));
  assert.ok(!existsSync(path.join(vault, 'Daily')));
});

test('with a backup folder, the vault is copied after the refresh, once; a notebook that only reads makes none', async () => {
  const copies = path.join(dir, 'Copies');
  await fs.mkdir(path.join(dir, 'NotesBook'), { recursive: true });
  await fs.writeFile(path.join(dir, 'NotesBook', 'Idea.md'), 'x');
  await fs.writeFile(configPath, settings({ backupFolder: copies }));
  const reads = (await start({ readOnly: true }))!;
  await reads.stop();
  assert.equal(existsSync(copies), false);

  const s = (await start({ now: () => new Date(2026, 11, 28, 9) }))!;
  for (let i = 0; i < 100 && !logs.some((l) => l.startsWith('Backup of the vault')); i++) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(await fs.readdir(copies), ['NotesBook 2026-12-28']);
  const file = JSON.parse(await fs.readFile(path.join(copies, 'NotesBook 2026-12-28', 'NotesBook settings.json'), 'utf8'));
  assert.deepEqual([file.kind, file.settings.oauth.clientSecret, file.settings.backupFolder], ['notesbook-settings', undefined, undefined]);
  assert.ok(file.settings.oauth.clientId && file.sections);
  await callService(path.join(dir, 'state'), 'POST', '/refresh');
  await s.refreshed();
  await s.stop();
  assert.equal(logs.filter((l) => l.startsWith('Backup of the vault')).length, 1);
});
