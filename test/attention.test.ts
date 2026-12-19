// SPDX-License-Identifier: GPL-3.0-or-later
// What needs attention: the items (levels, stable ids, kinds turned off), this week's review, and what the phone gets.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { attentionItems, attentionLevel, pendingReview, phoneAttention } from '../src/attention.ts';

import { VaultIO } from '../src/vault/io.ts';
import { writeNotesbookFile } from '../src/vault/notesbookFile.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';
import { ptHabits } from './helpers.ts';

let vault: string;
beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-attention-'));
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

const phone = (stuck: boolean, stale: boolean, background?: boolean) => ({
  status: { found: true, stale, background },
  files: { stuck },
  staleHours: 12,
  filesStaleHours: 6,
});

test('the items, most urgent first: red, then amber, then blue; each opens its note or screen', () => {
  const items = attentionItems({
    lastError: 'vault folder missing',
    warnings: ['calendário "Clube" não foi lido'],
    accountStates: [{ key: 'personal', state: 'connected' }, { key: 'work', state: 'permission' }],
    phone: phone(true, true, true),
    review: 'Reviews/2026-W49 Revisão.md',
    vaultProblems: ['Dataview is not installed'],
    off: [],
  });
  assert.deepEqual(items.map((i) => [i.kind, i.level]), [
    ['refreshFailed', 'red'],
    ['signIn', 'amber'],
    ['warnings', 'amber'],
    ['phoneFiles', 'amber'],
    ['vaultCheck', 'amber'],
    ['review', 'blue'],
  ]);
  assert.equal(attentionLevel(items), 'red');
  assert.equal(items[1].id, 'account:work=permission');
  assert.deepEqual(items[1].open, { screen: 'accounts' });
  assert.deepEqual(items[5].open, { note: 'Reviews/2026-W49 Revisão.md' });
  assert.match(items[3].text, /over 6 hours: on the phone, tap Open Home in the NotesBook app/);
  assert.equal(attentionLevel([]), null);
});

test('ids stay the same while nothing changes (one balloon each), and change with what they say', () => {
  const input = { lastError: null, warnings: ['a'], accountStates: [], vaultProblems: ['x', 'y'], off: [] };
  const a = attentionItems(input);
  assert.deepEqual(attentionItems({ ...input, vaultProblems: ['y', 'x'] }).map((i) => i.id), a.map((i) => i.id), 'order of problems does not matter');
  assert.notEqual(attentionItems({ ...input, warnings: ['b'] })[0].id, a[0].id);
  assert.notEqual(attentionItems({ ...input, vaultProblems: ['x'] })[1].id, a[1].id);
});

test("the phone: files stuck comes first; the app's last sync only when the files aren't stuck, and not with background sync off", () => {
  const base = { lastError: null, warnings: [], accountStates: [], off: [] };
  assert.deepEqual(attentionItems({ ...base, phone: phone(true, true, true) }).map((i) => i.id), ['phone-files']);
  assert.deepEqual(attentionItems({ ...base, phone: phone(false, true, true) }).map((i) => i.id), ['phone-sync']);
  assert.deepEqual(attentionItems({ ...base, phone: phone(false, true, false) }).map((i) => i.id), []);
  assert.deepEqual(attentionItems({ ...base, phone: phone(false, false, true) }).map((i) => i.id), []);
});

test('a kind turned off on the Notifications screen is left out', () => {
  const items = attentionItems({
    lastError: null, warnings: ['a'], accountStates: [{ key: 'p', state: 'signin' }], review: 'R.md', off: ['warnings', 'review'],
  });
  assert.deepEqual(items.map((i) => i.kind), ['signIn']);
});

test("this week's review: from Sunday 06:00 to the end of Monday, while a box is still to tick", async () => {
  const c = { vaultPath: vault, vault: { ...DEFAULT_ROLES, reviewsFolder: 'Reviews' } };
  await fs.mkdir(path.join(vault, 'Reviews'));
  const note = path.join(vault, 'Reviews', '2026-W49 Revisão.md');
  const sunday = (h: number) => new Date(2026, 11, 6, h);
  assert.equal(await pendingReview(c, sunday(10)), undefined, 'no note yet');
  await fs.writeFile(note, '# 2026-W49 Revisão\n\n## Checklist\n- [x] Inbox\n- [ ] Tarefas\n');
  assert.equal(await pendingReview(c, sunday(10)), 'Reviews/2026-W49 Revisão.md');
  assert.equal(await pendingReview(c, sunday(5)), undefined, 'before 06:00');
  assert.equal(await pendingReview(c, new Date(2026, 11, 7, 23)), 'Reviews/2026-W49 Revisão.md', 'Monday');
  assert.equal(await pendingReview(c, new Date(2026, 11, 8, 9)), undefined, 'Tuesday');
  await fs.writeFile(note, '# 2026-W49 Revisão\n\n- [x] Inbox\n- [x] Tarefas\n');
  assert.equal(await pendingReview(c, sunday(10)), undefined, 'all ticked');
  // A stalled project's boxes, in the service's section, aren't the checklist.
  await fs.writeFile(note, '# 2026-W49 Revisão\n\n%% vault-sync:start review %%\n- [[P|P]]\n  - [ ] Pausar\n%% vault-sync:end review %%\n- [x] Inbox\n');
  assert.equal(await pendingReview(c, sunday(10)), undefined, "the section's boxes");
  assert.equal(await pendingReview({ ...c, vault: { ...c.vault, reviewsFolder: '' } }, sunday(10)), undefined, 'review off');
});

test('NotesBook.json carries the items for the phone app; a write that does not know them keeps them', async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, habits: ptHabits() };
  const items = attentionItems({ lastError: null, warnings: [], accountStates: [], phone: phone(true, true, true), review: 'Reviews/2026-W49 Revisão.md', off: [] });
  await writeNotesbookFile(c, io, phoneAttention(items));
  const read = async () => JSON.parse(await fs.readFile(path.join(vault, 'NotesBook.json'), 'utf8'));
  assert.deepEqual((await read()).attention, [
    { id: 'phone-files', kind: 'phoneFiles', level: 'amber', text: items[0].text },
    { id: 'review:Reviews/2026-W49 Revisão.md', kind: 'review', level: 'blue', text: "This week's review is ready", note: 'Reviews/2026-W49 Revisão.md' },
  ]);
  assert.equal(await writeNotesbookFile(c, io), false, 'the refresh writes without them: kept, nothing changes');
  await writeNotesbookFile(c, io, []);
  assert.equal((await read()).attention, undefined, 'nothing pending: none');
});
