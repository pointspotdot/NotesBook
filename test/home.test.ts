// SPDX-License-Identifier: GPL-3.0-or-later
// The Home note role: what the Fix creates, and its link to today's note kept current.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { homeNoteText, updateHome } from '../src/home.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';
import { PT_LAYOUT } from './helpers.ts';

let vault: string;
let logged: string[];
const log = { info: (m: string) => logged.push(m), warn: (m: string) => logged.push(m) };
beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-home-'));
  logged = [];
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});
const home = (rel = 'Home.md') => path.join(vault, rel);

test("the Home the Fix creates: today's note, the inbox (an Obsidian search: folders can't be linked), the habits note, the review, media, on this day", () => {
  const text = homeNoteText({ vaultPath: 'C:/x/My Vault', vault: DEFAULT_ROLES, language: 'en' });
  assert.equal(
    text,
    [
      '# Home',
      '',
      '%% vault-sync:start home %%',
      "- [Today's note](obsidian://daily?vault=My%20Vault)",
      '%% vault-sync:end home %%',
      '- [Inbox](obsidian://search?vault=My%20Vault&query=path%3A%22Inbox%22)',
      '- [[Habits|Habits]]',
      '- [Reviews](obsidian://search?vault=My%20Vault&query=path%3A%22Reviews%22)',
      '- [[Media/Media|Media]]',
      '',
      '![[Media#▶️ Now]]',
      '',
      '## My accounts',
      '![[Media#My accounts]]',
      '',
      '## On this day',
      '```dataview',
      'LIST FROM "Daily"',
      'WHERE file.day AND file.day.month = date(today).month AND file.day.day = date(today).day AND file.day.year < date(today).year',
      'SORT file.day DESC',
      '```',
      '',
    ].join('\n'),
  );
  // Without the review and media (off in the example layout): neither is linked. In Portuguese.
  // A vault name with parentheses is encoded, so the Markdown link doesn't end early.
  const mine = homeNoteText({ vaultPath: 'C:/x/Notes (mine)', vault: PT_LAYOUT, language: 'pt' });
  assert.match(mine, /^# 🏠 Home\n/);
  assert.match(mine, /\n- \[Nota de hoje\]\(obsidian:\/\/daily\?vault=Notes%20%28mine%29\)\n/);
  assert.match(mine, /\n- \[\[50 📔 Diário\/📉 Hábitos\|📉 Hábitos\]\]\n\n## Neste dia\n```dataview\nLIST FROM "50 📔 Diário"\n/);
});

test("an older Home's link to the day's note becomes Obsidian's daily action (made from the template on the phone too); the rest is left as written", async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: DEFAULT_ROLES };
  const older = "# Home\n\n%% vault-sync:start home %%\n- [[Daily/2026-12-01|Today's note]]\n%% vault-sync:end home %%\nescrito por mim\n";
  await fs.writeFile(home(), older);
  await updateHome({ config: c as any, io, log }, '2026-12-02');
  const text = await fs.readFile(home(), 'utf8');
  const name = encodeURIComponent(path.basename(vault));
  assert.equal(text, `# Home\n\n%% vault-sync:start home %%\n- [Today's note](obsidian://daily?vault=${name})\n%% vault-sync:end home %%\nescrito por mim\n`);
  const { mtimeMs } = await fs.stat(home());
  await updateHome({ config: c as any, io, log }, '2026-12-02');
  assert.equal((await fs.stat(home())).mtimeMs, mtimeMs, 'unchanged: not written');
  assert.equal(logged.length, 1);
});

test('a Home without the markers, or no Home, is never written', async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: PT_LAYOUT };
  await updateHome({ config: c as any, io, log }, '2026-12-02');
  await assert.rejects(fs.stat(home('🏠 Home.md')), 'not created');
  await fs.writeFile(home('🏠 Home.md'), '# 🏠 Home\n\n[[50 📔 Diário/2026/12/2026-12-01]]\n');
  await updateHome({ config: c as any, io, log }, '2026-12-02');
  assert.equal(await fs.readFile(home('🏠 Home.md'), 'utf8'), '# 🏠 Home\n\n[[50 📔 Diário/2026/12/2026-12-01]]\n');
  assert.deepEqual(logged, []);
});

test("a hand-written Home's media section is filled from what you're on; nothing else changes; emptied when you're on nothing", async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, language: 'en' };
  const mine = '# My home\n\n> [!tip] Today\n\n%% vault-sync:start media %%\n%% vault-sync:end media %%\n\nwritten by me\n';
  await fs.writeFile(home(), mine);
  let asked = 0;
  const media = async () => (asked++, { total: 2, shown: [
    { note: 'Media/Dune', name: 'Dune', status: 'reading', cover: 'https://example.com/dune.jpg', start: '2026-11-25' },
    { note: 'Media/Hades', name: 'Hades', status: 'playing' },
  ] });
  await updateHome({ config: c as any, io, log }, '2026-12-02', media);
  assert.equal(await fs.readFile(home(), 'utf8'), [
    '# My home', '', '> [!tip] Today', '',
    '%% vault-sync:start media %%',
    '> [!quote] 🎬 Reading, watching, playing · 2',
    '> | ![\\|80](https://example.com/dune.jpg) |  |',
    '> |:-:|:-:|',
    '> | **[[Media/Dune\\|Dune]]**<br>*reading* · 7 days | **[[Media/Hades\\|Hades]]**<br>*playing* |',
    '%% vault-sync:end media %%', '', 'written by me', '',
  ].join('\n'));
  await updateHome({ config: c as any, io, log }, '2026-12-02', async () => ({ total: 0, shown: [] }));
  assert.equal(await fs.readFile(home(), 'utf8'), mine);
  // A Home without the media section isn't asked about media.
  await fs.writeFile(home(), '# Plain\n');
  await updateHome({ config: c as any, io, log }, '2026-12-02', media);
  assert.equal(asked, 1);
});

test("a Home's projects section is filled with the projects in progress; emptied when none is", async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, language: 'en' };
  const mine = '# My home\n\n%% vault-sync:start projects %%\n%% vault-sync:end projects %%\n';
  await fs.writeFile(home(), mine);
  const projects = async () => [
    { note: 'Crafts/Scarf', name: 'Scarf', leftOff: ['Row 12'], changed: new Date(), lastUpdate: { date: '2026-12-17', text: 'Started' } },
  ];
  await updateHome({ config: c as any, io, log }, '2026-12-19', undefined, projects as any);
  const text = await fs.readFile(home(), 'utf8');
  assert.match(text, /%% vault-sync:start projects %%\n> \[!\w+\][^\n]*Projects in progress · 1\n> - \[\[Crafts\/Scarf\|Scarf\]\]\n>   - \*Last update:\* 17 Dec · Started\n>   - Row 12\n%% vault-sync:end projects %%\n$/);
  await updateHome({ config: c as any, io, log }, '2026-12-19', undefined, async () => []);
  assert.equal(await fs.readFile(home(), 'utf8'), mine);
});
