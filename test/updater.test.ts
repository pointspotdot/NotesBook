// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { startControl } from '../src/control.ts';
import { SettingsPage } from '../src/settings/server.ts';
import { downloadSetup, isInstalled, previousDir, runUpdate, startUpdate, type UpdateResult, type UpdaterDeps } from '../src/updater.ts';
import { parseRelease, PC_VERSION, type ReleaseInfo } from '../src/updates.ts';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-updater-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(1_200_000, 7)]);
const sha = createHash('sha256').update(exe).digest('hex');
const release = (extra: Partial<ReleaseInfo> = {}): ReleaseInfo => ({
  version: '9.0.0', notes: '', url: 'https://github.com/o/r/releases/tag/v9.0.0',
  setupUrl: 'https://github.com/o/r/releases/download/v9.0.0/NotesBook-Setup-9.0.0.exe', setupSha256: sha, ...extra,
});
const serve = (body: Buffer, status = 200) => (async () => new Response(new Uint8Array(body), { status })) as unknown as typeof fetch;

test("a release's installer checksum comes from GitHub's digest", () => {
  const r = parseRelease({
    tag_name: 'v9.0.0', assets: [{ name: 'NotesBook-Setup-9.0.0.exe', browser_download_url: 'https://github.com/o/r/x.exe', digest: `sha256:${sha.toUpperCase()}` }],
  })!;
  assert.equal(r.setupSha256, sha);
  assert.equal(parseRelease({ tag_name: 'v9.0.0', assets: [{ name: 'NotesBook-Setup-9.0.0.exe', browser_download_url: 'https://github.com/o/r/x.exe' }] })!.setupSha256, undefined);
});

