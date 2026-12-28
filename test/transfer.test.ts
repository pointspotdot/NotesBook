// SPDX-License-Identifier: GPL-3.0-or-later
// Moving the settings to another PC: the export file, the Obsidian settings in it, and importing it.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { startControl } from '../src/control.ts';
import { SettingsPage } from '../src/settings/server.ts';
import {
  EXPORT_KIND, HIDDEN, MAX_PLUGIN_SETTINGS_BYTES, applyImport, compareObsidian, differingPaths, exportSettings, hideSecrets, previewImport,
  readObsidianSettings,
} from '../src/settings/transfer.ts';

const SECRET = 'GOCSPX-super-secret-value';
let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-transfer-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

/** A PC: its vault (with an .obsidian folder) and its settings file. */
async function makePc(name: string, settings: Record<string, unknown> = {}) {
  const vault = path.join(dir, name, 'Vault');
  await fs.mkdir(path.join(vault, '.obsidian'), { recursive: true });
  const configPath = path.join(dir, name, 'config.json');
  const raw = {
    language: 'en',
    vaultPath: vault,
    apkFolder: path.join(dir, name, 'Apk'),
    stateDir: path.join(dir, name, 'State'), // never this PC's own
    oauth: { clientId: 'client-id', clientSecret: SECRET },
    accounts: [{ key: 'personal', calendars: [{ id: 'primary', name: 'Events' }] }],
    ...settings,
  };
  await fs.writeFile(configPath, JSON.stringify(raw, null, 2));
  return { vault, configPath, raw };
}

async function writeJson(file: string, v: unknown) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(v));
}

/** An Obsidian setup: two core plugins, a plugin with a token in its settings, one turned off, one missing. */
async function makeObsidian(vault: string) {
  const obs = path.join(vault, '.obsidian');
  await writeJson(path.join(obs, 'core-plugins.json'), { 'daily-notes': true, templates: true, graph: false });
  await writeJson(path.join(obs, 'community-plugins.json'), ['dataview', 'sync-plugin', 'gone-plugin']);
  await writeJson(path.join(obs, 'plugins', 'dataview', 'manifest.json'), { id: 'dataview', name: 'Dataview', version: '0.5.0' });
  await writeJson(path.join(obs, 'plugins', 'dataview', 'data.json'), { renderNullAs: '-', refreshInterval: 2500 });
  await writeJson(path.join(obs, 'plugins', 'sync-plugin', 'manifest.json'), { id: 'sync-plugin', name: 'Some Sync', version: '1.2.0' });
  await writeJson(path.join(obs, 'plugins', 'sync-plugin', 'data.json'), { folder: 'Vault', accessToken: 'eyJ-real-token', auth: { refreshToken: 'r-123' }, author: 'someone', syncOnSave: true });
  await writeJson(path.join(obs, 'plugins', 'heatmap', 'manifest.json'), { id: 'heatmap', name: 'Heatmap', version: '2.0.0' });
  await writeJson(path.join(obs, 'app.json'), { alwaysUpdateLinks: true });
  await writeJson(path.join(obs, 'workspace.json'), { open: 'tabs' });
}

test('secrets in plugin settings are hidden by their names, at any depth', () => {
  assert.deepEqual(hideSecrets({ apiKey: 'k', nested: { password: 'p', list: [{ token: 't' }] }, author: 'a', session: true, refreshToken: '' }), {
    apiKey: HIDDEN, nested: { password: HIDDEN, list: [{ token: HIDDEN }] }, author: 'a', session: true, refreshToken: '',
  });
});

test("the vault's Obsidian settings: core plugins on, community plugins with their settings, Obsidian's own files", async () => {
  const pc = await makePc('a');
  await makeObsidian(pc.vault);
  await fs.writeFile(path.join(pc.vault, '.obsidian', 'plugins', 'heatmap', 'data.json'), JSON.stringify({ big: 'x'.repeat(MAX_PLUGIN_SETTINGS_BYTES) }));
  const o = (await readObsidianSettings(pc.vault))!;
  assert.deepEqual(o.corePlugins, ['daily-notes', 'templates']);
  assert.deepEqual(o.plugins.map((p) => [p.id, p.name, p.version, p.installed, p.enabled]), [
    ['dataview', 'Dataview', '0.5.0', true, true],
    ['gone-plugin', 'gone-plugin', null, false, true],
    ['heatmap', 'Heatmap', '2.0.0', true, false],
    ['sync-plugin', 'Some Sync', '1.2.0', true, true],
  ]);
  const sync = o.plugins.find((p) => p.id === 'sync-plugin')!;
  assert.deepEqual(sync.settings, { folder: 'Vault', accessToken: HIDDEN, auth: { refreshToken: HIDDEN }, author: 'someone', syncOnSave: true });
  assert.match(o.plugins.find((p) => p.id === 'heatmap')!.note!, /too big/);
  assert.deepEqual(Object.keys(o.files), ['app.json'], 'not the open tabs, nor the plugin lists');
  assert.equal(await readObsidianSettings(path.join(dir, 'nowhere')), null);
});

