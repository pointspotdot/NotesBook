// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { attentionItems, phoneAttention } from '../src/attention.ts';
import { ensurePhoneApk, phoneApkText } from '../src/phoneApk.ts';
import { parseRelease } from '../src/updates.ts';

const APK = Buffer.from('PK\x03\x04 a pretend phone app');
const SHA = createHash('sha256').update(APK).digest('hex');
const URL_ = 'https://github.com/o/r/releases/download/v0.3.0/NotesBook-0.13.0.apk';
const release = { apkUrl: URL_, apkVersion: '0.13.0', apkSha256: SHA };

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-apk-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const serving = (body: Buffer, status = 200) => {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(String(url));
    return new Response(body, { status });
  }) as unknown as typeof fetch;
  return { f, calls };
};

test("the release's APK digest is read with its link", () => {
  const r = parseRelease({
    tag_name: 'v0.3.0', draft: false, prerelease: false, body: '', html_url: 'https://github.com/o/r/releases/tag/v0.3.0',
    assets: [{ name: 'NotesBook-0.13.0.apk', browser_download_url: URL_, digest: `sha256:${SHA.toUpperCase()}` }],
  })!;
  assert.equal(r.apkSha256, SHA);
});

test('the new phone app is downloaded into the APK folder, checked, and then not again', async () => {
  const folder = path.join(dir, 'OneDrive', 'NotesBook-os');
  const { f, calls } = serving(APK);
  const apk = await ensurePhoneApk(release, folder, f);
  assert.deepEqual(apk, { file: path.join(folder, 'NotesBook-0.13.0.apk'), version: '0.13.0' });
  assert.deepEqual(await fs.readFile(apk!.file), APK);
  assert.equal(existsSync(`${apk!.file}.part`), false);
  assert.deepEqual(calls, [URL_]);
  assert.deepEqual(await ensurePhoneApk(release, folder, f), apk);
  assert.equal(calls.length, 1, 'already there: not downloaded again');
  assert.equal(
    phoneApkText(apk!),
    'The phone app 0.13.0 is available: on the phone, open NotesBook-0.13.0.apk in the NotesBook-os folder of the OneDrive app',
  );
});

test('a download that does not match the SHA-256 is not kept; without a checksum nothing is downloaded', async () => {
  const warnings: string[] = [];
  const bad = serving(Buffer.from('something else'));
  assert.equal(await ensurePhoneApk(release, dir, bad.f, (m) => warnings.push(m)), null);
  assert.deepEqual(await fs.readdir(dir), []);
  assert.match(warnings[0], /doesn't match the release's SHA-256/);

  const none = serving(APK);
  assert.equal(await ensurePhoneApk({ ...release, apkSha256: undefined }, dir, none.f), null);
  assert.equal(await ensurePhoneApk({ ...release, apkUrl: 'https://example.test/NotesBook-0.13.0.apk' }, dir, none.f), null);
  assert.equal(await ensurePhoneApk(release, '', none.f), null);
  assert.equal(none.calls.length, 0);

  const failing = serving(Buffer.alloc(0), 503);
  assert.equal(await ensurePhoneApk(release, dir, failing.f, (m) => warnings.push(m)), null);
  assert.match(warnings[1], /GitHub answered 503/);
});

test('with the APK in the folder, the phone is told which file to open instead of getting a link', () => {
  const latest = { version: '0.3.0', notes: '', url: '', ...release };
  const file = path.join(dir, 'NotesBook-0.13.0.apk');
  const items = attentionItems({ lastError: null, warnings: [], accountStates: [], updates: { phone: latest }, phoneApk: { file, version: '0.13.0' }, off: [] });
  assert.equal(items.length, 1);
  assert.match(items[0].text, /open NotesBook-0\.13\.0\.apk in the /);
  assert.equal(phoneAttention(items)[0].url, undefined);
  // Another version in the folder (an older download): the link, as before.
  const other = attentionItems({ lastError: null, warnings: [], accountStates: [], updates: { phone: latest }, phoneApk: { file, version: '0.12.0' }, off: [] });
  assert.equal(phoneAttention(other)[0].url, URL_);
});