test('the download: only from GitHub, an installer, and matching its checksum', async () => {
  const file = await downloadSetup(release(), dir, serve(exe));
  assert.equal(path.basename(file), 'NotesBook-Setup-9.0.0.exe');
  await assert.rejects(downloadSetup(release({ setupUrl: 'https://example.test/x.exe' }), dir, serve(exe)), /no installer on GitHub/);
  await assert.rejects(downloadSetup(release(), dir, serve(exe, 404)), /404/);
  await assert.rejects(downloadSetup(release(), dir, serve(Buffer.from('<html>'))), /isn't an installer/);
  await assert.rejects(downloadSetup(release({ setupSha256: '0'.repeat(64) }), dir, serve(exe)), /checksum/);
  await downloadSetup(release({ setupSha256: undefined }), dir, serve(exe)); // no digest from GitHub: still an installer
});

test('Update now: only an installed copy; it keeps this version and starts the updater from that copy', async () => {
  const app = path.join(dir, 'Programs', 'NotesBook');
  await fs.mkdir(path.join(app, 'node'), { recursive: true });
  await fs.writeFile(path.join(app, 'node', 'node.exe'), 'node');
  assert.equal(isInstalled(app), false, 'no uninstaller: a clone of the repository');
  await assert.rejects(startUpdate({ release: release(), appDir: app, stateDir: dir, from: '1.0.0', log() {} }, serve(exe), () => {}), /git pull/);
  await fs.writeFile(path.join(app, 'unins000.exe'), 'u');
  assert.equal(isInstalled(app), true);
  const spawned: [string, string[]][] = [];
  await startUpdate({ release: release(), appDir: app, stateDir: dir, from: '1.0.0', log() {} }, serve(exe), (f, a) => spawned.push([f, a]));
  const previous = previousDir(app);
  assert.equal(previous, path.join(dir, 'Programs', 'NotesBook.previous'));
  assert.ok(existsSync(path.join(previous, 'unins000.exe')));
  assert.equal(spawned[0][0], path.join(previous, 'node', 'node.exe'));
  assert.equal(spawned[0][1][0], path.join(previous, 'scripts', 'update.ts'));
  assert.deepEqual(spawned[0][1].slice(-4), ['--from', '1.0.0', '--to', '9.0.0']);
});

function fakes(o: { code: number; answers: (string | null)[] }) {
  const calls: string[] = [];
  const results: UpdateResult[] = [];
  let t = 0;
  const d: UpdaterDeps = {
    runSetup: async () => (calls.push('setup'), o.code),
    serviceVersion: async () => o.answers.shift() ?? null,
    stopService: async () => void calls.push('stop'),
    mirror: async (from, to) => void calls.push(`mirror ${from} → ${to}`),
    startService: async () => void calls.push('start'),
    writeResult: async (r) => void results.push(r),
    log() {},
    sleep: async (ms) => void (t += ms),
    now: () => new Date(Date.UTC(2026, 11, 6) + t),
  };
  return { d, calls, results };
}
const job = { setup: 's.exe', appDir: 'A', previous: 'A.previous', from: '1.0.0', to: '9.0.0' };

test('the updater: done when the new version answers', async () => {
  const f = fakes({ code: 0, answers: [null, '1.0.0', '9.0.0'] });
  const r = await runUpdate(job, f.d);
  assert.equal(r.ok, true);
  assert.deepEqual(f.calls, ['setup']);
  assert.equal(f.results[0].message, 'Updated to 9.0.0.');
});

test("the updater: the previous version is put back when the new one doesn't answer within 60 s, or the setup fails", async () => {
  const silent = fakes({ code: 0, answers: [] });
  const r = await runUpdate(job, silent.d);
  assert.equal(r.ok, false);
  assert.equal(r.rolledBack, true);
  assert.match(r.message, /didn't answer within 60 s.*1\.0\.0 was put back/);
  assert.deepEqual(silent.calls, ['setup', 'stop', 'mirror A.previous → A', 'start']);
  const failed = fakes({ code: 2, answers: ['9.0.0'] });
  assert.match((await runUpdate(job, failed.d)).message, /setup failed \(code 2\)/);
  assert.deepEqual(failed.calls, ['setup', 'stop', 'mirror A.previous → A', 'start'], 'not even waited for');
  const stuck = fakes({ code: 0, answers: [] });
  stuck.d.mirror = async () => { throw new Error('locked'); };
  const bad = await runUpdate(job, stuck.d);
  assert.equal(bad.rolledBack, undefined);
  assert.match(bad.message, /putting 1\.0\.0 back failed: locked.*A\.previous/);
});

test('the page: Update now only for the version the check found, newer, on an installed copy, once', async () => {
  const started: string[] = [];
  let installed = false;
  const latest = release({ version: '99.0.0' });
  const page = new SettingsPage({
    configPath: path.join(dir, 'config.json'),
    status: () => ({ lastRefresh: null, lastError: null, warnings: [], needsSignIn: [], updates: { checkedAt: '', result: 'ok', latest } }),
    signIn: () => true,
    refresh() {},
    update: { installed: () => installed, start: async (r) => void started.push(r.version), lastResult: async () => null },
  });
  const control = await startControl(dir, { status: () => ({}) as any, refresh() {}, signIn: () => true, quit() {} }, page);
  try {
    const base = `http://127.0.0.1:${control.info.port}`;
    const cookie = (await fetch(page.pageUrl(), { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0];
    const post = (version: string) => fetch(`${base}/api/update`, { method: 'POST', headers: { cookie, origin: base }, body: JSON.stringify({ version }) });
    assert.equal((await post('99.0.0')).status, 400, 'a clone of the repository');
    installed = true;
    assert.equal((await post('98.0.0')).status, 409, 'not the version shown');
    assert.equal((await post('99.0.0')).status, 202);
    assert.equal((await post('99.0.0')).status, 409, 'already under way');
    assert.deepEqual(started, ['99.0.0']);
    assert.notEqual(PC_VERSION, '99.0.0');
  } finally {
    await control.close();
  }
});

test('the page: Check now runs the check and answers with it; refused while update checks are off', async () => {
  let checks = 0;
  const configPath = path.join(dir, 'config.json');
  const settings = (updateChecks: boolean) => ({
    vaultPath: dir,
    oauth: { clientId: 'abc123.apps.googleusercontent.com', clientSecret: 'GOCSPX-super-secret-value' },
    accounts: [{ key: 'personal', calendars: [] }],
    notifications: { updateChecks },
  });
  await fs.writeFile(configPath, JSON.stringify(settings(true)));
  const updates = { checkedAt: '2026-12-10T10:00:00.000Z', result: 'ok' as const, latest: release({ version: '99.0.0' }) };
  const page = new SettingsPage({
    configPath,
    status: () => ({ lastRefresh: null, lastError: null, warnings: [], needsSignIn: [], ...(checks ? { updates } : {}) }),
    signIn: () => true,
    refresh() {},
    update: { installed: () => false, start: async () => {}, lastResult: async () => null, checkNow: async () => void checks++ },
  });
  const control = await startControl(dir, { status: () => ({}) as any, refresh() {}, signIn: () => true, quit() {} }, page);
  try {
    const base = `http://127.0.0.1:${control.info.port}`;
    const cookie = (await fetch(page.pageUrl(), { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0];
    const check = () => fetch(`${base}/api/updates/check`, { method: 'POST', headers: { cookie, origin: base } });
    const r = await check();
    assert.equal(r.status, 200);
    assert.equal(((await r.json()) as any).updates.latest.version, '99.0.0');
    assert.equal(checks, 1);
    await fs.writeFile(configPath, JSON.stringify(settings(false)));
    assert.equal((await check()).status, 400, 'update checks off');
    assert.equal(checks, 1);
  } finally {
    await control.close();
  }
});
