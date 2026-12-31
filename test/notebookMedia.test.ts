// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { addDayMedia } from '../src/dailyMedia.ts';
import { TEXTS } from '../src/i18n.ts';
import { shownTitle } from '../src/mediaDetails.ts';
import { addMedia, dayMedia, type Seen } from '../src/notebookMedia.ts';
import { cookedDays } from '../src/notebookDays.ts';
import { shelfPage } from '../src/notebookPlays.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const NOW = new Date(2026, 11, 23, 21);
const DAY = 'Daily/2026-12-23.md';
let vault: string;
let c: any;
const write = async (note: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const add = (seen: Seen) => addMedia(c, seen, NOW, async (note, to) => write(note, to(await read(note))));

beforeEach(async () => {
  vault = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'nb-media-')));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), taskLists: [], habits: [], language: 'en', vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', mediaFolder: 'Media', mediaTemplate: 'Templates/Media.md' } };
  await write(DAY, '---\nread: false\nwatching: []\n---\nMy day\n');
  await write('Templates/Media.md', '---\ntype:\nstatus: want\nstart:\nend:\nrating:\nlink:\n---\n# {{title}}\n');
  await write('Media/Books/Dune.md', '---\ntype: book\nstatus: want\nstart:\nend:\n---\nMine\n');
  await write('Media/Films/Emma.md', '---\ntype: film\nstatus: watched\nstart: 2026-01-02\nend: 2026-01-02\n---\n');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('a film watched: its note from the template, finished, with stars, and in the day', async () => {
  assert.deepEqual(await add({ kind: 'film', title: ' Past: Lives ', finished: true, rating: 4 }), { note: 'Media/Films/Past Lives.md', made: true });
  assert.equal(await read('Media/Films/Past Lives.md'), '---\ntype: film\nstatus: watched\nstart: 2026-12-23\nend: 2026-12-23\nrating: 4\nlink:\n---\n# Past Lives\n');
  assert.equal(await read(DAY), '---\nread: false\nwatching:\n  - "[[Past Lives]]"\n---\nMy day\n');
  assert.deepEqual((await dayMedia(c, NOW)).today, [{ note: 'Media/Films/Past Lives.md', name: 'Past Lives', kind: 'film', status: 'watched', rating: 4 }]);
  await write('Media/Films/Past Lives.md', (await read('Media/Films/Past Lives.md')).replace('link:', 'cover: https://covers.example.com/1.jpg'));
  assert.deepEqual((await dayMedia(c, NOW)).today[0].cover, { url: 'https://covers.example.com/1.jpg' });
});

test('an album is said without its artist, who is beside it; its note keeps its name, and Obsidian gets the same in the link', async () => {
  const album = 'Media/Music/Ana Reis/Night Tide - Ana Reis.md';
  await write(album, '---\ntype: music\nstatus: want\nstart:\nend:\nrating:\ncreator: "[[Ana Reis]]"\n---\n');
  await write('Media/Books/Salt - Ana Reis.md', '---\ntype: book\ncreator: Ana Reis\n---\n');
  assert.deepEqual(await add({ kind: 'music', title: 'Night Tide - Ana Reis' }), { note: album, made: false });
  assert.match(await read(DAY), /^listening:\n  - "\[\[Night Tide - Ana Reis\|Night Tide\]\]"$/m);
  await add({ kind: 'music', title: 'Night Tide - Ana Reis' });
  assert.equal((await read(DAY)).split('Night Tide').length, 3, 'once');
  const { known, today } = await dayMedia(c, NOW);
  assert.deepEqual(today.map((m) => [m.note, m.name, m.creator]), [[album, 'Night Tide', 'Ana Reis']]);
  assert.ok(known.some((k) => k.name === 'Night Tide - Ana Reis'), 'what is typed finds it by its whole name');
  const said = (note: string, text: string) => shownTitle(note, `---\ntype: music\n${text}\n---\n`, TEXTS.en);
  assert.deepEqual(said('Ana Réis – Night Tide.md', 'creator: ana reis'), { name: 'Night Tide', by: 'ana reis' });
  assert.deepEqual(said('Night Tide - Ana Reis.md', 'creator: Ana Reis, Rui Sol'), { name: 'Night Tide', by: 'Ana Reis, Rui Sol' });
  assert.deepEqual(said('Night - Tide.md', 'creator: Ana Reis'), { name: 'Night - Tide', by: 'Ana Reis' });
  assert.deepEqual(said('Night Tide - Ana Reis.md', 'creator:'), { name: 'Night Tide - Ana Reis' });
  assert.deepEqual(shownTitle('Salt - Ana Reis.md', await read('Media/Books/Salt - Ana Reis.md'), TEXTS.en), { name: 'Salt - Ana Reis' });
});

