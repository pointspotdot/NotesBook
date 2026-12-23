// SPDX-License-Identifier: GPL-3.0-or-later
// TTRPGs: the dated notes that link to a game are its sessions, on its card and in the monthly and yearly reviews.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { TEXTS } from '../src/i18n.ts';
import { createListedMedia } from '../src/listedMedia.ts';
import { monthPeriod, renderPeriodReview } from '../src/periodReview.ts';
import { inProgress } from '../src/projects.ts';
import { mediaCardFiles } from '../src/settings/fixes.ts';
import { liveplayTemplate } from '../src/settings/vaultRequirements.ts';
import { gameSessions, periodSessions, ttrpgCardLines, ttrpgNotes, updateTtrpgCards } from '../src/ttrpg.ts';
import { readProperty } from '../src/vault/frontmatter.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let config: Config;
const io = () => new VaultIO(false, () => {});
const write = async (rel: string, text: string) => {
  const f = path.join(vault, ...rel.split('/'));
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, text);
};
const read = (rel: string) => fs.readFile(path.join(vault, ...rel.split('/')), 'utf8');
const CARD = '%% vault-sync:start card %%\n%% vault-sync:end card %%\n';

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-ttrpg-'));
  config = {
    vaultPath: vault, language: 'en',
    vault: { ...DEFAULT_ROLES, mediaFolder: 'Media', mediaHub: 'Media/Media.md', mediaTemplate: 'Templates/Media.md', dailyFolder: 'Daily', templatesFolder: 'Templates' },
  } as unknown as Config;
  await write('Media/Games/Moonfall.md', `---\ntype: ttrpg\ngenre: fantasy\n---\n# Moonfall\n${CARD}`);
  await write('Media/Games/One Shot.md', '---\ntype: ttrpg\n---\n# One Shot\n');
  await write('Media/Books/Dune.md', '---\ntype: book\n---\n# Dune\n');
  // Sessions: by the name's date, by a date property, by a daily note's media; the same day once, its own note first.
  await write('Sessions/2026-11-03 Session 1.md', 'We met at the inn. [[Moonfall]]\n');
  await write('Sessions/Session 2.md', '---\ndate: 2026-11-17\n---\nThe tower. [[Media/Games/Moonfall|the campaign]]\n');
  await write('Daily/2026-11-17.md', '---\nmedia: ["[[Moonfall]]"]\n---\n');
  await write('Daily/2026-12-01.md', '---\nmedia: ["[[Moonfall]]", "[[One Shot]]"]\n---\n');
  // Not sessions: no date; a link only in NotesBook's own section; the template.
  await write('Notes/Ideas.md', 'More [[Moonfall]] ideas\n');
  await write('Daily/2026-12-02.md', '%% vault-sync:start agenda %%\n> - [[Media/Games/Moonfall|Moonfall]] · *playing*\n%% vault-sync:end agenda %%\n');
  await write('Templates/2026-01-01 Session.md', '[[Moonfall]]\n');
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

test("a game's sessions: dated notes that link to it, one a day, its own note before the daily one", async () => {
  const games = await ttrpgNotes(config, io());
  assert.deepEqual(games.map((g) => g.rel), ['Media/Games/Moonfall.md', 'Media/Games/One Shot.md']);
  const [moonfall, oneShot] = await gameSessions(config, io(), games);
  assert.deepEqual(moonfall.sessions, [
    { date: '2026-11-03', note: 'Sessions/2026-11-03 Session 1' },
    { date: '2026-11-17', note: 'Sessions/Session 2' },
    { date: '2026-12-01', note: 'Daily/2026-12-01' },
  ]);
  assert.deepEqual(oneShot.sessions, [{ date: '2026-12-01', note: 'Daily/2026-12-01' }]);
});

