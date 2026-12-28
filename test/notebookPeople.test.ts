// SPDX-License-Identifier: GPL-3.0-or-later
// People: their cards, their birthdays, and who was there on a day.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { dividerPages } from '../src/notebook.ts';
import { addPerson, birthdayIn, nextBirthday, personSet, readPeople, readPerson, readWith, whoIn, whoToWrite, withoutSomeone, withSomeone } from '../src/notebookPeople.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const NOW = new Date(2027, 2, 10, 12);
const P = '62 👥 People';
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-people-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], vault: { ...DEFAULT_ROLES, peopleFolder: P, templatesFolder: 'Templates', dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD' } } as unknown as Config;
  await write('Templates/Person.md', '---\nbirthday: \nhow_we_met: \n---\n# {{title}}\n\n## Coisas a lembrar\n[[Ana]]\n');
  await write(`${P}/Ana.md`, '---\nbirthday: 17/11/1990\nhow_we_met: "At school: second year"\n---\n## Coisas a lembrar\n\nLikes tea\n- [[Leaf|Ferns]]\n');
  await write(`${P}/Old friends/Bia.md`, '# Bia\n');
  await write(`${P}/👥 People.md`);
  await write(`${P}/📖 How.md`, '---\ntype: guide\n---\n[[Ana]]\n');
  await write('Daily/2027-03-01.md', '---\nwith:\n  - "[[Ana]]"\n---\n');
  await write('Daily/2027-03-05.md', '---\nread: true\n---\n## Who with\n- [[62 👥 People/Ana|Ana]] and [[Bia]]\n\n## How I felt\n[[Rui]]\n');
  await write('Daily/2027-03-08.md', 'I thought of [[Ana]]\n');
  await write('Daily/2027-03-20.md', '---\nwith: ["[[Ana]]"]\n---\n');
  await write('Books/Leaf.md', '---\nauthor: "[[Ana]]"\n---\n');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('birthdays as people write them, the day before the month', () => {
  for (const [s, b] of [['17/11/1990', [11, 17, 1990]], ['7/11', [11, 7]], ['1990-11-17', [11, 17, 1990]], ['--11-17', [11, 17]], ['17 November 1990', [11, 17, 1990]], ['17 de novembro', [11, 17]], ['1 Março de 2001', [3, 1, 2001]], ['29/02', [2, 29]]] as const) {
    assert.deepEqual(birthdayIn(s), { month: b[0], day: b[1], ...(b[2] ? { year: b[2] } : {}) }, s);
  }
  for (const s of ['', '17', '31/02', '11/17/1990', 'in spring', '17 foo']) assert.equal(birthdayIn(s), null, s);
  assert.deepEqual(nextBirthday({ month: 11, day: 17, year: 1990 }, '2027-11-17'), { date: '2027-11-17', turns: 37 });
  assert.deepEqual(nextBirthday({ month: 11, day: 17 }, '2027-11-18'), { date: '2028-11-17' });
  assert.deepEqual(nextBirthday({ month: 2, day: 29, year: 2000 }, '2027-02-01'), { date: '2027-02-28', turns: 27 });
  assert.deepEqual(nextBirthday({ month: 3, day: 20, year: 2027 }, '2027-03-10'), { date: '2027-03-20' });
});

test('the page: a card a person, with the last day together; the guide and the folder’s note apart', async () => {
  assert.equal((await dividerPages(c)).find((d) => d.folder === P)!.kind, 'people');
  const p = await readPeople(c, NOW);
  assert.deepEqual(p.people, [
    { note: `${P}/Ana.md`, name: 'Ana', birthday: '17/11/1990', on: '11-17', next: { date: '2027-11-17', turns: 37 }, met: 'At school: second year', remember: ['Likes tea', 'Ferns'], last: { date: '2027-03-05', note: 'Daily/2027-03-05.md' } },
    { note: `${P}/Old friends/Bia.md`, name: 'Bia', birthday: '', met: '', remember: [], last: { date: '2027-03-05', note: 'Daily/2027-03-05.md' } },
  ]);
  assert.equal(p.notes.length, 2);
});

test('one born on 29 February has that birthday in any year', async () => {
  const note = `${P}/Leo.md`;
  await write(note, '---\nbirthday: 29/02/2000\n---\n');
  const { person } = (await readPerson(c, note, await read(note), NOW))!;
  assert.deepEqual([person.on, person.next], ['02-29', { date: '2028-02-29', turns: 28 }]);
});

test('a person’s note: the days together, and the notes that speak of them', async () => {
  const note = `${P}/Ana.md`;
  const p = (await readPerson(c, note, await read(note), NOW))!;
  assert.deepEqual(p.days.map((d) => d.date), ['2027-03-20', '2027-03-05', '2027-03-01']);
  assert.deepEqual(p.mentions.map((m) => m.note).sort(), ['Books/Leaf.md', 'Daily/2027-03-08.md'], 'neither the template nor the guide');
  assert.equal(await readPerson(c, 'Books/Leaf.md', '', NOW), null);
});

// The phone app says the same (AboutPersonTest.kt). After a change that is meant: UPDATE_FIXTURES=1 node --test test/notebookPeople.test.ts
test('what the phone app has to say of a person too', async () => {
  const note = `${P}/Ana.md`;
  const all = (await fs.readdir(vault, { recursive: true })).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.md') && !f.startsWith('Templates/')).sort();
  const got = (await readPerson(c, note, await read(note), NOW))!;
  const notes = Object.fromEntries(await Promise.all(all.map(async (f) => [f, await read(f)])));
  const texts = ['---\naniversario: \n---\nx\n', '---\r\nbirthday: 3/4\r\nhow_we_met: "Book Club: spring"\r\n---\r\nx\r\n', '# Bia\n', '---\nbroken\n', '---\nbirthday: "[[17]] of May"\ncomo_nos_conhecemos:\n---\n'];
  const typed = [{ birthday: ' 17/11/1990 ' }, { birthday: '' }, { birthday: 'soon' }, { birthday: '3 de abril', met: 'At  the "Club"' }, { met: '' }, { met: 'Book Club: spring' }, { met: '-a walk' }, { birthday: '31/2' }, { birthday: '29/2' }, { birthday: '--11-17', met: 'C:\\x: "y"' }];
  const facts = texts.flatMap((text) => typed.map((x) => {
    let after: string | null = null;
    try { after = personSet(text, x); } catch {}
    return { text, birthday: null, met: null, ...x, after };
  }));
  const now = { facts, today: '2027-03-10', folder: P, note, notes, next: got.person.next, days: got.days, mentions: got.mentions.map((m) => m.note).sort() };
  const file = new URL('./fixtures/person-page.json', import.meta.url);
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, `${JSON.stringify(now, null, 1)}\n`);
  assert.deepEqual(JSON.parse(JSON.stringify(now)), JSON.parse(await fs.readFile(file, 'utf8')));
});

