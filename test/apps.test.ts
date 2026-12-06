// SPDX-License-Identifier: GPL-3.0-or-later
// The Apps screen's accounts: checked, rendered by type, and written into the media hub's "accounts" section.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { type AppLink, renderApps, updateApps, validateApps } from '../src/apps.ts';
import type { Config } from '../src/config.ts';
import { analyse, noteRequirements, plannedInsertions } from '../src/settings/vaultRequirements.ts';
import { VaultIO } from '../src/vault/io.ts';

import { myRoles, ptHabits } from './helpers.ts';

const MEDIA = { mediaFolder: '70 🎬 Media', mediaHub: '70 🎬 Media/🎬 Media.md', mediaTemplate: '80 🧩 Templates/Media.md', peopleFolder: '' };

test('apps: a name, a known type, and an http(s) address', () => {
  const errors: string[] = [];
  const apps = validateApps(
    [
      { name: ' StoryGraph ', type: 'books', url: 'https://app.thestorygraph.com/profile/x' },
      { name: '', type: 'podcasts', url: 'ftp://x' },
      { name: 'X', type: 'films', url: 'javascript:alert(1)' },
      { name: 'Y', type: 'games', url: 'notaurl' },
    ],
    (f) => errors.push(f),
  );
  assert.equal(apps[0].name, 'StoryGraph');
  assert.deepEqual(errors, ['apps[1].name', 'apps[1].type', 'apps[1].url', 'apps[2].url', 'apps[3].url']);
  assert.deepEqual(validateApps(undefined, () => assert.fail()), []);
});

test('the accounts section: one line per type, in a fixed order, links that survive odd addresses', () => {
  const apps: AppLink[] = [
    { name: 'Letterboxd', type: 'films', url: 'https://letterboxd.com/me/' },
    { name: 'StoryGraph', type: 'books', url: 'https://app.thestorygraph.com/profile/me' },
    { name: 'Goodreads [old]', type: 'books', url: 'https://example.com/a b(c)' },
  ];
  assert.deepEqual(renderApps(apps), [
    '- 📚 Livros: [StoryGraph](https://app.thestorygraph.com/profile/me) · [Goodreads \\[old\\]](https://example.com/a%20b%28c%29)',
    '- 🎬 Filmes: [Letterboxd](https://letterboxd.com/me/)',
  ]);
  assert.deepEqual(renderApps([]), ['Nenhuma conta: acrescenta-as no ecrã Apps das definições do NotesBook.']);
});

const config = (vault: string, apps: AppLink[] = []) =>
  ({ vaultPath: vault, vault: { ...myRoles(), ...MEDIA }, habits: ptHabits(), taskLists: [], accounts: [], apps }) as unknown as Config;

test("the fix puts the accounts' markers under the hub's own heading, keeping what's written there", () => {
  const r = noteRequirements(config('C:/v')).find((x) => x.id === 'media-hub')!;
  const mine = '# 🎬 Media\n\n## As minhas contas\n- 📚 Livros: StoryGraph \n\n## Agora\n- \n';
  const apply = (text: string) => {
    let out = text;
    for (const x of [...plannedInsertions(r, text, { sections: ['accounts'] })!].sort((a, b) => b.at - a.at)) out = out.slice(0, x.at) + x.text + out.slice(x.at);
    return out;
  };
  assert.equal(apply(mine), '# 🎬 Media\n\n## As minhas contas\n%% vault-sync:start accounts %%\n%% vault-sync:end accounts %%\n- 📚 Livros: StoryGraph \n\n## Agora\n- \n');
  assert.equal(apply('# Media\n\nTexto.\n'), '# Media\n\nTexto.\n\n## As minhas contas\n%% vault-sync:start accounts %%\n%% vault-sync:end accounts %%\n', 'no heading: at the end, with it');
  assert.deepEqual(analyse(r, apply(mine)).missingSections, []);
});

test('each refresh keeps the hub\'s accounts current; a hub without the markers, or media off, is left alone', async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-apps-'));
  try {
    const hub = path.join(vault, '70 🎬 Media', '🎬 Media.md');
    await fs.mkdir(path.dirname(hub), { recursive: true });
    const io = new VaultIO(false, () => {});
    const log = { info() {}, warn() {} };
    const apps: AppLink[] = [{ name: 'StoryGraph', type: 'books', url: 'https://app.thestorygraph.com/profile/me' }];
    await fs.writeFile(hub, '# Media\n');
    await updateApps({ config: config(vault, apps), io, log });
    assert.equal(await fs.readFile(hub, 'utf8'), '# Media\n');
    await fs.writeFile(hub, '# Media\n## As minhas contas\n%% vault-sync:start accounts %%\n%% vault-sync:end accounts %%\nmeu\n');
    await updateApps({ config: config(vault, apps), io, log });
    assert.equal(await fs.readFile(hub, 'utf8'), '# Media\n## As minhas contas\n%% vault-sync:start accounts %%\n- 📚 Livros: [StoryGraph](https://app.thestorygraph.com/profile/me)\n%% vault-sync:end accounts %%\nmeu\n');
    const off = config(vault, []);
    off.vault.mediaFolder = '';
    const before = await fs.readFile(hub, 'utf8');
    await updateApps({ config: off, io, log });
    assert.equal(await fs.readFile(hub, 'utf8'), before);
  } finally {
    await fs.rm(vault, { recursive: true, force: true });
  }
});
