// SPDX-License-Identifier: GPL-3.0-or-later
// The vault as a notebook: dividers, chapters, search, new notes and the inbox.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import * as nb from '../src/notebook.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const write = async (note: string, text = '', minutesAgo = 0) => {
  const file = path.join(vault, note);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
  const at = new Date(Date.now() - minutesAgo * 60_000);
  await fs.utimes(file, at, at);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const names = (list: { name: string }[]) => list.map((x) => x.name);

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-notebook-'));
  c = { vaultPath: vault, language: 'en', taskLists: [], vault: { ...DEFAULT_ROLES, inboxFolder: '05 📥 Inbox', templatesFolder: '85 🧩 Templates' } } as unknown as Config;
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('a folder name is split into its emoji and its name', () => {
  const cases: [string, string, string][] = [
    ['35 🎨 Crafts', 'Crafts', '🎨'], ['Projects', 'Projects', ''], ['72 🗂️ Misc', 'Misc', '🗂️'], ['🏳️‍🌈 Pride', 'Pride', '🏳️‍🌈'],
    ['2026', '2026', ''], ['2026 Trips', 'Trips', ''], ['👩🏽‍🎨 Art', 'Art', '👩🏽‍🎨'], ['3D prints', '3D prints', ''], ['📦', '📦', ''], ['01 - Home', 'Home', ''],
  ];
  for (const [folder, name, icon] of cases) assert.deepEqual(nb.folderLabel(folder), { name, icon }, folder);
});

test('the dividers are the top folders in order, without the inbox, the templates and hidden ones', async () => {
  for (const n of ['100 Last/a.md', '20 🎲 Games/a.md', '35 🎨 Crafts/x/a.md', '05 📥 Inbox/a.md', '85 🧩 Templates/a.md', '.obsidian/a.md', '95 📦 Archive/a.md', 'Home.md']) await write(n);
  assert.deepEqual((await nb.dividers(c)).map((d) => [d.name, d.more]), [['Games', false], ['Crafts', false], ['Archive', true], ['Last', false], ['', true]]);
});

test('a folder with the inbox or templates inside it is still a divider', async () => {
  c.vault = { ...c.vault, inboxFolder: 'Notes/Inbox', templatesFolder: '' };
  await write('Notes/a.md');
  assert.deepEqual(names(await nb.dividers(c)), ['Notes']);
});

test("a divider's notes come by chapter, newest first", async () => {
  await write('35 🎨 Crafts/Loose.md');
  await write('35 🎨 Crafts/10 Projects/Old.md', '', 60);
  await write('35 🎨 Crafts/10 Projects/New.md', '', 1);
  await write('35 🎨 Crafts/10 Projects/Done/Scarf.md');
  await write('35 🎨 Crafts/picture.png');
  assert.deepEqual((await nb.chapters(c, '35 🎨 Crafts')).map((ch) => [ch.name, names(ch.notes)]), [['', ['Loose']], ['Projects', ['New', 'Old']], ['Projects / Done', ['Scarf']]]);
  for (const bad of ['..', '.obsidian', '35 🎨 Crafts/10 Projects', 'C:\\']) await assert.rejects(nb.chapters(c, bad), /not in the vault/);
});

test('search finds every word, in any order, without accents or capitals, names first', async () => {
  await write('A/Pão de forma.md', 'Farinha e água.');
  await write('A/Compras.md', `${'x '.repeat(60)}comprar farinha para o PÃO de sábado`);
  await write('85 🧩 Templates/Pão.md', 'forma');
  const found = await nb.search(c, 'pao');
  assert.deepEqual(names(found), ['Pão de forma', 'Compras']);
  assert.equal(found[0].around, undefined);
  assert.match(found[1].around!, /farinha para o PÃO de sábado/);
  assert.deepEqual(names(await nb.search(c, 'sabado farinha')), ['Compras']);
  assert.deepEqual(await nb.search(c, '  '), []);
});

