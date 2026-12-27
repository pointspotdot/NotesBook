// SPDX-License-Identifier: GPL-3.0-or-later
// Linear from the notebook: giving an issue to someone, and linking a project.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { LinearAuthError, LinearError } from '../src/linear.ts';
import { NotebookApi } from '../src/settings/notebookApi.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const LINK = 'https://linear.app/example/project/site-0a1b';
let dir: string;
let sent: string[];
let fail: Error | null;
const api = new NotebookApi();
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-nb-linear-'));
  await fs.mkdir(path.join(dir, '.state'));
  await fs.writeFile(path.join(dir, '.state', 'state.json'), JSON.stringify({ nextId: 3, notes: {}, tasks: { t1: { accountId: 'linear', listId: 'eng', taskId: 'u1', source: 'linear' }, t2: { accountId: 'me', listId: 'home', taskId: 'g1' } } }));
  sent = [];
  fail = null;
  const answer = <T>(value: T) => async () => {
    if (fail) throw fail;
    return value;
  };
  api.linearWith = async () => ({
    people: async (team: string) => (await answer(null)(), team === 'eng' ? [{ id: 'p1', name: 'Ana', displayName: 'ana' }] : []),
    assign: async (...of: string[]) => { await answer(null)(); sent.push(of.join('>')); },
    states: async (team: string) => (await answer(null)(), team === 'eng' ? [{ id: 's2', name: 'Done', type: 'completed', position: 0 }, { id: 's1', name: 'In Review', type: 'started', position: 1 }] : []),
    change: async (id: string, to: object) => { await answer(null)(); sent.push(`${id} ${JSON.stringify(to)}`); },
    setState: async (...of: string[]) => { await answer(null)(); sent.push(of.join('>')); },
    comment: async (n: any) => { await answer(null)(); sent.push(JSON.stringify(n)); return {}; },
    me: answer({ id: 'me', teams: [{ id: 'eng', key: 'ENG', name: 'Engineering' }] }),
    create: async (n: any) => { await answer(null)(); sent.push(JSON.stringify(n)); return { identifier: 'ENG-9', url: 'https://linear.app/example/issue/ENG-9/x' }; },
    projects: answer([{ name: 'Site', url: LINK }, { name: 'Odd', url: 'javascript:alert(1)' }]),
  }) as any;
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

async function call(route: string, body: any = {}) {
  let out: { code: number; data: any } = { code: 0, data: null };
  const c: any = { vaultPath: dir, stateDir: path.join(dir, '.state'), vault: structuredClone(DEFAULT_ROLES), accounts: [], taskLists: [], habits: [], language: 'en' };
  const [, at] = route.split(' ');
  await api.handle(route.split('?')[0], new URL(`http://x${at}`), body, c, new Date(), (code, data) => { out = { code, data }; }, () => {});
  return out;
}

test('the people of the issue’s team, and giving it to one of them; a Google task is not Linear’s', async () => {
  assert.deepEqual(await call('GET /api/notebook/linear-people?id=t1'), { code: 200, data: { people: [{ id: 'p1', name: 'Ana' }] } });
  assert.equal((await call('GET /api/notebook/linear-people?id=t2')).code, 422);
  assert.equal((await call('POST /api/notebook/linear-assign', { id: 't2', person: 'p1' })).code, 422);
  assert.equal((await call('POST /api/notebook/linear-assign', { id: 't1' })).code, 422);
  assert.equal((await call('POST /api/notebook/linear-assign', { id: 't1', person: 'p1' })).code, 200);
  assert.deepEqual(sent, ['u1>p1']);
});

test('the states of the issue’s team, in order, and changing it to one', async () => {
  assert.deepEqual((await call('GET /api/notebook/linear-states?id=t1')).data.states, [{ id: 's1', name: 'In Review' }, { id: 's2', name: 'Done' }]);
  assert.equal((await call('POST /api/notebook/linear-state', { id: 't2', state: 's1' })).code, 422);
  assert.equal((await call('POST /api/notebook/linear-state', { id: 't1', state: 's1' })).code, 200);
  assert.deepEqual(sent, ['u1>s1']);
});

