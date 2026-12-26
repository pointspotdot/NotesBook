// SPDX-License-Identifier: GPL-3.0-or-later
// Another name or place for a note, asked for on the phone and done here.
import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { setWindowLanguage } from '../src/notebook.ts';
import { NoteEditor } from '../src/noteEditor.ts';
import { doPhoneMoves, parseMoves, phoneMoves, phoneMovesNote, textKey } from '../src/phoneMoves.ts';
import { VaultIO } from '../src/vault/io.ts';
import { writeNotesbookFile } from '../src/vault/notesbookFile.ts';

const NOW = new Date(2026, 11, 25, 12);
const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'phone-moves.json');
let dir: string;
let vault: string;
let configPath: string;
let editor: NoteEditor;
let logs: string[];
const c = () => loadConfig(configPath);
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const read = (note: string) => fs.readFile(path.join(vault, note), 'utf8');
const there = (note: string) => existsSync(path.join(vault, note));
const ask = (...all: object[]) => write(phoneMovesNote(c()), ['%% header %%', ...all.map((m) => `- ${JSON.stringify(m)}`)].join('\n') + '\n');
const go = (minutes = 0) => doPhoneMoves(c, () => ({ configPath, editor }), new Date(NOW.getTime() + minutes * 60_000), { info: (m) => logs.push(m), warn: (m) => logs.push(`! ${m}`) });
const done = async () => (await phoneMoves(c()))!.done;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-asked-'));
  vault = path.join(dir, 'vault');
  configPath = path.join(dir, 'config.json');
  logs = [];
  await write('Crafts/Scarf.md', 'Blue.\n');
  await write('Crafts/Winter/Hat.md', 'See [[Scarf]].\n');
  await write('Ideas/Wool.md', '[[Hat]]\n');
  await write('Templates/Daily.md');
  await write('Habits.md');
  await fs.writeFile(configPath, JSON.stringify({ vaultPath: vault, stateDir: path.join(dir, 'state'), language: 'en', accounts: [], taskLists: [], homeLinks: [] }));
  editor = new NoteEditor(vault, path.join(dir, 'state', 'note-copies'));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

test('each is done once, with the links following, and the phone is told how it went', async () => {
  assert.equal(await phoneMoves(c()), undefined, 'before a service that does them, the app offers none');
  await ask(
    { id: 'a', do: 'rename', note: 'Crafts/Scarf.md', name: 'Shawl', text: textKey('Blue.\r\n') },
    { id: 'b', do: 'move', note: 'Crafts/Winter/Hat.md', folder: 'Ideas' },
    { id: 'c', do: 'archive', note: 'Ideas/Wool.md' },
    { id: 'd', do: 'rename', note: 'Habits.md', name: 'Mine' },
  );
  await go();
  assert.equal(await read('Ideas/Hat.md'), 'See [[Shawl]].\n');
  assert.ok(there('Archive/Wool.md') && there('Habits.md') && !there('Crafts/Scarf.md'));
  const said = [{ id: 'a', note: 'Crafts/Shawl.md' }, { id: 'b', note: 'Ideas/Hat.md' }, { id: 'c', note: 'Archive/Wool.md' }, { id: 'd', why: 'This note has to keep its name and place: NotesBook finds it by them.' }];
  assert.deepEqual(await done(), said);
  assert.deepEqual((await phoneMoves(c()))!.from, { 'Archive/Wool.md': 'Ideas/Wool.md' });

  // The phone's file still has them: nothing again, also when a note with the old name is made.
  await write('Crafts/Scarf.md', 'Another.\n');
  logs = [];
  await go(10);
  assert.deepEqual([logs, await read('Crafts/Scarf.md'), await done()], [[], 'Another.\n', said]);

  // Put back, and the first ones out of the phone's file.
  await ask({ id: 'e', do: 'back', note: 'Archive/Wool.md' });
  await go(20);
  assert.ok(there('Ideas/Wool.md'));
  assert.deepEqual([await done(), (await phoneMoves(c()))!.from], [[{ id: 'e', note: 'Ideas/Wool.md' }], {}]);
  // An old copy of the file coming late does nothing.
  await ask({ id: 'a', do: 'rename', note: 'Crafts/Scarf.md', name: 'Late' });
  await go(30);
  assert.ok(there('Crafts/Scarf.md'));
});

