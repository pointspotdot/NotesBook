// SPDX-License-Identifier: GPL-3.0-or-later
// New games in a system, and the oracle of those played alone.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { addGame, chooseOracle, newGames, oracleFor, oracles } from '../src/notebookGames.ts';
import { addToSystem, readSystems, systemMakes } from '../src/notebookSystems.ts';
import { ANSWERS, TWISTS, WORDS, oracleNote } from '../src/oracle.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const NOW = new Date(2027, 2, 10, 12);
const G = '20 🎲 Tabletop';
const M = `${G}/Moonfall`;
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const exists = (note: string) => fs.stat(path.join(vault, note)).then(() => true, () => false);
const add = (body: object) => addGame(c, { divider: G, system: M, play: 'solo', title: 'The Lake', ...body }, NOW);
const game = async (name: string) => (await readSystems(c, G, NOW)).systems.flatMap((s) => s.games).find((g) => g.name === name)!;

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-games-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], vault: { ...DEFAULT_ROLES, templatesFolder: 'Templates', dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD' } } as unknown as Config;
  await write(`${M}/Moonfall.md`, '---\nsystem: Moonfall\n---\n');
  await write(`${M}/Rules/_files/Rulebook.pdf`, '%PDF');
  await write(`${G}/Quiet Pond/Quiet Pond.md`, '---\ntype: solo-game\nsystem: Quiet Pond\n---\n');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('a game played alone is made from the Kit template, with a simple oracle', async () => {
  await write('Templates/Kit.md', '---\ntype: kit\nsystem: \nstatus: in progress\n---\n# {{title}}\n\n## Where I left off\nNext: \n');
  await write(`${M}/Old/Old.md`);
  await write(`${M}/Old/Investigators/A.md`);
  const note = await add({ oracle: 'new' });
  assert.equal(note, `${M}/The Lake/The Lake.md`);
  assert.equal(await read(note), '---\ntype: kit\nsystem: Moonfall\nstatus: in progress\nplay: solo\noracle: "[[Moonfall oracle]]"\n---\n# The Lake\n\n## Where I left off\nNext: \n');
  const oracle = `${M}/Rules/Tools/Moonfall oracle.md`;
  assert.equal(await read(oracle), oracleNote('Moonfall oracle', 'en'));
  assert.deepEqual((await fs.readdir(path.join(vault, M, 'The Lake'))).sort(), ['Investigators', 'Sessions', 'The Lake.md']);
  const g = await game('The Lake');
  assert.deepEqual([g.oracle, g.state], [{ note: oracle }, 'now']);
  // The next one uses the same oracle, even changed.
  await write(oracle, '---\ntype: oracle\n---\nmine');
  assert.equal((await oracles(c, G, M)).simple, null);
  await add({ title: 'The Hill', oracle: 'new' });
  assert.equal(await read(oracle), '---\ntype: oracle\n---\nmine');
  assert.match(await addToSystem(c, { divider: G, system: M, game: `${M}/The Lake`, kind: 'session', title: 'One' }, NOW), /The Lake\/Sessions\/2027-03-10 One\.md$/);
});

test('without a Kit template there is one; a campaign has no oracle; and nothing is made over another note', async () => {
  const note = await add({ play: 'campaign', oracle: 'new' });
  assert.match(await read(note), /^---\ntype: kit\nsystem: Moonfall\n[^]*play: campaign\n---\n# The Lake\n/);
  assert.deepEqual([(await game('The Lake')).oracle, await exists(`${M}/Rules/Tools`)], [null, false]);
  await assert.rejects(add({}), /already a note/);
  await write('Media/Fog.md');
  await assert.rejects(add({ title: 'Fog' }), /already a note/);
  await assert.rejects(add({ title: ' .' }), /a name/);
  await assert.rejects(add({ title: 'x', play: 'alone' }), /how it is played/);
  for (const title of ['Rules', 'Sessions', 'GM notes']) await assert.rejects(add({ title }), /another kind of folder/);
  await assert.rejects(add({ title: 'x', system: `${G}/Quiet Pond` }), /not in the vault/);
  await assert.rejects(add({ title: 'x', oracle: '../x.md' }), /oracle is not in the vault/);
  assert.equal(await exists(`${M}/x`), false);
});

test('a game there already is asked for its oracle only when it is played alone and has none', async () => {
  await write(`${M}/Moonfall Solo/Moonfall Solo.md`, '---\nstatus: paused\n---\nText\n');
  await write(`${M}/Friends/Friends.md`);
  await write(`${G}/Tools/Cards.md`);
  await write('Media/_files/Novel.pdf');
  assert.deepEqual([(await game('Moonfall Solo')).oracle, (await game('Friends')).oracle, (await game('Quiet Pond')).oracle], ['ask', null, null]);
  const all = await oracles(c, G, M);
  assert.deepEqual([all.notes.map((n) => n.name), all.pdfs.map((p) => p.name), all.simple], [['Cards'], ['Rulebook'], 'Moonfall oracle']);
  const choose = async (oracle: string) => {
    const { note, change } = await chooseOracle(c, { divider: G, system: M, game: `${M}/Moonfall Solo`, oracle });
    await write(note, change(await read(note)));
    return (await game('Moonfall Solo')).oracle;
  };
  assert.deepEqual(await choose(`${G}/Tools/Cards.md`), { note: `${G}/Tools/Cards.md` });
  assert.deepEqual(await choose(`${M}/Rules/_files/Rulebook.pdf`), { book: `${M}/Rules/_files/Rulebook.pdf` });
  assert.equal(await choose('none'), null);
  assert.equal(await read(`${M}/Moonfall Solo/Moonfall Solo.md`), '---\nstatus: paused\noracle: none\n---\nText\n');
  await assert.rejects(choose('Media/_files/Novel.pdf'), /not in the vault/);
});

test("a game's oracle is at hand in its own note, in its folder and in the notes that link to it", async () => {
  await add({ oracle: 'new' });
  const L = `${M}/The Lake`;
  const oracle = `${M}/Rules/Tools/Moonfall oracle.md`;
  await write(`${L}/Sessions/One.md`, 'x');
  await write('Daily/Day.md', `---\nkit: "[[The Lake]]"\n---\n`);
  await write(`${M}/Moonfall Solo/Moonfall Solo.md`);
  await write(`${M}/Moonfall Solo/Sessions/Two.md`);
  await write(`${G}/Quiet Pond/Sessions/Three.md`);
  const of = async (note: string) => oracleFor(c, note, await read(note));
  const game = { divider: G, system: M, game: L };
  assert.deepEqual(await of(`${L}/The Lake.md`), { oracle: { note: oracle }, game: { ...game, own: true } });
  assert.deepEqual(await of(`${L}/Sessions/One.md`), { oracle: { note: oracle }, game: { ...game, own: false } });
  assert.deepEqual((await of('Daily/Day.md')).oracle, { note: oracle });
  assert.equal((await of(`${M}/Moonfall Solo/Sessions/Two.md`)).oracle, 'ask');
  for (const other of [oracle, `${M}/Moonfall.md`, `${G}/Quiet Pond/Sessions/Three.md`]) assert.deepEqual(await of(other), { oracle: null, game: null });
});

test('the phone app makes the same games', async () => {
  await write('Templates/Session.md', '---\ncampaign: \n---\n');
  await write('Templates/Moonfall character.md', '# {{title}}\n');
  await write(`${M}/Old/Old.md`);
  await write(`${M}/Old/🔎 Investigators/A.md`);
  await write(`${M}/Rules/Tools/Cards.md`);
  await write(`${G}/Lanterns/Lanterns.md`, '---\nsystem: Lanterns\n---\n');
  await write(`${G}/Lanterns/Dice.md`, '---\ntype: Oracle\n---\n');
  await write(`${G}/Lanterns/Rulebook.pdf`, '%PDF');
  await write(`${G}/Lanterns/Atlas.pdf`, '%PDF');
  const all = async () => (await fs.readdir(vault, { recursive: true, withFileTypes: true })).map((e) => `${path.relative(vault, path.join(e.parentPath, e.name)).replaceAll('\\', '/')}${e.isDirectory() ? '/' : ''}`).sort();
  const cases: object[] = [];
  for (const kit of [null, '---\ntype: kit\nsystem: Mine\nplay: \n---\n# {{title}}\n{{date}}\n', '# {{title}}\n']) {
    if (kit !== null) await write('Templates/Kit.md', kit);
    const makes = await newGames(c, G);
    for (const [system, play, oracle] of [[M, 'solo', 'new'], [M, 'solo', 'none'], [M, 'solo', `${M}/Rules/Tools/Cards.md`], [`${G}/Lanterns`, 'solo', `${G}/Lanterns/Dice.md`], [`${G}/Lanterns`, 'solo', `${G}/Lanterns/Atlas.pdf`], [M, 'solo', `${M}/Rules/_files/Rulebook.pdf`], [`${G}/Lanterns`, 'campaign', 'new']]) {
      const before = await all();
      const { notes, pdfs } = await oracles(c, G, system);
      const note = await addGame(c, { divider: G, system, title: 'The Lake', play, oracle }, NOW);
      const made = (await all()).filter((f) => !before.includes(f));
      cases.push({ makes, kit, files: before.filter((f) => !f.endsWith('/')), types: { [`${G}/Lanterns/Dice.md`]: 'Oracle' }, system, play, oracle, choices: [...notes, ...pdfs].map((n) => n.at), note, text: await read(note), made, then: (await systemMakes(c, G)).filter((m) => m.group?.endsWith(' / The Lake')), oracleText: oracle === 'new' && play === 'solo' ? await read(`${M}/Rules/Tools/Moonfall oracle.md`) : null });
      await fs.rm(path.join(vault, path.posix.dirname(note)), { recursive: true });
      await fs.rm(path.join(vault, `${M}/Rules/Tools/Moonfall oracle.md`), { force: true });
    }
  }
  // Another oracle for a game there already.
  const chosen: object[] = [];
  for (const before of ['---\nplay: solo\n---\nText\n', '---\r\noracle: "[[Cards]]"\r\nplay: solo\r\n---\r\nText\r\n', 'Text\n']) for (const oracle of ['new', 'none', `${M}/Rules/Tools/Cards.md`, `${M}/Rules/_files/Rulebook.pdf`]) {
    await write(`${M}/Old/Old.md`, before);
    const files = (await all()).filter((f) => !f.endsWith('/'));
    const { note, change } = await chooseOracle(c, { divider: G, system: M, game: `${M}/Old`, oracle });
    chosen.push({ note, before, oracle, files, after: change(before) });
    await fs.rm(path.join(vault, `${M}/Rules/Tools/Moonfall oracle.md`), { force: true });
  }
  assert.deepEqual((await newGames(c, G))!.systems.map((s) => [s.folder, s.folders]), [[`${G}/Lanterns`, ['Sessions', 'Characters']], [M, ['Sessions', '🔎 Investigators']]], 'not the system that is a single game');
  assert.equal(await newGames(c, 'Other'), null);
  const file = new URL('./fixtures/new-games.json', import.meta.url);
  const json = `${JSON.stringify({ divider: G, cases, chosen }, null, 1)}\n`;
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, json);
  assert.deepEqual(JSON.parse(json), JSON.parse(await fs.readFile(file, 'utf8')), 'run it with UPDATE_FIXTURES=1, then the app\'s tests');
});

test('the simple oracle: every number has one answer, and a yes is likelier when it should be', () => {
  for (const column of [0, 1, 2] as const) {
    const from = ANSWERS.map((a) => a.from[column]);
    assert.equal(from[0], 1);
    assert.ok(from.every((n, i) => !i || n > from[i - 1]) && from.at(-1)! <= 20);
  }
  assert.deepEqual([0, 1, 2].map((i) => 21 - ANSWERS[3].from[i]), [6, 10, 14], 'a yes of some kind, in twenty');
  for (const l of ['en', 'pt'] as const) {
    assert.deepEqual([new Set(WORDS[l].actions).size, new Set(WORDS[l].themes).size, new Set(TWISTS[l]).size], [20, 20, 12]);
    // The tables have as many cells in every row.
    for (const table of oracleNote('X', l).split('\n\n').filter((p) => p.startsWith('|'))) assert.equal(new Set(table.trim().split('\n').map((r) => r.split('|').length)).size, 1);
  }
  assert.match(oracleNote('X', 'en'), /\| 1–3 \| 1–2 \| 1 \| \*\*No, and…\*\* something makes it worse \|/);
  assert.match(oracleNote('X', 'pt'), /\| 20 \| 19–20 \| 18–20 \| \*\*Sim, e…\*\* corre melhor do que perguntaste \|/);
});
