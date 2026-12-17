// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { hasSettingsWindow, settingsWindowArgs, settingsWindowDataDir, settingsWindowKey } from '../src/launch.ts';
import { WEBVIEW2_FILES } from '../scripts/fetch-webview2.ts';

test('the settings window starts hidden through run-hidden.js, with its own profile in the state folder', () => {
  const app = path.join('C:', 'Programs', 'NotesBook');
  const state = path.join('C:', 'state');
  const url = 'http://127.0.0.1:4321/?t=abc123#/vault';
  const args = settingsWindowArgs(url, state, app);
  assert.deepEqual(args.slice(0, 4), ['//B', '//Nologo', '//E:JScript', path.join(app, 'scripts', 'run-hidden.js')]);
  assert.ok(args.includes('-STA'), 'WinForms and WebView2 need a single-threaded apartment');
  assert.equal(args[args.indexOf('-File') + 1], path.join(app, 'scripts', 'settings-window.ps1'));
  assert.equal(args[args.indexOf('-Url') + 1], url);
  assert.equal(args[args.indexOf('-DataDir') + 1], settingsWindowDataDir(state));
  assert.equal(settingsWindowDataDir(state), path.join(state, 'settings-window'));
  assert.equal(args[args.indexOf('-Key') + 1], settingsWindowKey(state));
});

test('each setup has its own settings window: the key follows the state folder, whatever its spelling', () => {
  const real = settingsWindowKey('C:\\Users\\YOU\\AppData\\Local\\notesbook-os\\state');
  assert.match(real, /^[0-9a-f]{12}$/);
  assert.equal(settingsWindowKey('c:\\users\\you\\appdata\\local\\notesbook-os\\state'), real);
  assert.notEqual(settingsWindowKey('C:\\Users\\YOU\\AppData\\Local\\Temp\\notesbook-os-dev\\state'), real);
});

test('the settings window is used only when the WebView2 SDK is there', async () => {
  const app = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-webview2-'));
  try {
    assert.equal(hasSettingsWindow(app), false);
    await fs.mkdir(path.join(app, 'webview2'));
    await fs.writeFile(path.join(app, 'webview2', 'Microsoft.Web.WebView2.WinForms.dll'), '');
    assert.equal(hasSettingsWindow(app), true);
  } finally {
    await fs.rm(app, { recursive: true, force: true });
  }
});

test('the fetched SDK has what the window loads, and the window keeps to the service and its own profile', () => {
  const window = readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'settings-window.ps1'), 'utf8');
  for (const dll of window.matchAll(/Join-Path \$sdk '([^']+\.dll)'/g)) assert.ok(Object.values(WEBVIEW2_FILES).includes(dll[1]), dll[1]);
  assert.ok(Object.values(WEBVIEW2_FILES).includes('WebView2Loader.dll'));
  // Locked to the service on 127.0.0.1, with everything that would share or keep data off.
  assert.match(window, /\$u\.Host -ne '127\.0\.0\.1'/);
  assert.match(window, /add_NavigationStarting/);
  assert.match(window, /add_NewWindowRequested/);
  assert.match(window, /UserDataFolder = Join-Path \$DataDir 'profile'/);
  for (const off of ['AreDevToolsEnabled', 'IsPasswordAutosaveEnabled', 'IsGeneralAutofillEnabled', 'AreHostObjectsAllowed', 'IsWebMessageEnabled']) {
    assert.match(window, new RegExp(`\\$s\\.${off} = \\$false`), off);
  }
  // Only web pages and Obsidian are opened outside: never a file or another program.
  assert.match(window, /\$Link -match '\^\(https\?\|obsidian\):\/\/'/);
});

test('the settings window is its own app in the taskbar, matching the Start menu shortcut', () => {
  const root = path.join(import.meta.dirname, '..');
  const window = readFileSync(path.join(root, 'scripts', 'settings-window.ps1'), 'utf8');
  const id = window.match(/SetApp\(\$form\.Handle, '([^']+)'/)?.[1];
  assert.ok(id, "the window sets an app ID, or the taskbar shows PowerShell");
  // On the window, before it is shown: the taskbar reads it then.
  assert.ok(window.indexOf("SetApp($form.Handle") < window.indexOf("[System.Windows.Forms.Application]::Run($form)"));
  // COM methods that return an HRESULT, read as such (without PreserveSig .NET expects another signature).
  assert.equal((window.match(/\[PreserveSig\] int /g) ?? []).length, 5);
  const iss = readFileSync(path.join(root, 'installer', 'notesbook.iss'), 'utf8');
  assert.match(iss, new RegExp(`NotesBook settings".*AppUserModelID: "${id.replace('.', '\\.')}"`));
});