// The phone app's own test (SearchTest.kt) finds the same. After a change that is meant: UPDATE_FIXTURES=1 node --test test/notebook.test.ts
test('the search says the same as on the phone', async () => {
  const notes: [string, string, number][] = [
    ['A/Pão de forma.md', 'Farinha e água.', 50],
    ['A/Compras.md', `---\nday: 1\n---\n${'x '.repeat(60)}comprar farinha\n\n- para o PÃO de sábado, e ${'depois '.repeat(20)}`, 40],
    ['B/C/Forma nova.md', 'Um pão, de novo.', 30],
    ['B/pao 10.md', '', 200], ['B/pao 9.md', '', 200],
    ['Straße İx.md', 'Ünïcode ß · 日本 🎨 fim', 10],
    ['Loose.md', 'cafe\u0301 com leite', 5],
    // An emoji where the words around are cut, at each end.
    ['Mended.md', `🔨${'b'.repeat(38)} remendo ${'c'.repeat(91)}🔨 fim`, 3],
  ];
  for (const [note, text, ago] of notes) await write(note, text, ago);
  // Two that changed at the same moment go by their names.
  const at = new Date(Date.UTC(2020, 0, 1));
  for (const n of ['B/pao 10.md', 'B/pao 9.md']) await fs.utimes(path.join(vault, n), at, at);
  const cases = [];
  for (const q of ['pao', 'PÃO forma', 'forma pao de', 'sabado farinha', 'café', 'strasse', 'straße', 'ix', '日本 fim', 'unicode', 'nada disto', '  ', 'remendo']) {
    cases.push({ q, found: (await nb.search(c, q)).map((f) => ({ note: f.note, around: f.around ?? '' })) });
  }
  const now = { notes: notes.map(([note, text, ago]) => ({ note, text, changed: 1000 - ago })), cases };
  const file = new URL('./fixtures/search.json', import.meta.url);
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, `${JSON.stringify(now, null, 1)}\n`);
  assert.deepEqual(now, JSON.parse(await fs.readFile(file, 'utf8')));
  assert.equal(cases.at(-1)!.found[0].around, `${'b'.repeat(38)} remendo ${'c'.repeat(91)}`);
  assert.deepEqual(cases[0].found.map((f) => f.note), ['A/Pão de forma.md', 'B/pao 9.md', 'B/pao 10.md', 'B/C/Forma nova.md', 'A/Compras.md']);
});

test('the notes a note links to, once each, and only those there are', async () => {
  await write('A/One.md');
  await write('B/Two.md');
  const text = '[[One]] [[one|again]] ![[B/Two#Part]] [[Missing]] [[Self]]';
  await write('A/Self.md', text);
  assert.deepEqual((await nb.linkedNotes(c, 'A/Self.md', text)).map((l) => l.note), ['A/One.md', 'B/Two.md']);
});

test('a new note never takes the place of another', async () => {
  await write('A/Idea.md', 'mine');
  assert.equal(await nb.newNote(c, 'A', 'Idea'), 'A/Idea 2.md');
  assert.equal(await nb.newNote(c, 'A', '../../out: side?'), 'A/out side.md');
  assert.equal(await read('A/Idea.md'), 'mine');
  await assert.rejects(nb.newNote(c, 'A', ' .. '), /name/);
  await assert.rejects(nb.newNote(c, '../A', 'x'), /not in the vault/);
});

test('the inbox: written down, then filed without replacing a note', async () => {
  await write('A/Buy string.md', 'the first');
  await nb.addToInbox(c, 'Buy string\nthe blue one', new Date());
  const [one] = await nb.inboxNotes(c);
  assert.equal(one.name, 'Buy string');
  await assert.rejects(nb.fileNote(c, 'A/Buy string.md', 'A'), /inbox/);
  assert.equal(await nb.fileNote(c, one.note, 'A'), 'A/Buy string 2.md');
  assert.equal(await read('A/Buy string.md'), 'the first');
  assert.equal(await read('A/Buy string 2.md'), 'Buy string\nthe blue one\n');
  assert.deepEqual(await nb.inboxNotes(c), []);
  await assert.rejects(nb.addToInbox(c, ' ', new Date()), /Write/);
});

test('the window remembers its language', async () => {
  const dir = path.join(vault, 'state');
  assert.equal(await nb.windowLanguage(dir), 'en');
  await nb.setWindowLanguage(dir, 'pt');
  assert.equal(await nb.windowLanguage(dir), 'pt');
  await assert.rejects(nb.setWindowLanguage(dir, 'xx'), /language/);
  assert.equal(await nb.goingAs(dir), 'cards');
  await nb.setGoingAs(dir, 'list');
  assert.deepEqual([await nb.goingAs(dir), await nb.windowLanguage(dir)], ['list', 'pt']);
  await assert.rejects(nb.setGoingAs(dir, 'pile'), /way/);
  assert.deepEqual(await nb.pagesAsList(dir), []);
  for (const page of ['Media', 'home-now', 'Media']) await nb.setPageAs(dir, page, 'list');
  assert.deepEqual(await nb.pagesAsList(dir), ['home-now', 'Media']);
  await nb.setPageAs(dir, 'Media', 'cards');
  assert.deepEqual([await nb.pagesAsList(dir), await nb.goingAs(dir)], [['home-now'], 'list'], 'each page has its own');
  await assert.rejects(nb.setPageAs(dir, '', 'list'), /way/);
});

