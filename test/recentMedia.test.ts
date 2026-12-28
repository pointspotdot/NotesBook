// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { lastDays } from '../src/listedMedia.ts';
import { shelfPage } from '../src/notebookPlays.ts';
import { lately, LATELY } from '../src/recentMedia.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const { today, days, titles } = JSON.parse(readFileSync(new URL('./fixtures/media-recent.json', import.meta.url), 'utf8')) as
  { today: string; days: Record<string, string>; titles: { note: string; own: string[]; used: string | null }[] };

test('used lately: in the last days\' lists, or started or finished in them; as on the phone', () => {
  const used = lately(lastDays(today, LATELY).map((date) => ({ date, text: days[date] ?? '' })));
  for (const t of titles) assert.equal(used(t.note, t.own) ?? null, t.used, t.note);
});

test('a shelf says when each title was last used', async (t) => {
  const vaultPath = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-recent-'));
  t.after(() => fs.rm(vaultPath, { recursive: true, force: true }));
  const c = { vaultPath, vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', mediaFolder: 'Media' }, language: 'en' as const, stateDir: vaultPath, taskLists: [] };
  const write = async (rel: string, text: string) => {
    await fs.mkdir(path.dirname(path.join(vaultPath, rel)), { recursive: true });
    await fs.writeFile(path.join(vaultPath, rel), text);
  };
  await write('Daily/2026-03-12.md', '---\nreading:\n  - "[[Salt Roads]]"\n---\n');
  await write('Media/Salt Roads.md', '---\ntype: book\nstatus: reading\nstart: 2026-01-02\n---\n');
  await write('Media/Old One.md', '---\ntype: book\nstatus: read\nend: 2026-01-02\n---\n');
  await write('Media/Low Lanterns.md', '---\ntype: music\nstatus: listened\nstart: 2026-03-10\nend: 2026-03-10\n---\n');
  const { shelves } = await shelfPage(c, 'Media', new Date(2026, 2, 14, 12));
  assert.deepEqual(Object.fromEntries(shelves.flatMap((s) => s.items).map((i) => [i.name, i.used])), { 'Salt Roads': '2026-03-12', 'Old One': undefined, 'Low Lanterns': '2026-03-10' });
});
