// SPDX-License-Identifier: GPL-3.0-or-later
// Files of any kind in a note: where they're kept, what their link says, and what a click may open.
import assert from 'node:assert/strict';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { Config } from '../src/config.ts';
import { addFile, explorerSays, fileIn } from '../src/notebookFiles.ts';
import { NotebookApi, SENDS_FILE } from '../src/settings/notebookApi.ts';
// @ts-expect-error: a page's module, plain JavaScript.
import { looksOf } from '../src/settings/static/page/noteeditor.js';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const NOTE = 'Work/Plan.md';
const write = async (file: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, file)), { recursive: true });
  await fs.writeFile(path.join(vault, file), text);
};
beforeEach(async () => {
  vault = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'nb-files-')));
  c = { vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', taskLists: [], habits: [], vault: { ...DEFAULT_ROLES, dailyFolder: 'Daily' } } as unknown as Config;
  await write(NOTE, 'Text\n');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('a file is kept next to its note, as it is, and never over another one', async () => {
  const add = (name: string, says = 'one', note = NOTE) => addFile(c, note, name, Buffer.from(says));
  assert.equal(await add('Budget [v2] #1.XLSX'), 'Budget v2 1.xlsx');
  assert.equal(await fs.readFile(path.join(vault, 'Work/_files/Budget v2 1.xlsx'), 'utf8'), 'one');
  assert.equal(await add('Budget v2 1.xlsx'), 'Budget v2 1.xlsx', 'the same one again');
  assert.equal(await add('Budget v2 1.xlsx', 'two'), 'Budget v2 1 2.xlsx');
  // Another folder's has the name already: the link says which one.
  assert.equal(await add('Budget v2 1.xlsx', 'three', 'Home/Bills.md'), 'Home/_files/Budget v2 1.xlsx');
  assert.equal(path.dirname((await fileIn(c, NOTE, 'Budget v2 1.xlsx')).file), path.join(vault, 'Work', '_files'), "the first note's link is still its own");
  assert.match(await add('..\\..\\out.docx'), /^[^/\\]+\.docx$/);
  assert.equal(await add('###.pdf'), 'File.pdf');
  await assert.rejects(add('README'), /no ending/);
  await assert.rejects(add('Other.md'), /is a note/);
});

test("a link's file is found by its name, its path or next to the note, and nothing outside the vault", async () => {
  await write('Work/_files/Budget.xlsx', 'x');
  await write('Home/Letter, final.docx', 'x');
  await write('.hidden/Secret.docx', 'x');
  const where = async (name: string) => path.relative(vault, (await fileIn(c, NOTE, name)).file).replace(/\\/g, '/');
  for (const name of ['budget.xlsx', '_files/Budget.xlsx', 'Work/_files/Budget.xlsx', 'Budget.xlsx#x']) assert.equal(await where(name), 'Work/_files/Budget.xlsx', name);
  assert.equal(await where('Letter, final.docx'), 'Home/Letter, final.docx');
  for (const no of ['No.docx', 'Work/Letter, final.docx', '../out.docx', 'C:\\Windows\\win.ini', 'Secret.docx', 'Plan.md', '']) await assert.rejects(fileIn(c, NOTE, no), /not in this vault/, no);
});

test('a click opens documents, pictures, sound and video; what could run is only shown in its folder', async () => {
  const opens = async (name: string) => {
    await write(`Work/_files/${name}`, 'x');
    return (await fileIn(c, NOTE, name)).opens;
  };
  for (const yes of ['a.docx', 'a.XLSX', 'a.pdf', 'a.mp3', 'a.mp4', 'a.heic', 'a.zip']) assert.equal(await opens(yes), true, yes);
  for (const no of ['b.exe', 'b.bat', 'b.cmd', 'b.ps1', 'b.lnk', 'b.url', 'b.js', 'b.vbs', 'b.hta', 'b.html', 'b.svg', 'b.docm', 'b.xlsm', 'b.msi', 'b.scr', 'b.docx.exe', 'b.odd']) assert.equal(await opens(no), false, no);
  assert.equal(explorerSays('C:\\V\\a, b.docx', true), '"C:\\V\\a, b.docx"');
  assert.equal(explorerSays('C:\\V\\a b.exe', false), '/select,"C:\\V\\a b.exe"');
});

test('the requests: a file is sent as it is, and opened on this PC by its link', async () => {
  const api = new NotebookApi();
  const opened: unknown[] = [];
  api.openFile = (...a) => void opened.push(a);
  const call = async (route: string, query: Record<string, string>, body: unknown) => {
    let got: any;
    await api.handle(route, new URL(`http://x/?${new URLSearchParams(query)}`), body, c, new Date(), (code, b) => (got = { code, ...(b as object) }), () => {});
    return got;
  };
  assert.ok(SENDS_FILE['POST /api/notebook/add-file'] > 0);
  assert.deepEqual(await call('POST /api/notebook/add-file', { note: NOTE, name: 'Talk.mp3' }, Buffer.from('x')), { code: 200, file: 'Talk.mp3' });
  assert.equal(await fs.readFile(path.join(vault, NOTE), 'utf8'), 'Text\n', 'the page writes the link');
  assert.equal((await call('POST /api/notebook/add-file', { note: 'No.md', name: 'Talk.mp3' }, Buffer.from('x'))).code, 422);
  assert.deepEqual(await call('POST /api/notebook/open-file', {}, { note: NOTE, name: 'Talk.mp3' }), { code: 200, opens: true });
  assert.equal((await call('POST /api/notebook/open-file', {}, { note: NOTE, name: 'No.mp3' })).code, 422);
  assert.deepEqual(opened, [[path.join(vault, 'Work', '_files', 'Talk.mp3'), true]]);
});

test('the text shows a file as a link, and its messages are in both languages', () => {
  const links = (text: string) => looksOf(text).filter((x: any) => x.link).map((x: any) => x.link);
  assert.deepEqual(links('[[Budget.xlsx]] ![[Talk.mp3]]'), [{ note: 'Budget.xlsx' }, { note: 'Talk.mp3' }]);
  const root = path.join(import.meta.dirname, '..', 'src');
  const words = readFileSync(path.join(root, 'settings', 'static', 'page', 'notebookwords.js'), 'utf8');
  for (const m of readFileSync(path.join(root, 'notebookFiles.ts'), 'utf8').matchAll(/new NoteError\('([^']+)'\)/g)) assert.ok(words.includes(`'${m[1]}':`), m[1]);
});
