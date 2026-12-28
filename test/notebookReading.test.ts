// SPDX-License-Identifier: GPL-3.0-or-later
// A note with a PDF of its own, and the page the reading is on.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { addPdf, linkName, onPage, readingOf, vaultPdfs, withBook } from '../src/notebookReading.ts';
import { NotebookApi } from '../src/settings/notebookApi.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const PDF = Buffer.from('%PDF-1.4\nx');
const write = async (note: string, text: string | Buffer = PDF) => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const exists = (note: string) => fs.stat(path.join(vault, note)).then(() => true, () => false);
beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-reading-'));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], habits: [], vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily' } } as unknown as Config;
  await write('Media/Books/Emma.md', '---\ntype: book\npages: 200\n---\nText\n');
  await write('Media/_files/Emma.pdf');
  await write('Crafts/_files/Shawl.pdf');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('what a note says it reads: its PDF, the page and how many there are', async () => {
  const of = (yaml: string) => readingOf(c, `---\n${yaml}\n---\n`);
  assert.deepEqual(await of('source: "[[Emma.pdf]]"\npage: 12\npages: 200'), { book: 'Media/_files/Emma.pdf', lost: null, page: 12, pages: 200, reads: true });
  for (const v of ['[[emma.pdf#page=3|Emma]]', 'Emma.pdf', '["[[Media/_files/Emma.pdf]]"]', '\n  - "[[Other]]"\n  - "[[Emma.pdf]]"']) assert.equal((await of(`source: ${v}`)).book, 'Media/_files/Emma.pdf', v);
  assert.equal((await of('source: https://example.com/a.pdf\npdf: "[[Shawl.pdf]]"')).book, 'Crafts/_files/Shawl.pdf');
  assert.deepEqual(await of('source: "[[Lost.pdf]]"'), { book: null, lost: 'Lost.pdf', page: null, pages: null, reads: false });
  // The page is asked for only where a PDF opens at it: not for a book on paper.
  for (const yaml of ['type: book', 'type: book\npage: 12\npages: 200']) assert.equal((await of(yaml)).reads, false, yaml);
  assert.equal((await of('type: film')).reads, false);
  assert.equal((await readingOf(c, 'No properties')).reads, false);
  assert.equal((await of('page: twelve')).page, null);
});

test('giving a note its PDF, and taking it away, changes only that line', () => {
  assert.equal(withBook('---\ntype: book\n---\nT\n', 'A.pdf'), '---\ntype: book\nsource: "[[A.pdf]]"\n---\nT\n');
  assert.equal(withBook('---\nsource:\nx: 1\n---\n', 'A.pdf'), '---\nsource: "[[A.pdf]]"\nx: 1\n---\n');
  assert.equal(withBook('T\n', 'A.pdf'), '---\nsource: "[[A.pdf]]"\n---\nT\n');
  assert.equal(withBook('---\nsource: "[[A.pdf]]"\n---\n', 'B.pdf'), '---\nsource: "[[B.pdf]]"\n---\n');
  assert.equal(withBook('---\nsource: "[[A.pdf]]"\n---\n', null), '---\nsource: \n---\n');
  assert.equal(withBook('T\n', null), 'T\n');
  // What was already there is never lost.
  assert.equal(withBook('---\nsource: "[[Ana]]"\n---\n', 'A.pdf'), '---\nsource: "[[Ana]]"\npdf: "[[A.pdf]]"\n---\n');
  assert.throws(() => withBook('---\nsource:\n  - "[[A.pdf]]"\n---\n', 'B.pdf'), /list of sources/);
  assert.throws(() => withBook('---\nsource: a\npdf: b\n---\n', 'B.pdf'), /other sources/);
});

