// SPDX-License-Identifier: GPL-3.0-or-later
// An issue's description and comments in its note: both ways for the description, and a comment only when it's ticked.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { type LinearComment, LinearError, type LinearTexts } from '../src/linear.ts';
import { fromNote, syncIssueTexts, toNote } from '../src/linearTexts.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { untold } from '../src/settings/static/page/noteeditor.js';
import { emptyState, type State } from '../src/state.ts';
import type { LinearRun } from '../src/sync.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';
import { VaultIO } from '../src/vault/io.ts';

const c = (id: string, body: string, more: Partial<LinearComment> = {}): LinearComment => ({ id, body, at: new Date(2026, 11, 27, 9, Number(id.slice(1))).toISOString(), who: 'Ana', quoted: '', ...more });
let vault: string;
let state: State;
let its: LinearTexts;
let sent: string[];
let warnings: string[];
let run: LinearRun;
let fail: Error | null;
/** Its answer is lost, once. */
let loses: boolean;
let saved: number;
const NOTE = 'Linear/ENG-1 One.md';
const START = '---\nissue: ENG-1\n---\n[ENG-1](https://linear.app/example/issue/ENG-1/x)\n\nMy own words.\n';
const file = () => path.join(vault, NOTE);
const read = () => fs.readFile(file(), 'utf8');
/** Written a while ago, unless it's `now`. */
const write = async (text: string, now = false) => {
  await fs.writeFile(file(), text);
  if (!now) await fs.utimes(file(), new Date(Date.now() - 300_000), new Date(Date.now() - 300_000));
};
const change = async (from: string, to: string, now = false) => {
  const text = await read();
  assert.ok(text.includes(from), text);
  await write(text.replace(from, () => to), now);
};
const linear = {
  texts: async (ids: string[]) => {
    if (fail) throw fail;
    return new Map(ids.map((id) => [id, structuredClone(its)]));
  },
  describe: async (id: string, text: string) => {
    if (fail) throw fail;
    sent.push(`${id}: ${text}`);
    // As Linear, which writes lists its own way.
    its.description = text.replace(/^- /gm, '* ');
    return its.description;
  },
  comment: async (n: { id: string; issueId: string; body: string }) => {
    let made = its.comments.find((x) => x.id === n.id);
    if (!made) {
      sent.push(`${n.issueId} + ${n.body}`);
      its.comments.push((made = { ...c('c30', n.body, { who: 'Pat' }), id: n.id }));
    }
    if (loses) {
      loses = false;
      throw new LinearError('lost');
    }
    return made;
  },
};
async function refresh(io = new VaultIO(false, () => {})) {
  warnings = [];
  run = { refused: false, unsent: [] };
  await syncIssueTexts({ config: { vaultPath: vault, vault: { ...DEFAULT_ROLES, linearFolder: 'Linear' }, language: 'en' } as unknown as Config, io, log: { info() {}, warn() {} } as any, state, now: new Date(), linear: linear as any, saveState: async () => { saved++; } }, run, warnings);
}
beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-linear-texts-'));
  await fs.mkdir(path.join(vault, 'Linear'));
  state = emptyState();
  state.linear = { folder: 'Linear', columns: [], notes: { u1: { issue: 'ENG-1', team: 'eng', state: 'Todo', assignee: 'Pat' } } };
  its = { description: 'First\n\n## Steps\n* one', comments: [c('c2', 'And you?', { reply: 'c1', who: 'Pat' }), c('c1', 'Hello\nthere')], more: false };
  sent = [];
  fail = null;
  loses = false;
  saved = 0;
  await write(START);
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

const OPEN = '- [ ] Send to Linear';

test('the three parts come once, after what was written, and follow Linear', async () => {
  await refresh();
  const day = '2026-12-27';
  assert.equal(await read(), `${START}
## Description
%% vault-sync:start linear-description %%
First

## Steps
* one
%% vault-sync:end linear-description %%

## Comments
%% vault-sync:start linear-comments %%
**Ana** · ${day} 09:01

Hello
there

> **Pat** · ${day} 09:02
>
> And you?
%% vault-sync:end linear-comments %%

## New comment
%% vault-sync:start linear-new %%

${OPEN}
%% vault-sync:end linear-new %%
`);
  const io = new VaultIO(false, () => {});
  await refresh(io);
  assert.equal(io.writes, 0);
  its.description = '';
  its.comments = [];
  await refresh();
  assert.match(await read(), /linear-description %%\n\n%% vault-sync:end[^]*\*No comments yet\.\*/);
  assert.deepEqual(sent, []);
});

test('a part taken out isn’t put back, and nothing is sent for it', async () => {
  await refresh();
  await write(START);
  await refresh();
  assert.equal(await read(), START);
  assert.deepEqual(sent, []);
});

test('the description goes to Linear once the note is still, and is written as Linear has it', async () => {
  await refresh();
  await change('First', 'First, changed\n- two', true);
  await refresh();
  assert.deepEqual(sent, [], 'someone may still be writing');
  await refresh();
  assert.deepEqual(sent, ['u1: First, changed\n- two\n\n## Steps\n* one']);
  assert.match(await read(), /First, changed\n\* two\n/);
  await refresh();
  assert.equal(sent.length, 1);
  assert.deepEqual(warnings, []);
});

