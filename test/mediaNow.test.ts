// SPDX-License-Identifier: GPL-3.0-or-later
// The agenda's media callout: what you're reading, watching, playing or listening to, with covers and how long.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { patchAgenda, renderAgenda } from '../src/agenda.ts';
import type { Config } from '../src/config.ts';
import { listMediaNow } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const base = { today: '2026-12-19', now: new Date(2026, 11, 19, 8), events: [], tasks: [], kept: [], warnings: [], language: 'en' as const };

test('the in-progress callout: the media and the projects side by side, as cards, then where each project was left off', () => {
  const media = { total: 3, shown: [
    { note: 'Media/Films/Past Lives', name: 'Past Lives', status: 'watching', cover: 'https://image.tmdb.org/t/p/w342/a.jpg', start: '2026-12-19' },
    { note: 'Media/Books/Piranesi', name: 'Piranesi', status: 'reading', cover: '[[piranesi.jpg]]', start: '2026-12-07' },
    { note: 'Media/Games/Hades', name: 'Hades', status: 'playing' },
  ] };
  const changed = new Date(2026, 11, 1);
  const lines = renderAgenda({ ...base, projects: [{ note: 'P', name: 'P', leftOff: ['Row 12'], changed }], media });
  // A card each, its cover on top, its name over its status; "|" escaped in the table.
  assert.deepEqual(lines.slice(lines.indexOf('> [!quote|progress small] ⏳ In progress · 4') - 1), [
    '',
    '> [!quote|progress small] ⏳ In progress · 4',
    '> |  |  |  |  |',
    '> |:-:|:-:|:-:|:-:|',
    '> | ![\\|80](https://image.tmdb.org/t/p/w342/a.jpg)<br>**[[Media/Films/Past Lives\\|Past Lives]]**<br>*watching* · since today | ![[piranesi.jpg\\|80]]<br>**[[Media/Books/Piranesi\\|Piranesi]]**<br>*reading* · 12 days | **[[Media/Games/Hades\\|Hades]]**<br>*playing* | 🧶<br>**[[P\\|P]]**<br>*making* |',
    '>',
    '> 🧶 **[[P|P]]**',
    '> - Row 12',
  ]);
  assert.ok(!renderAgenda({ ...base, media: { total: 0, shown: [] } }).some((l) => l.includes('[!quote')), 'none: no callout');

  // Offline: the events and tasks stay; the in-progress callout is redone, older callouts of their own too.
  const older = [...lines.slice(0, lines.indexOf('> [!quote|progress small] ⏳ In progress · 4') - 1), '', '> [!example] 🧶 Projects in progress · 1', '> - [[P|P]]', '', '> [!quote] 🎬 Reading, watching, playing · 1', '> - x'];
  for (const before of [lines, older]) {
    const offline = patchAgenda(before, { warnings: ['Google out of reach'], projects: [], media: { total: 1, shown: [media.shown[2]] }, language: 'en', today: '2026-12-19' });
    assert.equal(offline.filter((l) => l.startsWith('> [!quote')).length, 1);
    assert.ok(!offline.some((l) => l.includes('[!example]')));
    assert.equal(offline.at(-1), '> | **[[Media/Games/Hades\\|Hades]]**<br>*playing* |');
  }
});
test('the media in progress, from the media notes: the most recently started first, five at most', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-medianow-'));
  try {
    const write = async (rel: string, text: string) => {
      const f = path.join(vault, ...rel.split('/'));
      await fs.mkdir(path.dirname(f), { recursive: true });
      await fs.writeFile(f, text);
    };
    for (let i = 1; i <= 6; i++) await write(`Media/Books/Book ${i}.md`, `---\ntype: book\nstatus: reading\nstart: 2026-12-0${i}\n---\n`);
    await write('Media/Films/Done.md', '---\ntype: film\nstatus: watched\nstart: 2026-12-10\n---\n');
    await write('Media/Games/Hades.md', '---\ntype: game\nstatus: Playing\ncover: "https://x/c.jpg"\n---\n');
    const config = { vaultPath: vault, vault: { ...DEFAULT_ROLES, mediaFolder: 'Media', mediaHub: 'Media/Media.md', mediaTemplate: 'Templates/Media.md' }, language: 'en' } as unknown as Config;
    const r = await listMediaNow({ config, io: new VaultIO(false, () => {}), log: { info() {}, warn() {} } as any });
    assert.equal(r?.total, 7);
    assert.deepEqual(r?.shown.map((m) => m.name), ['Book 6', 'Book 5', 'Book 4', 'Book 3', 'Book 2']);
    const none = await listMediaNow({ config: { ...config, vault: { ...config.vault, mediaFolder: '' } } as Config, io: new VaultIO(false, () => {}), log: {} as any });
    assert.equal(none, undefined);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});
