// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { callService } from '../src/control.ts';
import { DEFAULT_HABITS } from '../src/habits.ts';
import { PC_VERSION } from '../src/updates.ts';
import type { SettingsPage } from '../src/settings/server.ts';
import { defaultVaultPath, inspectVaultFolder, runSetup, setupConfig } from '../src/setup.ts';
import { EN_PROPERTIES, PT_PROPERTIES } from '../src/vault/propertyNames.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-setup-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const client = { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'shh' };

test('the first settings: everything written out, in the language chosen', () => {
  const en = setupConfig({ ...client, vaultPath: 'C:\\Users\\me\\OneDrive\\NotesBook', account: 'personal' });
  assert.deepEqual(en.errors, []);
  const c = en.config as any;
  assert.equal(c.language, 'en');
  assert.deepEqual(c.accounts, [{ key: 'personal', taskSync: true, calendars: [] }]);
  assert.deepEqual(c.vault, { ...DEFAULT_ROLES, propertyNames: EN_PROPERTIES });
  assert.deepEqual(c.habits, DEFAULT_HABITS);
  assert.deepEqual((setupConfig({ ...client, vaultPath: 'C:\\v', language: 'pt' }).config as any).vault.propertyNames, PT_PROPERTIES);
  assert.equal((setupConfig({ ...client, vaultPath: 'C:\\v' }).config as any).accounts[0].key, 'personal', 'a name by default');
  assert.equal(c.vaultSync, 'onedrive', 'not chosen: OneDrive');
  assert.equal((setupConfig({ ...client, vaultPath: 'C:\\v', vaultSync: 'git' }).config as any).vaultSync, 'git');
  assert.equal((setupConfig({ ...client, vaultPath: 'C:\\v', vaultSync: 'ftp' }).config as any).vaultSync, 'onedrive', 'unknown: OneDrive');
  const bad = setupConfig({ clientId: 'nope', clientSecret: '', account: 'my account', vaultPath: 'C:\\v' });
  assert.deepEqual(bad.errors.map((e) => e.field).sort(), ['account', 'clientId', 'clientSecret']);
});

test('the vault folder: a new one, an existing vault, and what cannot be one', async () => {
  const env = { OneDrive: dir, USERPROFILE: 'C:\\Users\\me' };
  assert.equal(defaultVaultPath(env), path.join(dir, 'NotesBook'));
  assert.equal(defaultVaultPath({ USERPROFILE: 'C:\\Users\\me' }), path.join('C:\\Users\\me', 'Documents', 'NotesBook'));
  const fresh = await inspectVaultFolder(path.join(dir, 'NotesBook'), env);
  assert.deepEqual(fresh, { exists: false, obsidian: false, notes: 0, inOneDrive: true, git: false });
  const vault = path.join(dir, 'Vault');
  await fs.mkdir(path.join(vault, '.obsidian'), { recursive: true });
  await fs.mkdir(path.join(vault, 'Daily'));
  await fs.writeFile(path.join(vault, 'Home.md'), '');
  await fs.writeFile(path.join(vault, 'Daily', '2026-12-06.md'), '');
  await fs.writeFile(path.join(vault, '.obsidian', 'x.md'), '');
  assert.deepEqual(await inspectVaultFolder(vault, {}), { exists: true, obsidian: true, notes: 2, inOneDrive: false, git: false });
  await fs.mkdir(path.join(vault, '.git'));
  assert.equal((await inspectVaultFolder(vault, {})).git, true, 'a Git repository');
  assert.match((await inspectVaultFolder('Vault', env)).problem!, /full path/);
  assert.match((await inspectVaultFolder('C:\\', env)).problem!, /root/);
  assert.match((await inspectVaultFolder(path.join(vault, 'Home.md'), env)).problem!, /file/);
});

test('setup mode: the setup page, then the settings are saved and the service carries on', async () => {
  const configPath = path.join(dir, 'roaming', 'config.json');
  const state = path.join(dir, 'local');
  const vault = path.join(dir, 'OneDrive', 'NotesBook');
  let page: SettingsPage | undefined;
  const trays: string[] = [];
  const opened: string[] = [];
  const running = runSetup({
    configPath,
    dir: state,
    background: true,
    log: { info() {}, warn() {} },
    startTray: (c) => trays.push(c.stateDir),
    openBrowser: (u) => opened.push(u),
    env: { OneDrive: path.join(dir, 'OneDrive'), APPDATA: path.join(dir, 'roaming') },
    started: (p) => (page = p),
  });
  while (!page) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(trays, [state]);
  assert.deepEqual(opened, [], 'started at login: the browser opens only when asked (Start menu, installer)');

  // The Start menu's "NotesBook settings" asks the control connection for a link, as usual.
  const link = await callService<{ url: string }>(state, 'POST', '/page-token');
  assert.ok(link?.url);
  const status = await callService<any>(state, 'GET', '/status');
  assert.equal(status.attentionLevel, 'amber');
  assert.equal(status.version, PC_VERSION, 'the updater waits for it, in setup mode too');
  const res = await fetch(link.url, { redirect: 'manual' });
  const cookie = res.headers.get('set-cookie')!.split(';')[0];
  const base = new URL(link.url).origin;
  const html = await (await fetch(`${base}/`, { headers: { cookie } })).text();
  assert.match(html, /Set up NotesBook/);
  assert.equal((await fetch(`${base}/api/settings`, { headers: { cookie } })).status, 404, 'no settings screens yet');
  const defaults: any = await (await fetch(`${base}/api/setup`, { headers: { cookie } })).json();
  assert.equal(defaults.vaultPath, vault);
  const post = (route: string, body: unknown) =>
    fetch(`${base}${route}`, { method: 'POST', headers: { cookie, origin: base, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal(((await (await post("/api/setup/vault", { path: vault })).json()) as any).inOneDrive, true);
  const refused = await post('/api/setup/save', { vaultPath: vault, clientId: 'x' });
  assert.equal(refused.status, 400);
  assert.equal(existsSync(configPath), false);

  assert.equal((await post('/api/setup/save', { ...client, vaultPath: vault, account: 'me', language: 'en' })).status, 200);
  const config = await running;
  assert.equal(config!.vaultPath, vault);
  assert.equal(config!.accounts[0].key, 'me');
  assert.ok(existsSync(vault), 'the vault folder is made');
  assert.equal(JSON.parse(await fs.readFile(configPath, 'utf8')).oauth.clientId, client.clientId);
  assert.equal(await callService(state, 'GET', '/status'), null, 'the setup has stopped answering: the service takes over');
});

test('setup mode: Quit from the tray stops it, with no settings written', async () => {
  const state = path.join(dir, 'local');
  let started = false;
  const running = runSetup({
    configPath: path.join(dir, 'config.json'),
    dir: state,
    background: true,
    log: { info() {}, warn() {} },
    startTray() {},
    openBrowser() {},
    started: () => (started = true),
  });
  while (!started) await new Promise((r) => setTimeout(r, 20));
  await callService(state, 'POST', '/quit');
  assert.equal(await running, null);
  assert.equal(existsSync(path.join(dir, 'config.json')), false);
  assert.match(await fs.readFile(path.join(state, 'status.json'), 'utf8'), /stoppedAt/);
});