test("the card: genre, how many, first and last, the latest first; none yet says how; the card Fix covers TTRPGs", async () => {
  await updateTtrpgCards({ config, io: io(), log: { info() {}, warn() {} } as any });
  const text = await read('Media/Games/Moonfall.md');
  assert.ok(text.includes([
    '> [!info]+ 🎲 TTRPG',
    '> **Genre:** fantasy',
    '> **Sessions:** 3 · **First:** 2026-11-03 · **Last:** 2026-12-01',
    '>',
    '> - **2026-12-01** · [[Daily/2026-12-01|2026-12-01]]',
    '> - **2026-11-17** · [[Sessions/Session 2|Session 2]]',
    '> - **2026-11-03** · [[Sessions/2026-11-03 Session 1|2026-11-03 Session 1]]',
  ].join('\n')), text);
  const none = ttrpgCardLines('---\ntype: ttrpg\n---\n', { note: 'X', name: 'X', sessions: [] }, TEXTS.en);
  assert.deepEqual(none, ['> [!info]+ 🎲 TTRPG', '> *No sessions yet: a note with a date that links here counts as one.*']);
  const many = ttrpgCardLines('', { note: 'X', name: 'X', sessions: Array.from({ length: 12 }, (_, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, note: `S/${i}` })) }, TEXTS.en);
  assert.equal(many.at(-1), '> - *and 2 more*');
  assert.deepEqual((await mediaCardFiles(config)).map((f) => f.path).sort(), ['Media/Books/Dune.md', 'Media/Games/One Shot.md']);
});

test('the reviews: the sessions played in the period, by game, most first; none, no part', async () => {
  const november = await periodSessions(monthPeriod('2026-11').dates, config, io());
  assert.deepEqual(november, [{ note: 'Media/Games/Moonfall', name: 'Moonfall', count: 2 }]);
  const base = { habits: [], projects: { started: [], finished: [], inProgress: 0 }, media: [] };
  const lines = renderPeriodReview(monthPeriod('2026-11'), { ...base, sessions: november }, 'en');
  const at = lines.indexOf('> [!example|sessions] 🎲 Sessions played · 2 sessions');
  assert.ok(at > 0, lines.join('\n'));
  assert.equal(lines[at + 1], '> - [[Media/Games/Moonfall|Moonfall]] · 2 sessions');
  assert.ok(!renderPeriodReview(monthPeriod('2026-11'), { ...base, sessions: [] }, 'en').some((l) => l.includes('Sessions played')));
});

test('a liveplay from the template: watching, in both languages; neither a session played nor a project', async () => {
  for (const t of Object.values(TEXTS)) {
    const text = liveplayTemplate(t);
    assert.equal(readProperty(text, 'type'), 'liveplay');
    assert.equal(readProperty(text, 'status'), t.mediaStatus.now[1]);
    assert.ok(!inProgress(text));
    await write('RPG/Moonfall/Liveplays/The Long Night.md', text.replace('system: ', 'system: "[[Moonfall]]"').replaceAll('{{date:YYYY-MM-DD}}', '2026-12-05'));
    const [moonfall] = await gameSessions(config, io(), await ttrpgNotes(config, io()));
    assert.equal(moonfall.sessions.length, 3);
  }
});

test("a liveplay in the day's watching list keeps its own note: no media note is made for it", async () => {
  await write('RPG/Moonfall/Liveplays/The Long Night.md', liveplayTemplate(TEXTS.en));
  await write('Daily/2026-12-05.md', '---\nwatching: ["[[The Long Night]]"]\n---\n');
  const listing = async () => (await fs.readdir(path.join(vault, 'Media'), { recursive: true })).sort();
  const before = await listing();
  // The daily notes' format is the default one here: checked, so the test can't pass by not finding the note.
  config.vault.dailyFormat = 'YYYY-MM-DD';
  const http = async () => assert.fail('nothing to look up');
  const ctx = { config, io: io(), log: { info() {}, warn() {} } as any, now: new Date(2026, 11, 5) };
  await createListedMedia(ctx, '2026-12-05', http as any);
  assert.deepEqual(await listing(), before);
  // Without its note, the same link does make one.
  await fs.rm(path.join(vault, 'RPG'), { recursive: true });
  await createListedMedia(ctx, '2026-12-05', (async () => ({ ok: false, status: 500, json: async () => ({}) })) as any);
  assert.equal((await listing()).length, before.length + 1);
});
