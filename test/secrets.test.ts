// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { protect, readSecretJson, removeSecret, unprotect, writeSecretJson } from '../src/secrets.ts';

const SECRET = { refresh_token: '1//super-secret-refresh-token', scopes: ['a', 'b'] };
let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-secrets-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

test('Windows data protection: what protect() makes, only unprotect() reads back', async () => {
  const data = await protect('héllo, wörld');
  assert.ok(!Buffer.from(data, 'base64').toString('latin1').includes('llo'), 'not readable as it is');
  assert.equal(await unprotect(data), 'héllo, wörld');
});

test('a secret file holds nothing readable, and reads back; a damaged one reads as nothing', async () => {
  const file = path.join(dir, 'personal.json');
  await writeSecretJson(file, SECRET);
  const onDisk = await fs.readFile(file, 'utf8');
  assert.equal(JSON.parse(onDisk).protected, 'dpapi-user');
  assert.ok(!onDisk.includes('super-secret'), 'the token is not on disk');
  assert.deepEqual(await readSecretJson(file), SECRET);
  assert.deepEqual((await fs.readdir(dir)).sort(), ['personal.json'], 'no temporary file left');

  // Damaged (or another Windows user's): nothing, rather than an error.
  const raw = JSON.parse(onDisk);
  raw.data = Buffer.from('not a DPAPI blob').toString('base64');
  await fs.writeFile(file, JSON.stringify(raw));
  assert.equal(await readSecretJson(file), null);

  await removeSecret(file);
  assert.equal(await readSecretJson(file), null);
});

test("an older version's plain file is still read, and encrypted as it's read", async () => {
  const file = path.join(dir, 'work.json');
  await fs.writeFile(file, JSON.stringify(SECRET));
  const created = (await fs.stat(file)).birthtimeMs;
  let seen = 0;
  const value = await readSecretJson<any>(file, (t, c) => ((seen = c), { ...t, signed_in_at: c, signed_in_estimated: true }));
  assert.equal(seen, created, 'the old file creation time, before it was rewritten');
  assert.equal(value.refresh_token, SECRET.refresh_token);
  const onDisk = await fs.readFile(file, 'utf8');
  assert.ok(!onDisk.includes('super-secret'), 'encrypted now');
  assert.deepEqual(await readSecretJson(file), { ...SECRET, signed_in_at: created, signed_in_estimated: true });
});
