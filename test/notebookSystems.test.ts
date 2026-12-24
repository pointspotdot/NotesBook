// SPDX-License-Identifier: GPL-3.0-or-later
// Tabletop games by system: their games, sessions, characters and books, the last used first.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import * as nb from '../src/notebook.ts';
import { addToSystem, findBook, gameIn, readSystems, sortInSystem } from '../src/notebookSystems.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const NOW = new Date(2027, 2, 10, 12);
const G = '20 🎲 Tabletop';
const SOLO = `${G}/Moonfall/Moonfall Solo`;
const write = async (note: string, text = '', day = '2027-01-01') => {
  const file = path.join(vault, note);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
  await fs.utimes(file, new Date(`${day}T12:00:00`), new Date(`${day}T12:00:00`));
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const names = (list: { name: string }[]) => list.map((x) => x.name);
const page = () => readSystems(c, G, NOW);
const order = async () => names((await page()).systems);

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-systems-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], vault: { ...DEFAULT_ROLES, templatesFolder: 'Templates', dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD' } } as unknown as Config;
  await write(`${G}/🎲 Tabletop.md`);
  await write(`${G}/Moonfall/Moonfall.md`, '---\nsystem: Moonfall\n---\n');
  await write(`${G}/Moonfall/Rules/_files/Moonfall_Rules.pdf`, '%PDF');
  await write(`${G}/Moonfall/Rules/Places.md`);
  await write(`${SOLO}/Moonfall Solo.md`, '---\nstatus: paused\n---\n## Where I left off\nScene: the harbour\nNext:\n');
  await write(`${SOLO}/Moonfall Solo GM State.md`);
  await write(`${SOLO}/GM-Secrets/Twist.md`);
  await write(`${SOLO}/Investigators/Ines.md`);
  await write(`${SOLO}/Sessions/2027-02-01 Harbour.md`);
  await write(`${G}/Quiet Pond/Quiet Pond.md`, '---\ntype: solo-game\nsystem: Quiet Pond\n---\n', '2027-02-15');
  await write(`${G}/Ideas/Lake.md`);
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('a system has its games, with where each was left, and the game master\'s notes apart', async () => {
  const p = await page();
  assert.deepEqual([names(p.notes), p.others.map((o) => o.name), p.ideas], [['🎲 Tabletop'], ['Ideas'], true]);
  const s = p.systems.find((x) => x.name === 'Moonfall')!;
  assert.deepEqual([names(s.books), names(s.notes), names(s.gm)], [['Moonfall Rules'], ['Places'], []]);
  const [g] = s.games;
  assert.deepEqual([g.name, g.state, g.leftOff, names(g.sessions), names(g.characters), names(g.notes), names(g.gm).sort()], ['Moonfall Solo', 'paused', ['Scene: the harbour'], ['Harbour'], ['Ines'], [], ['Moonfall Solo GM State', 'Twist']]);
  // A system that is a single game is both.
  const pond = p.systems.find((x) => x.name === 'Quiet Pond')!;
  assert.deepEqual(pond.games.map((x) => [x.name, x.state, x.note]), [['Quiet Pond', 'none', pond.note]]);
});

test('the last used comes first: a changed note, a session, a day it was played, a book opened', async () => {
  assert.deepEqual(await order(), ['Quiet Pond', 'Moonfall']);
  await write(`${SOLO}/Sessions/2027-02-20 Captain.md`);
  assert.deepEqual(await order(), ['Moonfall', 'Quiet Pond']);
  await write('Daily/2027-02-25.md', '---\nmaking:\n  - "[[Quiet Pond]]"\n---\n');
  assert.deepEqual(await order(), ['Quiet Pond', 'Moonfall']);
  await write('Daily/2027-03-01.md', '---\nmedia:\n  - "[[Moonfall (TTRPG)]]"\n---\n');
  assert.deepEqual(await order(), ['Moonfall', 'Quiet Pond']);
  await write(`${G}/Quiet Pond/Notes.md`, '', '2027-03-05');
  assert.deepEqual(await order(), ['Quiet Pond', 'Moonfall']);
  await nb.bookOpened(c.stateDir, `${G}/Moonfall/Rules/_files/Moonfall_Rules.pdf`, NOW);
  assert.deepEqual((await page()).systems.map((s) => [s.name, s.used]), [['Moonfall', '2027-03-10'], ['Quiet Pond', '2027-03-05']]);
  // A session still to come isn't a use.
  await write(`${G}/Quiet Pond/Sessions/2027-04-01 Later.md`);
  assert.deepEqual(await order(), ['Moonfall', 'Quiet Pond']);
});

test('games to come and games to file, which go to their system', async () => {
  await write(`${G}/2027-03-20 Lighthouse.md`);
  await write(`${G}/2027-03-02 Mill.md`);
  await write(`${G}/Moonfall/2027-03-15 Bridge.md`);
  const p = await page();
  assert.deepEqual([names(p.coming), names(p.toFile)], [['Bridge', 'Lighthouse'], ['Mill']]);
  const sort = (note: string, to: string) => sortInSystem(c, { divider: G, note, to });
  await assert.rejects(sort(`${G}/2027-03-02 Mill.md`, `${G}/Ideas`), /not in the vault/);
  await assert.rejects(sort(`${SOLO}/Moonfall Solo.md`, `${G}/Moonfall`), /not there/);
  assert.equal(await sort(`${G}/2027-03-02 Mill.md`, `${G}/Moonfall`), `${G}/Moonfall/2027-03-02 Mill.md`);
  assert.deepEqual(names((await page()).systems.find((s) => s.name === 'Moonfall')!.oneShots), ['Mill']);
});

test('a session, a character and a one-shot come from their templates, linked to the game', async () => {
  await write('Templates/Session.md', 'any');
  await write('Templates/MF-Session.md', '---\nkit: \ndate: {{date}}\n---\n%% [[Moonfall Solo]] %%\n');
  await write('Templates/Moonfall character.md', '---\nsystem: Moonfall\ngame: \n---\nlong\n');
  await write('Templates/MF-Investigator.md', '---\nsystem: Moonfall\ngame: \n---\nsolo\n');
  await write('Templates/Month — Quiet Pond.md', '---\ngame_month: "{{title}}"\n---\n');
  await write('Templates/One-shot.md', '---\nsystem: \ndate: \n---\n');
  const add = (body: object) => addToSystem(c, { divider: G, system: `${G}/Moonfall`, ...body }, NOW);
  const { systems } = await page();
  assert.deepEqual(systems.map((s) => s.games[0].next), [{ title: '', dated: false }, { title: 'Moonfall Solo Session 2', dated: true }]);

  const session = await add({ game: SOLO, kind: 'session', title: 'Two', date: '2027-03-09' });
  assert.equal(session, `${SOLO}/Sessions/2027-03-09 Two.md`);
  assert.equal(await read(session), '---\nkit: "[[Moonfall Solo]]"\ndate: 2027-03-09\n---\n%% [[Moonfall Solo]] %%\n');
  const month = await addToSystem(c, { divider: G, system: `${G}/Quiet Pond`, game: `${G}/Quiet Pond`, kind: 'session', title: '1846-05' }, NOW);
  assert.deepEqual([month, await read(month)], [`${G}/Quiet Pond/Sessions/1846-05.md`, '---\ngame_month: "1846-05"\n---\n']);
  const inGame = await add({ game: SOLO, kind: 'character', title: 'Rui' });
  assert.deepEqual([inGame, await read(inGame)], [`${SOLO}/Investigators/Rui.md`, '---\nsystem: Moonfall\ngame: "[[Moonfall Solo]]"\n---\nsolo\n']);
  const loose = await add({ kind: 'character', title: 'Eva' });
  assert.deepEqual([loose, await read(loose)], [`${G}/Moonfall/Characters/Eva.md`, '---\nsystem: Moonfall\ngame: \n---\nlong\n']);
  const shot = await add({ kind: 'oneshot', title: 'Fog', date: '2027-03-30' });
  assert.deepEqual([shot, await read(shot)], [`${G}/Moonfall/2027-03-30 Fog.md`, '---\nsystem: Moonfall\ndate: 2027-03-30\n---\n']);
  assert.equal(await add({ kind: 'idea', title: 'Bells' }), `${G}/Ideas/Bells.md`);
  await assert.rejects(add({ kind: 'oneshot', title: 'x' }), /Choose the day/);
  for (const bad of [{ system: '..' }, { system: `${G}/Ideas` }, { game: `${G}/Moonfall/Rules` }, { kind: 'nothing' }]) await assert.rejects(add({ kind: 'session', title: 'x', ...bad }), /not in the vault/);
});

test('a game without a status gets one, and one with it changes only its line', () => {
  assert.equal(gameIn('---\ntype: solo-game\n---\nText\n', 'now', '2027-03-10', 'en'), '---\ntype: solo-game\nstatus: in progress\n---\nText\n');
  assert.equal(gameIn('Text\n', 'paused', '2027-03-10', 'en'), '---\nstatus: paused\n---\nText\n');
  assert.equal(gameIn('---\nstatus: paused\n---\n', 'now', '2027-03-10', 'pt'), '---\nstatus: em curso\n---\n');
  assert.throws(() => gameIn('Text\n', 'x', '2027-03-10', 'en'), /Unknown status/);
});

test('a divider with a system in it gets this page, and books are only PDFs of the vault', async () => {
  assert.equal((await nb.dividerPages(c)).find((d) => d.folder === G)?.kind, 'systems');
  const book = `${G}/Moonfall/Rules/_files/Moonfall_Rules.pdf`;
  assert.equal(await findBook(c, 'moonfall_rules.pdf'), book);
  assert.equal(await findBook(c, 'Rules/_files/Moonfall_Rules.pdf'), book);
  assert.equal(await findBook(c, 'Lost.pdf'), null);
  assert.equal((await nb.vaultBook(c, book)).type, 'application/pdf');
  await write('.hidden/x.pdf');
  for (const bad of ['../x.pdf', '.hidden/x.pdf', `${SOLO}/Moonfall Solo.md`, 'C:\\x.pdf']) await assert.rejects(nb.vaultBook(c, bad), /not a book/);
});