test('the day and the priority of an issue in the tasks', async () => {
  const change = async (what: string, value: string, id = 't1') => (await call('POST /api/notebook/linear-change', { id, what, value })).code;
  for (const [what, value] of [['due', '2027-01-08'], ['due', ''], ['priority', 'High'], ['priority', '']]) assert.equal(await change(what, value), 200);
  assert.deepEqual(sent, ['u1 {"dueDate":"2027-01-08"}', 'u1 {"dueDate":null}', 'u1 {"priority":2}', 'u1 {"priority":0}']);
  for (const bad of [['due', '2027-02-31'], ['priority', 'Huge'], ['title', 'x'], ['due', '', 't2']]) assert.equal(await change(bad[0], bad[1], bad[2]), 422);
  assert.equal(sent.length, 4);
});

test('a comment goes to the issue its note is about', async () => {
  await fs.writeFile(path.join(dir, '.state', 'state.json'), JSON.stringify({ nextId: 1, notes: {}, tasks: {}, linear: { folder: 'Linear', columns: [], notes: { u7: { issue: 'ENG-7', team: 'eng', state: '', assignee: '' } } } }));
  await fs.mkdir(path.join(dir, 'Linear'));
  await fs.writeFile(path.join(dir, 'Linear/A.md'), '---\nissue: ENG-7\n---\n');
  await fs.writeFile(path.join(dir, 'Linear/B.md'), 'Mine\n');
  const id = '0b0f1c6e-1111-4222-8333-444455556666';
  const it = { note: 'Linear/A.md', id, text: ' Looks good \n' };
  assert.equal((await call('POST /api/notebook/linear-comment', it)).code, 200);
  assert.deepEqual(sent.map((s) => JSON.parse(s)), [{ id, issueId: 'u7', body: 'Looks good' }]);
  for (const bad of [{ text: ' ' }, { id: 'x' }, { note: 'Linear/B.md' }]) assert.equal((await call('POST /api/notebook/linear-comment', { ...it, ...bad })).code, 422);
  assert.equal(sent.length, 1);
});

test('a new issue: where it can go, and making it with the ID the page chose', async () => {
  assert.deepEqual((await call('GET /api/notebook/linear-teams')).data, { me: 'me', teams: [{ id: 'eng', name: 'Engineering', people: [{ id: 'p1', name: 'Ana' }] }] });
  const id = '0b0f1c6e-1111-4222-8333-444455556666';
  const it = { id, team: 'eng', person: 'p1', title: '  Fix   it ', due: '2027-01-08' };
  assert.deepEqual(await call('POST /api/notebook/linear-create', it), { code: 200, data: { issue: 'ENG-9', url: 'https://linear.app/example/issue/ENG-9/x' } });
  assert.deepEqual(sent.map((s) => JSON.parse(s)), [{ id, teamId: 'eng', title: 'Fix it', assigneeId: 'p1', dueDate: '2027-01-08' }]);
  for (const bad of [{ title: ' ' }, { due: '2027-02-31' }, { id: 'x' }]) assert.equal((await call('POST /api/notebook/linear-create', { ...it, ...bad })).code, 422);
  assert.equal(sent.length, 1);
});

test('offline, refused, or not connected: it says which', async () => {
  const says = async () => (await call('POST /api/notebook/linear-assign', { id: 't1', person: 'p1' })).data.error;
  fail = new LinearError('down');
  assert.match(await says(), /can’t be reached/);
  fail = new LinearError('no', 400);
  assert.match(await says(), /did not accept/);
  fail = new LinearAuthError('401');
  assert.match(await says(), /refused the API key/);
  api.linearWith = async () => null;
  assert.match(await says(), /not connected/);
});

test('linking a project writes the property in its note, and only a Linear address', async () => {
  assert.deepEqual((await call('GET /api/notebook/linear-projects')).data.projects, [{ name: 'Site', url: LINK }]);
  const file = path.join(dir, 'Site.md');
  await fs.writeFile(file, '---\nstatus: in progress\n---\nMine.\n');
  assert.equal((await call('POST /api/notebook/linear-project', { note: 'Site.md', url: 'https://example.com/x' })).code, 422);
  assert.equal((await call('POST /api/notebook/linear-project', { note: 'Site.md', url: LINK })).code, 200);
  assert.equal(await fs.readFile(file, 'utf8'), `---\nstatus: in progress\nlinear: ${LINK}\n---\nMine.\n`);
});
