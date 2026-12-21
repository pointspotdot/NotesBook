// SPDX-License-Identifier: GPL-3.0-or-later
// Syncthing's rescan after a refresh: the target read from config.xml, the request, and the log kept quiet.

import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { hiddenChange, QuietRun, requestScan, rescanVault, resetRescanLog, syncthingTarget } from '../src/syncthing.ts';

/** A clock the test moves by hand. */
function fakeClock() {
  let now = 0;
  let next = 1;
  const timers = new Map<number, { at: number; f: () => void }>();
  return {
    clock: {
      now: () => now,
      set: (f: () => void, ms: number) => (timers.set(next, { at: now + ms, f }), next++),
      clear: (id: unknown) => void timers.delete(id as number),
    },
    pending: () => timers.size,
    advance(ms: number) {
      const until = now + ms;
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].f();
      }
      now = until;
    },
  };
}

test('the rescan waits until the vault is still: each change puts it off, but never past the longest wait', () => {
  const c = fakeClock();
  let runs = 0;
  const q = new QuietRun(() => runs++, 15_000, 120_000, c.clock);
  q.change(); // nothing asked for: nothing waits
  assert.equal(c.pending(), 0);

  q.request();
  c.advance(10_000);
  q.change(); // still typing
  c.advance(10_000);
  assert.equal(runs, 0);
  q.request(); // the next refresh joins the waiting run
  c.advance(15_000);
  assert.equal(runs, 1, 'after 15 s still');
  assert.equal(q.waiting, false);

  // Typing on and on: it goes anyway two minutes after the request.
  q.request();
  for (let i = 0; i < 30; i++) {
    c.advance(5_000);
    q.change();
  }
  assert.equal(runs, 2);
  q.change();
  c.advance(60_000);
  assert.equal(runs, 2, 'a change after the run asks for nothing');

  q.request();
  q.stop();
  c.advance(60_000);
  assert.equal(runs, 2, 'stopped');
});

test("changes to hidden files and folders (Obsidian's, Syncthing's) don't put the rescan off", () => {
  assert.equal(hiddenChange('.obsidian\\workspace.json'), true);
  assert.equal(hiddenChange('Daily/.syncthing.2026-12-21.md.tmp'), true);
  assert.equal(hiddenChange('.stversions'), true);
  assert.equal(hiddenChange('Daily\\2026-12-21.md'), false);
  assert.equal(hiddenChange(null), false);
});

const xml = (gui: string, folders: string) => `<configuration version="52">
  ${folders}
  <gui enabled="true" tls="false" debugging="false">
    ${gui}
  </gui>
</configuration>`;
const GUI = '<address>127.0.0.1:8384</address><apikey>abc123</apikey>';

test('the target: the folder that is the vault, or holds it (the deepest), with the vault as the sub-path', () => {
  const folders = '<folder id="docs" label="Docs" path="C:\\Users\\YOU\\Documents" type="sendreceive"></folder>' +
    '<folder id="notes" path="C:\\Users\\YOU\\Documents\\Notes" type="sendreceive"></folder>' +
    '<folder id="pics" path="C:\\Users\\YOU\\Pictures"></folder>';
  assert.deepEqual(syncthingTarget(xml(GUI, folders), 'C:\\Users\\YOU\\Documents\\Notes\\My Vault', true), {
    base: 'http://127.0.0.1:8384', apiKey: 'abc123', folder: 'notes', sub: 'My Vault',
  });
  // Paths compare without case on Windows; the vault itself as the folder: no sub-path.
  assert.equal(syncthingTarget(xml(GUI, folders), 'c:/users/you/documents/notes', true)?.sub, '');
  // A folder whose name only starts like the vault's doesn't hold it.
  assert.equal(syncthingTarget(xml(GUI, folders), 'C:\\Users\\YOU\\Picturesque', true), null);
});

test('the target: https with tls, every address reached on this PC, no target without a key, with the GUI off or a socket', () => {
  const f = '<folder id="v" path="/home/you/vault"></folder>';
  const tls = xml('<address>0.0.0.0:8385</address><apikey>k&amp;1</apikey>', f).replace('tls="false"', 'tls="true"');
  assert.deepEqual(syncthingTarget(tls, '/home/you/vault', false), { base: 'https://127.0.0.1:8385', apiKey: 'k&1', folder: 'v', sub: '' });
  assert.equal(syncthingTarget(xml('<address>127.0.0.1:8384</address><apikey></apikey>', f), '/home/you/vault', false), null);
  assert.equal(syncthingTarget(xml(GUI, f).replace('enabled="true"', 'enabled="false"'), '/home/you/vault', false), null);
  assert.equal(syncthingTarget(xml('<address>unix:///run/st.sock</address><apikey>k</apikey>', f), '/home/you/vault', false), null);
});

test('the request: POST /rest/db/scan with the folder, the sub-path and the key', async () => {
  const seen: { method?: string; url?: string; key?: string }[] = [];
  const server = http.createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, key: req.headers['x-api-key'] as string });
    res.writeHead(seen.length === 1 ? 200 : 403).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as { port: number }).port;
  try {
    const t = { base: `http://127.0.0.1:${port}`, apiKey: 'abc123', folder: 'notes', sub: 'My Vault' };
    await requestScan(t);
    assert.deepEqual(seen[0], { method: 'POST', url: '/rest/db/scan?folder=notes&sub=My+Vault', key: 'abc123' });
    await assert.rejects(requestScan(t), /Syncthing answered 403/);
  } finally {
    server.close();
  }
});

test('the rescan after a refresh: only with Syncthing; a problem logged once, until it goes away', async () => {
  resetRescanLog();
  const logged: string[] = [];
  const log = { info: (m: string) => logged.push(m) };
  const config = { vaultPath: process.platform === 'win32' ? 'C:\\Users\\YOU\\Notes' : '/home/you/Notes' };
  const folder = `<folder id="n" path="${config.vaultPath}"></folder>`;
  let file: string | null = null;
  let fail = false;
  const scans: string[] = [];
  const run = (c: object = config) => rescanVault(c as any, log, async () => file, async (t) => {
    if (fail) throw new Error('connection refused');
    scans.push(t.folder);
  });

  assert.equal(await run({ ...config, vaultSync: 'git' }), false);
  assert.deepEqual(logged, []);
  assert.equal(await run(), false);
  assert.equal(await run(), false);
  assert.equal(logged.length, 1, 'logged once');
  assert.match(logged[0], /config\.xml not found/);
  file = xml(GUI, folder);
  fail = true;
  assert.equal(await run(), false);
  assert.match(logged.at(-1)!, /didn't rescan the vault: connection refused/);
  fail = false;
  assert.equal(await run(), true);
  assert.equal(await run(), true);
  assert.deepEqual(scans, ['n', 'n']);
  assert.equal(logged.at(-1), 'Syncthing rescans the vault after each refresh again');
  assert.equal(logged.length, 3);
});
