// SPDX-License-Identifier: GPL-3.0-or-later
// A note for each Linear issue, their board, and a card dragged there.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { type LinearApi, type LinearComment, LinearAuthError, LinearError, type LinearIssue } from '../src/linear.ts';
import { columnsOf, sendIssueMoves, updateIssueNotes, withColumns } from '../src/linearNotes.ts';
import { emptyState, type State } from '../src/state.ts';
import type { LinearRun } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const S = (team: string, name: string, type: string, position: number) => ({ id: `${team}-${name}`, name, type, position });
const STATES: Record<string, ReturnType<typeof S>[]> = {
  eng: [S('eng', 'Triage', 'triage', 0), S('eng', 'Backlog', 'backlog', 1), S('eng', 'Todo', 'unstarted', 2), S('eng', 'In Progress', 'started', 3), S('eng', "Won't do", 'canceled', 6), S('eng', 'Done', 'completed', 5)],
  des: [S('des', 'Todo', 'unstarted', 1), S('des', 'Review', 'started', 2), S('des', 'Done', 'completed', 3)],
};

class Pretend implements LinearApi {
  all: (LinearIssue & { creator?: string })[] = [];
  moves: string[] = [];
  fail: Error | null = null;
  check() {
    if (this.fail) throw this.fail;
  }
  async viewer() {
    return { name: 'Pat', email: 'pat@example.test', organization: 'Example' };
  }
  open = (i: LinearIssue) => !['completed', 'canceled'].includes(i.stateType);
  async issues() {
    this.check();
    return structuredClone(this.all.filter((i) => i.assignee === 'Pat' && this.open(i)));
  }
  async withOthers() {
    this.check();
    return structuredClone(this.all.filter((i) => i.creator === 'Pat' && i.assignee && i.assignee !== 'Pat' && this.open(i)));
  }
  async byId(ids: string[]) {
    this.check();
    return structuredClone(this.all.filter((i) => ids.includes(i.id)));
  }
  async states(team: string) {
    this.check();
    return STATES[team];
  }
  async setState(id: string, stateId: string) {
    this.check();
    this.moves.push(`${id} ${stateId}`);
    this.put(id, STATES[this.all.find((i) => i.id === id)!.teamId].find((s) => s.id === stateId)!.name);
  }
  async setDone() {}
  async texts() {
    return new Map();
  }
  async describe() {
    return '';
  }
  async comment(): Promise<LinearComment> {
    throw new Error('not here');
  }
  async change(id: string, to: { dueDate?: string | null; priority?: number }) {
    this.check();
    this.moves.push(`${id} ${JSON.stringify(to)}`);
    Object.assign(this.all.find((i) => i.id === id)!, to);
  }
  async me() {
    return { id: 'me', teams: [{ id: 'team1', key: 'ENG', name: 'Engineering' }] };
  }
  async create(): Promise<LinearIssue> {
    throw new Error('not here');
  }
  async people() {
    this.check();
    return [{ id: 'p1', name: 'Pat', displayName: 'pat' }, { id: 'p2', name: 'Ana', displayName: 'ana' }];
  }
  async assign(id: string, person: string) {
    this.check();
    this.moves.push(`${id} > ${person}`);
    this.all.find((i) => i.id === id)!.assignee = person === 'p1' ? 'Pat' : 'Ana';
  }
  async projects() {
    return [];
  }
  async project() {
    return [];
  }
  put(id: string, name: string) {
    const i = this.all.find((x) => x.id === id)!;
    i.stateName = name;
    i.stateType = STATES[i.teamId].find((s) => s.name === name)!.type;
    i.completedAt = i.stateType === 'completed' ? new Date(2026, 11, 27, 8).toISOString() : null;
  }
}
const issue = (n: number, title: string, over: Partial<LinearIssue & { creator: string }> = {}) => ({
  id: `u${n}`, identifier: `ENG-${n}`, title, url: `https://linear.app/example/issue/ENG-${n}/x`, dueDate: null, stateType: 'unstarted', stateName: 'Todo',
  assignee: 'Pat', teamId: 'eng', teamKey: 'ENG', completedAt: null, canceledAt: null, priority: 0, ...over,
});