test('the window remembers which parts of Today are folded', async () => {
  const dir = path.join(vault, 'state');
  assert.deepEqual(await nb.foldedParts(dir), []);
  await nb.setFolded(dir, 'media', true);
  await nb.setFolded(dir, 'agenda', true);
  await nb.setFolded(dir, 'agenda', true);
  assert.deepEqual(await nb.foldedParts(dir), ['agenda', 'media']);
  await nb.setFolded(dir, 'agenda', false);
  assert.deepEqual(await nb.foldedParts(dir), ['media']);
  await assert.rejects(nb.setFolded(dir, 'habits', true), /part/);
  await assert.rejects(nb.setFolded(dir, 'tasks', 'yes'), /part/);
  await nb.setFolded(dir, 'shelf:book', true);
  await nb.setFolded(dir, 'shelf:film:want', true);
  assert.deepEqual(await nb.foldedParts(dir), ['media', 'shelf:book', 'shelf:film:want']);
  await nb.setFolded(dir, 'shelf:book', false);
  assert.deepEqual(await nb.foldedParts(dir), ['media', 'shelf:film:want']);
  for (const part of ['shelf', 'shelf:hat', 'shelf:book:lost', 'shelf:book:want:x']) await assert.rejects(nb.setFolded(dir, part, true), /part/);
});

test("a divider's kind of page: a calendar for the daily notes, a list for the rest, or what was chosen", async () => {
  c.stateDir = path.join(vault, 'state');
  await write('Daily/2026-12-01.md');
  await write('Games/a.md');
  const kinds = async () => (await nb.dividerPages(c)).map((d) => [d.name, d.kind]);
  assert.deepEqual(await kinds(), [['Daily', 'calendar'], ['Games', 'list']]);
  assert.equal((await nb.dividerPages({ ...c, vault: { ...c.vault, mediaFolder: 'Games' } })).find((d) => d.folder === 'Games')?.kind, 'shelf');
  const lists = { ...c, taskLists: [{ key: 'home' }] as any, vault: { ...c.vault, tasksFolder: 'Games' } };
  await nb.setPageKind(lists, 'Daily', 'tasks');
  assert.deepEqual((await nb.dividerPages(lists)).filter((d) => d.name !== 'state').map((d) => [d.kind, d.tasks]), [['calendar', false], ['tasks', true]], 'the tasks are only in their own folder');
  await nb.setWindowLanguage(c.stateDir, 'pt');
  await nb.setPageKind(c, 'Games', 'calendar');
  await nb.setPageKind(c, 'Daily', 'list');
  assert.deepEqual((await kinds()).filter(([n]) => n !== 'state'), [['Daily', 'list'], ['Games', 'calendar']]);
  assert.equal(await nb.windowLanguage(c.stateDir), 'pt', 'the language stays');
  await assert.rejects(nb.setPageKind(c, 'Games', 'rack'), /kind/);
  await assert.rejects(nb.setPageKind(c, '..', 'list'), /not in the vault/);
});

test('a divider turned off leaves its place, keeps its notes, and comes back as it was', async () => {
  c.stateDir = path.join(vault, '.state');
  for (let i = 10; i < 23; i++) await write(`${i} F${i}/a.md`, i === 10 ? 'a kite' : '');
  await write('Loose.md');
  const pages = async () => (await nb.dividerPages(c)).map((d) => ({ name: d.name, more: d.more, hidden: d.hidden }));
  const before = await pages();
  assert.deepEqual(before.filter((d) => d.more).map((d) => d.name), ['F21', 'F22', '']);
  // Both at once: neither is lost.
  await Promise.all([nb.showDivider(c, '10 F10', false), nb.showDivider(c, '', false), nb.setPageKind(c, '11 F11', 'shelf')]);
  const after = await nb.dividerPages(c);
  assert.deepEqual(after.filter((d) => d.hidden).map((d) => d.folder), ['10 F10', '']);
  assert.deepEqual(after.filter((d) => d.more && !d.hidden).map((d) => d.name), ['F22'], 'the next one takes its place');
  assert.equal(after.find((d) => d.name === 'F11')?.kind, 'shelf');
  assert.deepEqual((await nb.search(c, 'kite')).map((n) => n.note), ['10 F10/a.md']);
  assert.deepEqual((await nb.chapters(c, '10 F10')).map((ch) => names(ch.notes)), [['a']]);
  await nb.showDivider(c, '10 F10', true);
  await nb.showDivider(c, '', true);
  assert.deepEqual(await pages(), before);
  await assert.rejects(nb.showDivider(c, '..', false), /not in the vault/);
  await assert.rejects(nb.showDivider(c, '10 F10', 'no'), /whether/);
});

