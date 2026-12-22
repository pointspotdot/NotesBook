// SPDX-License-Identifier: GPL-3.0-or-later
// An artist's albums: which ones MusicBrainz lists count (a fake web), the section's lines, and when it's looked up.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { Config } from '../src/config.ts';
import { type AlbumNote, discographyLines, listenedLines, updateDiscographies } from '../src/discography.ts';
import { TEXTS } from '../src/i18n.ts';
import { lookUpDiscography, musicBrainzPace } from '../src/listening.ts';
import type { Http } from '../src/mediaDetails.ts';
import { discographyEdits } from '../src/settings/fixes.ts';
import { applyInsertions, artistTemplate } from '../src/settings/vaultRequirements.ts';
import { emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

musicBrainzPace.ms = 0;

const group = (title: string, date: string, count = 5, more: object = {}) =>
  ({ title, 'first-release-date': date, count, 'artist-credit': [{ name: 'Quartet', artist: { id: 'q1', name: 'Quartet' } }], ...more });
const other = { 'artist-credit': [{ name: 'Quartet', artist: { id: 'q2', name: 'Quartet' } }] };
/** MusicBrainz as a fake, a page at a time; a status for one that fails. */
function web(groups: any[] | number): Http & { asked: number } {
  const http = Object.assign((async (url: string) => {
    http.asked++;
    if (typeof groups === 'number') return { ok: false, status: groups, json: async () => ({}) };
    const p = new URL(url).searchParams;
    assert.match(p.get('query')!, / AND status:official /, 'no bootlegs');
    const at = Number(p.get('offset'));
    return { ok: true, status: 200, json: async () => ({ count: groups.length, 'release-groups': groups.slice(at, at + Number(p.get('limit'))) }) };
  }) as Http, { asked: 0 });
  return http;
}

test("an artist's albums: by year, only theirs and only studio ones; every page; the far better known of two artists", async () => {
  const groups = [
    group('Second', '2003-02-01'), group('First', '1999'), group('First', '1999-05-05'), group('No Date', ''),
    group('Live', '2001', 5, { 'secondary-types': ['Live'] }),
    group("Someone's", '2000', 5, { 'artist-credit': [{ name: 'Someone', artist: { id: 's', name: 'Someone' } }] }),
    group('Namesake', '2002', 1, other),
  ];
  assert.deepEqual(await lookUpDiscography('quartet', web(groups)), { found: [{ title: 'First', year: '1999' }, { title: 'Second', year: '2003' }] });
  assert.deepEqual(await lookUpDiscography('Quartet', web([group('One', '1999', 3), group('Two', '1999', 2, other)])), { ambiguous: true });
  assert.deepEqual(await lookUpDiscography('Nobody', web(groups)), { none: true });
  const many = web(Array.from({ length: 150 }, (_, i) => group(`Album ${i}`, '1999')));
  const r = await lookUpDiscography('Quartet', many);
  assert.ok('found' in r && r.found.length === 150);
  assert.equal(many.asked, 2);
});

test("the section: albums with a note are links, with status and rating; their notes that aren't listed are added", () => {
  const note = (title: string, more: Partial<AlbumNote> = {}): AlbumNote => ({ note: `Media/${title}`, title, creator: 'Quartet', status: '', rating: '', ...more });
  const albums = [{ title: 'First', year: '1999' }, { title: 'Blue *Hour*', year: '2003' }];
  assert.deepEqual(discographyLines(albums, [note('first', { status: 'listened', rating: '4' }), note('Live There', { year: '2001' })], TEXTS.en), [
    '> [!abstract]+ 💿 Discography · 3 albums',
    '> - **1999** · [[Media/first|First]] · *listened* · ⭐⭐⭐⭐',
    '> - **2001** · [[Media/Live There|Live There]]',
    '> - **2003** · Blue \\*Hour\\*',
  ]);
  assert.match(discographyLines(Array.from({ length: 21 }, (_, i) => ({ title: `A${i}`, year: '1999' })), [], TEXTS.pt)[0], /^> \[!abstract\]- 💿 Discografia · 21 álbuns$/, 'a long one starts folded');
  assert.deepEqual(discographyLines([], [], TEXTS.en), []);
});

test('each refresh: the albums in the note; kept for a month, busy asked again next time; a note without the section left alone', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-discography-'));
  try {
    const roles = { ...DEFAULT_ROLES, mediaFolder: 'Media', mediaHub: 'Media/Media.md', mediaTemplate: 'Templates/Media.md' };
    const config = { vaultPath: vault, vault: roles, language: 'en' } as unknown as Config;
    await fs.mkdir(path.join(vault, 'Media'));
    const file = path.join(vault, 'Media', 'Quartet.md');
    await fs.writeFile(file, artistTemplate(TEXTS.en).replace('{{title}}', 'Quartet'));
    const plain = '---\ntype: artist\n---\n# Someone\n';
    await fs.writeFile(path.join(vault, 'Media', 'Someone.md'), plain);
    await fs.writeFile(path.join(vault, 'Media', 'Quartet - First.md'), '---\ntype: music\ncreator: Quartet\nstatus: listening\n---\n');
    const ctx = { config, io: new VaultIO(false, () => {}), log: { info: () => {}, warn: () => {} }, state: emptyState(), now: new Date(2026, 11, 1) } as unknown as Parameters<typeof updateDiscographies>[0];
    const read = () => fs.readFile(file, 'utf8');

    await updateDiscographies(ctx, web(503));
    assert.match(await read(), /1 album\n> - \[\[Media\/Quartet - First\|First\]\] · \*listening\*\n/, 'busy: the ones with a note, for now');
    const first = web([group('First', '1999')]);
    await updateDiscographies(ctx, first);
    assert.match(await read(), /1 album\n> - \*\*1999\*\* · \[\[Media\/Quartet - First\|First\]\] · \*listening\*\n%% vault-sync:end/);
    await updateDiscographies(ctx, first);
    assert.equal(first.asked, 1, 'kept');
    ctx.now = new Date(2027, 0, 5);
    await updateDiscographies(ctx, web(503));
    assert.match(await read(), /\*\*1999\*\*/, 'busy: what it had stays');
    await updateDiscographies(ctx, web([group('First', '1999'), group('New', '2027-01-02')]));
    assert.match(await read(), /> - \*\*2027\*\* · New\n/);
    assert.equal(await fs.readFile(path.join(vault, 'Media', 'Someone.md'), 'utf8'), plain);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});

test("an artist's days: the ones that list them, or an album of theirs, named beside it", async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-listened-'));
  try {
    const roles = { ...DEFAULT_ROLES, mediaFolder: 'Media', mediaHub: 'Media/Media.md', mediaTemplate: 'Templates/Media.md', dailyFolder: 'Daily', dailyFormat: 'YYYY/DD-MM-YYYY' };
    const config = { vaultPath: vault, vault: roles, language: 'en' } as unknown as Config;
    const write = async (rel: string, text: string) => {
      await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
      await fs.writeFile(path.join(vault, rel), text);
    };
    await write('Media/Quartet.md', artistTemplate(TEXTS.en).replace('{{title}}', 'Quartet'));
    await write('Media/First.md', '---\ntype: music\ncreator: "[[Quartet]], Someone"\n---\n');
    await write('Media/Other.md', '---\ntype: music\ncreator: Quartets\n---\n');
    await write('Daily/2026/01-12-2026.md', '---\nlistening:\n  - "[[Quartet]]"\n---\n');
    await write('Daily/2026/03-12-2026.md', '---\nlistening:\n  - "[[Media/First|the first]]"\n  - "[[Quartet]]"\n---\n');
    await write('Daily/2026/04-12-2026.md', '---\nlistening:\n  - "[[Other]]"\n  - Quartet\n---\n');
    await write('Daily/2026/notes.md', '---\nlistening:\n  - "[[Quartet]]"\n---\n');
    const ctx = { config, io: new VaultIO(false, () => {}), log: { info: () => {}, warn: () => {} }, state: emptyState(), now: new Date(2026, 11, 5) } as unknown as Parameters<typeof updateDiscographies>[0];
    await updateDiscographies(ctx, web([]));
    const text = await fs.readFile(path.join(vault, 'Media', 'Quartet.md'), 'utf8');
    assert.ok(text.includes('## 📅 Days\n%% vault-sync:start listened %%\n- [[Daily/2026/03-12-2026|2026-12-03]] · [[Media/First|First]]\n- [[Daily/2026/01-12-2026|2026-12-01]]\n%% vault-sync:end listened %%\n'), text);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
  const many = Array.from({ length: 23 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, note: `Daily/${i}`, albums: [] }));
  const lines = listenedLines(many, TEXTS.en);
  assert.equal(lines.length, 21);
  assert.equal(lines[20], '- *and 3 more*');
});

test("the Fix for an artist's older note: the section under its card, or both", () => {
  const card = '%% vault-sync:start card %%\n%% vault-sync:end card %%';
  const albums = '%% vault-sync:start discography %%\n%% vault-sync:end discography %%';
  const note = (body: string) => `---\ntype: artist\n---\n# Quartet\n${body}\nMine.\n`;
  const fix = (text: string) => applyInsertions(text, discographyEdits(text));
  assert.equal(fix(note(card)), note(`${card}\n\n${albums}`));
  assert.equal(fix(note('')), note(`${card}\n\n${albums}\n`));
  assert.equal(fix(note(albums)), note(albums), 'there already');
});
