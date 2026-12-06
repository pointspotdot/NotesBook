// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { lockPath, tryLock } from '../src/lock.ts';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const longAgo = 0; // boot time far in the past: no lock is older than the boot

test('a second instance does not get the lock while the first holds it', async () => {
  const release = await tryLock(dir, { bootTime: longAgo });
  assert.ok(release);
  assert.equal(await fs.readFile(lockPath(dir), 'utf8'), String(process.pid));
  assert.equal(await tryLock(dir, { bootTime: longAgo }), null);
  await release();
  const again = await tryLock(dir, { bootTime: longAgo });
  assert.ok(again, 'free again after release');
  await again();
});

test('a lock left by a process that no longer exists is taken over', async () => {
  await fs.writeFile(lockPath(dir), '999999');
  const release = await tryLock(dir, { bootTime: longAgo, isAlive: () => false });
  assert.ok(release);
  assert.equal(await fs.readFile(lockPath(dir), 'utf8'), String(process.pid));
  await release();
});

test('a lock written before the PC started is taken over, even if its process ID is in use again', async () => {
  await fs.writeFile(lockPath(dir), '4242');
  const yesterday = new Date(Date.now() - 86_400_000);
  await fs.utimes(lockPath(dir), yesterday, yesterday);
  const release = await tryLock(dir, { bootTime: Date.now() - 3_600_000, isAlive: () => true });
  assert.ok(release);
  await release();
});

test('a damaged lock file is taken over', async () => {
  await fs.writeFile(lockPath(dir), 'not a pid');
  const release = await tryLock(dir, { bootTime: longAgo });
  assert.ok(release);
  await release();
});

test("releasing never removes another instance's lock", async () => {
  const release = await tryLock(dir, { bootTime: longAgo });
  assert.ok(release);
  await fs.writeFile(lockPath(dir), '4242'); // someone else took it over meanwhile
  await release();
  assert.equal(await fs.readFile(lockPath(dir), 'utf8'), '4242');
});
