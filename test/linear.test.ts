// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { LinearAuthError, LinearError, type LinearIssue, linearApi, linearKeyPath, readLinearKey, removeLinearKey, safeLinearUrl, saveLinearKey, showIssue } from '../src/linear.ts';
import { linearDir, localDataDir } from '../src/paths.ts';
import { localDate } from '../src/dates.ts';

const KEY = 'lin_api_' + 'x'.repeat(40);

/** A pretend Linear: answers each request with the next of `answers`, and keeps what was asked. */
function fakeLinear(answers: { status?: number; body: unknown }[]) {
  const calls: { auth: string | null; query: string; variables: any }[] = [];
  const f = (async (_url: string, init: RequestInit) => {
    const sent = JSON.parse(String(init.body));
    calls.push({ auth: new Headers(init.headers).get('authorization'), query: sent.query, variables: sent.variables });
    const a = answers.shift()!;
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
  }) as unknown as typeof fetch;
  return { f, calls };
}

const node = (n: number, more = {}) => ({
  id: `u${n}`, identifier: `ENG-${n}`, title: `Issue ${n}`, url: `https://linear.app/example/issue/ENG-${n}/x`,
  dueDate: null, completedAt: null, state: { type: 'started', name: 'In Progress' }, team: { id: 'team1', key: 'ENG' }, assignee: { name: 'Pat' }, ...more,
});

test('the key goes as it is (no Bearer); issues are read page by page', async () => {
  const { f, calls } = fakeLinear([
    { body: { data: { viewer: { assignedIssues: { nodes: [node(1, { dueDate: '2026-12-01' })], pageInfo: { hasNextPage: true, endCursor: 'c1' } } } } } },
    { body: { data: { viewer: { assignedIssues: { nodes: [node(2)], pageInfo: { hasNextPage: false, endCursor: null } } } } } },
  ]);
  const issues = await linearApi(KEY, f).issues(new Date('2026-11-29T00:00:00Z'));
  assert.equal(calls[0].auth, KEY);
  assert.equal(calls[0].variables.after, null);
  assert.equal(calls[1].variables.after, 'c1');
  assert.equal(calls[0].variables.since, '2026-11-29T00:00:00.000Z');
  assert.deepEqual(issues.map((i) => [i.identifier, i.dueDate, i.stateType, i.teamKey]), [['ENG-1', '2026-12-01', 'started', 'ENG'], ['ENG-2', null, 'started', 'ENG']]);
});

