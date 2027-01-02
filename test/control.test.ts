// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type ServiceStatus, callService, controlPath, readControl, serviceAnswers, startControl } from '../src/control.ts';

let dir: string;
let calls: string[];
let close: () => Promise<void>;

const status = (): ServiceStatus => ({
  pid: process.pid,
  startedAt: '2026-12-01T10:00:00.000Z',
  lastRefresh: null,
  lastError: null,
  warnings: ['cópia de conflito: x.md'],
  needsSignIn: [],
  accounts: ['personal', 'work'],
  accountStates: [],
  todayNoteUri: 'obsidian://open?vault=NotesBook&file=x',
  homeNoteUri: 'obsidian://open?vault=NotesBook&file=Home',
  logPath: 'log',
  tray: true,
  attention: [],
  attentionLevel: null,
  balloons: true,
});

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
  calls = [];
  ({ close } = await startControl(dir, {
    status,
    refresh: () => calls.push('refresh'),
    signIn: (a) => (calls.push(`signin ${a}`), a === 'personal'),
    quit: () => calls.push('quit'),
  }));
});
afterEach(async () => {
  await close();
  await fs.rm(dir, { recursive: true, force: true });
});

async function raw(route: string, init: RequestInit = {}) {
  const c = (await readControl(dir))!;
  return fetch(`http://127.0.0.1:${c.port}${route}`, init);
}

test('status, refresh, sign-in and quit work with the token', async () => {
  const s = await callService<ServiceStatus>(dir, 'GET', '/status');
  assert.deepEqual(s, status());
  assert.ok(await callService(dir, 'POST', '/refresh'));
  assert.ok(await callService(dir, 'POST', '/signin?account=personal'));
  assert.equal(await callService(dir, 'POST', '/signin?account=ninguem'), null, 'unknown account');
  assert.ok(await callService(dir, 'POST', '/quit'));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(calls, ['refresh', 'signin personal', 'signin ninguem', 'quit']);
  assert.equal(await serviceAnswers(dir, process.pid), true);
  assert.equal(await serviceAnswers(dir, process.pid + 1), false, 'a different pid is not this service');
});

test('without the token, with a wrong one, or from a web page: refused', async () => {
  const c = (await readControl(dir))!;
  assert.equal((await raw('/status')).status, 403);
  assert.equal((await raw('/status', { headers: { 'X-NotesBook-Token': 'x'.repeat(c.token.length) } })).status, 403);
  assert.equal((await raw('/quit', { method: 'POST', headers: { 'X-NotesBook-Token': 'nope' } })).status, 403);
  const fromPage = await raw('/quit', { method: 'POST', headers: { 'X-NotesBook-Token': c.token, Origin: 'https://example.com' } });
  assert.equal(fromPage.status, 403);
  assert.deepEqual(calls, []);
});

test('listens on 127.0.0.1 only, and control.json is only removed by its owner', async () => {
  const c = (await readControl(dir))!;
  const other = await fetch(`http://[::1]:${c.port}/status`, { signal: AbortSignal.timeout(1000) }).catch(() => null);
  assert.equal(other, null, 'not reachable on another address');
  await close();
  assert.equal(await readControl(dir), null);
  assert.equal(await callService(dir, 'GET', '/status'), null, 'nothing answers after closing');
  // Closing again after another instance wrote its own control.json leaves that file alone.
  await fs.writeFile(controlPath(dir), JSON.stringify({ pid: 1, port: 1, token: 'other' }));
  await close().catch(() => {});
  assert.equal((await readControl(dir))?.token, 'other');
  ({ close } = await startControl(dir, { status, refresh() {}, signIn: () => true, quit() {} }));
});

test('the next start is at the same port, and at another when a program took it', async () => {
  const start = async () => {
    ({ close } = await startControl(dir, { status, refresh() {}, signIn: () => true, quit() {} }));
    return (await readControl(dir))!.port;
  };
  const { port } = (await readControl(dir))!;
  await close();
  assert.equal(await start(), port);
  await close();
  const other = http.createServer().listen(port, '127.0.0.1');
  await new Promise((done) => other.once('listening', done));
  assert.notEqual(await start(), port);
  other.close();
});
