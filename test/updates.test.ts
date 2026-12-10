// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { attentionItems, phoneAttention } from '../src/attention.ts';
import { validateConfig } from '../src/config.ts';
import { availableUpdates, CHECK_FORMAT, checkForUpdates, compareVersions, parseRelease, PC_VERSION } from '../src/updates.ts';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-updates-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const release = (tag: string, assets: string[] = [`NotesBook-Setup-${tag.replace('v', '')}.exe`, 'NotesBook-0.10.0.apk']) => ({
  tag_name: tag,
  body: 'What changed',
  html_url: `https://github.com/o/r/releases/tag/${tag}`,
  draft: false,
  prerelease: false,
  assets: assets.map((name) => ({ name, browser_download_url: `https://github.com/o/r/releases/download/${tag}/${name}` })),
});
const answer = (status: number, body?: unknown) => {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(String(url));
    return new Response(body === undefined ? '' : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
};

test('versions compare by their numbers', () => {
  assert.equal(compareVersions('0.10.0', '0.9.0'), 1);
  assert.equal(compareVersions('v1.2.3', '1.2.3'), 0);
  assert.equal(compareVersions('1.2', '1.2.1'), -1);
  assert.equal(compareVersions('1.0.0-beta', '1.0.0'), 0);
  assert.match(PC_VERSION, /^\d+\.\d+\.\d+$/);
});

test('a release: its version, notes, installer and phone app; drafts, pre-releases and other tags are not one', () => {
  const r = parseRelease(release('v0.2.0'))!;
  assert.equal(r.version, '0.2.0');
  assert.equal(r.notes, 'What changed');
  assert.match(r.setupUrl!, /NotesBook-Setup-0\.2\.0\.exe$/);
  assert.equal(r.apkVersion, '0.10.0');
  assert.equal(parseRelease({ ...release('v0.2.0'), draft: true }), null);
  assert.equal(parseRelease({ ...release('v0.2.0'), prerelease: true }), null);
  assert.equal(parseRelease(release('nightly')), null);
  // Only GitHub's own download links.
  const odd = parseRelease({ ...release('v0.2.0'), assets: [{ name: 'NotesBook-Setup-0.2.0.exe', browser_download_url: 'https://example.test/x.exe' }] })!;
  assert.equal(odd.setupUrl, undefined);
});

test('the check: once a day, kept in the state folder; a private repository is "unavailable"; off asks nothing', async () => {
  const day = new Date('2026-12-06T10:00:00Z');
  const a = answer(200, release('v9.0.0'));
  const first = await checkForUpdates(dir, true, day, a.f);
  assert.equal(first!.result, 'ok');
  assert.equal(a.calls[0], 'https://api.github.com/repos/pointspotdot/NotesBook/releases/latest');
  await checkForUpdates(dir, true, new Date(day.getTime() + 3_600_000), a.f);
  assert.equal(a.calls.length, 1, 'not again within the day');
  const hidden = answer(404);
  const later = await checkForUpdates(dir, true, new Date(day.getTime() + 25 * 3_600_000), hidden.f);
  assert.equal(later!.result, 'unavailable');
  assert.match(later!.message!, /private/);
  const off = answer(200, release('v9.0.0'));
  assert.equal(await checkForUpdates(dir, false, new Date(day.getTime() + 50 * 3_600_000), off.f), null);
  assert.equal(off.calls.length, 0);
  const broken = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  assert.equal((await checkForUpdates(dir, true, new Date(day.getTime() + 75 * 3_600_000), broken))!.result, 'error');
});

test('what is newer shows as blue items; the phone item carries the download for the phone app', () => {
  const check = { checkedAt: '', result: 'ok' as const, latest: parseRelease(release('v0.2.0'))! };
  assert.deepEqual(availableUpdates(check, '0.2.0', '0.10.0'), {});
  const both = availableUpdates(check, '0.1.0', '0.9.0');
  assert.equal(both.pc!.version, '0.2.0');
  assert.equal(both.phone!.apkVersion, '0.10.0');
  assert.deepEqual(availableUpdates(check, '0.1.0', undefined).phone, undefined, 'phone version unknown: nothing said');
  const items = attentionItems({ lastError: null, warnings: [], accountStates: [], updates: both, off: [] });
  assert.deepEqual(items.map((i) => [i.level, i.text]), [['blue', 'NotesBook 0.2.0 is available'], ['blue', 'The phone app 0.10.0 is available']]);
  assert.match(phoneAttention(items)[1].url!, /NotesBook-0\.10\.0\.apk$/);
  assert.deepEqual(attentionItems({ lastError: null, warnings: [], accountStates: [], updates: both, off: ['update'] }), []);
});

test('the switch: notifications.updateChecks false turns the check off; anything but true or false is refused', () => {
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'a', calendars: [] }] };
  assert.equal(validateConfig({ ...base, notifications: { updateChecks: false } }).config!.notifications.updateChecks, false);
  assert.equal(validateConfig(base).config!.notifications.updateChecks, undefined);
  assert.ok(validateConfig({ ...base, notifications: { updateChecks: 'no' } }).errors.some((e) => e.field === 'notifications.updateChecks'));
});

test('a check saved by an older version is asked again at once, then not for a day', async () => {
  const day = new Date('2026-12-06T10:00:00Z');
  // Saved an hour ago by a version that didn't stamp its checks (and didn't keep the APK's checksum).
  await fs.writeFile(path.join(dir, 'updates.json'), JSON.stringify({ checkedAt: new Date(day.getTime() - 3_600_000).toISOString(), result: 'ok', latest: { version: '0.2.0', notes: '', url: '' } }));
  const a = answer(200, release('v9.0.0'));
  const got = await checkForUpdates(dir, true, day, a.f);
  assert.equal(a.calls.length, 1, 'asked again at once');
  assert.equal(got!.format, CHECK_FORMAT);
  await checkForUpdates(dir, true, new Date(day.getTime() + 3_600_000), a.f);
  assert.equal(a.calls.length, 1, 'then the daily check as before');
});

test('Check now asks again at once, but not twice within a minute', async () => {
  const day = new Date('2026-12-06T10:00:00Z');
  const a = answer(200, release('v9.0.0'));
  await checkForUpdates(dir, true, day, a.f);
  await checkForUpdates(dir, true, new Date(day.getTime() + 3_600_000), a.f);
  assert.equal(a.calls.length, 1, 'the daily check: not again within the day');
  await checkForUpdates(dir, true, new Date(day.getTime() + 3_600_000), a.f, true);
  assert.equal(a.calls.length, 2, 'Check now: asked again');
  await checkForUpdates(dir, true, new Date(day.getTime() + 3_630_000), a.f, true);
  assert.equal(a.calls.length, 2, 'Check now half a minute later: the last answer');
  assert.equal(await checkForUpdates(dir, false, new Date(day.getTime() + 7_200_000), a.f, true), null, 'off: nothing, even with Check now');
  assert.equal(a.calls.length, 2);
});
