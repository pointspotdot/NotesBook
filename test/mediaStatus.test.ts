// SPDX-License-Identifier: GPL-3.0-or-later
// A media note's status follows its dates: new ones at each refresh, older notes by the vault check's Fix.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { Config } from '../src/config.ts';
import { TEXTS } from '../src/i18n.ts';
import { followMediaDates, statusEdits, statusFromDates } from '../src/mediaStatus.ts';
import { mediaStatusFiles } from '../src/settings/fixes.ts';
import { applyInsertions } from '../src/settings/vaultRequirements.ts';
import { emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const en = TEXTS.en;
const note = (props: string) => `---\n${props}\n---\n# X\n`;

test('the status the dates call for, by type', () => {
  assert.equal(statusFromDates(note('type: book\nstatus: reading\nend: 2026-12-10'), en), 'read');
  assert.equal(statusFromDates(note('type: series\nstatus: watching\nend: 2026-12-10'), en), 'watched');
  assert.equal(statusFromDates(note('type: ttrpg\nstatus: want\nend: 2026-12-10'), en), 'played');
  assert.equal(statusFromDates(note('type: music\nstatus: \nstart: 2026-12-10'), en), 'listening');
  assert.equal(statusFromDates(note('type: game\nstatus: want\nstart: "2026-12-10"'), en), 'playing');
  assert.equal(statusFromDates(note('type: film\nstatus: dropped\nend: 2026-12-10'), en), null, 'dropped stays');
  assert.equal(statusFromDates(note('type: film\nstatus: watched\nend: 2026-12-10'), en), null, 'it fits');
  assert.equal(statusFromDates(note('type: book\nstatus: reading\nstart: 2026-12-10'), en), null, 'only a want note starts');
  assert.equal(statusFromDates(note('type: other\nstatus: want\nend: 2026-12-10'), en), null, 'other has no words');
  assert.equal(statusFromDates(note('type: book\nstatus: want\nend: soon'), en), null, 'not a date');
  assert.equal(statusFromDates(note('tipo: livro\nestado: quero\ninicio: 2026-12-10'), TEXTS.pt), 'a ler');
  assert.equal(statusFromDates(note('type: book\nstatus: want\nstart: 2026-12-01\nend: 2026-12-10'), en, 'start'), 'reading');
});

test("the Fix's change: the status value replaced, or the line added", () => {
  const fix = (text: string) => applyInsertions(text, statusEdits(text, en));
  assert.equal(fix('---\r\ntype: film\r\nstatus: watching\r\nend: 2026-12-10\r\n---\r\n'), '---\r\ntype: film\r\nstatus: watched\r\nend: 2026-12-10\r\n---\r\n');
  assert.equal(fix('---\ntype: book\nstart: 2026-12-10\n---\n'), '---\ntype: book\nstart: 2026-12-10\nstatus: reading\n---\n');
  assert.deepEqual(statusEdits(note('type: book\nstatus: read\nend: 2026-12-10'), en), []);
});

test('each refresh: only a date newly written changes the status; the first only notes them; the Fix lists the older ones', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-mediastatus-'));
  try {
    const file = (n: string) => path.join(vault, 'Media', `${n}.md`);
    await fs.mkdir(path.join(vault, 'Media'), { recursive: true });
    await fs.writeFile(file('Dune'), note('type: book\nstatus: reading\nstart: 2026-12-01\nend: '));
    await fs.writeFile(file('Old'), note('type: film\nstatus: want\nend: 2025-01-01'));
    await fs.writeFile(file('Hades'), note('type: game\nstatus: want\nstart: '));
    const config = { vaultPath: vault, vault: { ...DEFAULT_ROLES, mediaFolder: 'Media', mediaHub: 'Media/Media.md', mediaTemplate: 'Templates/Media.md' }, language: 'en' } as unknown as Config;
    const state = emptyState();
    const run = () => followMediaDates({ config, io: new VaultIO(false, () => {}), log: { info() {}, warn() {} } as any, state });
    const status = async (n: string) => /^status: (.*)$/m.exec(await fs.readFile(file(n), 'utf8'))?.[1];

    await run();
    assert.equal(await status('Old'), 'want', 'the first refresh only notes the dates');
    assert.deepEqual(state.mediaDates!['Media/Dune.md'], { start: '2026-12-01' });
    assert.deepEqual((await mediaStatusFiles(config)).map((f) => f.path), ['Media/Old.md'], 'the Fix lists the older one');

    await fs.writeFile(file('Dune'), note('type: book\nstatus: reading\nstart: 2026-12-01\nend: 2026-12-19'));
    await fs.writeFile(file('Hades'), note('type: game\nstatus: want\nstart: 2026-12-19'));
    await run();
    assert.equal(await status('Dune'), 'read');
    assert.equal(await status('Hades'), 'playing');
    assert.equal(await status('Old'), 'want', 'its dates never changed');

    // Set back by hand: the dates didn't change, so it stays as you set it.
    await fs.writeFile(file('Dune'), note('type: book\nstatus: reading\nstart: 2026-12-01\nend: 2026-12-19'));
    await run();
    assert.equal(await status('Dune'), 'reading');
    // A note gone is forgotten.
    await fs.rm(file('Hades'));
    await run();
    assert.equal(state.mediaDates!['Media/Hades.md'], undefined);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});