test('the phone app writes the same in a title there already', async () => {
  const notes = {
    want: '---\ntype: X\nstatus: want\nstart:\nend:\nrating:\n---\nMine\n', going: '---\ntype: X\nstatus: STATUS\nstart: 2026-12-01\n---\n',
    done: '---\ntype: X\nstatus: DONE\nstart: 2026-01-02\nend: 2026-01-03\nrating: 2\n---\n', bare: '---\ntype: X\n---\nMine',
  };
  const words: Record<string, [string, string]> = { liveplay: ['watching', 'watched'], liveplayHeard: ['listening', 'listened'], film: ['watching', 'watched'], series: ['watching', 'watched'], book: ['reading', 'read'], game: ['playing', 'played'], ttrpg: ['playing', 'played'], music: ['listening', 'listened'], podcast: ['listening', 'listened'], artist: ['listening', 'listened'] };
  const said: object[] = [];
  for (const [kind, [now, done]] of Object.entries(words)) for (const [what, text] of Object.entries(notes)) for (const [finished, rating] of [[false, 0], [true, 0], [true, 4]] as const) {
    const before = text.replace('X', kind.replace('Heard', '')).replace('STATUS', now).replace('DONE', done);
    const note = `Media/${kind} ${what} ${finished} ${rating}.md`;
    await write(note, before);
    await add({ kind, title: note.slice(6, -3), finished, rating });
    said.push({ kind, finished, rating, before, after: await read(note) });
  }
  const file = new URL('./fixtures/seen.json', import.meta.url);
  const json = `${JSON.stringify(said, null, 1)}\n`;
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, json);
  assert.deepEqual(JSON.parse(json), JSON.parse(await fs.readFile(file, 'utf8')), 'run it with UPDATE_FIXTURES=1, then the tests of the app');
});

test('one there already goes on, or is finished, and keeps its text', async () => {
  assert.deepEqual(await add({ kind: 'book', title: 'dune' }), { note: 'Media/Books/Dune.md', made: false });
  assert.match(await read('Media/Books/Dune.md'), /status: reading\nstart: 2026-12-23\nend:\s*\n---\nMine/);
  await add({ kind: 'book', title: 'Dune', finished: true });
  assert.match(await read('Media/Books/Dune.md'), /status: read\nstart: 2026-12-23\nend: 2026-12-23\n---\nMine/);
  assert.equal(await read(DAY), '---\nread: false\nwatching: []\nreading:\n  - "[[Dune]]"\n---\nMy day\n', 'once');
});

test('again: the day it was finished first stays, and a new rating is written', async () => {
  await add({ kind: 'film', title: 'Emma', finished: true, rating: 5 });
  assert.match(await read('Media/Films/Emma.md'), /status: watched\nstart: 2026-01-02\nend: 2026-01-02\nrating: 5\n/);
});

test("a film with a book's name has a name of its own", async () => {
  assert.equal((await add({ kind: 'film', title: 'Dune', finished: true })).note, 'Media/Films/Dune (film).md');
  assert.equal((await add({ kind: 'film', title: 'Dune', finished: true })).made, false);
  assert.match(await read(DAY), /watching:\n {2}- "\[\[Dune \(film\)\]\]"\n---/);
  assert.match(await read('Media/Books/Dune.md'), /status: want/);
});

test('an album is listened to in a day, and an artist has no status', async () => {
  await add({ kind: 'music', title: 'Blue' });
  await add({ kind: 'artist', title: 'Quartet', finished: true });
  const { known } = await dayMedia(c, NOW);
  const text = async (name: string) => read(known.find((k) => k.name === name)!.note);
  assert.match(await text('Blue'), /status: listened\nstart: 2026-12-23\nend: 2026-12-23/);
  assert.doesNotMatch(await text('Quartet'), /status:|2026-12-23/);
});

