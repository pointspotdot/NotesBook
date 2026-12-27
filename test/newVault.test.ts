// SPDX-License-Identifier: GPL-3.0-or-later
// A vault made in the first run, without Obsidian or Google: everything chosen is there, and nothing warns.
import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, type Language, validateConfig } from '../src/config.ts';
import { chosenIn, HABITS, makeVault, PARTS } from '../src/newVault.ts';
import { dividerPages } from '../src/notebook.ts';
import { checkVault } from '../src/settings/vaultCheck.ts';
import { setupConfig } from '../src/setup.ts';
import { emptyState } from '../src/state.ts';
import { refresh } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-new-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

async function begin(input: Record<string, unknown>): Promise<Config> {
  const all = { vaultPath: path.join(dir, 'vault'), habits: ['read', 'water'], ...input };
  const made = setupConfig(all);
  assert.deepEqual(made.errors, []);
  const config = { ...validateConfig(made.config).config!, stateDir: path.join(dir, 'state') };
  await fs.mkdir(config.stateDir, { recursive: true });
  await makeVault(config, chosenIn(all, config.language).chosen!);
  return config;
}
const refuses = async () => assert.fail('nothing is asked of Google');
const google: any = { events: refuses, taskLists: refuses, tasks: refuses, upcomingEvents: refuses, getEvent: refuses, series: refuses, getTask: refuses };
async function day(config: Config): Promise<{ note: string; warned: string[] }> {
  const warned: string[] = [];
  const now = new Date(2026, 5, 10, 9);
  await refresh({ config, google, state: emptyState(), io: new VaultIO(false, () => {}), log: { info() {}, warn: (m: string) => warned.push(m) } as any, now });
  return { note: await fs.readFile(path.join(config.vaultPath, config.vault.dailyFolder, '2026-06-10.md'), 'utf8'), warned };
}

for (const language of ['en', 'pt'] as Language[]) {
  for (const parts of [[], ['projects', 'media'], PARTS.map((p) => p.id)]) {
    test(`a new vault (${language}, ${parts.length} dividers): complete, with nothing to warn about`, async () => {
      const config = await begin({ language, parts, game: 'Lanterns', habits: HABITS.map((h) => h.id), ownHabits: ['Alongar 10 minutos'] });
      const { note, warned } = await day(config);
      assert.deepEqual(warned, []);
      assert.doesNotMatch(note, /⚠️/);
      const check = await checkVault(config);
      assert.deepEqual(check.filter((i) => i.status === 'warn'), []);
      assert.ok(check.some((i) => i.title === "Obsidian isn't used with this folder"));

      const pages = await dividerPages(config);
      for (const p of PARTS) {
        const d = pages.find((x) => x.folder === `${p.icon} ${p.name[language]}`);
        assert.equal(Boolean(d), parts.includes(p.id), p.id);
        if (d) assert.deepEqual([d.kind, Boolean(d.hidden)], [p.kind, false], p.id);
      }
      // With the journal, choosing all of them is one more than the side has room for.
      const behind = pages.filter((d) => d.more && PARTS.some((p) => d.folder === `${p.icon} ${p.name[language]}`));
      assert.equal(behind.length, parts.length === PARTS.length ? 1 : 0);
      assert.equal(pages.find((x) => x.folder === config.vault.dailyFolder)?.kind, 'calendar');
      const words = language === 'pt' ? ['ler', 'agua', 'passos', 'exercicio'] : ['read', 'water', 'steps', 'exercise'];
      assert.deepEqual(config.habits.map((h) => h.property), [...words, 'alongar_10_minutos']);
      for (const property of [...words, 'alongar_10_minutos']) assert.match(note, new RegExp(`^${property}(_manual)?:`, 'm'));
    });
  }
}

test('what only Google needs is made with it, and not before', async () => {
  const made = (c: Config) => [c.vault.tasksFolder, c.vault.eventTemplate].map((p) => existsSync(path.join(c.vaultPath, p)));
  assert.deepEqual(made(await begin({ parts: [], habits: [] })), [false, false]);
  const config = await begin({ parts: [], habits: [], clientId: 'abc123.apps.googleusercontent.com', clientSecret: 'GOCSPX-super-secret-value' });
  assert.deepEqual(made(config), [true, true]);
  assert.deepEqual((await checkVault(config)).filter((i) => i.status === 'warn'), []);
});

test('what is already in the folder is never written over, and a second go only adds', async () => {
  const home = path.join(dir, 'vault', 'Home.md');
  await fs.mkdir(path.dirname(home), { recursive: true });
  await fs.writeFile(home, 'mine');
  await begin({ parts: ['ideas'] });
  const config = await begin({ parts: ['ideas', 'people'] });
  assert.equal(await fs.readFile(home, 'utf8'), 'mine');
  assert.ok(existsSync(path.join(config.vaultPath, '👋 People')));
});

test('what is chosen is checked', () => {
  const errors = (input: any) => chosenIn(input, 'en').errors.map((e) => e.field);
  assert.deepEqual(errors({ parts: ['tabletop'], game: ' ' }), ['game']);
  assert.deepEqual(errors({ parts: ['tabletop'], game: '../..' }), ['game']);
  assert.deepEqual(errors({ ownHabits: ['123'] }), ['ownHabits']);
  assert.deepEqual(chosenIn({ parts: ['ideas', 'nope', 7] }, 'en').chosen!.parts, [], 'a list with something else in it is not read');
  const { habits } = chosenIn({ habits: ['read'], ownHabits: ['Read', 'Stretch', 'strètch!', 'Watching'] }, 'en').chosen!;
  assert.deepEqual(habits.map((h) => [h.name, h.property]), [['Read', 'read'], ['Stretch', 'stretch'], ['strètch!', 'stretch_2'], ['Watching', 'watching_2']]);
});

test('spirituality has only the folders of what is used, and none is chosen beforehand', async () => {
  const folders = async (config: Config) => (await fs.readdir(path.join(config.vaultPath, '🌙 Espiritualidade'))).sort();
  assert.deepEqual(await folders(await begin({ language: 'pt', parts: ['spirit'] })), ['Estudo', 'Práticas']);
  assert.deepEqual(await folders(await begin({ language: 'pt', parts: ['spirit'], spirit: ['tarot', 'nope'] })), ['Estudo', 'Práticas', 'Tarot']);
  const config = await begin({ language: 'pt', parts: ['spirit'], spirit: ['runes', 'oracle', 'wheel'] });
  assert.deepEqual(await folders(config), ['Estudo', 'Oráculos', 'Práticas', 'Roda do ano', 'Runas', 'Tarot']);
  assert.equal((await dividerPages(config)).find((d) => d.folder === '🌙 Espiritualidade')?.kind, 'spirit');
});