let vault: string;
let linear: Pretend;
let state: State;
let warnings: string[];
let run: LinearRun;
const file = (n: string) => path.join(vault, n);
const read = (n: string) => fs.readFile(file(n), 'utf8');
const drag = async (n: string, from: string, to: string) => {
  const text = await read(n);
  assert.ok(text.includes(`\nstate: ${from}\n`), text);
  await fs.writeFile(file(n), text.replace(`\nstate: ${from}\n`, `\nstate: ${to}\n`));
};
const PAGE = 'Linear/ENG-1 Fix the page.md';
async function refresh(io = new VaultIO(false, () => {})) {
  warnings = [];
  run = { refused: false, unsent: [] };
  const ctx = { config: { vaultPath: vault, vault: { ...DEFAULT_ROLES, linearFolder: 'Linear' }, language: 'en' } as unknown as Config, io, log: { info() {}, warn() {} } as any, state, now: new Date(2026, 11, 27, 10), linear };
  await sendIssueMoves(ctx, run, warnings);
  await updateIssueNotes(ctx, run);
}
beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-linear-notes-'));
  linear = new Pretend();
  state = emptyState();
  linear.all = [
    issue(1, 'Fix the page', { dueDate: '2026-12-30' }),
    issue(2, 'Say: "hello" / #2', { assignee: 'Ana', creator: 'Pat' }),
    issue(3, 'Not mine', { assignee: 'Ana', creator: 'Ana' }),
    issue(4, 'Old', { stateType: 'completed', stateName: 'Done' }),
  ];
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('a note for each open issue that is yours, or that you made for someone else, and the board', async () => {
  await refresh();
  assert.deepEqual((await fs.readdir(file('Linear'))).sort(), ['ENG-1 Fix the page.md', 'ENG-2 Say hello 2.md', 'Linear.base']);
  assert.equal(await read(PAGE), '---\nissue: ENG-1\ntitle: Fix the page\nstate: Todo\nteam: ENG\nassignee: Pat\ndue: 2026-12-30\npriority:\nclosed:\nurl: "https://linear.app/example/issue/ENG-1/x"\n---\n[ENG-1](https://linear.app/example/issue/ENG-1/x)\n\n');
  assert.match(await read('Linear/ENG-2 Say hello 2.md'), /title: "Say: \\"hello\\" \/ #2"\n[^]*assignee: Ana\n/);
  const base = await read('Linear/Linear.base');
  assert.match(base, /property: note\.state\n[^]*groupOrder:\n      - 'Backlog'\n      - 'Todo'\n      - 'In Progress'\n      - 'Done'\n      - 'Won''t do'\n    order:/);
  // Nothing new in Linear: nothing is written.
  const io = new VaultIO(false, () => {});
  await refresh(io);
  assert.equal(io.writes, 0);
  assert.deepEqual(linear.moves, []);
});

const set = async (what: string, to: string, n = PAGE) => {
  const text = await read(n);
  const next = text.replace(new RegExp(`^${what}:.*$`, 'm'), `${what}: ${to}`.trimEnd());
  assert.notEqual(next, text);
  await fs.writeFile(file(n), next);
};

test('the day and the priority go to Linear from the note, and can be emptied', async () => {
  await refresh();
  await set('due', '2027-01-05');
  await set('priority', 'alta');
  await refresh();
  assert.deepEqual(linear.moves.splice(0), ['u1 {"dueDate":"2027-01-05"}', 'u1 {"priority":2}']);
  assert.match(await read(PAGE), /\ndue: 2027-01-05\npriority: High\n/, "in Linear's words");
  await refresh();
  assert.deepEqual(linear.moves, []);
  await set('due', '');
  await set('priority', '');
  await refresh();
  assert.deepEqual(linear.moves.splice(0), ['u1 {"dueDate":null}', 'u1 {"priority":0}']);
  linear.all[0].priority = 1;
  linear.all[0].dueDate = '2027-02-01';
  await refresh();
  assert.match(await read(PAGE), /\ndue: 2027-02-01\npriority: Urgent\n/, 'from Linear');
  assert.deepEqual(linear.moves, []);
});