test('Home and Today can be hidden, coloured and moved, and the folders still go by their names', async () => {
  c.stateDir = path.join(vault, '.state');
  await write('10 A/a.md', 'x');
  await write('20 B/b.md', 'x');
  const own = async () => (await nb.ownTabs(c.stateDir)).map((o) => [o.own, o.hidden, o.colour, o.at]);
  assert.deepEqual(await own(), [['home', false, null, 0], ['today', false, null, 1]]);
  await Promise.all([nb.showDivider(c, '/today', false), nb.colourDivider(c, '/home', 3)]);
  const folders = (await nb.dividerPages(c)).map((d) => d.folder).filter(Boolean);
  await nb.orderDividers(c, ['/today', folders[0], '/home', ...folders.slice(1)]);
  assert.deepEqual(await own(), [['home', false, 3, 2], ['today', true, null, 0]]);
  assert.deepEqual(await nb.dividerOrder(c.stateDir), [], 'no folder moved');
  await nb.orderDividers(c, ['/home', '/today', ...folders.toReversed()]);
  assert.deepEqual(await nb.dividerOrder(c.stateDir), folders.toReversed());
  await nb.colourDivider(c, '/home', null);
  await nb.showDivider(c, '/today', true);
  assert.deepEqual(await own(), [['home', false, null, 0], ['today', false, null, 1]]);
  await assert.rejects(nb.colourDivider(c, folders[0], null), /colour/, 'only those two have one of their own');
  await assert.rejects(nb.orderDividers(c, ['/settings', ...folders]), /not in the vault/);
});

test('a month has its days, the other notes of each, and the notes of no day', async () => {
  await write('Daily/2026-12-19.md', '---\nread: true\n---\n%% vault-sync:start agenda %%\n- Dentist\n%% vault-sync:end agenda %%\n\n## What I did\nSaw **Dune** with [[People/Sam|Sam]].\n- [ ] \n- walked\n');
  await write('Daily/2026-12-20.md', '## What I did\n');
  await write('Daily/2026-11-30.md', 'before');
  await write('Daily/2026-12-19 Dinner.md');
  await write('Daily/2026-13-45.md');
  await write('Daily/Trip.md', '---\ndate: 2026-12-24\n---\n');
  await write('Daily/Ideas/Loose.md');
  const m = await nb.calendarMonth(c, 'Daily', '2026-12');
  assert.deepEqual(m.days, [
    { date: '2026-12-19', others: [{ note: 'Daily/2026-12-19 Dinner.md', name: '2026-12-19 Dinner' }], note: 'Daily/2026-12-19.md', text: 'Saw Dune with Sam. · walked' },
    { date: '2026-12-20', others: [], note: 'Daily/2026-12-20.md', text: '' },
    { date: '2026-12-24', others: [{ note: 'Daily/Trip.md', name: 'Trip' }] },
  ]);
  assert.deepEqual(m.undated.map((ch) => [ch.name, names(ch.notes)]), [['', ['2026-13-45']], ['Ideas', ['Loose']]]);
  for (const month of ['2026-13', '', '../x']) await assert.rejects(nb.calendarMonth(c, 'Daily', month), /month/);
});

test('daily notes with another name and in subfolders are found too', async () => {
  c.vault = { ...c.vault, dailyFormat: 'YYYY/MM/DD-MM-YYYY' };
  await write('Daily/2026/12/09-12-2026.md', 'hello');
  const m = await nb.calendarMonth(c, 'Daily', '2026-12');
  assert.deepEqual(m.days.map((d) => [d.date, d.text]), [['2026-12-09', 'hello']]);
  assert.deepEqual(m.undated, []);
});

