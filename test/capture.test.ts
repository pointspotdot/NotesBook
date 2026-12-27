// SPDX-License-Identifier: GPL-3.0-or-later
// Quick capture: inbox notes from the tray (the control server's /capture) and from the phone's captures file.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { captureTitle, createInboxNote, importPhoneCaptures, parseCaptures, phoneCapturesNote, safeName } from '../src/capture.ts';
import type { Config } from '../src/config.ts';
import { startControl } from '../src/control.ts';
import { type State, emptyState } from '../src/state.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const NOW = new Date(2026, 11, 19, 16, 44);

test('a title: its own, the first line, a link as its site and page, or "Quick note" and the time', () => {
  assert.equal(captureTitle({ title: '  Gift ideas ', text: 'x' }, 'en', NOW), 'Gift ideas');
  assert.equal(captureTitle({ text: 'Call the plumber\nabout the leak' }, 'en', NOW), 'Call the plumber');
  assert.equal(captureTitle({ text: 'https://www.example.com/recipes/lemon-cake.html' }, 'en', NOW), 'example.com – lemon cake');
  assert.equal(captureTitle({ text: 'https://example.com/' }, 'en', NOW), 'example.com');
  assert.equal(captureTitle({}, 'en', NOW), 'Quick note 2026-12-19 1644');
  assert.equal(captureTitle({ text: '   ' }, 'pt', NOW), 'Nota rápida 2026-12-19 1644');
  assert.equal(captureTitle({ title: '???' }, 'pt', NOW), 'Nota rápida 2026-12-19 1644', 'nothing left of it');
});

test('a safe name: no characters Windows or links refuse, one line, not too long, no trailing dot', () => {
  assert.equal(safeName('A/B: c? [[d]] #e ^f | "g" <h>\n*i*'), 'A B c d e f g h i');
  assert.equal(safeName('Ends with dots...'), 'Ends with dots');
  assert.equal(safeName('word '.repeat(30)).length <= 80, true);
  assert.ok(!safeName('word '.repeat(30)).endsWith(' '));
});

test("the phone's file: a JSON object a line after \"- \"; other lines and objects without an id are skipped", () => {
  const text = [
    "%% NotesBook: what was shared on the phone. Written by the phone app; don't edit. %%",
    '- {"id":"a1","at":"2026-12-19T15:00:00Z","title":"Gift ideas","text":"Socks\\nA mug"}',
    '- {"title":"no id"}',
    '- not json',
    '- {"id":"a2","text":"https://example.com/x"}',
  ].join('\n');
  assert.deepEqual(parseCaptures(text), [
    { id: 'a1', at: '2026-12-19T15:00:00Z', title: 'Gift ideas', text: 'Socks\nA mug' },
    { id: 'a2', at: undefined, title: undefined, text: 'https://example.com/x' },
  ]);
});

// --- On a vault --------------------------------------------------------------------------------------------------

let vault: string;
let config: Config;
let state: State;
const io = () => new VaultIO(false, () => {});
const log = { info() {}, warn() {} };

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-capture-'));
  config = { vaultPath: vault, vault: { ...DEFAULT_ROLES, inboxFolder: 'Inbox' }, language: 'en' } as unknown as Config;
  state = emptyState();
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});
const read = (rel: string) => fs.readFile(path.join(vault, ...rel.split('/')), 'utf8');

test('a note in the inbox (made if missing), under a name not taken yet; its text as it was', async () => {
  assert.equal(await createInboxNote(config, io(), { title: 'Gift ideas', text: 'Socks\r\nA mug' }, NOW), 'Inbox/Gift ideas.md');
  assert.equal(await read('Inbox/Gift ideas.md'), 'Socks\nA mug\n');
  assert.equal(await createInboxNote(config, io(), { title: 'Gift ideas' }, NOW), 'Inbox/Gift ideas 2.md');
  assert.equal(await read('Inbox/Gift ideas 2.md'), '');
});