test('a refused key and the rate limit are told apart from other errors', async () => {
  const refused = fakeLinear([{ status: 401, body: { errors: [{ message: 'Authentication required', extensions: { code: 'AUTHENTICATION_ERROR' } }] } }]);
  await assert.rejects(linearApi(KEY, refused.f).viewer(), LinearAuthError);
  const limited = fakeLinear([{ status: 429, body: { errors: [{ message: 'slow down', extensions: { code: 'RATELIMITED' } }] } }]);
  await assert.rejects(linearApi(KEY, limited.f).viewer(), (e: unknown) => e instanceof LinearError && e.status === 429);
  const other = fakeLinear([{ status: 400, body: { errors: [{ message: 'bad', extensions: { userPresentableMessage: 'Something is wrong' } }] } }]);
  await assert.rejects(linearApi(KEY, other.f).viewer(), /Linear: Something is wrong/);
  const offline = (async () => { throw new Error('getaddrinfo ENOTFOUND'); }) as unknown as typeof fetch;
  await assert.rejects(linearApi(KEY, offline).viewer(), /Linear can't be reached/);
});

test("ticking moves the issue to the team's first completed status, unticking to its first unstarted one", async () => {
  const states = { data: { team: { states: { nodes: [
    { id: 's-done-2', type: 'completed', position: 5 }, { id: 's-done', type: 'completed', position: 3 },
    { id: 's-backlog', type: 'backlog', position: 0 }, { id: 's-todo', type: 'unstarted', position: 1 },
  ] } } } };
  const ok = { data: { issueUpdate: { success: true } } };
  const { f, calls } = fakeLinear([{ body: states }, { body: ok }, { body: ok }]);
  const api = linearApi(KEY, f);
  await api.setDone('u1', 'team1', true);
  await api.setDone('u1', 'team1', false);
  assert.equal(calls.length, 3, "the team's statuses are asked once");
  assert.deepEqual(calls[1].variables, { id: 'u1', input: { stateId: 's-done' } });
  assert.deepEqual(calls[2].variables, { id: 'u1', input: { stateId: 's-todo' } });
});

test('people who left and apps are not offered; an issue is given by the person’s ID', async () => {
  const p = (id: string, name: string, more = {}) => ({ id, name, displayName: name.toLowerCase(), active: true, app: false, ...more });
  const { f, calls } = fakeLinear([
    { body: { data: { team: { members: { nodes: [p('2', 'Rui'), p('3', 'Left', { active: false }), p('4', 'Robot', { app: true }), p('1', 'Ana')] } } } } },
    { body: { data: { issueUpdate: { success: true } } } },
  ]);
  const api = linearApi(KEY, f);
  assert.deepEqual((await api.people('team1')).map((x) => x.name), ['Ana', 'Rui']);
  await api.assign('u1', '1');
  assert.deepEqual(calls[1].variables, { id: 'u1', input: { assigneeId: '1' } });
});

test('the priority is read, and a day or a priority changed or taken off', async () => {
  const ok = { body: { data: { issueUpdate: { success: true } } } };
  const { f, calls } = fakeLinear([{ body: { data: { issues: { nodes: [node(1, { priority: 2 }), node(2)] } } } }, ok, ok]);
  const api = linearApi(KEY, f);
  assert.deepEqual((await api.byId(['u1', 'u2'])).map((i) => i.priority), [2, 0]);
  await api.change('u1', { dueDate: null });
  await api.change('u1', { priority: 0 });
  assert.deepEqual(calls.slice(1).map((c: any) => c.variables.input), [{ dueDate: null }, { priority: 0 }]);
});

test('a new issue is looked for by its ID first, and read again once made', async () => {
  const none = { body: { data: { issues: { nodes: [] } } } };
  const one = { body: { data: { issues: { nodes: [node(7)] } } } };
  const { f, calls } = fakeLinear([none, { body: { data: { issueCreate: { success: true } } } }, one, one, none, { body: { data: { issueCreate: { success: false } } } }]);
  const api = linearApi(KEY, f);
  const it = { id: 'u7', teamId: 'team1', title: 'X', assigneeId: 'me' };
  assert.equal((await api.create(it)).identifier, 'ENG-7');
  assert.deepEqual(calls[1].variables, { input: it });
  assert.equal((await api.create(it)).identifier, 'ENG-7');
  assert.equal(calls.length, 4, 'already made');
  await assert.rejects(api.create(it), LinearError);
});

test('a project is asked for by its address’s ID or its name, with its open issues', async () => {
  const answer = { body: { data: { projects: { nodes: [{ name: 'Site', url: 'https://linear.app/example/project/site-0a1b', issues: { nodes: [node(1)], pageInfo: { hasNextPage: true } } }] } } } };
  const { f, calls } = fakeLinear([answer, answer]);
  const api = linearApi(KEY, f);
  const [got] = await api.project({ slugId: '0a1b' });
  assert.deepEqual([got.name, got.more, got.issues[0].identifier], ['Site', true, 'ENG-1']);
  await api.project({ name: 'site' });
  assert.deepEqual(calls.map((c) => c.variables.filter), [{ slugId: { eq: '0a1b' } }, { name: { eqIgnoreCase: 'site' } }]);
});

test('which issues the agenda shows', () => {
  const i = (over: Partial<LinearIssue>): LinearIssue => ({ id: 'u', identifier: 'ENG-1', title: 'T', url: '', dueDate: null, priority: 0, stateType: 'unstarted', teamId: 't', teamKey: 'ENG', completedAt: null, canceledAt: null, stateName: 'Todo', assignee: 'Pat', ...over });
  const today = '2026-11-30';
  assert.equal(showIssue(i({ stateType: 'started' }), today, false, localDate), true, 'in progress, no date');
  assert.equal(showIssue(i({ dueDate: '2026-11-30' }), today, false, localDate), true, 'due today');
  assert.equal(showIssue(i({ dueDate: '2026-12-01' }), today, false, localDate), false, 'due later');
  assert.equal(showIssue(i({}), today, false, localDate), false, 'no date, not started');
  assert.equal(showIssue(i({ stateType: 'canceled', dueDate: '2026-11-01' }), today, true, localDate), false);
  assert.equal(showIssue(i({ stateType: 'completed', completedAt: new Date(2026, 10, 30, 9).toISOString() }), today, false, localDate), true, 'completed today');
  assert.equal(showIssue(i({ stateType: 'completed', completedAt: new Date(2026, 10, 29, 9).toISOString() }), today, false, localDate), false);
  assert.equal(showIssue(i({ stateType: 'completed', completedAt: new Date(2026, 10, 29, 9).toISOString() }), today, true, localDate), true, 'already listed');
  assert.equal(showIssue(i({ title: '  ', stateType: 'started' }), today, false, localDate), false);
});

test("only Linear's own links go into a note", () => {
  assert.equal(safeLinearUrl('https://linear.app/example/issue/ENG-1/fix-it'), 'https://linear.app/example/issue/ENG-1/fix-it');
  for (const bad of ['http://linear.app/x', 'https://linear.app.evil.test/x', 'https://linear.app/x)(y', 'javascript:alert(1)', 'https://linear.app/x y']) {
    assert.equal(safeLinearUrl(bad), undefined, bad);
  }
});

test("the example vault, in the temp folder, has a key of its own and never the real one", () => {
  const stateDir = path.join(os.tmpdir(), 'notesbook-os-dev', 'state');
  assert.equal(linearDir({ vaultPath: path.join(os.tmpdir(), 'notesbook-os-dev', 'Example vault'), stateDir }), stateDir);
  assert.equal(linearDir({ vaultPath: os.tmpdir().toUpperCase() + '\\V', stateDir }), stateDir, 'Windows folders have no case');
  // A vault of one's own: with the sign-ins, wherever its state is kept.
  for (const vaultPath of ['C:\\Notes\\Vault', `${os.tmpdir()}-other\\Vault`]) assert.equal(linearDir({ vaultPath, stateDir: 'C:\\Elsewhere' }), localDataDir(), vaultPath);
});

test('the key is kept in its own file, read back only if it looks like a key, and removed', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-linear-'));
  try {
    assert.equal(await readLinearKey(dir), null);
    await saveLinearKey(KEY, dir);
    assert.equal(linearKeyPath(dir), path.join(dir, 'linear', 'key.json'));
    assert.equal(await readLinearKey(dir), KEY);
    assert.ok(!(await fs.readFile(linearKeyPath(dir), 'utf8')).includes(KEY), 'encrypted on disk');
    await fs.writeFile(linearKeyPath(dir), JSON.stringify({ apiKey: 'not a key' }));
    assert.equal(await readLinearKey(dir), null);
    await removeLinearKey(dir);
    assert.equal(await readLinearKey(dir), null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('the texts of issues, a description as Linear writes it, and a comment looked for by its ID first', async () => {
  const said = { id: 'c1', body: 'Hi', createdAt: '2026-12-27T09:00:00.000Z', resolvedAt: null, quotedText: null, user: null, botActor: { name: 'Bot' }, externalUser: null, parent: { id: 'c0' } };
  const none = { body: { data: { comments: { nodes: [] } } } };
  const { f, calls } = fakeLinear([
    { body: { data: { issues: { nodes: [{ id: 'u1', description: null, comments: { nodes: [said], pageInfo: { hasNextPage: true } } }] } } } }, { body: { data: { issues: { nodes: [] } } } },
    { body: { data: { issueUpdate: { success: true, issue: { description: '* a' } } } } },
    none, { body: { data: { commentCreate: { success: true, comment: said } } } }, { body: { data: { comments: { nodes: [said] } } } }, none, { body: { data: { commentCreate: { success: false } } } },
  ]);
  const api = linearApi(KEY, f);
  const comment = { id: 'c1', body: 'Hi', at: said.createdAt, who: 'Bot', quoted: '', reply: 'c0' };
  assert.deepEqual([...(await api.texts(Array.from({ length: 11 }, (_, i) => `u${i}`)))], [['u1', { description: '', comments: [comment], more: true }]]);
  assert.equal(calls.length, 2, 'ten at a time');
  assert.equal(await api.describe('u1', '- a'), '* a');
  const it = { id: 'c1', issueId: 'u1', body: 'Hi' };
  assert.deepEqual(await api.comment(it), comment);
  assert.deepEqual(calls[4].variables, { input: it });
  assert.deepEqual(await api.comment(it), comment);
  assert.equal(calls.length, 6, 'already made');
  await assert.rejects(api.comment(it), LinearError);
});
