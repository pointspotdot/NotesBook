// SPDX-License-Identifier: GPL-3.0-or-later
// The heatmaps a note asks for, from the daily notes.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { DEFAULT_HABITS } from '../src/habits.ts';
import { heatmaps } from '../src/notebookHeat.ts';
import { heatmapBlocks, heatmapProperties, withHeatmapsOf } from '../src/settings/vaultRequirements.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { untold } from '../src/settings/static/page/noteeditor.js';

let vault: string;
let c: Config;
const NOW = new Date(2027, 2, 5, 12);
const map = (property: string, more = '') => `\`\`\`heatmap-tracker\nproperty: ${property}\n${more}\n\`\`\``;
const day = async (date: string, props: string) => fs.writeFile(path.join(vault, 'Daily', `${date}.md`), `---\n${props}\n---\n`);
const only = async (text: string) => (await heatmaps(c, text, NOW))[0].heat;

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-heat-'));
  await fs.mkdir(path.join(vault, 'Daily'));
  c = { vaultPath: vault, habits: DEFAULT_HABITS, vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', habitsNote: 'Habits.md' } } as unknown as Config;
  await fs.writeFile(path.join(vault, 'Habits.md'), '---\nsteps_active: 5000\nsteps_power: 9000\nwater_goal: 2\n---\n');
  await day('2027-03-01', 'read: true\nwater: 1\nsteps: 4000\nrune: "[[Runes/Isa|ice]]"\nmood: 2');
  await day('2027-03-02', 'read: false\nwater: 0\nsteps: 5000\nrune:\nmood: 8');
  await day('2027-03-03', 'read: true\nwater: 0.2\nsteps: 9000\nmood: ');
  await day('2027-03-04', 'read: true\nwater: 2.5\nsteps: 0');
  await day('2027-03-05', 'read: true');
  await day('2027-03-09', 'read: true');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('a ticked habit: full or empty, with its days in a row, and no day still to come', async () => {
  const h = await only(map('read', 'path: "Daily"'));
  assert.deepEqual(h.days.map((d) => [d.date.slice(8), d.shade, d.done ?? false]), [['01', 4, true], ['02', 0, false], ['03', 4, true], ['04', 4, true], ['05', 4, true]]);
  assert.deepEqual([h.name, h.streak, h.weeks, h.marks, h.amount], ['Read', 3, false, undefined, undefined]);
});

test('a number goes by the user’s own levels, also when the code asks for the level; or by its goal', async () => {
  for (const property of ['steps', 'steps_level']) {
    const h = await only(map(property));
    assert.deepEqual(h.days.map((d) => [d.shade, d.value, d.done ?? false]), [[1, 4000, false], [3, 5000, true], [4, 9000, true], [0, undefined, false], [0, undefined, false]]);
    assert.deepEqual([h.name, h.marks], ['Steps', [5000, 9000]]);
  }
  const water = await only(map('water'));
  assert.deepEqual([water.days.map((d) => d.shade), water.amount], [[2, 0, 1, 4, 0], true]);
});

test('what was typed by hand counts before the service joins it', async () => {
  await day('2027-03-05', 'water:\nwater_manual: 2');
  const h = await only(map('water'));
  assert.deepEqual([h.days.at(-1)!.shade, h.days.at(-1)!.value, h.streak], [4, 2, 2]);
});

test('a property of no habit goes by what’s written in it', async () => {
  assert.deepEqual((await only(map('mood'))).days.map((d) => d.shade), [1, 4, 0, 0, 0]);
  const rune = await only(map('rune'));
  assert.deepEqual(rune.days.slice(0, 2).map((d) => [d.shade, d.value]), [[4, 'Isa'], [0, undefined]]);
});

test('only the daily notes’ folder is answered, and the code is found again in the note as it is', async () => {
  assert.deepEqual(await heatmaps(c, `${map('read', 'path: "Other"')}\n${map('', '')}\nwords`, NOW), []);
  const text = `## Read\r\n${map('read', 'intensityConfig:\n  scaleStart: 1')}\r\n\r\n%% Needs a plugin. %%\r\nend`.replace(/\r?\n/g, '\r\n');
  const found = await heatmaps(c, text, NOW);
  const lf = text.replace(/\r\n/g, '\n');
  const [drawn] = untold(lf, { days: found });
  assert.equal(lf.slice(drawn.from, drawn.end), map('read', 'intensityConfig:\n  scaleStart: 1'));
  assert.equal(drawn.days.heat.property, 'read');
  assert.deepEqual(untold(lf.replace('heatmap-tracker', 'dataview').replace('%% Needs a plugin. %%\n', ''), { days: found }), [], 'never in place of other code');
});

test('a habit set to go without a heatmap loses its own in the habits note, and gets it back at the end', () => {
  const [read, water] = ['read', 'water'].map((n) => DEFAULT_HABITS.find((h) => h.property === n)!);
  const off = (h: typeof read) => ({ ...h, heatmap: false });
  const body = (text: string) => text.split('\n').filter(Boolean);
  assert.deepEqual(heatmapBlocks([off(read), water], 'Daily').map((b) => b.property), ['water']);
  const own = `# Habits\n\nMine.\n\n## Read\n${map('read')}\n\n## Water\nKeep this.\n${map('water')}\n\n%% end %%\n`;
  const without = withHeatmapsOf(own, [read, water], [off(read), off(water)], 'Daily');
  assert.deepEqual(body(without), ['# Habits', 'Mine.', '## Water', 'Keep this.', '%% end %%'], 'a heading with something else under it stays');
  assert.equal(withHeatmapsOf(own.replaceAll('\n', '\r\n'), [read, water], [off(read), off(water)], 'Daily'), without.replaceAll('\n', '\r\n'));
  assert.equal(withHeatmapsOf(own, [off(read), water], [off(read), water], 'Daily'), own, 'only what was just changed');
  assert.equal(withHeatmapsOf(own, [], [off(read)], 'Daily'), own, 'a new habit had none');
  const again = withHeatmapsOf(without, [off(read), off(water)], [read, off(water)], 'Daily');
  assert.ok(again.startsWith(without.trimEnd()) && heatmapProperties(again).has('read') && !heatmapProperties(again).has('water'));
  assert.equal(withHeatmapsOf(again, [off(read)], [read], 'Daily'), again, 'never twice');
  const steps = DEFAULT_HABITS.find((h) => h.property === 'steps')!;
  assert.deepEqual(body(withHeatmapsOf(`## Steps\n${map('steps_level')}\n`, [steps], [off(steps)], 'Daily')), [], 'the one of its levels too');
});
