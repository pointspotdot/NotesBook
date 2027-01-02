// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
// @ts-ignore
import { call, reconnect } from '../src/settings/static/page/connection.js';
// @ts-ignore
import { ask, w } from '../src/settings/static/page/notebookapp.js';

const g = globalThis as any;
const real = { fetch: g.fetch, location: g.location };
let asked: string[];
let inside: boolean;
beforeEach(() => {
  asked = [];
  inside = false;
  g.notesbookWindow = true;
  g.notesbookLost = false;
  g.location = { origin: 'http://127.0.0.1:5000', pathname: '/notebook', hash: '#/today', href: '' };
  g.fetch = async (url: string) => {
    asked.push(url);
    if (url.includes('?t=')) inside = true;
    return new Response('{}', { status: inside ? 200 : 403 });
  };
});
afterEach(() => {
  g.fetch = real.fetch;
  g.location = real.location;
  delete g.notesbookWindow;
  delete g.notesbookLost;
});
const yes = async () => true;

test('a page let go waits for the window’s link, and makes its requests again', async () => {
  const both = Promise.all([call('/a'), call('/b')]);
  await new Promise((done) => setTimeout(done));
  assert.equal(g.notesbookLost, true);
  await reconnect('http://127.0.0.1:5000/notebook?t=x', yes);
  assert.deepEqual((await both).map((r: Response) => r.status), [200, 200]);
  assert.deepEqual(asked, ['/a', '/b', '/notebook?t=x', '/a', '/b']);
  assert.equal(g.notesbookLost, false);
  assert.equal(g.location.href, '', 'the page stays as it is');
});

test('in a browser nothing brings a link: it says so at once', async () => {
  g.notesbookWindow = undefined;
  assert.equal((await call('/a')).status, 403);
  assert.deepEqual(asked, ['/a']);
  g.fetch = async () => new Response('denied', { status: 403 });
  await assert.rejects(ask('/a'), { message: w.expiredBrowser });
  assert.match(w.expiredBrowser, new RegExp(w.homeAt.remember));
});

test('with no answer, the request isn’t made again, and the window is asked where the service is', async () => {
  g.fetch = async (url: string) => { asked.push(url); throw new TypeError('failed'); };
  await assert.rejects(call('/a', { method: 'POST' }), TypeError);
  assert.deepEqual([asked, g.notesbookLost], [['/a'], true]);
  // Back at another address: only with nothing left to save.
  await reconnect('http://127.0.0.1:6000/notebook?t=y', async () => false);
  assert.equal(g.location.href, '');
  await reconnect('http://127.0.0.1:6000/notebook?t=y', yes);
  assert.equal(g.location.href, 'http://127.0.0.1:6000/notebook?t=y#/today');
});