test('it waits for the note, and for what was written in it on the phone, for half an hour', async () => {
  await ask({ id: 'new', do: 'archive', note: 'Ideas/New.md' }, { id: 'old', do: 'rename', note: 'Crafts/Scarf.md', name: 'Shawl', text: textKey('Red.\n') });
  await go();
  assert.ok(there('Crafts/Scarf.md'));
  assert.deepEqual(await done(), []);
  // What was written arrives; the other never does.
  await write('Crafts/Scarf.md', 'Red.\r\n');
  await go(10);
  assert.equal(await read('Crafts/Shawl.md'), 'Red.\r\n');
  await go(29);
  assert.deepEqual(await done(), [{ id: 'old', note: 'Crafts/Shawl.md' }]);
  await go(31);
  assert.deepEqual(await done(), [{ id: 'new', why: 'This note is not in the vault any more.' }, { id: 'old', note: 'Crafts/Shawl.md' }]);
  // Changed here meanwhile: after the wait it is done all the same.
  await ask({ id: 'here', do: 'archive', note: 'Crafts/Shawl.md', text: textKey('Older.\n') });
  await go(40);
  assert.ok(there('Crafts/Shawl.md'));
  await go(71);
  assert.equal(await read('Archive/Shawl.md'), 'Red.\r\n');
});

test('what is asked wrongly does nothing, or is refused in the notebook’s language', async () => {
  await setWindowLanguage(c().stateDir, 'pt');
  await write('Ideas/Scarf.md', 'mine');
  await write('../outside.md', 'outside');
  assert.deepEqual(parseMoves('- {"id":"x","do":"delete","note":"a.md"}\n- {"id":"y","do":"constructor","note":"a.md"}\n- {bad}\n- {"id":"z","do":"archive"}\n- null\n'), []);
  await ask(
    { id: 'a', do: 'move', note: 'Crafts/Scarf.md', folder: 'Ideas' }, { id: 'b', do: 'archive', note: '../outside.md' },
    { id: 'c', do: 'move', note: 'Crafts/Scarf.md', folder: '..' }, { id: 'd', do: 'rename', note: 'Crafts/Scarf.md', name: 'a/b' },
  );
  await go();
  const said = (await done()) as { id: string; why: string }[];
  assert.deepEqual(said.map((d) => d.id), ['a', 'b', 'c', 'd']);
  assert.equal(said[0].why, 'Já há uma nota com este nome nesse sítio.');
  for (const { why } of said) assert.match(why, /nota|pasta/);
  assert.deepEqual([await read('Ideas/Scarf.md'), await read('Crafts/Scarf.md'), await read('../outside.md')], ['mine', 'Blue.\n', 'outside']);
});

test('NotesBook.json says what the app needs; the same for both (test/fixtures/phone-moves.json)', async () => {
  const text = 'Blue, é azul.\r\nTwo\n';
  const asked = [
    { id: 'a1', at: '2026-12-25T11:00:00Z', do: 'rename', note: 'Crafts/Scarf.md', name: 'The "blue" one', text: textKey(text) },
    { id: 'a2', at: '2026-12-25T11:01:00Z', do: 'move', note: 'Crafts/Winter/Hat.md', folder: 'Ideas' },
    { id: 'a3', at: '2026-12-25T11:02:00Z', do: 'archive', note: 'Ideas/Wool.md' },
    { id: 'a4', at: '2026-12-25T11:03:00Z', do: 'back', note: 'Archive/Old.md' },
  ];
  await ask(...asked.slice(0, 3));
  await write('Archive/By hand.md');
  await go();
  await go(60);
  await writeNotesbookFile(c(), new VaultIO(false, () => {}));
  const { moves, day, dividers, phone } = JSON.parse(await read('NotesBook.json'));
  assert.deepEqual(moves.stays.notes, ['Habits.md']);
  assert.deepEqual([moves.file, moves.stays.folders[0], moves.notTo], ['Changes to notes (phone).md', 'Templates', ['Templates', c().vault.tasksFolder, c().vault.phone.folder]]);
  assert.deepEqual(moves.from, { 'Archive/Wool.md': 'Ideas/Wool.md' });
  assert.match(moves.done[0].why, /can’t have this name/);
  const settings = { phone, day: { ...day, habits: [], lists: [] }, dividers: dividers.map(({ folder, name, icon, kind, archive }: any) => ({ folder, name, icon, kind, archive })), moves };
  const now = JSON.stringify({ text, asked, lines: asked.map((m) => `- ${JSON.stringify(m)}`), settings }, null, 1) + '\n';
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(FIXTURE, now);
  assert.equal(now, (await fs.readFile(FIXTURE, 'utf8')).replace(/\r\n/g, '\n'));
});
