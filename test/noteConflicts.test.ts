// SPDX-License-Identifier: GPL-3.0-or-later
// Any note's conflict copy: joined with the note from what the PC remembers of it, or left when that isn't safe.

import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, loadConfig } from '../src/config.ts';
import { mergeNoteConflict, mergeNoteConflicts, noteVersions, rememberNotes } from '../src/noteConflicts.ts';
import { VaultIO } from '../src/vault/io.ts';

const plan = (...lines: string[]) => ['---', 'status: in progress', '---', '# Plan', ...lines, ''].join('\n');
const COPY = '.sync-conflict-20261201-142501-ABCDEFG.md';
const DAYS = ['2026-12-01'];
let dir: string;
let config: Config;
const at = (name: string) => path.join(dir, 'vault', name);
const put = async (name: string, text: string) => {
  await fs.mkdir(path.dirname(at(name)), { recursive: true });
  await fs.writeFile(at(name), text);
};
const read = (name: string) => fs.readFile(at(name), 'utf8');
const remember = () => rememberNotes({ config, io: new VaultIO(false, () => {}), now: new Date() }, DAYS);
const merge = async (dryRun = false) => {
  const warnings: string[] = [];
  const log = { info() {}, warn(m: string) { throw new Error(m); } };
  await mergeNoteConflicts({ config, io: new VaultIO(dryRun, () => {}), log } as any, DAYS, warnings);
  return warnings;
};
async function settings(extra: object = {}) {
  const file = path.join(dir, 'config.json');
  await fs.writeFile(file, JSON.stringify({
    vaultPath: at(''), stateDir: path.join(dir, 'state'), language: 'en', oauth: { clientId: 'x', clientSecret: 'y' },
    accounts: [{ key: 'personal', taskSync: true, calendars: [] }], ...extra,
  }));
  config = loadConfig(file);
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-conflicts-'));
  await fs.mkdir(at(''), { recursive: true });
  await settings();
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('both sides changed the note: whichever was kept as the note, the two are joined and the copy leaves the vault', async () => {
  const pc = plan('one, from the PC', 'two', 'three');
  const phone = plan('one', 'two', 'three', 'four, from the phone');
  for (const [kept, copy] of [[pc, phone], [phone, pc]]) {
    await put('Projects/Plan.md', plan('one', 'two', 'three'));
    await remember();
    await put('Projects/Plan.md', kept);
    await put(`Projects/Plan${COPY}`, copy);
    assert.deepEqual(await merge(), []);
    assert.equal(await read('Projects/Plan.md'), plan('one, from the PC', 'two', 'three', 'four, from the phone'));
    assert.ok(!existsSync(at(`Projects/Plan${COPY}`)));
    const saved = (name: string) => fs.readFile(path.join(dir, 'state', 'conflict-copies', name), 'utf8');
    assert.equal(await saved(`Plan${COPY}`), copy);
    assert.equal(await saved(`Plan${COPY.replace('.md', '.note-before.md')}`), kept);
    await fs.rm(path.join(dir, 'state'), { recursive: true });
  }
});

test('the phone wrote more than once before they met: nothing it wrote is lost', async () => {
  await put('Plan.md', plan('one', 'two', 'three', 'four'));
  await remember();
  await put('Plan.md', plan('one', 'two', 'three', 'four, from the PC'));
  await remember();
  await put(`Plan${COPY}`, plan('first', 'one', 'second', 'two', 'three', 'four'));
  assert.deepEqual(await merge(), []);
  assert.equal(await read('Plan.md'), plan('first', 'one', 'second', 'two', 'three', 'four, from the PC'));
});

test('the same line on both sides, or a note not remembered: both stay, and the copy is named', async () => {
  await put('Plan.md', plan('one'));
  await remember();
  await put('Plan.md', plan('one, from the PC'));
  await put(`Plan${COPY}`, plan('one, from the phone'));
  await put('New.md', 'here');
  await put(`New${COPY}`, 'there');
  await put(`Gone${COPY}`, 'its note was deleted');
  assert.deepEqual(await merge(), [`Conflict copy: Gone${COPY}`, `Conflict copy: New${COPY}`, `Conflict copy: Plan${COPY}`]);
  assert.equal(await read('Plan.md'), plan('one, from the PC'));
  assert.equal(await read(`Plan${COPY}`), plan('one, from the phone'));
  // While a copy waits, what the note was before they parted isn't forgotten.
  await remember();
  assert.deepEqual((await noteVersions(config.stateDir, 'Plan.md')).map((v) => v.text), [plan('one')]);
});

test("a copy that says the same goes; a note of yours with a computer's name isn't a copy; a dry run changes nothing", async () => {
  await put('Plan.md', plan('one'));
  await put('Plan-B.md', plan('another plan'));
  await put(`Plan${COPY}`, plan('one').replace(/\n/g, '\r\n'));
  await merge(true);
  assert.ok(existsSync(at(`Plan${COPY}`)));
  assert.deepEqual(await merge(), []);
  assert.ok(!existsSync(at(`Plan${COPY}`)));
  assert.equal(await read('Plan-B.md'), plan('another plan'));
});

test('lines both added at the same place are both kept, but in a task list they are left to you', () => {
  const base = '- [ ] one\n';
  const [pc, phone] = ['- [ ] one\n- [ ] two\n', '- [ ] one\n- [ ] three\n'];
  assert.equal(mergeNoteConflict(pc, phone, [base]), '- [ ] one\n- [ ] two\n- [ ] three\n');
  assert.equal(mergeNoteConflict(pc, phone, [base], false, true), null);
  const list = '- [ ] one\n- [ ] two\n- [ ] three\n';
  assert.equal(mergeNoteConflict(`${list}- [ ] four\n`, list.replace('[ ] one', '[x] one'), [list], false, true), '- [x] one\n- [ ] two\n- [ ] three\n- [ ] four\n');
});

test('Windows line ends are kept, and a property is never written twice', () => {
  const crlf = (s: string) => s.replace(/\n/g, '\r\n');
  assert.equal(mergeNoteConflict(crlf(plan('one', 'two', 'three!')), plan('one!', 'two', 'three'), [plan('one', 'two', 'three')]), crlf(plan('one!', 'two', 'three!')));
  assert.equal(mergeNoteConflict('---\na: 1\nrating: 3\n---\n', '---\na: 1\nrating: 4\n---\n', ['---\na: 1\n---\n']), null);
});

test('only what changed is read again; the days, the reviews and the phone app are left to others; a note gone is forgotten', async () => {
  const files = ['Plan.md', `${config.vault.phone.folder}/Log.md`, `${config.vault.dailyFolder}/2026-12-01.md`];
  for (const f of files) await put(f, 'text');
  await remember();
  assert.deepEqual(await Promise.all(files.map(async (f) => (await noteVersions(config.stateDir, f)).length)), [1, 0, 0]);
  for (let i = 0; i < 12; i++) {
    await put('Plan.md', `text ${'!'.repeat(i + 1)}`);
    await remember();
  }
  const kept = await noteVersions(config.stateDir, 'Plan.md');
  assert.equal(kept.length, 8);
  assert.equal(kept.at(-1)!.text, `text ${'!'.repeat(12)}`);
  await fs.rm(at('Plan.md'));
  await remember();
  assert.deepEqual(await noteVersions(config.stateDir, 'Plan.md'), []);
});

test('with another sync than Syncthing, nothing is remembered', async () => {
  await settings({ vaultSync: 'git' });
  await put('Plan.md', 'text');
  await remember();
  assert.ok(!existsSync(path.join(dir, 'state', 'note-versions')));
});