// The phone app makes the same months of the same notes (CalendarMonthTest.kt).
// After a change that is meant: UPDATE_FIXTURES=1 node --test test/notebook.test.ts
test('the months the phone app has to make too', async () => {
  const notes: Record<string, string> = {
    'Days/2026-12-19.md': '---\nread: true\n---\n%% vault-sync:start agenda %%\n- Dentist\n%% vault-sync:end agenda %%\n\n## What I did\nSaw **Dune** with [[People/Sam|Sam]].\n- [ ] \n- walked\n1. first\n> quoted\n---\n',
    'Days/2026-12-20.md': '## What I did\n%% only a comment %%\n```\ncode\n```\n', 'Days/2026-12-21.md': `${'🌙 long words '.repeat(12)}\r\n`, 'Days/2026-11-30.md': 'before',
    'Days/2026-12-19 Dinner.md': '', 'Days/2026-12-19 10 Later.md': '', 'Days/2026-12-19 9 Sooner.md': '', 'Days/2026-13-45.md': '', 'Days/12026-12-19.md': '',
    'Days/Trip.md': '---\ndate: "2026-12-24T10:00"\n---\n', 'Days/Ideas/Loose.md': 'x', 'Days/2026/12/09-12-2026.md': 'hello', 'Days/2026/11/09-11-2026.md': 'no',
  };
  for (const [n, text] of Object.entries(notes)) await write(n, text);
  const cases = [];
  for (const format of ['YYYY-MM-DD', 'YYYY/MM/DD-MM-YYYY']) {
    const m = await nb.calendarMonth({ ...c, vault: { ...c.vault, dailyFolder: 'Days', dailyFormat: format } }, 'Days', '2026-12');
    cases.push({ format, dateKey: c.vault.propertyNames.eventDate, days: m.days.map((d) => ({ date: d.date, note: d.note ?? null, text: d.text ?? null, others: d.others.map((o) => o.note) })), undated: m.undated.flatMap((ch) => ch.notes.map((n) => n.note)).sort() });
  }
  const now = { folder: 'Days', month: '2026-12', notes, cases };
  const file = new URL('./fixtures/calendar-month.json', import.meta.url);
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, `${JSON.stringify(now, null, 1)}\n`);
  assert.deepEqual(JSON.parse(JSON.stringify(now)), JSON.parse(await fs.readFile(file, 'utf8')));
});

test("another day's note comes from the daily template, and never replaces one", async () => {
  c.vault = { ...c.vault, dailyTemplate: 'T/Daily.md' };
  await assert.rejects(nb.newDayNote(c, '2026-12-24', new Date()), /template/);
  await write('T/Daily.md', '# {{title}}\n');
  assert.equal(await nb.newDayNote(c, '2026-12-24', new Date()), 'Daily/2026-12-24.md');
  assert.equal(await read('Daily/2026-12-24.md'), '# 2026-12-24\n');
  await write('Daily/2026-12-24.md', 'mine');
  await nb.newDayNote(c, '2026-12-24', new Date());
  assert.equal(await read('Daily/2026-12-24.md'), 'mine');
  for (const bad of ['2026-02-30', '../x', 5]) await assert.rejects(nb.newDayNote(c, bad, new Date()), /day/);
});

test('a shelf has the media by status, with covers, and the other notes apart', async () => {
  const note = (props: string) => `---\n${props}\n---\n`;
  await write('Media/Media.md', '# Media');
  await write('Media/Books/Dune.md', note('type: book\nstatus: want\ncover: "https://covers.example.com/1.jpg"\ncreator: "[[Frank Herbert]]"'));
  await write('Media/Books/Emma.md', note('type: Book\nstatus: read\nend: 2026-11-02\nrating: 4\ncover: "[[emma.png]]"'));
  await write('Media/Arrival.md', note('type: film\nstatus: watched\nend: 2026-12-02\nrating: 9'));
  await write('Media/Odd.md', note('type: film\ncover: "javascript:alert(1)"\nstatus: someday'));
  await write('Media/img/Emma.png', 'png');
  const s = await nb.shelves(c, 'Media');
  assert.deepEqual(s.shelves, [
    { shelf: 'want', items: [{ note: 'Media/Books/Dune.md', name: 'Dune', kind: 'book', cover: { url: 'https://covers.example.com/1.jpg' }, creator: 'Frank Herbert' }] },
    { shelf: 'done', items: [
      { note: 'Media/Arrival.md', name: 'Arrival', kind: 'film', day: '2026-12-02' },
      { note: 'Media/Books/Emma.md', name: 'Emma', kind: 'book', cover: { image: 'Media/img/Emma.png' }, rating: 4, day: '2026-11-02' },
    ] },
    { shelf: 'none', items: [{ note: 'Media/Odd.md', name: 'Odd', kind: 'film' }] },
  ]);
  assert.deepEqual(s.others.map((ch) => names(ch.notes)), [['Media']]);
  c.language = 'pt';
  await write('Media/Casa.md', note('tipo: livro\nestado: a ler\ninicio: 2026-12-01\ncapa: https://covers.example.com/2.jpg'));
  assert.deepEqual((await nb.shelves(c, 'Media')).shelves[0], { shelf: 'now', items: [{ note: 'Media/Casa.md', name: 'Casa', kind: 'book', cover: { url: 'https://covers.example.com/2.jpg' }, day: '2026-12-01' }] });
});