test('someone goes in the day once, in its list or under its heading, and comes out again', () => {
  const list = '---\r\nread: true\r\n---\r\n## Notes\r\nx\r\n';
  const one = withSomeone(list, '[[Ana]]');
  assert.equal(one, '---\r\nread: true\r\nwith:\r\n  - "[[Ana]]"\r\n---\r\n## Notes\r\nx\r\n');
  assert.equal(withSomeone(one, 'ana'), one);
  assert.equal(withoutSomeone(one, 'Ana'), list.replace('---\r\n## ', 'with: []\r\n---\r\n## '));
  const head = '---\na: 1\n---\n## Com quem\n\n## Como me senti\n';
  const under = withSomeone(withSomeone(head, '[[Ana]]'), 'Rui');
  assert.equal(under, '---\na: 1\n---\n## Com quem\n- [[Ana]]\n- Rui\n\n## Como me senti\n');
  assert.deepEqual(whoIn(under), [{ name: 'Ana', target: 'Ana' }, { name: 'Rui' }]);
  assert.equal(withoutSomeone(withoutSomeone(under, 'Rui'), 'Ana'), head);
  assert.throws(() => withoutSomeone('## Who with\nLunch with [[Ana]]\n', 'Ana'), /its line says more/);
  assert.throws(() => withSomeone('x', '[[Ana]]'), /no properties/);
});

test('a name is written as the link to its note, which is made only when asked', async () => {
  assert.equal(await whoToWrite(c, { name: ' ana ' }, NOW), '[[Ana]]');
  assert.equal(await whoToWrite(c, { name: 'Rui' }, NOW), null);
  assert.equal(await whoToWrite(c, { name: 'Rui', how: 'name' }, NOW), 'Rui');
  await write('Books/Rui.md');
  assert.equal(await whoToWrite(c, { name: 'Rui', how: 'make' }, NOW), `[[${P}/Rui|Rui]]`, 'by its path when another note has the name');
  assert.equal(await read(`${P}/Rui.md`), '---\nbirthday: \nhow_we_met: \n---\n# Rui\n\n## Coisas a lembrar\n[[Ana]]\n');
  await assert.rejects(whoToWrite(c, { name: ' ' }, NOW), /a name/);
  assert.deepEqual(await readWith(c, 'Daily/2027-03-05.md'), { known: ['Ana', 'Bia', 'Rui'], makes: true, there: true, today: [{ name: 'Ana', note: `${P}/Ana.md` }, { name: 'Bia', note: `${P}/Old friends/Bia.md` }] });
});

test('a new person, and a birthday filled in later', async () => {
  const note = await addPerson(c, { name: 'Zoe', birthday: '3/4', met: 'Book Club: spring' }, NOW);
  assert.match(await read(note), /^---\nbirthday: 3\/4\nhow_we_met: "Book Club: spring"\n---\n# Zoe\n/);
  await assert.rejects(addPerson(c, { name: 'zoe' }, NOW), /already/);
  await assert.rejects(addPerson(c, { name: 'Leo', birthday: 'soon' }, NOW), /17\/11/);
  assert.ok(!(await fs.readdir(path.join(vault, P))).includes('Leo.md'), 'nothing is made with a birthday that can’t be read');
  const pt = '---\naniversario: \n---\nx\n';
  assert.equal(personSet(pt, { birthday: '3/4' }), '---\naniversario: 3/4\n---\nx\n');
  assert.equal(personSet(pt, { birthday: '' }), pt);
  assert.equal(personSet('# Bia\n', { birthday: '3/4' }), '---\nbirthday: 3/4\n---\n# Bia\n');
  c.vault.peopleFolder = '';
  await assert.rejects(addPerson(c, { name: 'Leo' }, NOW), /no people folder/);
});