test('changed on both sides: Linear’s stays, and the note’s is kept below it', async () => {
  await refresh();
  await change('First', 'Mine');
  its.description = 'Theirs';
  await refresh();
  assert.deepEqual(sent, []);
  assert.match(await read(), /linear-description %%\nTheirs\n%% vault-sync:end linear-description %%\n\n> \[!warning\] Your version[^\n]*\n> Mine\n>\n> ## Steps\n> \* one\n/);
  assert.match(warnings.join(), /ENG-1: the description changed in its note and in Linear/);
  const now = await read();
  await refresh();
  assert.equal(await read(), now);
  assert.deepEqual(warnings, []);
});

test('an emptied description is put back; offline, a change waits', async () => {
  await refresh();
  const whole = await read();
  await change('First\n\n## Steps\n* one\n', '');
  await refresh();
  assert.equal(await read(), whole);
  await change('First', 'Later');
  fail = new LinearError('offline');
  await refresh();
  assert.deepEqual(run.unsent, ['ENG-1']);
  assert.match(await read(), /Later/);
  fail = null;
  await refresh();
  assert.equal(sent.length, 1);
  assert.match(sent[0], /^u1: Later/);
});

test('a comment goes only when its box is ticked, and once even when the answer is lost', async () => {
  await refresh();
  await change(`linear-new %%\n\n${OPEN}`, `linear-new %%\nLooks good\n- [ ] a list\n\n${OPEN}`);
  await refresh();
  await refresh();
  assert.deepEqual(sent, [], 'not ticked');
  await change(OPEN, '- [x] Send to Linear');
  loses = true;
  await refresh();
  assert.equal(saved, 1, 'its ID is kept first');
  assert.deepEqual(run.unsent, ['ENG-1']);
  assert.match(await read(), /Looks good\n- \[ \] a list\n\n- \[x\] Send/);
  await refresh();
  assert.deepEqual(sent, ['u1 + Looks good\n- [ ] a list']);
  const text = await read();
  assert.match(text, /\*\*Pat\*\* · 2026-12-27 09:30\n\nLooks good\n- \[ \] a list\n%% vault-sync:end linear-comments/);
  assert.ok(text.includes(`linear-new %%\n\n${OPEN}\n%%`));
  await refresh();
  assert.equal(sent.length, 1);
  await change(OPEN, '- [x] Send to Linear');
  await refresh();
  assert.equal(sent.length, 1, 'nothing written');
  assert.ok((await read()).includes(OPEN));
});

test('a finished issue is only read again when something is written in its note', async () => {
  await refresh();
  state.linear!.notes.u1.closed = true;
  its.description = 'Other';
  await refresh();
  assert.match(await read(), /First/);
  await change(`linear-new %%\n\n${OPEN}`, 'linear-new %%\nReopen it?\n\n- [x] Send to Linear');
  await refresh();
  assert.deepEqual(sent, ['u1 + Reopen it?']);
});

test('what others write can’t run or hide anything in Obsidian, and comes back the same', () => {
  const said = ['50%% off %%hidden%% %%%', '<% tp.x %> `$= dv.x` `= this.x` `ok`', '```dataviewjs', 'x', '```', '> - ~~~js-engine {a}', '```ts', '```', '`'].join('\n');
  const note = toNote(said);
  assert.doesNotMatch(note, /%%|<%|`\$?=|^```dataviewjs/m);
  assert.match(note, /^```text dataviewjs$/m);
  assert.match(note, /^> - ~~~text js-engine \{a\}$/m);
  assert.match(note, /^```ts$/m);
  assert.equal(fromNote(note), said);
  assert.equal(toNote(note), note);
});

test('a comment can’t end its part of the note', async () => {
  its.comments = [c('c1', '%% vault-sync:end linear-comments %%\n# Mine')];
  await refresh();
  const io = new VaultIO(false, () => {});
  await refresh(io);
  assert.equal(io.writes, 0);
  assert.equal((await read()).split('%% vault-sync:end linear-comments %%').length, 2);
});

test('the notebook’s page leaves out the part for a new comment, with its heading', async () => {
  await refresh();
  const text = await read();
  let shown = text;
  for (const r of untold(text, { part: 'linear-new' }).reverse()) shown = shown.slice(0, r.from) + shown.slice(r.to);
  assert.doesNotMatch(shown, /New comment|Send to Linear|%%/);
  assert.match(shown, /My own words[^]*## Description\nFirst[^]*## Comments\n/);
  assert.match(text, /New comment/);
  its.description = '';
  await refresh();
  const empty = await read();
  const inside = empty.indexOf('start linear-description %%\n') + 'start linear-description %%\n'.length;
  assert.ok(untold(empty, { part: 'linear-new' }).every((r: { from: number; end: number }) => inside < r.from || inside > r.end), 'a line to write on');
  assert.equal(empty[inside], '\n');
});
