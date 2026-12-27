// SPDX-License-Identifier: GPL-3.0-or-later
// A project's open issues in Linear, in its note and on its card.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { LinearError, type LinearIssue } from '../src/linear.ts';
import { linearIssuesIn, projectSaid, updateLinearProjects } from '../src/linearProjects.ts';
import { projects } from '../src/notebook.ts';
import { emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const URL_ = 'https://linear.app/example/project/new-site-0a1b2c3d4e5f';
const issue = (n: number, title: string, over: Partial<LinearIssue> = {}): LinearIssue => ({
  id: `u${n}`, identifier: `ENG-${n}`, title, url: `https://linear.app/example/issue/ENG-${n}/x`, dueDate: null, stateType: 'unstarted', stateName: 'Todo',
  assignee: '', teamId: 'eng', teamKey: 'ENG', completedAt: null, canceledAt: null, priority: 0, ...over,
});
let vault: string;
let found: { name: string; url: string; issues: LinearIssue[]; more: boolean }[];
let asked: unknown[];
let fail: Error | null;
let warnings: string[];
let state = emptyState();
const read = (n: string) => fs.readFile(path.join(vault, n), 'utf8');
const write = (n: string, text: string) => fs.writeFile(path.join(vault, n), text);
const config = () => ({ vaultPath: vault, vault: { ...DEFAULT_ROLES }, language: 'en' }) as unknown as Config;
async function refresh(io = new VaultIO(false, () => {})) {
  warnings = [];
  const linear = { project: async (by: unknown) => {
    if (fail) throw fail;
    asked.push(by);
    return found;
  } } as any;
  await updateLinearProjects({ config: config(), io, log: { info() {}, warn() {} } as any, state, linear }, { refused: false, unsent: [] }, warnings);
}
const NOTE = 'Projects/Site.md';
const start = `---\nstatus: in progress\nlinear: ${URL_}\n---\n# Site\n\n- [ ] mine\n`;
beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-linear-projects-'));
  await fs.mkdir(path.join(vault, 'Projects'));
  state = emptyState();
  asked = [];
  fail = null;
  found = [{ name: 'New site', url: URL_, more: false, issues: [issue(2, 'Write *it* · now', { assignee: 'Ana Silva' }), issue(1, 'Draw it', { stateType: 'started', stateName: 'In Progress' })] }];
  await write(NOTE, start);
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('what the property can say', () => {
  assert.deepEqual(projectSaid(URL_), { slugId: '0a1b2c3d4e5f' });
  assert.deepEqual(projectSaid(`[Site](${URL_}/overview)`), { slugId: '0a1b2c3d4e5f' });
  assert.deepEqual(projectSaid(' New site '), { name: 'New site' });
  assert.equal(projectSaid('https://example.com/project/x'), null);
  assert.equal(projectSaid(''), null);
});

test('the note gets the open issues, the card reads them, and nothing is written twice', async () => {
  await refresh();
  const text = await read(NOTE);
  assert.ok(text.startsWith(start));
  assert.match(text, /\n## Linear\n%% vault-sync:start linear %%\n\*\*\[New site\]\(\S+\)\*\* · 2 open issues\n\n- \[ENG-1\]\(\S+\) Draw it · \*In Progress\*\n- \[ENG-2\]\(\S+\) Write \\\*it\\\* · now · \*Todo\* · Ana Silva\n%% vault-sync:end linear %%\n$/);
  assert.deepEqual(asked, [{ slugId: '0a1b2c3d4e5f' }]);
  const card = (await projects(config(), 'Projects', new Date())).groups[0].items[0];
  assert.deepEqual(card.linear, { url: URL_, open: 2, issues: [
    { id: 'ENG-1', url: 'https://linear.app/example/issue/ENG-1/x', title: 'Draw it', says: 'In Progress' },
    { id: 'ENG-2', url: 'https://linear.app/example/issue/ENG-2/x', title: 'Write *it* · now', says: 'Todo · Ana Silva' },
  ] });
  assert.deepEqual(card.tasks, { done: 0, all: 1, next: 'mine' }, 'the issues are not its own tasks');
  const io = new VaultIO(false, () => {});
  await refresh(io);
  assert.equal(io.writes, 0);
  found[0].issues = [];
  await refresh();
  assert.equal(linearIssuesIn(await read(NOTE))!.open, 0);
});

test('many issues: the first ones, and how many more', async () => {
  found[0].issues = Array.from({ length: 50 }, (_, i) => issue(i + 1, `T${i}`));
  found[0].more = true;
  await refresh();
  const text = await read(NOTE);
  assert.match(text, /50\+ open issues/);
  assert.match(text, /- and 30\+ more\n/);
  const part = linearIssuesIn(text)!;
  assert.deepEqual([part.open, part.more, part.issues.length], [50, true, 20]);
});

test('no such project, or two: it says so. Offline, a finished project and a note without a status: as they were', async () => {
  found = [];
  await refresh();
  assert.match(warnings[0], /^Site: there is no project/);
  assert.equal(await read(NOTE), start);
  found = [{ name: 'A', url: URL_, issues: [], more: false }, { name: 'A', url: URL_, issues: [], more: false }];
  await refresh();
  assert.match(warnings[0], /more than one/);
  fail = new LinearError('offline');
  await refresh();
  assert.deepEqual(warnings, []);
  fail = null;
  for (const text of [start.replace('in progress', 'finished'), start.replace('status: in progress\n', '')]) {
    asked = [];
    await write(NOTE, text);
    await refresh();
    assert.equal(await read(NOTE), text);
    assert.deepEqual(asked, []);
  }
});

test('the part taken out is not put back; without the property it is emptied', async () => {
  await refresh();
  const full = await read(NOTE);
  await write(NOTE, start);
  await refresh();
  assert.equal(await read(NOTE), start);
  await write(NOTE, full.replace(`linear: ${URL_}\n`, ''));
  await refresh();
  assert.match(await read(NOTE), /start linear %%\n%% vault-sync:end linear %%/);
});
