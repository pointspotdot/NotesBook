// SPDX-License-Identifier: GPL-3.0-or-later
// Things made by hand: the page, the row a project is on, and new projects from a pattern.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { dividerPages, projectIn } from '../src/notebook.ts';
import { addCraft, craftOf, leftOffIn, leftOffSet, readCrafts, withPhoto } from '../src/notebookCrafts.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const NOW = new Date(2027, 2, 10, 12);
const G = '35 🎨 Making';
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const TEMPLATE = '---\ncraft: \nstatus: in progress\npattern: \nstarted: {{date:YYYY-MM-DD}}\nfinished: \nfor: \n---\n# {{title}}\n\n## Where I left off\nRow / round: \nRemember: \n\n## Photos\n';
const add = (body: object) => addCraft(c, { divider: G, kind: 'project', title: 'Shawl', ...body }, NOW);

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-crafts-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], vault: { ...DEFAULT_ROLES, templatesFolder: 'Templates', dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', staleProjectDays: 14 } } as unknown as Config;
  await write('Templates/Craft project.md', TEMPLATE);
  await write(`${G}/Projects/Scarf.md`, '---\ncraft: crochet\nstatus: in progress\npattern: https://example.com/scarf\ntools: Hook 3mm\nstarted: 2027-03-01\nfor: Ana\n---\n# Scarf\n\n## Where I left off\nRow / round: 12 of 40\nRemember: two chains\nHalf a ball left\n\n## Photos\n![[Scarf.png]]\n');
  await write(`${G}/Projects/_files/Scarf.png`);
  await write(`${G}/Projects/Box.md`, '---\ncraft: sewing\nstatus: finished\nfinished: 2027-02-01\n---\n');
  await write(`${G}/Projects/Loose.md`, 'x');
  await write(`${G}/Patterns/Leaf.md`, '---\ncraft: Crochet\ndifficulty: easy\nsource: "[[Leaf.pdf]]"\n---\n');
  await write(`${G}/Patterns/_files/Leaf.pdf`, '%PDF');
  await write(`${G}/Patterns/_files/Wave.pdf`, '%PDF');
  await write(`${G}/Ideas/Hat.md`, 'A green one');
  await write(`${G}/Materials/Yarn.md`);
  await write(`${G}/Making.md`);
  await write('Daily/2027-03-08.md', '---\nmaking:\n  - "[[Scarf]]"\n---\n');
  await write('Daily/2027-03-09.md', '---\ncraft: true\nmaking:\n  - "[[Scarf]]"\n---\n');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('a folder with projects and patterns is shown as crafts, and says what is in each of its folders', async () => {
  await write('Work/Projects/A.md');
  assert.deepEqual((await dividerPages(c)).filter((d) => d.kind === 'crafts').map((d) => d.folder), [G]);
  const p = await readCrafts(c, G, NOW);
  assert.deepEqual(p.projects.map((x) => [x.name, x.state]), [['Scarf', 'now'], ['Box', 'finished']].sort((a, b) => p.projects.findIndex((x) => x.name === a[0]) - p.projects.findIndex((x) => x.name === b[0])));
  const { row, remember, leftOff, pattern, craft, tools, forWhom, days, cover } = p.projects.find((x) => x.name === 'Scarf')!;
  assert.deepEqual({ row, remember, leftOff, pattern, craft, tools, forWhom, days, cover }, {
    row: '12 of 40', remember: 'two chains', leftOff: ['Half a ball left'], pattern: { url: 'https://example.com/scarf' }, craft: 'crochet', tools: 'Hook 3mm', forWhom: 'Ana', days: 2, cover: { image: `${G}/Projects/_files/Scarf.png` },
  });
  assert.equal(p.projects.find((x) => x.name === 'Box')!.row, null, 'sewing has no rows');
  assert.deepEqual(p.patterns.map((x) => [x.name, x.difficulty]), [['Leaf', 'easy'], ['Wave', '']], 'a PDF with its note is there once');
  assert.deepEqual([p.ideas[0].lines, p.materials.map((n) => n.name), p.notes.map((n) => n.name), p.others.map((o) => o.notes.length)], [[{ text: 'A green one' }], ['Yarn'], ['Making'], [1]]);
  assert.deepEqual([p.makes, p.crafts.map((x) => x.toLowerCase())], [['project', 'pattern', 'idea'], ['crochet', 'sewing']]);
});

test('the row goes on and back in its own line, and nothing else changes', () => {
  const note = '---\r\ncraft: crochet\r\n---\r\n## Where I left off\r\n- Row / round: 12 of 40\r\nRemember: \r\n\r\n## Notes\r\nRow: 3\r\n';
  assert.equal(leftOffSet(note, { by: 1 }, 'en'), note.replace('12 of', '13 of'));
  assert.equal(leftOffSet(note, { by: -20 }, 'en'), note.replace('12 of', '0 of'));
  assert.equal(leftOffSet(note, { row: ' 5 ' }, 'en'), note.replace('12 of 40', '5'));
  assert.equal(leftOffSet(note, { remember: 'two\nchains $& ' }, 'en'), note.replace('Remember: ', () => 'Remember: two chains $&'));
  const empty = '## Onde parei\nCarreira:\nLembrar:\n';
  assert.equal(leftOffSet(empty, { by: 1 }, 'pt'), '## Onde parei\nCarreira: 1\nLembrar:\n');
  assert.deepEqual(leftOffIn(empty), { row: '', remember: '' });
  assert.throws(() => leftOffSet(note, { by: 1.5 }, 'en'), /as a number/);
});

test('a note without those lines gets them, before its other parts', () => {
  assert.equal(leftOffSet('---\ncraft: knitting\n---\n# A\n\n## Notes\nx\n', { by: 1 }, 'en'), '---\ncraft: knitting\n---\n# A\n\n## Where I left off\nRow: 1\n\n## Notes\nx\n');
  assert.equal(leftOffSet('# A\n\n## Where I left off\nRow: 2\n', { remember: 'b' }, 'en'), '# A\n\n## Where I left off\nRow: 2\nRemember: b\n');
  assert.equal(leftOffIn(leftOffSet('', { row: '4' }, 'en')).row, '4');
});

test('a photo goes to the end of the photos, or starts them', () => {
  assert.equal(withPhoto('# A\n\n## Photos\n![[1.png]]\n\n## Days\nx\n', '2.png', 'en'), '# A\n\n## Photos\n![[1.png]]\n![[2.png]]\n\n## Days\nx\n');
  assert.equal(withPhoto('# A\n', '1.png', 'pt'), '# A\n\n## Fotografias\n![[1.png]]\n');
});

test('a new project comes from its template and follows a pattern of the vault or of the web', async () => {
  const note = await add({ craft: 'crochet', for: 'Ana: a friend', pattern: `${G}/Patterns/Leaf.md` });
  assert.equal(note, `${G}/Projects/Shawl.md`);
  const text = await read(note);
  assert.match(text, /^---\ncraft: crochet\nstatus: in progress\npattern: "\[\[Leaf\]\]"\nstarted: 2027-03-10\nfinished: *\nfor: "Ana: a friend"\n---\n# Shawl\n/);
  assert.deepEqual(await craftOf(c, note, text, NOW), {
    note, name: 'Shawl', state: 'now', status: 'in progress', started: '2027-03-10', craft: 'crochet', tools: '', materials: '', forWhom: 'Ana: a friend', row: '', remember: '',
    pattern: { note: `${G}/Patterns/Leaf.md`, name: 'Leaf' },
  });
  const pdf = await read(await add({ title: 'Two', pattern: `${G}/Patterns/_files/Wave.pdf` }));
  assert.deepEqual((await craftOf(c, 'x.md', pdf.replace('craft: ', 'craft: x'), NOW))?.pattern, { book: `${G}/Patterns/_files/Wave.pdf`, name: 'Wave' });
  assert.match(await read(await add({ title: 'Three', url: 'https://example.com/a?b=1#c' })), /pattern: "?https:\/\/example\.com\/a\?b=1#c"?\n/);
  assert.equal(await add({ kind: 'idea', title: 'Gloves' }), `${G}/Ideas/Gloves.md`);
  assert.match(await read(await add({ kind: 'pattern', title: 'Net', craft: 'crochet', url: 'https://example.com/n' })), /^---\ncraft: crochet\ndesigner: *\nsource: "?https:\/\/example\.com\/n"?\n/);
  await fs.rm(path.join(vault, 'Templates'), { recursive: true });
  assert.match(await read(await add({ title: 'Four' })), /status: in progress\n[^]*started: "2027-03-10"\n[^]*Row: \n/);
  for (const [body, says] of [[{ title: ' ' }, /a name/], [{ url: 'javascript:x' }, /web address/], [{ pattern: 'No.md' }, /not in the vault/], [{ kind: 'x' }, /not in the vault/], [{ divider: 'Daily' }, /not in the vault/]] as const) await assert.rejects(add(body), says);
});

// The phone app makes the same page of the same notes (CraftsTest.kt).
// After a change that is meant: UPDATE_FIXTURES=1 node --test test/notebookCrafts.test.ts
test('the page the phone app has to make too', async () => {
  const notes: Record<string, string> = {
    [`${G}/Projects/Scarf.md`]: '---\ncraft: crochet\nstatus: in progress\npattern: "[[Leaf]]"\ntools: Hook 3mm\nmaterials: "[[Materials/Yarn|green yarn]]"\nstarted: 2027-03-01\nfor: Ana\n---\n# Scarf\n\n## Where I left off\n%% a tip %%\n- Row / round: 12 of 40\nRemember: two **chains**\n- [ ] Half a ball left\nStep:\n\n## Updates\n%% - YYYY-MM-DD · what %%\n- 2027-03-02 · started\n- 2027-03-04 · the [[Leaf|leaves]]\n- 2027-03-04 · more\n\n## Photos\n![[Scarf.png|300]]\n',
    [`${G}/Projects/Old/Socks.md`]: '---\ncraft: Tricot\nstatus: em pausa\npattern: https://example.com/a_(b)\n---\n',
    [`${G}/Projects/Box.md`]: '---\ncraft: sewing\nstatus: Finished\nfinished: 2027-02-01\npattern: "[[Wave.pdf]]"\n---\n![a](_files/My%20box.png)\n',
    [`${G}/Projects/Bag.md`]: '---\ncraft: true\nstatus: done\npattern: from a friend\n---\n## Onde parei\nCarreira:\nLembrar:\n',
    [`${G}/Projects/Quilt.md`]: '---\ncraft: sewing\nstatus: someday\npattern: "[[Nowhere]]"\n---\n', [`${G}/Projects/Loose.md`]: 'x',
    [`${G}/Patterns/Leaf.md`]: '---\ncraft: Crochet\ndifficulty: easy\ndesigner: "[[Ana]]"\nsource: "[[Leaf.pdf]]"\n---\n', [`${G}/Patterns/10 rows.md`]: '', [`${G}/Patterns/9 rows.md`]: '',
    [`${G}/Ideas/Hat.md`]: 'A green one', [`${G}/Materials/Yarn.md`]: '',
  };
  const days = { '2027-03-08': ['[[Scarf]]', '[[Projects/Quilt|Quilt]]'], '2027-03-09': ['[[Scarf]]'], '2026-01-01': ['[[Scarf]]'], '2027-03-11': ['[[Quilt]]'] };
  await fs.rm(path.join(vault, G), { recursive: true });
  for (const pdf of ['Leaf', 'Wave']) await write(`${G}/Patterns/_files/${pdf}.pdf`, '%PDF');
  for (const image of ['Scarf.png', 'My box.png']) await write(`${G}/Projects/_files/${image}`);
  const changed: Record<string, string> = {};
  for (const [i, [n, text]] of Object.entries(notes).entries()) {
    await write(n, text);
    changed[n] = `2027-03-0${1 + (i % 6)}`;
    const at = new Date(`${changed[n]}T12:00:00`);
    await fs.utimes(path.join(vault, n), at, at);
  }
  for (const [d, made] of Object.entries(days)) await write(`Daily/${d}.md`, `---\nmaking:\n${made.map((m) => `  - "${m}"\n`).join('')}---\n`);
  const page = await readCrafts(c, G, NOW);
  const pattern = (p: any) => p && (p.url ? { url: p.url } : p.note || p.book ? { at: p.note ?? p.book } : { text: p.text });
  const said = [notes[`${G}/Projects/Scarf.md`], notes[`${G}/Projects/Bag.md`], notes[`${G}/Projects/Quilt.md`], '# A\n\n## Where I left off\nRow: 2\n', '# A\n', '', '---\nstatus: x\n---\n# A\n\ntext\n\n\n'];
  const now = {
    divider: G, today: '2027-03-10', notes, changed, days, pdfs: ['Leaf', 'Wave'].map((n) => `${G}/Patterns/_files/${n}.pdf`),
    projects: page.projects.map((p) => ({
      note: p.note, state: p.state, status: p.status, craft: p.craft, tools: p.tools, materials: p.materials, for: p.forWhom, started: p.started ?? null, finished: p.finished ?? null,
      row: p.row, remember: p.remember, leftOff: p.leftOff, update: p.update ? [p.update.date, p.update.text] : null, pattern: pattern(p.pattern), days: p.days, used: p.used, photo: Boolean(p.cover),
    })),
    patterns: page.patterns,
    left: said.flatMap((text) => (['en', 'pt'] as const).flatMap((language) => [{ by: 1 }, { by: -20 }, { row: ' 5  of 9 ' }, { remember: 'a\n $& b ' }].map((to) => ({ text, language, ...to, after: leftOffSet(text, to, language) })))),
    photos: [...said, '# A\n\n## Photos\n![[1.png]]\n\n## Days\nx\n', '## Fotos\n\n'].flatMap((text) => (['en', 'pt'] as const).map((language) => ({ text, language, after: withPhoto(text, 'A 1.jpg', language) }))),
    states: said.slice(0, 3).flatMap((text) => (['en', 'pt'] as const).flatMap((language) => ['now', 'paused', 'finished'].map((state) => ({ text, language, state, after: projectIn(text, state, '2027-03-10', language) })))),
  };
  const file = new URL('./fixtures/crafts-page.json', import.meta.url);
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, `${JSON.stringify(now, null, 1)}\n`);
  assert.deepEqual(JSON.parse(JSON.stringify(now)), JSON.parse(await fs.readFile(file, 'utf8')));
});

test("a day's tick for a craft habit isn't a project", async () => {
  assert.equal(await craftOf(c, 'Daily/2027-03-09.md', await read('Daily/2027-03-09.md'), NOW), null);
});