test("a note's picture is its cover, or the first image in its text that is there", async () => {
  c.language = 'en';
  await write('Projects/photos/scarf 1.png', 'png');
  await write('Projects/hat.jpg', 'jpg');
  const of = async (text: string) => (await nb.pictures(c, [{ note: 'Projects/Scarf.md', text }]))['Projects/Scarf.md'];
  assert.deepEqual(await of('---\ncover: https://covers.example.com/1.jpg\n---\n![[hat.jpg]]'), { url: 'https://covers.example.com/1.jpg' });
  assert.deepEqual(await of('---\ncover: ""\n---\n![[Other note]] ![[gone.png]]\n![[scarf 1.png|300]] ![[hat.jpg]]'), { image: 'Projects/photos/scarf 1.png' });
  assert.deepEqual(await of('![a](photos/scarf%201.png)'), { image: 'Projects/photos/scarf 1.png' });
  assert.deepEqual(await of('![a](https://example.com/a.png "title")'), { url: 'https://example.com/a.png' });
  for (const none of ['[[hat.jpg]]', '![a](http://example.com/a.png)', '![a](../../x.png)', '![a](%E0%A4%A)', '']) assert.equal(await of(none), undefined, none);
});

test('only images inside the vault are given as covers', async () => {
  await write('Media/a.png', 'png');
  await write('Media/a.md', 'secret');
  await write('.obsidian/b.png', 'png');
  assert.equal((await nb.vaultImage(c, 'Media/a.png')).type, 'image/png');
  for (const bad of ['Media/a.md', '../a.png', '.obsidian/b.png', 'Media/none.png', 'C:/Windows/x.png', '']) await assert.rejects(nb.vaultImage(c, bad), /not an image/, bad);
});

test('projects by status, with where they were left, the last update and their tasks', async () => {
  const now = new Date(2026, 11, 23, 12);
  const old = (now.getTime() - new Date(2026, 9, 1).getTime()) / 60_000 + (Date.now() - now.getTime()) / 60_000;
  await write('Making/Blanket.md', '---\nstatus: in progress\ncategory: "[[Crochet]]"\nstarted: 2026-12-01\n---\n## Where I left off\nRow **30**\n\n## Updates\n- 2026-12-20 · Chose [[Yarn|the yarn]]\n- 2026-12-02 · Began\n\n## To do\n- [x] Buy\n- [ ] Knit [[Square]]\n- [ ] Wash\n```\n- [ ] no\n```\n');
  await write('Making/Old.md', '---\nstatus: em curso\n---\n', old);
  await write('Making/Seen.md', '---\nstatus: in progress\n---\n', old);
  await write('Daily/2026-12-21.md', '---\nmaking:\n  - "[[Making/Seen|it]]"\n---\n');
  await write('Making/Idea.md', '---\nstatus: Some day\n---\n');
  await write('Making/x/Hat.md', '---\nstatus: em pausa\n---\n');
  await write('Making/Bag.md', '---\nstatus: finished\nfinished: 2026-11-02\n---\n');
  await write('Making/Yarn.md', 'blue');
  const p = await nb.projects({ ...c, vault: { ...c.vault, staleProjectDays: 30 } }, 'Making', now);
  assert.deepEqual(p.groups.map((g) => [g.state, names(g.items)]), [
    ['now', ['Seen', 'Blanket', 'Old']], ['other', ['Idea']], ['paused', ['Hat']], ['finished', ['Bag']],
  ]);
  assert.equal(p.groups[1].status, 'Some day');
  assert.deepEqual(p.groups[0].items[1], {
    note: 'Making/Blanket.md', name: 'Blanket', status: 'in progress', category: 'Crochet', started: '2026-12-01', leftOff: ['Row 30'],
    update: { date: '2026-12-20', text: 'Chose the yarn' }, tasks: { done: 1, all: 3, next: 'Knit Square' },
  });
  assert.deepEqual(p.groups[0].items.map((i) => i.still), [undefined, undefined, 83]);
  assert.deepEqual(p.others.map((ch) => names(ch.notes)), [['Yarn']]);
  await write('10 Projects/a.md');
  assert.equal((await nb.dividerPages({ ...c, stateDir: path.join(vault, '.state') })).find((d) => d.name === 'Projects')?.kind, 'projects');
});