test("the export has the settings without this PC's folders and without the client secret, unless asked for", async () => {
  const pc = await makePc('a', { stateDir: path.join(dir, 'a', 'State'), theme: 'dark' });
  await makeObsidian(pc.vault);
  const out = await exportSettings(pc.configPath, { now: new Date('2026-12-07T10:00:00Z') });
  assert.equal(out.kind, EXPORT_KIND);
  assert.equal(out.exportedAt, '2026-12-07T10:00:00.000Z');
  assert.equal(out.includesClientSecret, false);
  for (const k of ['vaultPath', 'apkFolder', 'backupFolder', 'stateDir']) assert.equal(k in out.settings, false, k);
  assert.deepEqual(out.settings.oauth, { clientId: 'client-id' });
  assert.equal(out.settings.theme, 'dark');
  assert.equal(JSON.stringify(out).includes(SECRET), false);
  assert.equal(JSON.stringify(out).includes('eyJ-real-token'), false, "a plugin's token never goes in the file");
  assert.equal(out.obsidian!.plugins.length, 4);

  const withSecret = await exportSettings(pc.configPath, { includeClientSecret: true });
  assert.equal(withSecret.includesClientSecret, true);
  assert.equal((withSecret.settings.oauth as any).clientSecret, SECRET);
});

test("importing keeps this PC's folders and client secret, replaces the rest, and keeps a backup", async () => {
  const a = await makePc('a', {
    theme: 'dark',
    refreshMinutes: 10,
    accounts: [{ key: 'personal', calendars: [{ id: 'primary', name: 'Events' }] }, { key: 'work', taskSync: false, calendars: [{ id: 'primary', name: 'Book Club' }] }],
  });
  const b = await makePc('b', { oauth: { clientId: 'client-id', clientSecret: 'GOCSPX-other-pc-value' } });
  const file = JSON.parse(JSON.stringify(await exportSettings(a.configPath)));

  const preview = await previewImport(b.configPath, file);
  assert.ok(!('error' in preview) && preview.ok, JSON.stringify(preview));
  assert.deepEqual(preview.changes, ['Calendars', 'Tasks', 'General', 'Theme']);
  assert.deepEqual(preview.notes, []);
  assert.equal(JSON.parse(await fs.readFile(b.configPath, 'utf8')).refreshMinutes, undefined, 'a preview changes nothing');

  const r = await applyImport(b.configPath, file, preview.version);
  assert.equal(r.ok, true, JSON.stringify(r));
  const after = JSON.parse(await fs.readFile(b.configPath, 'utf8'));
  assert.equal(after.vaultPath, b.raw.vaultPath);
  assert.equal(after.apkFolder, b.raw.apkFolder);
  assert.equal(after.oauth.clientSecret, 'GOCSPX-other-pc-value');
  assert.equal(after.theme, 'dark');
  assert.equal(after.refreshMinutes, 10);
  assert.deepEqual(after.accounts.map((x: any) => x.key), ['personal', 'work']);
  assert.deepEqual(JSON.parse(await fs.readFile(b.configPath + '.bak', 'utf8')), b.raw);

  // Based on the settings from before: refused.
  assert.deepEqual(await applyImport(b.configPath, file, preview.version), { ok: false, conflict: true });
});

