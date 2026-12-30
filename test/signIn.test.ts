// SPDX-License-Identifier: GPL-3.0-or-later
// Signing in to Google: the page the browser comes back to closes itself, or stays to say what went wrong.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { SCOPES, setTokensDirForTests, signIn, tokenInfo } from '../src/google/oauth.ts';

const client = { clientId: 'abc123.apps.googleusercontent.com', clientSecret: 'GOCSPX-super-secret-value' };

/** Signs in with a browser that comes back with `answer`; gives the page it was left with. */
async function signInWith(answer: (state: string) => string): Promise<{ page: string; failed?: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-signin-'));
  setTokensDirForTests(dir);
  const real = globalThis.fetch;
  globalThis.fetch = (async (at: any, init: any) => String(at).startsWith('https://oauth2.googleapis.com/')
    ? Response.json({ refresh_token: 'r', access_token: 'a', expires_in: 3600, scope: SCOPES.join(' ') })
    : real(at, init)) as typeof fetch;
  let page = Promise.resolve('');
  try {
    const failed = await signIn(client, 'personal', undefined, 'en', SCOPES, (url) => {
      const q = new URL(url).searchParams;
      page = real(`${q.get('redirect_uri')}/?${answer(q.get('state')!)}`).then((r) => r.text());
    }).then(() => undefined, (e: Error) => e.message);
    if (!failed) assert.equal((await tokenInfo('personal')).signedIn, true);
    return { page: await page, failed };
  } finally {
    globalThis.fetch = real;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('once signed in, the page in the browser closes itself', async () => {
  const { page, failed } = await signInWith((state) => `state=${state}&code=c`);
  assert.equal(failed, undefined);
  assert.match(page, /You can close this window.*window\.close\(\)/, 'with words, for a browser that keeps it open');
});

test('when signing in fails, the page stays to say it', async () => {
  const { page, failed } = await signInWith((state) => `state=${state}&error=access_denied`);
  assert.match(failed!, /access_denied/);
  assert.match(page, /signing in failed/);
  assert.doesNotMatch(page, /window\.close/);
});
