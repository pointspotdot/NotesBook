// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { listenLocally, REFUSED_PORTS } from '../src/localPort.ts';

test('the ports let go are the ones a browser refuses', async () => {
  // Refused before anything is sent, so nothing needs to answer there.
  for (const port of REFUSED_PORTS) await assert.rejects(fetch(`http://127.0.0.1:${port}/`), (e: any) => /bad port/.test(String(e.cause)), String(port));
});

test('a refused port is let go, and another asked for', async () => {
  const given = [6667, 10080, 40123];
  const did: string[] = [];
  let port = 0;
  const server: any = {
    once() {}, off() {}, address: () => ({ port }),
    listen(_: number, host: string, done: () => void) { port = given.shift()!; did.push(`${host}:${port}`); done(); },
    close(done: () => void) { did.push(`close ${port}`); done(); },
  };
  assert.equal(await listenLocally(server), 40123);
  assert.deepEqual(did, ['127.0.0.1:6667', 'close 6667', '127.0.0.1:10080', 'close 10080', '127.0.0.1:40123']);
});

test('a server that let a port go answers on the next one', async () => {
  const server = http.createServer((_, res) => res.end('here'));
  const address = server.address.bind(server);
  let first = true;
  server.address = () => (first ? ((first = false), { port: 6000, address: '127.0.0.1', family: 'IPv4' }) : address());
  const port = await listenLocally(server);
  assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), 'here');
  server.close();
});
