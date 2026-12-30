// SPDX-License-Identifier: GPL-3.0-or-later
// The top of a daily note: the day, the days before and after, the month's notes, the habits and what they link to.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { dayLines, noteSummary, updateDayNotes, valueLinks } from '../src/dayNote.ts';
import { TEXTS } from '../src/i18n.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let logged: string[];
const log = { info: (m: string) => logged.push(m), warn: (m: string) => logged.push(m) };
beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-day-'));
  logged = [];
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

test('the top of a daily note: the day and its week, the days around it, the habits as chips, what they link to', () => {
  const t = TEXTS.en;
  const lines = dayLines({
    before: 'Daily/2026-12-20',
    links: [{ note: 'Reviews/2026-W51 Review', label: '📝 2026-W51 Review' }],
    habits: [
      { name: 'Read', done: true, rest: false, streak: 3, weeks: false },
      { name: 'Rune', done: false, rest: false, streak: 0, weeks: false },
    ],
    linked: [{ habit: 'Rune', links: ['[[Ansuz]]'] }],
  }, '2026-12-21', t);
  assert.deepEqual(lines, [
    '> [!tip|today] 📔 Mon, 21 Dec · week 52',
    '> - [[Daily/2026-12-20|← 20 Dec]] · [[Reviews/2026-W51 Review|📝 2026-W51 Review]]',
    '> - <span class="nb-habit nb-done">✓ Read 🔥3</span> <span class="nb-habit">○ Rune</span>',
    '> - Rune: [[Ansuz]]',
  ]);
  // Nothing around it and no habits: the title only.
  assert.deepEqual(dayLines({ links: [], habits: [], linked: [] }, '2026-12-21', t), ['> [!tip|today] 📔 Mon, 21 Dec · week 52']);
  assert.deepEqual(valueLinks('"[[Ansuz]]"'), ['[[Ansuz]]']);
  assert.deepEqual(valueLinks('["[[Dune]]", "[[Hades|the game]]"]'), ['[[Dune]]', '[[Hades|the game]]']);
  assert.deepEqual(valueLinks(undefined), []);
});

test("today's and yesterday's notes get their top, with the markers only; streaks on today's", async () => {
  const io = new VaultIO(false, () => {});
  const habits = [
    { name: 'Read', property: 'read', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' } },
    { name: 'Rune', property: 'rune', type: 'text', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'filled' } },
  ];
  const config = { vaultPath: vault, vault: DEFAULT_ROLES, language: 'en', habits } as any;
  const note = (date: string) => path.join(vault, 'Daily', `${date}.md`);
  const top = '%% vault-sync:start day %%\n%% vault-sync:end day %%\n';
  await fs.mkdir(path.join(vault, 'Daily'));
  await fs.writeFile(note('2026-12-19'), '---\nread: true\n---\nno markers\n');
  await fs.writeFile(note('2026-12-20'), `---\nread: true\nrune: "[[Algiz]]"\n---\n${top}\nmine\n`);
  await fs.writeFile(note('2026-12-21'), `---\nread: false\nrune:\n---\n${top}`);
  const records = async () => [{ name: 'Read', current: 4, best: 9, weeks: false }] as any;

  await updateDayNotes({ config, io, log }, '2026-12-21', records);
  const yesterday = await fs.readFile(note('2026-12-20'), 'utf8');
  assert.equal(yesterday, `---\nread: true\nrune: "[[Algiz]]"\n---\n%% vault-sync:start day %%\n${[
    '> [!tip|today] 📔 Sun, 20 Dec · week 51',
    '> - [[Daily/2026-12-19|← 19 Dec]] · [[Daily/2026-12-21|21 Dec →]]',
    '> - <span class="nb-habit nb-done">✓ Read</span> <span class="nb-habit nb-done">✓ Rune</span>',
    '> - Rune: [[Algiz]]',
  ].join('\n')}\n%% vault-sync:end day %%\n\nmine\n`);
  const today = await fs.readFile(note('2026-12-21'), 'utf8');
  assert.match(today, /> - \[\[Daily\/2026-12-20\|← 20 Dec\]\]\n> - <span class="nb-habit">○ Read 🔥4<\/span> <span class="nb-habit">○ Rune<\/span>\n%% vault-sync:end day %%/);
  assert.equal(await fs.readFile(note('2026-12-19'), 'utf8'), '---\nread: true\n---\nno markers\n', 'no markers: never written');
  assert.equal(logged.length, 2);

  // Nothing changed: nothing written.
  await updateDayNotes({ config, io, log }, '2026-12-21', records);
  assert.equal(logged.length, 2);
});

test("a linked note's card: its title and first paragraph, at the end of the callout, instead of the line", async () => {
  assert.deepEqual(noteSummary('---\nrune: ᚬ\n---\n# ᚬ Ansuz\n\n**Traditionally:** the voice, signals.\nMessages.\n\n## Mine\nmore\n'), { title: 'ᚬ Ansuz', summary: '**Traditionally:** the voice, signals. Messages.' });
  assert.deepEqual(noteSummary('# ᚬ Ansuz\n\n> [!abstract] Meaning\n> A message.\n> Listen.\n>\n> **Traditionally:** the voice.\n\n## Mine\n'), { title: 'ᚬ Ansuz', summary: 'A message. Listen.' }, 'in a callout');
  assert.deepEqual(noteSummary('# Empty\n\n%% a comment %%\n\n## Mine\n'), { title: 'Empty', summary: undefined });
  assert.equal(noteSummary(`# Long\n${'word '.repeat(80)}`).summary?.endsWith('word…'), true);

  const io = new VaultIO(false, () => {});
  const habits = [{ name: 'Rune', property: 'rune', type: 'text', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'filled' } }];
  const config = { vaultPath: vault, vault: DEFAULT_ROLES, language: 'en', habits } as any;
  const note = path.join(vault, 'Daily', '2026-12-21.md');
  await fs.mkdir(path.join(vault, 'Daily'));
  await fs.mkdir(path.join(vault, 'Runes'));
  await fs.writeFile(path.join(vault, 'Runes', 'Ansuz.md'), '---\nrune: ᚬ\n---\n# ᚬ Ansuz\n\n**Traditionally:** the voice, signals.\n\n## Mine\n');
  await fs.writeFile(path.join(vault, 'Runes', 'Isa.md'), '# Isa\n\n## Mine\n');
  await fs.writeFile(note, '---\nrune: "[[Ansuz]], [[Isa]]"\n---\n%% vault-sync:start day %%\n%% vault-sync:end day %%\n');
  await updateDayNotes({ config, io, log }, '2026-12-21', async () => []);
  const text = await fs.readFile(note, 'utf8');
  assert.ok(text.includes([
    '> - Rune: [[Isa]]',
    '>',
    '> > [!quote|linked] Rune · [[Ansuz|ᚬ Ansuz]]',
    '> > **Traditionally:** the voice, signals.',
    '%% vault-sync:end day %%',
  ].join('\n')), text);
});