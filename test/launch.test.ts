// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buildLauncher } from '../scripts/build-launcher.ts';
import { explorer, launchArgs, launchCommand, launcherExe, settingsArgs, shortcutCommand, shortcutPath, wscript } from '../src/launch.ts';

test('with the login shortcut, Explorer opens it, so the service is started as at login', () => {
  const lnk = 'C:\\Users\\YOU\\Startup\\NotesBook.lnk';
  assert.deepEqual(launchCommand('C:\\node\\node.exe', lnk), { file: explorer, args: [lnk] });
  assert.equal(path.basename(explorer).toLowerCase(), 'explorer.exe');
});

test('without it, wscript starts the service hidden with the given Node', () => {
  assert.deepEqual(launchCommand('C:\\node\\node.exe', null), { file: wscript, args: launchArgs('C:\\node\\node.exe') });
});

test('the shortcut is NotesBook.lnk in the Startup folder', () => {
  const before = process.env.NOTESBOOK_STARTUP_DIR;
  process.env.NOTESBOOK_STARTUP_DIR = 'C:\\fake\\Startup';
  try {
    assert.equal(shortcutPath(), path.join('C:\\fake\\Startup', 'NotesBook.lnk'));
  } finally {
    if (before === undefined) delete process.env.NOTESBOOK_STARTUP_DIR;
    else process.env.NOTESBOOK_STARTUP_DIR = before;
  }
});

test("the shortcuts open NotesBook.exe with the app's own Node, and go through wscript without it", () => {
  const node = 'C:\\app\\node\\node.exe';
  const exe = 'C:\\app\\NotesBook.exe';
  assert.deepEqual((['today', 'settings', 'background'] as const).map((x) => shortcutCommand(x, node, exe)), [{ file: exe, args: [] }, { file: exe, args: ['settings'] }, { file: exe, args: ['background'] }]);
  assert.deepEqual((['today', 'settings', 'background'] as const).map((x) => shortcutCommand(x, node, null)), [settingsArgs(node, 'today'), settingsArgs(node), launchArgs(node)].map((args) => ({ file: wscript, args })));
});

test('NotesBook.exe starts Node in its own folder, and is used only where it runs', { skip: process.platform !== 'win32' }, async () => {
  const app = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'nb launcher ')));
  const node = path.join(app, 'node', 'node.exe');
  const exe = path.join(app, 'NotesBook.exe');
  const told = path.join(app, 'told.json');
  try {
    for (const d of ['node', 'scripts', 'src']) await fs.mkdir(path.join(app, d));
    await fs.link(process.execPath, node).catch(() => fs.copyFile(process.execPath, node));
    const says = `import { renameSync, writeFileSync } from 'node:fs'; writeFileSync('told.tmp', JSON.stringify(process.argv.slice(1))); renameSync('told.tmp', 'told.json');`;
    for (const f of ['scripts/settings.ts', 'src/cli.ts']) await fs.writeFile(path.join(app, f), says);
    await fs.writeFile(path.join(app, 'package.json'), '{"type":"module"}');
    assert.equal(launcherExe(node, app), null, 'not there');
    await buildLauncher(exe, '1.2.3');
    assert.equal(launcherExe(node, app), exe);
    assert.equal(launcherExe('C:\\other\\node.exe', app), null, 'it would start another Node');
    assert.deepEqual((await fs.readdir(app)).filter((f) => f.endsWith('.cs')), []);
    const runs = async (...args: string[]) => {
      execFileSync(exe, args, { cwd: os.tmpdir() });
      for (let i = 0; i < 100; i++) {
        const text = await fs.readFile(told, 'utf8').catch(() => null);
        if (text) return await fs.rm(told), JSON.parse(text);
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`${args} started nothing`);
    };
    const settings = path.join(app, 'scripts', 'settings.ts');
    assert.deepEqual(await runs(), [settings, 'today']);
    assert.deepEqual(await runs('settings'), [settings]);
    assert.deepEqual(await runs('background'), [path.join(app, 'src', 'cli.ts'), 'run', '--background']);
    assert.throws(() => execFileSync(exe, ['other'], { stdio: 'ignore' }), 'only what it knows');
    await fs.writeFile(exe, 'not a program');
    assert.equal(launcherExe(node, app), null, "Windows doesn't run it");
  } finally {
    await fs.rm(app, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
