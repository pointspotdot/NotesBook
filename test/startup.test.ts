// SPDX-License-Identifier: GPL-3.0-or-later
// The shortcuts `startup:install` makes, in folders of the test's own: never the PC's Startup folder or Start menu.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/startup.ts', import.meta.url));

test('the notebook has its own Start menu entry unless the settings turn it off', { skip: process.platform !== 'win32' }, async () => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'nb-startup-')));
  try {
    const at = (...p: string[]) => path.join(dir, ...p);
    for (const d of ['Startup', 'Vault', path.join('Roaming', 'notesbook-os')]) await fs.mkdir(at(d), { recursive: true });
    const env = { ...process.env, APPDATA: at('Roaming'), LOCALAPPDATA: at('Local'), NOTESBOOK_STARTUP_DIR: at('Startup'), NOTESBOOK_START_MENU_DIR: at('Menu') };
    const run = (...args: string[]) => execFileSync(process.execPath, [script, ...args], { env, encoding: 'utf8' });
    const example = JSON.parse(readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'));
    const settings = (notebook: boolean) => fs.writeFile(at('Roaming', 'notesbook-os', 'config.json'), JSON.stringify({ ...example, vaultPath: at('Vault'), notebook }));
    const menu = async () => (await fs.readdir(at('Menu'))).sort();
    // The installer, on a new PC: the first run comes after, and turns the notebook on.
    run('install', '--no-start');
    assert.deepEqual(await menu(), ['NotesBook settings.lnk', 'NotesBook.lnk']);
    await settings(true);
    run('install', '--no-start');
    assert.deepEqual(await menu(), ['NotesBook settings.lnk', 'NotesBook.lnk']);
    // A shortcut's text is UTF-16.
    assert.match(readFileSync(at('Menu', 'NotesBook.lnk')).toString('utf16le') + readFileSync(at('Menu', 'NotesBook.lnk')).subarray(1).toString('utf16le'), /settings\.ts"? today/);
    await settings(false);
    run('install', '--no-start');
    assert.deepEqual(await menu(), ['NotesBook settings.lnk']);
    await settings(true);
    run('install', '--no-start');
    run('uninstall');
    assert.deepEqual(await fs.readdir(at('Startup')), []);
    assert.ok(!existsSync(at('Menu')));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