test('a day or a priority that is none goes back, and says so; offline, a change waits', async () => {
  await refresh();
  await set('due', '2027-02-31');
  await set('priority', 'Huge');
  await refresh();
  assert.deepEqual(linear.moves, []);
  assert.equal(warnings.length, 2);
  assert.match(warnings.join('\n'), /"2027-02-31" is not a day[^]*"Huge" is not a priority/);
  assert.match(await read(PAGE), /\ndue: 2026-12-30\npriority: ?\n/);
  await set('due', '');
  linear.fail = new LinearError('offline');
  await refresh();
  assert.deepEqual(run.unsent, ['ENG-1']);
  assert.match(await read(PAGE), /\ndue:\n/);
  linear.fail = null;
  await refresh();
  assert.deepEqual(linear.moves, ['u1 {"dueDate":null}']);
});

test('notes from before the priority get it, and nothing is sent', async () => {
  linear.all[0].priority = 3;
  await refresh();
  await fs.writeFile(file(PAGE), (await read(PAGE)).replace('priority: Medium\n', ''));
  for (const n of Object.values(state.linear!.notes)) {
    delete n.due;
    delete n.priority;
  }
  await refresh();
  assert.match(await read(PAGE), /\npriority: Medium\n/);
  assert.deepEqual(linear.moves, []);
});

test('Linear changes the properties, and what was written stays; a done issue keeps its note', async () => {
  await refresh();
  await fs.appendFile(file(PAGE), 'My own words.\n');
  linear.all[0].title = 'Fix the front page';
  linear.put('u1', 'In Progress');
  await refresh();
  assert.match(await read(PAGE), /title: Fix the front page\nstate: In Progress\n[^]*My own words\.\n$/);
  linear.put('u1', 'Done');
  linear.all[1].assignee = 'Rui';
  linear.all[1].creator = 'Ana';
  await refresh();
  assert.match(await read(PAGE), /state: Done\n[^]*closed: 2026-12-27\n/);
  assert.match(await read('Linear/ENG-2 Say hello 2.md'), /assignee: Rui\n/, 'given to someone else since');
  linear.all = linear.all.filter((i) => i.id !== 'u2');
  await refresh();
  assert.match(await read('Linear/ENG-2 Say hello 2.md'), /closed: 2026-12-27\n/, 'gone from Linear');
  assert.deepEqual(linear.moves, []);
});

test('a dragged card moves the issue; one that is done can come back', async () => {
  await refresh();
  await drag(PAGE, 'Todo', 'Done');
  await refresh();
  assert.deepEqual(linear.moves, ['u1 eng-Done']);
  assert.match(await read(PAGE), /state: Done\n[^]*closed: 2026-12-27\n/);
  await refresh();
  await drag(PAGE, 'Done', 'in progress');
  await refresh();
  assert.deepEqual(linear.moves, ['u1 eng-Done', 'u1 eng-In Progress']);
  assert.match(await read(PAGE), /state: In Progress\n[^]*closed: ?\n/, "the team's own spelling");
});

test('without Linear a dragged card waits, and is sent later', async () => {
  await refresh();
  await drag(PAGE, 'Todo', 'In Progress');
  for (const fail of [new LinearError("Linear can't be reached"), new LinearAuthError('refused')]) {
    linear.fail = fail;
    await refresh();
    assert.deepEqual(run.unsent, ['ENG-1']);
    assert.match(await read(PAGE), /state: In Progress\n/);
  }
  linear.fail = null;
  await refresh();
  assert.deepEqual(linear.moves, ['u1 eng-In Progress']);
});

test("a status the team doesn't have changes nothing, and says so", async () => {
  await refresh();
  await drag(PAGE, 'Todo', 'Review');
  await refresh();
  assert.deepEqual(linear.moves, []);
  assert.match(warnings[0], /ENG-1: its team has no "Review" status/);
  assert.match(await read(PAGE), /state: Todo\n/);
  await refresh();
  assert.deepEqual(warnings, []);
});