test("the sections' order, colours, pages and templates go along; when books were opened, and this PC's Obsidian, don't", async () => {
  const [a, b] = [await makePc('a'), await makePc('b')];
  const window = (pc: typeof a) => path.join(pc.raw.stateDir, 'notebook.json');
  await writeJson(window(a), {
    order: ['Ideas', 'Journal'], colours: { Ideas: 3 }, kinds: { Ideas: 'sheets' }, hidden: 'not a list', language: 'pt',
    origins: { 'Archive/Old.md': 'Ideas/Old.md' }, books: { 'Books/One.epub': '2026-12-01' }, obsidianColours: 'on',
  });
  const mine = { order: ['Journal'], templates: { Journal: 'T.md' }, origins: { 'Archive/Mine.md': 'Journal/Mine.md' }, books: { 'Books/Two.epub': '2026-12-02' } };
  await writeJson(window(b), mine);

  const file = JSON.parse(JSON.stringify(await exportSettings(a.configPath, { stateDir: a.raw.stateDir })));
  const theirs = { order: ['Ideas', 'Journal'], colours: { Ideas: 3 }, kinds: { Ideas: 'sheets' }, language: 'pt' };
  assert.deepEqual(file.sections, { ...theirs, origins: { 'Archive/Old.md': 'Ideas/Old.md' } });

  const before = await previewImport(b.configPath, file, b.raw.stateDir);
  assert.ok(!('error' in before));
  assert.deepEqual(before.changes, ['Sections']);
  assert.equal((await applyImport(b.configPath, file, before.version, b.raw.stateDir)).ok, true);
  assert.deepEqual(JSON.parse(await fs.readFile(window(b), 'utf8')), {
    ...theirs, origins: { 'Archive/Old.md': 'Ideas/Old.md', 'Archive/Mine.md': 'Journal/Mine.md' }, books: mine.books,
  });
  assert.deepEqual(JSON.parse(await fs.readFile(window(b) + '.bak', 'utf8')), mine);
  const again = await previewImport(b.configPath, file, b.raw.stateDir);
  assert.ok(!('error' in again));
  assert.deepEqual(again.changes, [], 'the second time there is nothing to change');

  // A file from an older version has none: this PC's stay.
  const { sections: _, ...old } = file;
  assert.equal((await applyImport(b.configPath, old, again.version, b.raw.stateDir)).ok, true);
  assert.deepEqual(JSON.parse(await fs.readFile(window(b), 'utf8')).order, ['Ideas', 'Journal']);
});

test("with the client secret in the file, the file's OAuth client is used; without it, a different client is noted and this PC's kept", async () => {
  const a = await makePc('a', { oauth: { clientId: 'their-client', clientSecret: SECRET } });
  const b = await makePc('b', { oauth: { clientId: 'my-client', clientSecret: 'GOCSPX-other-pc-value' } });
  const without = await previewImport(b.configPath, await exportSettings(a.configPath));
  assert.ok(!('error' in without));
  assert.equal(without.changes.includes('General'), false);
  assert.match(without.notes[0], /different from this PC's/);

  const file = await exportSettings(a.configPath, { includeClientSecret: true });
  const p = await previewImport(b.configPath, file);
  assert.ok(!('error' in p));
  await applyImport(b.configPath, file, p.version);
  assert.deepEqual(JSON.parse(await fs.readFile(b.configPath, 'utf8')).oauth, { clientId: 'their-client', clientSecret: SECRET });
});

test('a file that is not an export, is from a newer version, or has settings with problems is not imported', async () => {
  const b = await makePc('b');
  assert.deepEqual(await previewImport(b.configPath, { vaultPath: 'x' }), { ok: false, error: "This isn't a NotesBook settings file." });
  assert.match((await previewImport(b.configPath, { kind: EXPORT_KIND, format: 99, settings: {} }) as any).error, /newer NotesBook/);
  const bad = await previewImport(b.configPath, { kind: EXPORT_KIND, format: 1, settings: { accounts: 'none', refreshMinutes: 0 }, obsidian: null });
  assert.ok(!('error' in bad));
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.errors.map((e) => e.field), ['accounts', 'refreshMinutes']);
  assert.equal((await applyImport(b.configPath, { kind: 'other' }, '')).ok, false);
});