test('a project worked on goes to the day, and its note stays as it is', async () => {
  const scarf = '---\nstatus: in progress\n---\n![[scarf.png]]\n';
  await write('Crafts/Scarf.md', scarf);
  await write('Crafts/scarf.png', 'png');
  await write('Crafts/Hat.md', '---\nstatus: paused\n---\n');
  await write('Media/Books/Hat.md', '---\ntype: book\n---\n');
  await write('Crafts/Old.md', '---\nstatus: finished\n---\n');
  assert.deepEqual(await add({ kind: 'project', title: 'scarf', finished: true, rating: 5 }), { note: 'Crafts/Scarf.md', made: false });
  await add({ kind: 'project', title: 'Hat' });
  await add({ kind: 'project', title: 'Scarf' });
  assert.equal(await read('Crafts/Scarf.md'), scarf);
  assert.match(await read(DAY), /making:\n {2}- "\[\[Scarf\]\]"\n {2}- "\[\[Crafts\/Hat\|Hat\]\]"\n---/);
  const { known, today } = await dayMedia(c, NOW);
  assert.deepEqual(known.filter((k) => k.kind === 'project').map((k) => k.name), ['Hat', 'Scarf']);
  assert.deepEqual(today, [{ name: 'Scarf', kind: 'project', note: 'Crafts/Scarf.md', cover: { image: 'Crafts/scarf.png' } }, { name: 'Hat', kind: 'project', note: 'Crafts/Hat.md' }]);
  await assert.rejects(add({ kind: 'project', title: 'Old' }), /no project/);
  await write('Other/Scarf.md', scarf);
  await assert.rejects(add({ kind: 'project', title: 'Scarf' }), /More than one/);
});

test('what was cooked goes to a list of its own: a recipe there is, or a new one', async () => {
  const soup = '---\nstatus: made\ncover: https://covers.example.com/soup.jpg\n---\n## Steps\n1. Boil.\n';
  assert.equal((await dayMedia(c, NOW)).cooks, false);
  await assert.rejects(add({ kind: 'recipe', title: 'Soup' }), /section of recipes/);
  await write('Recipes/Soup.md', soup);
  assert.deepEqual(await add({ kind: 'recipe', title: 'soup', finished: true, rating: 5 }), { note: 'Recipes/Soup.md', made: false });
  await add({ kind: 'recipe', title: 'Soup', note: 'Recipes/Soup.md' });
  assert.equal(await read('Recipes/Soup.md'), soup, 'its note stays as it is');
  assert.equal(await read(DAY), '---\nread: false\nwatching: []\ncooking:\n  - "[[Soup]]"\n---\nMy day\n', 'once, and no project');
  assert.deepEqual(await add({ kind: 'recipe', title: 'Bean stew' }), { note: 'Recipes/Bean stew.md', made: true });
  const made = await read('Recipes/Bean stew.md');
  assert.ok(made.includes('# Bean stew') && made.includes('WHERE contains(cooking, this.file.link)'));
  const { known, cooks, today } = await dayMedia(c, NOW);
  assert.equal(cooks, true);
  assert.deepEqual(known.filter((k) => k.kind === 'recipe').map((k) => k.name), ['Bean stew', 'Soup']);
  assert.deepEqual(today, [{ name: 'Soup', kind: 'recipe', note: 'Recipes/Soup.md', cover: { url: 'https://covers.example.com/soup.jpg' } }, { name: 'Bean stew', kind: 'recipe', note: 'Recipes/Bean stew.md' }]);
});

test('two recipes with a name are told apart from their own pages, and a habit called cooking is left alone', async () => {
  await write('Recipes/Soup.md', 'One');
  await write('Recipes/Winter/Soup.md', 'Two');
  await assert.rejects(add({ kind: 'recipe', title: 'Soup' }), /More than one recipe/);
  await assert.rejects(add({ kind: 'recipe', title: 'Soup', note: 'Media/Books/Dune.md' }), /section of recipes/);
  await add({ kind: 'recipe', title: 'Soup', note: 'Recipes/Winter/Soup.md' });
  assert.match(await read(DAY), /cooking:\n {2}- "\[\[Recipes\/Winter\/Soup\|Soup\]\]"\n/);
  assert.deepEqual((await dayMedia(c, NOW)).today.map((t) => t.note), ['Recipes/Winter/Soup.md']);
  assert.deepEqual([await cookedDays(c, 'Recipes/Winter/Soup.md'), await cookedDays(c, 'Recipes/Soup.md')], [[{ date: '2026-12-23', note: DAY }], []]);
  const habit = '---\ncooking: true\n---\n';
  await write(DAY, habit);
  c.habits = [{ property: 'cooking' }];
  assert.deepEqual((await dayMedia(c, NOW)).today, []);
  await assert.rejects(add({ kind: 'recipe', title: 'Soup', note: 'Recipes/Soup.md' }), /habit/);
  assert.equal(await read(DAY), habit);
});