test("a project's status and updates change only their own lines", () => {
  const text = '---\r\nstatus: in progress\r\nstarted: 2026-12-01\r\n---\r\n# Hat\r\n\r\n## Updates\r\n- 2026-12-01 · Began\r\n';
  const done = nb.projectIn(text, 'finished', '2026-12-23', 'en');
  assert.equal(done, text.replace('in progress', 'finished').replace('12-01\r\n---', '12-01\r\nfinished: 2026-12-23\r\n---'));
  assert.equal(nb.projectIn(done, 'now', '2026-12-24', 'en'), text.replace('12-01\r\n---', '12-01\r\nfinished: \r\n---'));
  assert.match(nb.projectIn(text, 'paused', '2026-12-23', 'pt'), /status: em pausa\r\n/);
  assert.equal(nb.projectUpdated(text, ' Row\n 30 ', '2026-12-23', 'en'), text.replace('- 2026', '- 2026-12-23 · Row 30\r\n- 2026'));
  assert.throws(() => nb.projectUpdated(text, '  ', '2026-12-23', 'en'), /Write something/);
  assert.throws(() => nb.projectIn(text, 'other', '2026-12-23', 'en'), /Unknown/);
  assert.throws(() => nb.projectIn('no properties', 'now', '2026-12-23', 'en'), /no status/);
});

test('loose sheets say how each note begins, by chapter', async () => {
  await write('30 💡 Ideas/Soup.md', '---\ntags: x\n---\n# Soup\n\n## In it\n- Leeks\n1. **Beans**\n- [ ] Buy [[Bread|bread]]\n- [x] Salt\n> [!tip] Slow\n> is fine\n\n---\n| a | b |\n%% hidden %%\n![[x.png]]\nEnd\n');
  await write('30 💡 Ideas/x/Empty.md');
  const s = await nb.sheets(c, '30 💡 Ideas');
  assert.deepEqual(s.map((ch) => [ch.name, names(ch.notes)]), [['', ['Soup']], ['x', ['Empty']]]);
  assert.deepEqual(s[0].notes[0].lines, [
    { text: 'In it', as: 'head' }, { text: 'Leeks', as: 'item' }, { text: 'Beans', as: 'item' }, { text: 'Buy bread', as: 'todo' }, { text: 'Salt', as: 'done' },
    { text: 'Slow', as: 'quote' }, { text: 'is fine', as: 'quote' }, { text: 'End' },
  ]);
  assert.deepEqual([s[0].notes[0].cut, s[1].notes[0].lines, s[1].notes[0].cut], [false, [], false]);
  assert.equal((await nb.dividerPages({ ...c, stateDir: path.join(vault, '.state') })).find((d) => d.name === 'Ideas')?.kind, 'sheets');
  const long = nb.sheetLines('é'.repeat(400), 'x');
  assert.deepEqual([Array.from(long.lines[0].text).length, long.cut], [321, true]);
  assert.deepEqual([nb.sheetLines('a\n'.repeat(9), 'x').cut, nb.sheetLines('a\n'.repeat(10), 'x').cut, nb.sheetLines('a\n'.repeat(10), 'x').lines.length], [false, true, 9]);
});

test("the time to write in a note: the vault's format, with the day outside the days' own notes", async () => {
  const now = new Date(2027, 2, 5, 9, 7);
  const day = `${c.vault.dailyFolder}/2027-01-09.md`;
  assert.deepEqual([await nb.stamp(c, day, now), await nb.stamp(c, 'A/One.md', now)], ['09:07', '2027-03-05 09:07']);
});