test("the import lists how this vault's Obsidian settings differ from the file's", async () => {
  const a = await makePc('a');
  await makeObsidian(a.vault);
  const theirs = (await readObsidianSettings(a.vault))!;
  const b = await makePc('b');
  const obs = path.join(b.vault, '.obsidian');
  await writeJson(path.join(obs, 'core-plugins.json'), { 'daily-notes': true });
  await writeJson(path.join(obs, 'community-plugins.json'), ['dataview']);
  await writeJson(path.join(obs, 'plugins', 'dataview', 'manifest.json'), { id: 'dataview', name: 'Dataview', version: '0.5.0' });
  await writeJson(path.join(obs, 'plugins', 'dataview', 'data.json'), { renderNullAs: '\\-', refreshInterval: 2500 });
  await writeJson(path.join(obs, 'plugins', 'heatmap', 'manifest.json'), { id: 'heatmap', name: 'Heatmap', version: '2.0.0' });
  await writeJson(path.join(obs, 'plugins', 'sync-plugin', 'manifest.json'), { id: 'sync-plugin', name: 'Some Sync', version: '1.2.0' });
  await writeJson(path.join(obs, 'plugins', 'sync-plugin', 'data.json'), { folder: 'Vault', accessToken: 'another-token', auth: { refreshToken: 'r-456' }, author: 'someone', syncOnSave: true });
  await writeJson(path.join(obs, 'app.json'), { alwaysUpdateLinks: false });

  assert.deepEqual(compareObsidian(theirs, await readObsidianSettings(b.vault)), [
    { about: 'templates', message: 'This core plugin is off here (Settings → Core plugins).' },
    { about: 'Dataview', message: '1 setting differs.', settings: ['renderNullAs'] },
    // gone-plugin isn't installed in the file's vault either: nothing to compare.
    { about: 'Some Sync', message: 'Installed here, but turned off (Settings → Community plugins).' },
    // Its tokens differ, but they're hidden on both sides.
    { about: 'app.json', message: '1 setting differs.', settings: ['alwaysUpdateLinks'] },
  ]);
  await fs.rm(path.join(obs, 'plugins', 'dataview'), { recursive: true });
  assert.deepEqual(compareObsidian(theirs, await readObsidianSettings(b.vault))[1], { about: 'Dataview', message: 'Not installed here (the file has version 0.5.0).' });
  assert.equal(compareObsidian(theirs, null)[0].about, 'Obsidian');
  assert.deepEqual(compareObsidian(null, theirs), []);
  assert.deepEqual(differingPaths({ a: { b: 1, c: [1] } }, { a: { b: 1, c: [2] }, d: 0 }), ['a.c', 'd']);
});

test('the settings page exports, previews and imports, and shows the plugins', async () => {
  const a = await makePc('a', { theme: 'dark' });
  await makeObsidian(a.vault);
  const b = await makePc('b');
  let refreshes = 0;
  const page = new SettingsPage({
    configPath: b.configPath,
    status: () => ({ lastRefresh: null, lastError: null, warnings: [], needsSignIn: [] }),
    signIn: () => true,
    refresh: () => void refreshes++,
  });
  const control = await startControl(path.join(dir, 'b'), { status: () => ({}) as any, refresh() {}, signIn: () => true, quit() {} }, page);
  const base = `http://127.0.0.1:${control.info.port}`;
  try {
    const cookie = (await fetch(page.pageUrl(), { redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0];
    const call = async (method: string, route: string, body?: unknown, origin = base) => {
      const res = await fetch(`${base}${route}`, { method, headers: { cookie, origin, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, data: (await res.json().catch(() => null)) as any };
    };

    assert.equal((await call('POST', '/api/settings/export', { includeClientSecret: true }, 'http://evil.example')).status, 403, 'only the page itself');
    const plain = await call('POST', '/api/settings/export', {});
    assert.equal(plain.status, 200);
    assert.equal(JSON.stringify(plain.data).includes(SECRET), false);
    assert.equal((await call('POST', '/api/settings/export', { includeClientSecret: true })).data.includesClientSecret, true);

    const file = await exportSettings(a.configPath);
    const preview = await call('POST', '/api/settings/import/preview', { file });
    assert.equal(preview.status, 200);
    assert.deepEqual(preview.data.changes, ['Theme']);
    assert.ok(preview.data.obsidian.some((d: any) => d.about === 'Dataview'));
    assert.equal((await call('POST', '/api/settings/import/preview', { file: { nope: 1 } })).status, 400);

    assert.equal((await call('POST', '/api/settings/import', { file, version: 'old' })).status, 409);
    const done = await call('POST', '/api/settings/import', { file, version: preview.data.version });
    assert.equal(done.status, 200);
    assert.equal(refreshes, 1, 'the service refreshes with the new settings');
    assert.equal(JSON.parse(await fs.readFile(b.configPath, 'utf8')).theme, 'dark');

    await makeObsidian(b.vault);
    const plugins = await call('GET', '/api/obsidian');
    assert.deepEqual(plugins.data.plugins.map((p: any) => p.id), ['dataview', 'gone-plugin', 'heatmap', 'sync-plugin']);
    assert.equal(JSON.stringify(plugins.data).includes('eyJ-real-token'), false);
  } finally {
    await control.close();
  }
});
