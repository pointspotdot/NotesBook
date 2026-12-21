// SPDX-License-Identifier: GPL-3.0-or-later
// A review's conflict copy: its ticks come back to the note, and the copy leaves the vault.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { mergeConflict, mergeReviewConflicts } from '../src/reviewConflicts.ts';
import { VaultIO } from '../src/vault/io.ts';

const review = (summary: string[], boxes: string[]) =>
  ['# 2026-W51 Review', '', '%% vault-sync:start review %%', ...summary, '%% vault-sync:end review %%', '', ...boxes, ''].join('\n');
const BOXES = ['- [ ] Inbox: empty it', '- [ ] Look at the Habits', '> - [ ] In a callout'];

test("a copy's ticks and Update fields come into the note; its summary, older than the note's, doesn't", () => {
  const note = review(['### 📥 Inboxes · 0 notes', '- [[Projects/Scarf|Scarf]] · 45 days without changes', '  - Update: ', '  - [ ] Pause'], BOXES);
  const copy = review(['### 📥 Inboxes · 1 note', '- [[Projects/Scarf|Scarf]] · 45 days without changes', '  - Update: Row 50', '  - [x] Pause'], ['- [x] Inbox: empty it', '- [ ] Look at the Habits', '> - [x] In a callout']);
  const { text, more } = mergeConflict(note, copy);
  assert.equal(more, false);
  assert.equal(text, review(['### 📥 Inboxes · 0 notes', '- [[Projects/Scarf|Scarf]] · 45 days without changes', '  - Update: Row 50', '  - [x] Pause'], ['- [x] Inbox: empty it', '- [ ] Look at the Habits', '> - [x] In a callout']));
});

test('a box ticked only in the note stays ticked; nothing to bring: null', () => {
  const note = review([], ['- [x] Inbox: empty it', '- [ ] Look at the Habits']);
  assert.deepEqual(mergeConflict(note, review(['older'], ['- [ ] Inbox: empty it', '- [ ] Look at the Habits'])), { text: null, more: false });
});

test('a line of yours only in the copy: it says so, so the copy is kept', () => {
  const note = review([], BOXES);
  const copy = review([], [...BOXES, 'Remember to call the bookshop']);
  assert.equal(mergeConflict(note, copy).more, true);
});

test("each refresh: the reviews' conflict copies are merged and moved out of the vault, unless they hold more", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-conflicts-'));
  const vault = path.join(dir, 'vault');
  const reviews = path.join(vault, 'Reviews');
  await fs.mkdir(reviews, { recursive: true });
  const note = path.join(reviews, '2026-W51 Review.md');
  await fs.writeFile(note, review(['new'], BOXES));
  await fs.writeFile(path.join(reviews, '2026-W51 Review.sync-conflict-20261220-230120-ABCDEFG.md'), review(['old'], ['- [x] Inbox: empty it', '- [ ] Look at the Habits', '> - [ ] In a callout']));
  await fs.writeFile(path.join(reviews, '2026-W50 Review.md'), review([], BOXES));
  await fs.writeFile(path.join(reviews, '2026-W50 Review.sync-conflict-20261213-100000-ABCDEFG.md'), review([], [...BOXES, 'my own line']));
  const config = { vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', vault: { reviewsFolder: 'Reviews' } } as any;
  const warnings: string[] = [];
  await mergeReviewConflicts({ config, io: new VaultIO(false, () => {}), log: { info() {}, warn() {} } as any }, warnings);

  assert.match(await fs.readFile(note, 'utf8'), /^- \[x\] Inbox: empty it$/m);
  assert.deepEqual((await fs.readdir(reviews)).sort(), ['2026-W50 Review.md', '2026-W50 Review.sync-conflict-20261213-100000-ABCDEFG.md', '2026-W51 Review.md']);
  assert.deepEqual(await fs.readdir(path.join(dir, 'state', 'conflict-copies')), ['2026-W51 Review.sync-conflict-20261220-230120-ABCDEFG.md']);
  assert.deepEqual(warnings, ['Conflict copy: 2026-W50 Review.sync-conflict-20261213-100000-ABCDEFG.md']);
});