test('a note that is away while Linear changes is never taken for a dragged card', async () => {
  await refresh();
  const old = await read(PAGE);
  await fs.rm(file(PAGE));
  linear.put('u1', 'In Progress');
  await refresh();
  await assert.rejects(read(PAGE), 'deleted: not made again');
  await fs.mkdir(file('Linear/Sub'));
  await fs.writeFile(file('Linear/Sub/Other name.md'), old);
  await refresh();
  assert.deepEqual(linear.moves, []);
  assert.match(await read('Linear/Sub/Other name.md'), /state: In Progress\n/, 'found by its issue');

  // Someone writes in the note at the same moment: it stays, and the next refresh catches up.
  linear.put('u1', 'Todo');
  class Busy extends VaultIO {
    override async update() {
      return false;
    }
  }
  await refresh(new Busy(false, () => {}));
  await refresh();
  assert.deepEqual(linear.moves, []);
  assert.match(await read('Linear/Sub/Other name.md'), /state: Todo\n/);
});

test("the notes that are there already are taken up, with Linear's status", async () => {
  await refresh();
  state = emptyState();
  linear.put('u1', 'In Progress');
  await refresh();
  assert.deepEqual(linear.moves, []);
  assert.match(await read(PAGE), /state: In Progress\n/);
});

test("another team's statuses get their columns; one taken off, and a deleted board, don't come back", async () => {
  await refresh();
  const board = file('Linear/Linear.base');
  await fs.writeFile(board, (await fs.readFile(board, 'utf8')).replace("      - 'Backlog'\n", ''));
  linear.all.push(issue(9, 'Draw it', { identifier: 'DES-9', teamId: 'des', teamKey: 'DES', stateName: 'Review', stateType: 'started' }));
  await refresh();
  const text = await fs.readFile(board, 'utf8');
  assert.match(text, /- 'Won''t do'\n      - 'Review'\n    order:/);
  assert.ok(!text.includes('Backlog'));
  await fs.rm(board);
  linear.put('u1', 'Triage');
  await refresh();
  await assert.rejects(fs.stat(board));
});

test('columns, in the order work goes and in the way Obsidian writes them', () => {
  assert.deepEqual(columnsOf([...STATES.des, ...STATES.eng]), ['Triage', 'Backlog', 'Todo', 'Review', 'In Progress', 'Done', "Won't do"]);
  assert.equal(withColumns('    groupOrder:\n      - Todo\n      - "Won\'t do"\n', ['Todo', "Won't do", 'New']), '    groupOrder:\n      - Todo\n      - "Won\'t do"\n      - \'New\'\n');
  assert.equal(withColumns('views: []\n', ['New']), 'views: []\n');
});

test('another person in the note gives them the issue; a wrong name, or none, is put back', async () => {
  await refresh();
  const write = async (name: string) => fs.writeFile(file(PAGE), (await read(PAGE)).replace(/\nassignee:.*\n/, `\nassignee: ${name}\n`));
  await write('"[[People/ana|Aninhas]]"');
  await drag(PAGE, 'Todo', 'In Progress');
  await refresh();
  assert.deepEqual(linear.moves, ['u1 eng-In Progress', 'u1 > p2']);
  assert.match(await read(PAGE), /state: In Progress\n[^]*assignee: Ana\n/);
  await write('Nobody');
  await refresh();
  assert.match(warnings[0], /ENG-1: no one in its Linear team is called "Nobody"/);
  assert.match(await read(PAGE), /assignee: Ana\n/);
  await write('');
  await refresh();
  assert.match(await read(PAGE), /assignee: Ana\n/);
  linear.fail = new LinearError("Linear can't be reached");
  await write('Pat');
  await refresh();
  assert.match(await read(PAGE), /assignee: Pat\n/);
  linear.fail = null;
  await refresh();
  assert.deepEqual(linear.moves, ['u1 eng-In Progress', 'u1 > p2', 'u1 > p1']);
});

test('a status made in Linear later gets its column, with no issue in it yet', async () => {
  await refresh();
  const had = STATES.eng;
  try {
    STATES.eng = [...had, { id: 'eng-In Review', name: 'In Review', type: 'started', position: 9 }];
    await refresh();
    assert.match(await read('Linear/Linear.base'), /- 'In Review'/);
    assert.ok(state.linear!.states!.eng.includes('In Review'));
  } finally {
    STATES.eng = had;
  }
});
