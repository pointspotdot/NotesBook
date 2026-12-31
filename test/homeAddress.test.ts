// SPDX-License-Identifier: GPL-3.0-or-later
// The notebook's own address: off until a browser is remembered, and what a remembered one may do.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { startControl } from '../src/control.ts';
import { HOME_HOST, HomeAddress } from '../src/settings/homeAddress.ts';
import { SettingsPage } from '../src/settings/server.ts';

let dir: string;
let closing: (() => Promise<unknown>)[];
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
  closing = [];
});
afterEach(async () => {
  for (const c of closing.reverse()) await c();
  await fs.rm(dir, { recursive: true, force: true });
});

/** A port that was free a moment ago. */
async function freePort(): Promise<number> {
  const s = http.createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
}

/** Asks as a browser does for the address: at 127.0.0.1, with its name as the Host. */
const get = (origin: string, route: string, headers: Record<string, string> = {}, method = 'GET', body = '') =>
  new Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }>((resolve, reject) => {
    const { host, port } = new URL(origin);
    const req = http.request({ host: '127.0.0.1', port: port || 80, path: route, method, agent: false, headers: { host, ...headers } }, (res) => {
      let text = '';
      res.on('data', (d) => (text += d)).on('end', () => resolve({ status: res.statusCode!, headers: res.headers, text }));
    });
    req.on('error', reject).end(body);
  });
const cookieOf = (r: { headers: http.IncomingHttpHeaders }) => r.headers['set-cookie']![0].split(';')[0];

async function start(ports: number[], now?: () => number) {
  const configPath = path.join(dir, 'config.json');
  await fs.writeFile(configPath, JSON.stringify({ openIn: 'browser', vaultPath: dir, stateDir: dir, refreshMinutes: 5, accounts: [], taskLists: [], oauth: { clientId: '', clientSecret: '' } }));
  const home = new HomeAddress(dir, { ports, now });
  const page = new SettingsPage({ home, notebook: true, configPath, status: () => ({ lastRefresh: null, lastError: null, warnings: [], needsSignIn: [] }), signIn: () => true, refresh() {} });
  const control = await startControl(dir, { status: () => ({}) as any, refresh() {}, signIn: () => true, quit() {} }, page);
  await home.start((req, res) => void page.handle(req, res));
  const close = async () => { await home.close(); await control.close(); };
  closing.push(() => close().catch(() => {}));
  return { home, page, control, close };
}
const tokenRoute = (link: string) => link.slice(new URL(link).origin.length);

test('the address is off until a browser is remembered, which then opens it after a restart too', async () => {
  const port = await freePort();
  const first = await start([port]);
  assert.equal(first.home.origin, null);
  await assert.rejects(get(`http://${HOME_HOST}:${port}`, '/'), 'no port is taken');
  const link = await first.home.remember();
  const origin = `http://${HOME_HOST}:${port}`;
  assert.ok(link.startsWith(`${origin}/notebook?t=`));
  const opened = await get(origin, tokenRoute(link));
  assert.equal(opened.status, 200);
  assert.match(opened.text, /http-equiv="refresh" content="0;url=\/notebook"/, 'not a redirect: the cookie would be held back');
  assert.match(opened.headers['set-cookie']![0], /; HttpOnly; SameSite=Strict; Path=\/; Max-Age=34560000$/);
  const cookie = cookieOf(opened);
  assert.equal((await get(origin, tokenRoute(link))).status, 403, 'the link works once');
  assert.ok(!(await fs.readFile(path.join(dir, 'browsers.json'), 'utf8')).includes(cookie.split('=')[1]), 'the file lets no one in');
  await first.close();

  const again = await start([await freePort(), port]);
  assert.equal(again.home.origin, origin, 'the same address');
  const book = await get(origin, '/notebook', { cookie });
  assert.equal(book.status, 200);
  assert.equal(cookieOf(book), cookie, 'given again, to last from now');
  assert.deepEqual([(await get(origin, '/', { cookie })).status, (await get(origin, '/', { cookie })).headers.location], [302, '/notebook']);
  const screens = await get(origin, '/', { cookie, 'sec-fetch-dest': 'empty' });
  assert.equal(screens.status, 200);
  assert.match(screens.text, /NotesBook settings/, 'the notebook gets the settings’ screens there');
});

test('only a remembered browser gets in, from the page itself, and never at the other address', async () => {
  const { home, page, control } = await start([await freePort()]);
  const cookie = cookieOf(await get(new URL(await home.remember()).origin, tokenRoute(await home.remember())));
  const origin = home.origin!;
  const stranger = await get(origin, '/notebook');
  assert.equal(stranger.status, 403);
  assert.match(stranger.text, /isn’t remembered/);
  assert.equal((await get(origin, '/api/home')).status, 403);
  assert.equal((await get(origin, '/notebook', { cookie: `${cookie}x` })).status, 403);
  assert.equal((await get(origin, '/notebook', { cookie, host: 'evil.example' })).status, 403, 'another name for this PC');
  const main = `http://127.0.0.1:${control.info.port}`;
  assert.equal((await get(main, '/notebook', { cookie })).status, 403);
  for (const [from, status] of [['https://example.com', 403], [main, 403], [origin, 200]] as const) assert.equal((await get(origin, '/api/home/remember', { cookie, origin: from }, 'POST', '{}')).status, status, from);
  assert.notEqual((await get(origin, '/status', { cookie })).status, 200, 'the tray’s routes are not there');
  // The icon, with the browser chosen: the same address, for a session.
  const link = page.link().url;
  assert.ok(link.startsWith(`${origin}/notebook?t=`));
  const session = await get(origin, tokenRoute(link));
  assert.deepEqual([session.status, session.headers.location], [302, '/notebook']);
  assert.equal((await get(origin, '/notebook', { cookie: cookieOf(session) })).status, 200);
});

test('forgetting turns it off for all of them, and answers first', async () => {
  const { home } = await start([await freePort()]);
  const link = await home.remember();
  const origin = home.origin!;
  const cookie = cookieOf(await get(origin, tokenRoute(link)));
  const r = await get(origin, '/api/home/forget', { cookie, origin }, 'POST', '{}');
  assert.deepEqual([r.status, JSON.parse(r.text)], [200, { address: null }]);
  await assert.rejects(get(origin, '/notebook', { cookie }));
  await home.remember();
  assert.equal((await get(origin, '/notebook', { cookie })).status, 403, 'forgotten when it is on again');
});

test('a port another program answers on is left to it, even one listening on every address', async () => {
  const other = http.createServer((_q, s) => s.end('other'));
  await new Promise<void>((r) => other.listen(0, '0.0.0.0', r));
  closing.push(() => new Promise((r) => other.close(r)));
  const taken = (other.address() as AddressInfo).port;
  const port = await freePort();
  const { home } = await start([taken, port]);
  await home.remember();
  assert.equal(home.origin, `http://${HOME_HOST}:${port}`);
  const none = new HomeAddress(path.join(dir, 'x'), { ports: [taken] });
  await assert.rejects(none.remember(), /No port is free/);
});

test('a browser not used for 400 days is forgotten', async () => {
  let now = Date.now();
  const { home } = await start([await freePort()], () => now);
  const link = await home.remember();
  const cookie = cookieOf(await get(home.origin!, tokenRoute(link)));
  now += 399 * 86_400_000;
  assert.ok(home.check(cookie));
  now += 399 * 86_400_000;
  assert.ok(home.check(cookie), 'counted from the last use');
  now += 401 * 86_400_000;
  assert.equal(home.check(cookie), null);
});
