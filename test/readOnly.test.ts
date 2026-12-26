// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { lookArgs, settingsToLook } from '../scripts/read-only.ts';
import { callService } from '../src/control.ts';
import { startService } from '../src/service.ts';
import { loadConfig } from '../src/config.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

const root = path.join(import.meta.dirname, '..');

test('settings to look with: no secrets, no tray icon, no update checks, and another state folder', () => {
  const raw = { vaultPath: 'C:\\Vault', stateDir: 'C:\\state', oauth: { clientId: 'id', clientSecret: 'GOCSPX-super-secret-value' }, tmdbKey: 'fake-key', igdbKey: { id: 'fake-id', secret: 'fake-secret' }, notifications: { balloons: true } };
  const look = settingsToLook(raw, 'C:\\look');
  assert.doesNotMatch(JSON.stringify(look), /super-secret|fake-/);
  assert.deepEqual([look.vaultPath, look.stateDir, look.tray, look.notifications], ['C:\\Vault', 'C:\\look', false, { balloons: true, updateChecks: false }]);
});

test('only reading: every request that could change something is refused, and the vault stays as it was', async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'nb-read-')));
  const vault = path.join(dir, 'Vault');
  await fs.mkdir(path.join(vault, 'Ideas'), { recursive: true });
  await fs.mkdir(path.join(vault, 'Inbox'));
  await fs.writeFile(path.join(vault, 'Ideas', 'A.md'), '# A\n\n[[B]]\n');
  await fs.writeFile(path.join(vault, 'Inbox', 'B.md'), 'b\n');
  const state = path.join(dir, 'state');
  const configPath = path.join(dir, 'config.json');
  await fs.writeFile(configPath, JSON.stringify(settingsToLook({ vaultPath: vault, accounts: [{ key: 'personal', calendars: [] }] }, state)));
  const before = await fs.readFile(configPath, 'utf8');
  const files = async () => (await fs.readdir(vault, { recursive: true })).sort();
  const had = await files();
  const service = (await startService({
    notebook: true, readOnly: true, configPath, config: loadConfig(configPath), background: true, log: { info() {}, warn() {} },
    refresh: async () => ({ warnings: [], needsSignIn: [] }) as any, signIn: async () => assert.fail('no sign-in'), startTray: () => {}, exit: () => {}, tokenInfo: async () => ({ signedIn: false }),
  }))!;
  try {
    await service.refreshed();
    const { url } = (await callService<{ url: string }>(state, 'POST', '/page-token'))!;
    const base = new URL(url).origin;
    const cookie = (await fetch(url, { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0];
    const post = async (p: string, body: object = {}) => (await fetch(base + p, { method: 'POST', headers: { cookie, Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status;
    // Every POST the two files know, so a new one is refused too, or listed here on purpose.
    const routes = ['server.ts', 'notebookApi.ts'].flatMap((f) => [...readFileSync(path.join(root, 'src', 'settings', f), 'utf8').matchAll(/'POST (\/api\/[^']+)'/g)].map((m) => m[1]));
    assert.ok(routes.length > 20);
    const open = ['/api/notebook/links', '/api/notebook/language', '/api/notebook/kind', '/api/notebook/show', '/api/notebook/going', '/api/notebook/folded'];
    for (const r of routes) if (!open.includes(r)) assert.equal(await post(r, { note: 'Ideas/A.md', base: '# A\n\n[[B]]\n', mine: 'changed', text: 'x', folder: 'Ideas', title: 'New' }), 423, r);
    assert.equal(await post('/api/notebook/links', { note: 'Ideas/A.md', text: '[[B]]' }), 200);
    assert.equal(await post('/api/notebook/kind', { folder: 'Ideas', kind: 'list' }), 200);
    assert.equal(await post('/api/notebook/show', { folder: 'Ideas', shown: false }), 200);
    assert.equal(await post('/api/notebook/going', { going: 'list' }), 200);
    assert.equal(await post('/api/notebook/folded', { part: 'tasks', folded: true }), 200);
    const read = async (p: string): Promise<any> => (await fetch(base + p, { headers: { cookie } })).json();
    assert.equal((await read('/api/notebook')).readOnly, true);
    assert.equal((await read('/api/notebook/note?note=Ideas%2FA.md')).text, '# A\n\n[[B]]\n');
    await read('/api/today');
    // The tray's capture, and NotesBook.json, which the service writes for the phone.
    assert.equal(await callService(state, 'POST', '/capture'), null);
    assert.deepEqual(await files(), had);
    assert.equal(await fs.readFile(path.join(vault, 'Ideas', 'A.md'), 'utf8'), '# A\n\n[[B]]\n');
    assert.equal(await fs.readFile(configPath, 'utf8'), before);
  } finally {
    await service.stop();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('writing only notes: they are written, and everything else is refused', async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'nb-notes-')));
  const vault = path.join(dir, 'Vault');
  await fs.mkdir(path.join(vault, 'Ideas'), { recursive: true });
  await fs.writeFile(path.join(vault, 'Ideas', 'A.md'), 'one\n');
  const state = path.join(dir, 'state');
  const configPath = path.join(dir, 'config.json');
  await fs.writeFile(configPath, JSON.stringify(settingsToLook({ vaultPath: vault, accounts: [{ key: 'personal', calendars: [] }] }, state)));
  const before = await fs.readFile(configPath, 'utf8');
  const service = (await startService({
    notebook: true, readOnly: true, writeNotes: true, configPath, config: loadConfig(configPath), background: true, log: { info() {}, warn() {} },
    refresh: async () => ({ warnings: [], needsSignIn: [] }) as any, signIn: async () => assert.fail('no sign-in'), startTray: () => {}, exit: () => {}, tokenInfo: async () => ({ signedIn: false }),
  }))!;
  try {
    await service.refreshed();
    const { url } = (await callService<{ url: string }>(state, 'POST', '/page-token'))!;
    const base = new URL(url).origin;
    const cookie = (await fetch(url, { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0];
    const post = async (p: string, body: object = {}) => fetch(base + p, { method: 'POST', headers: { cookie, Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const routes = [...readFileSync(path.join(root, 'src', 'settings', 'server.ts'), 'utf8').matchAll(/'POST (\/api\/[^']+)'/g)].map((m) => m[1]);
    assert.ok(routes.length > 15);
    for (const r of routes) assert.equal((await post(r)).status, 423, r);
    assert.deepEqual(await fs.readdir(vault), ['Ideas'], 'nothing made so far, NotesBook.json neither');
    const sync = await post('/api/notebook/sync', { note: 'Ideas/A.md', base: 'one\n', mine: 'one\ntwo\n' });
    assert.equal(((await sync.json()) as any).state, 'ok');
    assert.equal(await fs.readFile(path.join(vault, 'Ideas', 'A.md'), 'utf8'), 'one\ntwo\n');
    const [kept] = await fs.readdir(path.join(state, 'note-copies'));
    const copies = await fs.readdir(path.join(state, 'note-copies', kept));
    assert.equal((await fs.readFile(path.join(state, 'note-copies', kept, 'note.txt'), 'utf8')).trim(), path.join('Ideas', 'A.md'));
    assert.equal(await fs.readFile(path.join(state, 'note-copies', kept, copies.find((f) => f.endsWith('before.md'))!), 'utf8'), 'one\n');
    assert.equal((await post('/api/notebook/new', { folder: 'Ideas', title: 'New' })).status, 200);
    assert.equal((await post('/api/notebook/inbox', { text: 'An idea' })).status, 200);
    // A PDF goes as it is, not as JSON, through the same service.
    const attach = await fetch(`${base}/api/notebook/attach?note=Ideas/A.md&name=Book.pdf`, { method: 'POST', headers: { cookie, Origin: base, 'Content-Type': 'application/pdf' }, body: '%PDF-1.4' });
    assert.deepEqual([attach.status, await fs.readFile(path.join(vault, 'Ideas', '_files', 'Book.pdf'), 'utf8')], [200, '%PDF-1.4']);
    const image = await fetch(`${base}/api/notebook/add-image?note=Ideas/A.md&name=Cat.gif`, { method: 'POST', headers: { cookie, Origin: base, 'Content-Type': 'image/gif' }, body: 'GIF89a' });
    assert.deepEqual([image.status, await image.json(), await fs.readFile(path.join(vault, 'Ideas', '_files', 'Cat.gif'), 'utf8')], [200, { image: 'Cat.gif' }, 'GIF89a']);
    assert.deepEqual((await (await fetch(`${base}/api/notebook`, { headers: { cookie } })).json() as any).readOnly, false);
    assert.equal(await fs.readFile(configPath, 'utf8'), before);
    assert.ok(!(await fs.readdir(vault)).includes('NotesBook.json'));
  } finally {
    await service.stop();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('the process that looks can write in its state folder only, and start nothing', async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'nb-look-')));
  try {
    const state = path.join(dir, 'state');
    await fs.mkdir(state);
    const flags = lookArgs(state, 'x').filter((a) => a.startsWith('--') && a !== '--serve');
    const out = execFileSync(process.execPath, [...flags, '-e', `
      const fs = require('fs'), path = require('path'); const dir = ${JSON.stringify(dir)};
      const tried = (f) => { try { f(); return 'done'; } catch (e) { return e.code; } };
      console.log(JSON.stringify([
        tried(() => fs.writeFileSync(path.join(dir, 'state', 'a.txt'), 'a')),
        tried(() => fs.writeFileSync(path.join(dir, 'b.txt'), 'b')),
        tried(() => fs.writeFileSync(path.join(dir, 'state', '..', 'c.txt'), 'c')),
        tried(() => fs.mkdirSync(path.join(dir, 'd'))),
        tried(() => fs.renameSync(path.join(dir, 'state', 'a.txt'), path.join(dir, 'e.txt'))),
        tried(() => require('child_process').execFileSync(process.execPath, ['-v'])),
      ]));`], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(out), ['done', ...Array(5).fill('ERR_ACCESS_DENIED')]);
    assert.deepEqual(await fs.readdir(dir), ['state']);
    // To write notes: in the vault too, by the editor itself, and still nowhere else.
    const vault = path.join(dir, 'state', 'Vault');
    const keep = path.join(dir, 'state', 'keep');
    await fs.mkdir(path.join(vault, 'Ideas'), { recursive: true });
    await fs.writeFile(path.join(vault, 'Ideas', 'A.md'), 'one\n');
    const wide = lookArgs(keep, 'x', vault).filter((a) => a.startsWith('--') && !['--serve', '--notes'].includes(a));
    const wrote = execFileSync(process.execPath, [...wide, '--input-type=module', '-e', `
      const { NoteEditor } = await import(${JSON.stringify(new URL('../src/noteEditor.ts', import.meta.url).href)});
      const nb = await import(${JSON.stringify(new URL('../src/notebook.ts', import.meta.url).href)});
      const fs = await import('node:fs');
      const vault = ${JSON.stringify(vault)}, editor = new NoteEditor(vault, ${JSON.stringify(keep)});
      const out = [await editor.sync('Ideas/A.md', 'one\\n', 'one\\ntwo\\n'), await editor.sync('Ideas/A.md', 'one\\ntwo\\n', 'two\\n')].map((r) => r.wrote);
      const c = { vaultPath: vault, language: 'en', vault: ${JSON.stringify(DEFAULT_ROLES)} };
      await nb.addToInbox(c, 'An idea', new Date());
      out.push(await nb.fileNote(c, (await nb.inboxNotes(c))[0].note, 'Ideas'));
      try { fs.writeFileSync(${JSON.stringify(path.join(dir, 'f.txt'))}, ''); } catch (e) { out.push(e.code); }
      console.log(JSON.stringify(out));`], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(wrote), [true, true, 'Ideas/An idea.md', 'ERR_ACCESS_DENIED']);
    assert.equal(await fs.readFile(path.join(vault, 'Ideas', 'A.md'), 'utf8'), 'two\n');
    assert.ok(!(await fs.readdir(keep, { recursive: true })).some((f) => f.endsWith('pending.json')), 'no write left half done');
    // Started without the permission model, it refuses to go on.
    const configPath = path.join(state, 'config.json');
    await fs.writeFile(configPath, JSON.stringify(settingsToLook({ vaultPath: dir, accounts: [{ key: 'personal', calendars: [] }] }, state)));
    assert.throws(() => execFileSync(process.execPath, [path.join(root, 'scripts', 'read-only.ts'), '--serve', configPath], { stdio: 'pipe' }), /could write in the vault/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
