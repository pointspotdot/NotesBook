// SPDX-License-Identifier: GPL-3.0-or-later
// The Inbox page: what waits in the vault's inbox and in the areas' own, together.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { readInbox, waiting } from '../src/notebookInbox.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const CLUB = '10 ✊ Community/🌳 Garden Club';
const write = async (note: string) => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), 'x');
};

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-inbox-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], vault: { ...DEFAULT_ROLES, inboxFolder: '05 📥 Inbox' } } as unknown as Config;
  for (const n of ['05 📥 Inbox/One.md', '05 📥 Inbox/Two.md', `${CLUB}/📥 Inbox/Lunch.md`, `${CLUB}/📅 Events/Open day.md`, `${CLUB}/🗣️ Meetings/First.md`, '20 🎨 Crafts/Scarf.md']) await write(n);
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('every inbox is there with where it is, and all are counted', async () => {
  const page = await readInbox(c);
  assert.deepEqual(page.own?.map((n) => n.name).sort(), ['One', 'Two']);
  assert.deepEqual(page.areas.map((a) => [a.divider, a.name, a.notes.map((n) => n.name), a.eventsIn]), [['10 ✊ Community', 'Garden Club', ['Lunch'], `${CLUB}/📅 Events`]]);
  assert.equal(await waiting(c), 3);
});

test("an empty one is left out, and a vault without an inbox of its own has only the areas'", async () => {
  await fs.rm(path.join(vault, CLUB, '📥 Inbox', 'Lunch.md'));
  assert.deepEqual((await readInbox(c)).areas, []);
  await write(`${CLUB}/📥 Inbox/Lunch.md`);
  const without = { ...c, vault: { ...c.vault, inboxFolder: '' } };
  assert.equal((await readInbox(without)).own, null);
  assert.equal(await waiting(without), 1);
});