test('the page is a number, in the language of the vault', () => {
  assert.equal(onPage('---\na: 1\n---\n', '12', 'en'), '---\na: 1\npage: 12\n---\n');
  assert.equal(onPage('---\npagina: 3\n---\n', 40, 'pt'), '---\npagina: 40\n---\n');
  assert.equal(onPage('---\npage: 3\n---\n', '', 'en'), '---\npage: \n---\n');
  assert.equal(onPage('T', '', 'en'), 'T');
  for (const bad of ['x', '-1', '0', '1.5', '123456', undefined]) assert.throws(() => onPage('T', bad, 'en'), /as a number/);
});

test('the PDFs to choose from: the nearest first; two with one name keep their folders', async () => {
  assert.deepEqual((await vaultPdfs(c, 'Crafts/Shawl.md')).map((b) => [b.name, b.folder]), [['Shawl', 'Crafts'], ['Emma', 'Media']]);
  assert.equal(await linkName(c, 'Media/_files/Emma.pdf'), 'Emma.pdf');
  await write('Crafts/emma.pdf');
  assert.equal(await linkName(c, 'Media/_files/Emma.pdf'), 'Media/_files/Emma.pdf');
  for (const bad of ['../x.pdf', 'Media/Books/Emma.md', '.state/x.pdf', undefined]) await assert.rejects(linkName(c, bad), /not a book/);
});

test('a PDF from the computer goes next to the note, never over another one', async () => {
  const note = 'Media/Books/Emma.md';
  assert.deepEqual(await addPdf(c, note, 'My [best] #1.pdf', PDF), { book: 'Media/Books/_files/My best 1.pdf', made: true });
  assert.deepEqual(await addPdf(c, note, 'My best 1.PDF', PDF), { book: 'Media/Books/_files/My best 1.pdf', made: false });
  assert.equal((await addPdf(c, note, 'My best 1.pdf', Buffer.from('%PDF-1.7 other'))).book, 'Media/Books/_files/My best 1 2.pdf');
  const out = (await addPdf(c, note, '..\\..\\..\\out.pdf', PDF)).book;
  assert.match(out, /^Media\/Books\/_files\/[^/\\]+\.pdf$/);
  assert.equal((await addPdf(c, 'Top.md', 'a.pdf', PDF)).book, '_files/a.pdf');
  await assert.rejects(addPdf(c, note, 'a.pdf', Buffer.from('<html>')), /not a PDF/);
});

test('the requests: a PDF brought in is said in the note, and is not left behind when it cannot be', async () => {
  const api = new NotebookApi();
  const call = async (route: string, query: string, body: unknown = null) => {
    let got: any;
    await api.handle(route, new URL(`http://x/?${query}`), body, c, new Date(), (code, b) => (got = { code, ...(b as object) }), () => {});
    return got;
  };
  const note = 'Media/Books/Emma.md';
  const q = `note=${encodeURIComponent(note)}`;
  assert.deepEqual(await call('POST /api/notebook/attach', `${q}&name=Novel.pdf`, PDF), { code: 200, book: 'Media/Books/_files/Novel.pdf' });
  assert.equal(await read(note), '---\ntype: book\npages: 200\nsource: "[[Novel.pdf]]"\n---\nText\n');
  assert.equal((await call('POST /api/notebook/page', '', { note, page: '50' })).code, 200);
  assert.deepEqual(await call('GET /api/notebook/reading', q), { code: 200, book: 'Media/Books/_files/Novel.pdf', lost: null, page: 50, pages: 200, reads: true });
  assert.equal((await call('POST /api/notebook/source', '', { note, book: null })).code, 200);
  assert.ok(await exists('Media/Books/_files/Novel.pdf'), 'taking it from the note does not delete it');
  await write('Media/Books/Full.md', '---\nsource: a\npdf: b\n---\n');
  assert.equal((await call('POST /api/notebook/attach', 'note=Media/Books/Full.md&name=Left.pdf', PDF)).code, 422);
  assert.equal(await exists('Media/Books/_files/Left.pdf'), false);
  assert.equal((await call('POST /api/notebook/attach', 'note=../x.md&name=a.pdf', PDF)).code, 422);
});