test("the phone's captures become inbox notes once each, dated when they were shared; old ids are forgotten", async () => {
  const file = path.join(vault, ...phoneCapturesNote(config).split('/'));
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, '- {"id":"a1","at":"2026-12-19T15:00:00Z","text":"Call the plumber"}\n- {"id":"a2","at":"2026-12-18T09:05:00Z"}\n');
  const run = (now = NOW) => importPhoneCaptures({ config, io: io(), log, now, state });
  await run();
  assert.equal(await read('Inbox/Call the plumber.md'), 'Call the plumber\n');
  const untitled = new Date('2026-12-18T09:05:00Z');
  const hhmm = `${String(untitled.getHours()).padStart(2, '0')}${String(untitled.getMinutes()).padStart(2, '0')}`;
  assert.equal(await read(`Inbox/Quick note 2026-12-18 ${hhmm}.md`), '');
  assert.deepEqual(Object.keys(state.captures!).sort(), ['a1', 'a2']);

  // Again, and after the note was moved out of the inbox: nothing new.
  await fs.rm(path.join(vault, 'Inbox', 'Call the plumber.md'));
  await run();
  assert.deepEqual((await fs.readdir(path.join(vault, 'Inbox'))).length, 1);
  // Two months on, the phone dropped them long ago: the state forgets them.
  await fs.writeFile(file, '');
  await run(new Date(2027, 1, 20));
  assert.deepEqual(state.captures, {});
});

test('a link sent to a recipes section becomes a recipe there, once; one that can not goes to the inbox', async () => {
  const file = path.join(vault, ...phoneCapturesNote(config).split('/'));
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.mkdir(path.join(vault, 'Recipes'));
  const c = { ...config, stateDir: path.join(vault, '.state'), taskLists: [], habits: [] } as unknown as Config;
  const page = async (url: URL) => (url.pathname === '/soup' ? '<script type="application/ld+json">{"@type":"Recipe","name":"Carrot soup","recipeIngredient":["200 g carrots"]}</script>' : null);
  const said = [
    { id: 'r1', title: 'Soup | A site', text: 'Look: https://example.com/soup', recipes: 'Recipes' }, { id: 'r2', title: 'Lentil stew', text: 'https://example.com/x/9', recipes: 'Recipes' },
    { id: 'r3', text: 'https://example.com/soup', recipes: 'Recipes' }, { id: 'r4', title: 'Lost', text: 'https://example.com/lost', recipes: 'Gone/Folder' }, { id: 'r5', title: 'Words', text: 'No link here', recipes: 'Recipes' },
  ];
  await fs.writeFile(file, said.map((x) => `- ${JSON.stringify(x)}\n`).join(''));
  const run = () => importPhoneCaptures({ config: c, io: io(), log, now: NOW, state }, (async () => { throw new Error('offline'); }) as any, page);
  await run();
  await run();
  assert.deepEqual((await fs.readdir(path.join(vault, 'Recipes'))).sort(), ['Carrot soup.md', 'Lentil stew.md']);
  assert.match(await read('Recipes/Carrot soup.md'), /source: "?https:\/\/example\.com\/soup[^]*- \[ \] 200 g carrots/);
  assert.match(await read('Recipes/Lentil stew.md'), /https:\/\/example\.com\/x\/9/);
  assert.deepEqual((await fs.readdir(path.join(vault, 'Inbox'))).sort(), ['Lost.md', 'Words.md']);
});

test('the tray: POST /capture with the token makes the note and answers its Obsidian link', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-capture-control-'));
  const got: unknown[] = [];
  const { info, close } = await startControl(dir, {
    status: () => ({}) as any, refresh() {}, signIn: () => true, quit() {},
    capture: async (input) => (got.push(input), { uri: 'obsidian://open?vault=v&file=Inbox%2FX' }),
  });
  try {
    const post = (body: string, token = info.token) =>
      fetch(`http://127.0.0.1:${info.port}/capture`, { method: 'POST', headers: { 'X-NotesBook-Token': token, 'Content-Type': 'application/json' }, body });
    const r = await post(JSON.stringify({ title: 'Olá', text: 'çã', other: 1 }));
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { uri: 'obsidian://open?vault=v&file=Inbox%2FX' });
    assert.deepEqual(got, [{ title: 'Olá', text: 'çã' }]);
    assert.equal((await post('{}', 'wrong-token-of-the-same-len'.padEnd(info.token.length, 'x'))).status, 403);
    assert.equal((await post('not json')).status, 400);
    assert.equal(got.length, 1);
  } finally {
    await close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