test('what cannot be written is said, and nothing is made', async () => {
  const files = async () => (await fs.readdir(vault, { recursive: true })).sort();
  const had = await files();
  await assert.rejects(add({ kind: 'film', title: ' / ' }), /title/);
  await assert.rejects(add({ kind: 'other', title: 'X' }), /kind/);
  await assert.rejects(add({ kind: 'film', title: 'X', rating: 9 }), /rating/);
  await write(DAY, 'no properties');
  await assert.rejects(add({ kind: 'film', title: 'X' }), /no properties/);
  await fs.rm(path.join(vault, DAY));
  await assert.rejects(add({ kind: 'film', title: 'X' }), /isn’t there/);
  assert.deepEqual(await files(), had.filter((f) => f.replace(/\\/g, '/') !== DAY));
});

test('an item goes to its list, in the line endings of the note', () => {
  assert.equal(addDayMedia('---\r\nreading: ["[[A]]"]\r\nx: 1\r\n---\r\n', 'reading', '[[B]]'), '---\r\nreading:\r\n  - "[[A]]"\r\n  - "[[B]]"\r\nx: 1\r\n---\r\n');
  const same = '---\nreading: ["[[Books/A|a]]"]\n---\n';
  assert.equal(addDayMedia(same, 'reading', '[[A]]'), same);
});

test('an actual play: its note goes in the game, from the template, and in what was watched or listened to', async () => {
  await assert.rejects(add({ kind: 'liveplay', title: 'The Long Night', system: 'Moonfall' }), /Choose the game/, 'there are no games');
  await write('RPG/Moonfall/Moonfall.md', '---\nsystem: Moonfall\n---\n');
  await assert.rejects(add({ kind: 'liveplay', title: 'The Long Night' }), /Choose the game/);
  const night = 'RPG/Moonfall/Liveplays/The Long Night.md';
  assert.deepEqual(await add({ kind: 'liveplayHeard', title: 'The Long Night', system: 'moonfall' }), { note: night, made: true });
  assert.match(await read(night), /^---\ntype: liveplay\nsystem: "?Moonfall"?\n[^]*status: listening\n[^]*start: 2026-12-23\nend:\s*\nrating:/);
  assert.match(await read(DAY), /listening:\n {2}- "\[\[The Long Night\]\]"\n---/);
  // Known by now: its game is in its note.
  assert.deepEqual(await add({ kind: 'liveplay', title: 'the long night', finished: true, rating: 4 }), { note: night, made: false });
  assert.match(await read(night), /status: watched\n[^]*start: 2026-12-23\nend: 2026-12-23\nrating: 4\n/);
  // A film has the name already: the game's goes before it.
  assert.equal((await add({ kind: 'liveplay', title: 'Emma', system: 'Moonfall' })).note, 'RPG/Moonfall/Liveplays/Moonfall - Emma.md');
  const { known, systems, today } = await dayMedia(c, NOW);
  assert.deepEqual(systems, ['Moonfall']);
  assert.deepEqual(known.filter((k) => k.kind === 'liveplay').map((k) => [k.name, k.system]), [['Moonfall - Emma', 'Moonfall'], ['The Long Night', 'Moonfall']]);
  assert.deepEqual(today.map((x) => [x.name, x.kind, x.status, x.rating]), [['The Long Night', 'liveplay', 'watched', 4], ['Moonfall - Emma', 'liveplay', 'watching', undefined]]);
});

test('the first shelf has the actual plays of the games, with their game', async () => {
  const here = { ...c, stateDir: path.join(vault, '.state'), taskLists: [] };
  await write('RPG/Moonfall/Moonfall.md', '---\nsystem: Moonfall\n---\n');
  await write('RPG/Moonfall/Liveplays/Embers.md', '---\nstatus: listening\nstart: 2026-12-20\n---\n');
  await write('RPG/Moonfall/Liveplays/Liveplays.md', 'What to look for\n');
  await write('RPG/Moonfall/Sessions/One.md', 'Ours\n');
  await write('.state/notebook.json', JSON.stringify({ kinds: { Media: 'shelf', Other: 'shelf', RPG: 'systems' } }));
  await write('Other/Tea.md', '---\ntype: book\n---\n');
  const plays = async (folder: string) => (await shelfPage(here, folder)).shelves.flatMap((s) => s.items.filter((i) => i.kind === 'liveplay').map((i) => ({ shelf: s.shelf, ...i })));
  assert.deepEqual(await plays('Media'), [{ shelf: 'now', note: 'RPG/Moonfall/Liveplays/Embers.md', name: 'Embers', kind: 'liveplay', creator: 'Moonfall', day: '2026-12-20' }]);
  assert.deepEqual(await plays('Other'), []);
});
