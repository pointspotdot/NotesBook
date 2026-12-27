// SPDX-License-Identifier: GPL-3.0-or-later
// The dividers' order and colours, chosen in the notebook, and what Obsidian gets of them.
import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { NoteEditor } from '../src/noteEditor.ts';
import * as nb from '../src/notebook.ts';
import { addDivider, archiveDivider, numbersFor, orderInNames, orderNames, renameDivider, type Tools } from '../src/notebookFolders.ts';
import { colourCss, SHADES, sectionColours, showSectionColours, writeSectionColours } from '../src/sectionColours.ts';

let dir: string;
let vault: string;
let configPath: string;
let tools: Tools;
let running = false;
const c = () => loadConfig(configPath);
const world = () => ({ env: { APPDATA: dir }, running: async () => running });
const write = async (note: string, text = 'x') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (file: string) => fs.readFile(path.join(vault, file), 'utf8');
const pages = async () => (await nb.dividerPages(c())).map((d) => [d.name, d.colour]);
const names = async () => (await nb.dividerPages(c())).map((d) => d.name).filter((n) => n !== 'Archive');

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-places-'));
  vault = path.join(dir, 'vault');
  configPath = path.join(dir, 'config.json');
  running = false;
  for (const n of ['10 🎲 Games/a.md', '20 🎨 Crafts/Scarf.md', '95 📦 Archive/Old.md']) await write(n);
  await write('30 🌱 Garden/Beans.md', 'With [[20 🎨 Crafts/Scarf]].');
  await fs.writeFile(configPath, JSON.stringify({ vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', accounts: [], taskLists: [], habits: [] }));
  tools = { configPath, editor: new NoteEditor(vault, path.join(dir, 'state', 'note-copies')) };
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('the dividers go in the order chosen, each with the colour it had, and the folders stay as they are', async () => {
  assert.deepEqual(await pages(), [['Games', 1], ['Crafts', 2], ['Garden', 3], ['Archive', 0]]);
  await nb.orderDividers(c(), ['30 🌱 Garden', '10 🎲 Games', '20 🎨 Crafts']);
  assert.deepEqual((await pages()).filter(([n]) => n !== 'Archive'), [['Garden', 3], ['Games', 1], ['Crafts', 2]]);
  assert.ok(existsSync(path.join(vault, '30 🌱 Garden')));
  for (const bad of [null, 'x', ['..'], ['']]) await assert.rejects(nb.orderDividers(c(), bad), /not in the vault/);

  // One made in Obsidian goes where its name puts it; one made here goes last.
  await write('25 🐦 Birds/a.md');
  assert.deepEqual(await names(), ['Garden', 'Games', 'Crafts', 'Birds']);
  await addDivider(c(), { name: 'Songs' });
  assert.deepEqual(await names(), ['Garden', 'Games', 'Crafts', 'Birds', 'Songs']);

  await nb.orderByNames(c().stateDir);
  assert.deepEqual((await pages()).slice(0, 2), [['Games', 1], ['Crafts', 2]]);
});

test('a colour is chosen, and follows its folder to another name', async () => {
  await nb.orderDividers(c(), ['20 🎨 Crafts', '10 🎲 Games', '30 🌱 Garden']);
  await nb.colourDivider(c(), '20 🎨 Crafts', 9);
  for (const bad of [-1, 11, 1.5, '3', undefined]) await assert.rejects(nb.colourDivider(c(), '20 🎨 Crafts', bad), /Unknown colour/);
  await renameDivider(c(), { folder: '20 🎨 Crafts', name: 'Making', icon: '🎨' }, tools);
  assert.deepEqual((await pages())[0], ['Making', 9]);
  await archiveDivider(c(), { folder: '10 🎲 Games' }, tools);
  assert.deepEqual(await names(), ['Making', 'Garden']);
});

test('the fewest folders get another number', () => {
  const to = (folders: string[]) => numbersFor(folders).map((m) => `${m.from} > ${m.to}`);
  assert.deepEqual(to(['10 A', '20 B', '30 C']), []);
  assert.deepEqual(to(['A', 'B']), []);
  assert.equal(to(['10 A', '30 C', '20 B', '40 D']).length, 1);
  assert.equal(to(['20 🎨 B', '10 A', '30 C']).length, 1);
  assert.deepEqual(to(['10 A', '20 B', 'New', '30 C']), ['New > 25 New']);
  assert.deepEqual(to(['30 C', '10 A', '20 B']), ['30 C > 05 C']);
  assert.deepEqual(to(['B', 'A']), ['B > 05 B', 'A > 10 A']);
  // No room between them: all of them.
  assert.equal(to(['01 A', '02 B', 'New', '03 C']).length, 4);
  // A year isn't a place.
  assert.deepEqual(to(['2026 Trips', '10 A']), ['2026 Trips > 05 2026 Trips']);
  // Whatever the order, the new names say it, and no two are the same.
  const all = ['00 A', '05 B', '06 C', '07 D', '40 E', 'F', '2026 G', '90 H', '91 I'];
  for (let seed = 1; seed < 400; seed++) {
    const mixed = all.map((f, i) => [f, Math.sin(seed * 97 + i * 13)] as const).sort((a, b) => a[1] - b[1]).map(([f]) => f);
    const moved = new Map(numbersFor(mixed).map((m) => [m.from, m.to]));
    const now = mixed.map((f) => moved.get(f) ?? f);
    assert.deepEqual([...now].sort(nb.byPlace), now, mixed.join(', '));
    assert.equal(new Set(now).size, all.length);
  }
});

test("the order goes to the folders' names, with the links following, and then it's they that say it", async () => {
  assert.deepEqual(await orderNames(c()), []);
  await nb.orderDividers(c(), ['30 🌱 Garden', '20 🎨 Crafts', '10 🎲 Games']);
  const before = (await pages()).filter(([n]) => n !== 'Archive');
  assert.equal((await orderNames(c())).length, 2);
  const done = await orderInNames(c(), {}, tools);
  assert.deepEqual([done.moved, done.left], [2, []]);
  assert.deepEqual(await nb.dividerOrder(c().stateDir), []);
  assert.deepEqual((await pages()).filter(([n]) => n !== 'Archive'), before);
  const at = async (name: string) => (await nb.dividers(c())).find((d) => d.name === name)!.folder;
  assert.equal(await read(`${await at('Garden')}/Beans.md`), `With [[${await at('Crafts')}/Scarf]].`);
  assert.equal(await at('Archive'), '95 📦 Archive');
  assert.deepEqual(await orderNames(c()), []);
});

test("Obsidian gets the colours when it's asked for: on when it's closed, and left alone after", async () => {
  assert.equal(await sectionColours(c()), null);
  await write('.obsidian/appearance.json', JSON.stringify({ theme: 'obsidian', enabledCssSnippets: ['mine'] }));
  assert.equal(await sectionColours(c()), 'off');
  const looks = async () => JSON.parse(await read('.obsidian/appearance.json'));
  const css = '.obsidian/snippets/notesbook-sections.css';
  await writeSectionColours(c(), world());
  assert.ok(!existsSync(path.join(vault, css)), 'not asked for');

  await fs.mkdir(path.join(dir, 'obsidian'), { recursive: true });
  await fs.writeFile(path.join(dir, 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: { abc123: { path: vault, open: true } } }));
  running = true;
  await showSectionColours(c(), true, world());
  assert.equal(await sectionColours(c()), 'waiting');
  assert.match(await read(css), /\[data-path="20 🎨 Crafts"\] \{ --notesbook-section: #e79ab0; \}/);
  assert.deepEqual((await looks()).enabledCssSnippets, ['mine']);

  running = false;
  await writeSectionColours(c(), world());
  assert.equal(await sectionColours(c()), 'on');
  assert.deepEqual(await looks(), { theme: 'obsidian', enabledCssSnippets: ['mine', 'notesbook-sections'] });

  // Turned off in Obsidian: it isn't turned on again, and the colours are still kept right.
  await write('.obsidian/appearance.json', JSON.stringify({ enabledCssSnippets: [] }));
  await nb.colourDivider(c(), '20 🎨 Crafts', 5);
  await writeSectionColours(c(), world());
  assert.deepEqual((await looks()).enabledCssSnippets, []);
  assert.match(await read(css), /Crafts"\] \{ --notesbook-section: #93bb94; \}/);

  await showSectionColours(c(), true, world());
  await showSectionColours(c(), false, world());
  assert.equal(await sectionColours(c()), 'off');
  assert.ok(!existsSync(path.join(vault, css)));
  assert.deepEqual((await looks()).enabledCssSnippets, []);

  // Settings that can't be read are left as they are.
  await write('.obsidian/appearance.json', '{ broken');
  await showSectionColours(c(), true, world());
  assert.equal(await sectionColours(c()), 'waiting');
  assert.equal(await read('.obsidian/appearance.json'), '{ broken');
});

test('the colours are the same in the notebook, in Obsidian and on the phone, and a name can have any sign', async () => {
  const css = await fs.readFile(new URL('../src/settings/static/notebook.css', import.meta.url), 'utf8');
  const kt = await fs.readFile(new URL('../android/app/src/main/java/os/notesbook/health/MainActivity.kt', import.meta.url), 'utf8');
  assert.equal(SHADES.length, nb.COLOURS + 1);
  SHADES.forEach(([light, dark], n) => {
    assert.ok(css.includes(`.${n ? `c${n}` : 'grey'} { --c: light-dark(${light}, ${dark}); }`), `${n}`);
    assert.match(kt, new RegExp(`0x${light.slice(1)}L to 0x${dark.slice(1)}L`, 'i'), `${n}`);
  });
  assert.match(colourCss([{ folder: 'My "best" \\ things', colour: 1 }]), /data-path="My \\22 best\\22  \\5c  things"/);
});
