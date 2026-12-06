// SPDX-License-Identifier: GPL-3.0-or-later
// Media: the roles, what the vault needs (the media property, the Dataview blocks), and the vault check's ℹ️ for
// titles without a note.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, validateConfig } from '../src/config.ts';
import { checkVault } from '../src/settings/vaultCheck.ts';
import { analyse, mediaBlocks, noteRequirements, plannedInsertions } from '../src/settings/vaultRequirements.ts';
import { myRoles, ptHabits } from './helpers.ts';

const MEDIA = { mediaFolder: '70 🎬 Media', mediaHub: '70 🎬 Media/🎬 Media.md', mediaTemplate: '80 🧩 Templates/Media.md', peopleFolder: '60 👥 Pessoas' };
let vault: string;
let config: Config;

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-media-'));
  await fs.mkdir(path.join(vault, '.obsidian'));
  config = { vaultPath: vault, vault: { ...myRoles(), ...MEDIA }, habits: ptHabits(), taskLists: [], accounts: [] } as unknown as Config;
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

const write = async (rel: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
  await fs.writeFile(path.join(vault, rel), text);
};
const req = (id: string) => noteRequirements(config).find((r) => r.id === id)!;

test('the media roles: off when left out; a folder needs the hub and the template', () => {
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  const off = validateConfig({ ...base, vault: {} }).config!.vault;
  assert.deepEqual([off.mediaFolder, off.mediaHub, off.mediaTemplate, off.peopleFolder], ['', '', '', '']);
  const on = validateConfig({ ...base, vault: MEDIA }).config!.vault;
  assert.deepEqual([on.mediaFolder, on.mediaHub, on.mediaTemplate, on.peopleFolder], Object.values(MEDIA));
  assert.deepEqual(validateConfig({ ...base, vault: { mediaFolder: 'Media' } }).errors.map((e) => e.field), ['vault.mediaHub', 'vault.mediaTemplate']);
});

test('with media on, the daily template needs a media list property, and nothing about media without it', () => {
  assert.ok(req('daily-template').properties.some((p) => p.key === 'media' && p.value === '[]'));
  config.vault.mediaFolder = '';
  assert.ok(!req('daily-template').properties.some((p) => p.key === 'media'));
  assert.equal(noteRequirements(config).find((r) => r.id.startsWith('media')), undefined);
});

test("a title's note lists its days and the people linked on them; the hub, this week's and this month's", () => {
  const { days, week, month } = mediaBlocks(config.vault);
  assert.deepEqual(days.lines, [
    '',
    '## 📅 Dias',
    '```dataview',
    'TABLE WITHOUT ID file.link AS "Dia", filter(file.outlinks, (l) => startswith(meta(l).path, "60 👥 Pessoas/")) AS "Com quem"',
    'FROM "50 📔 Diário"',
    'WHERE contains(media, this.file.link)',
    'SORT file.day ASC',
    '```',
  ]);
  assert.ok(week.lines.includes('WHERE media AND file.day >= date(today) - dur(6 days)'));
  assert.ok(month.lines.includes('WHERE media AND file.day.year = date(today).year AND file.day.month = date(today).month'));
  assert.match(mediaBlocks({ ...config.vault, peopleFolder: '' }).days.lines[3], /filter\(file\.outlinks, \(l\) => !contains\(media, l\)\) AS "Com quem"/, 'no people folder: the other links');
});

test("the fix adds the block at the end of the user's Media template, once", () => {
  const mine = '---\ntipo: \nestado: quero\n---\n# {{title}}\n\n## O que achei\n';
  const r = req('media-template');
  assert.equal(analyse(r, mine).missingBlocks.length, 1);
  const [x] = plannedInsertions(r, mine, { blocks: true })!;
  const fixed = mine.slice(0, x.at) + x.text + mine.slice(x.at);
  assert.ok(fixed.startsWith(mine + '\n## 📅 Dias\n```dataview\n'), fixed);
  assert.equal(analyse(r, fixed).missingBlocks.length, 0);
  assert.equal(plannedInsertions(r, fixed, { blocks: true }), null);
  // A hub that doesn't exist is created with the accounts' markers and both blocks.
  assert.match(req('media-hub').create!, /^# 🎬 Media\n\n## As minhas contas\n%% vault-sync:start accounts %%\n%% vault-sync:end accounts %%\n\n## 📅 Esta semana\n```dataview\n[\s\S]*\n## 🗓️ Este mês\n```dataview\n/);
});

test('the vault check lists media links without a note, as information', async () => {
  await write('50 📔 Diário/2026/12/2026-12-05.md', '---\nmedia:\n  - "[[Dune]]"\n  - "[[Severance|a série]]"\n  - Podcast\n---\n');
  await write('50 📔 Diário/2026/12/2026-12-06.md', '---\nmedia: ["[[Dune]]", "[[70 🎬 Media/Livros/Arrival]]"]\n---\n');
  await write('70 🎬 Media/Filmes/Dune.md', '');
  await write('00 📥 Inbox/x.md', '---\nmedia: ["[[Fora do diário]]"]\n---\n');
  const item = (await checkVault(config)).find((i) => /media/i.test(i.title) && i.title.includes('note'))!;
  assert.equal(item.status, 'info');
  assert.equal(item.title, "2 titles in the daily notes' media have no note yet");
  assert.match(item.detail!, /^Severance, 70 🎬 Media\/Livros\/Arrival\. /);
  await write('70 🎬 Media/Séries/Severance.md', '');
  await write('70 🎬 Media/Livros/Arrival.md', '');
  assert.equal((await checkVault(config)).find((i) => /media/i.test(i.title) && i.title.includes('note'))!.status, 'ok');
});
