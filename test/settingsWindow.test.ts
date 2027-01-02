// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { promises as fs, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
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

test('the window opens where it was left, unless its title bar would be on no screen', { skip: process.platform !== 'win32' }, () => {
  const window = readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'settings-window.ps1'), 'utf8').replace(/\r\n/g, '\n');
  const select = window.match(/^function Select-Place[^]*?^}/m)![0];
  const two = [{ X: 0, Y: 0, Width: 1920, Height: 1040 }, { X: 1920, Y: -200, Width: 2560, Height: 1400 }];
  const at = (x: any, y: any, width: any = 1000, height: any = 800, maximized: any = false) => ({ x, y, width, height, maximized });
  const cases: [object, object[], object | null][] = [
    [at(100, 50), two, at(100, 50)],
    [at(2000, -150, 1200, 900, true), two, at(2000, -150, 1200, 900, true)],
    [at(-8, 0, 976, 1048), two, at(-8, 0, 976, 1048)], // beside the left edge
    [at(2000, 100), two.slice(0, 1), null], // the second screen is gone
    [at(1800, 100), two.slice(0, 1), null], // too little of it to take hold of
    [at(100, 1030), two, null],
    [at(100, -300), two, null],
    [at(0, 0, 4000, 3000), two.slice(0, 1), at(0, 0, 1936, 1056)],
    [at('1', 0), two, null], [at(0, 0, 10, 10), two, null], [{}, two, null],
  ];
  const run = `$ErrorActionPreference = 'Stop'\n${select}\n$all = [Console]::In.ReadToEnd() | ConvertFrom-Json\n` +
    `foreach ($c in $all) { $r = Select-Place $c.left $c.areas 1; if ($r) { '{0} {1} {2} {3} {4}' -f $r.x, $r.y, $r.width, $r.height, $r.maximized } else { 'none' } }`;
  const coded = Buffer.from(run, 'utf16le').toString('base64');
  const said = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', coded], { input: JSON.stringify(cases.map(([left, areas]) => ({ left, areas }))), encoding: 'utf8', windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  assert.deepEqual(said.trim().split(/\r?\n/), cases.map(([, , r]: any) => (r ? `${r.x} ${r.y} ${r.width} ${r.height} ${r.maximized ? 'True' : 'False'}` : 'none')));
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

test("the title bar follows the page's theme, by the name the page gives it, and Windows' when there's none", () => {
  const root = path.join(import.meta.dirname, '..');
  const window = readFileSync(path.join(root, 'scripts', 'settings-window.ps1'), 'utf8');
  assert.match(window, /DwmSetWindowAttribute\(\$form\.Handle, 20,/);
  assert.match(window, /AppsUseLightTheme -eq 0/);
  assert.ok(window.includes('document.documentElement.dataset.theme'));
  assert.ok(readFileSync(path.join(root, 'src', 'settings', 'static', 'page', 'core.js'), 'utf8').includes('document.documentElement.dataset.theme = theme'));
  // Before it's shown, so that it never opens white.
  assert.ok(window.indexOf("Set-Bar ''") < window.indexOf('[System.Windows.Forms.Application]::Run($form)'));
});

test('the window asks the notebook before closing or opening something else, by names both sides know', () => {
  const root = path.join(import.meta.dirname, '..');
  const window = readFileSync(path.join(root, 'scripts', 'settings-window.ps1'), 'utf8');
  const page = readFileSync(path.join(root, 'src', 'settings', 'static', 'page', 'notebook.js'), 'utf8');
  for (const name of ['notesbookClose', 'notesbookOpen', 'notesbookSave']) {
    assert.ok(window.includes(`window.${name}(`), name);
    assert.ok(page.includes(`window.${name} = (`), name);
  }
  // A page that was let go says so, and the window brings it a link.
  const connection = readFileSync(path.join(root, 'src', 'settings', 'static', 'page', 'connection.js'), 'utf8');
  assert.ok(window.includes('window.notesbookReconnect(') && page.includes('window.notesbookReconnect = ('));
  for (const name of ['notesbookWindow', 'notesbookLost']) assert.ok(window.includes(`window.${name}`) && connection.includes(`shared.${name}`), name);
  // The page's word that it may close, which the window sees as an address and never loads.
  assert.ok(window.includes("AbsolutePath -eq '/notebook/close'"));
  assert.ok(page.includes("location.href = '/notebook/close'"));
  // Every way of closing asks but Windows shutting down, and a page that doesn't answer can't keep the window open.
  assert.match(window, /\$e\.CloseReason -eq \[System\.Windows\.Forms\.CloseReason\]::WindowsShutDown/);
  assert.match(window, /AddSeconds\(3\)/);
});

test("the quick note's window shows the first time too, though the tray starts hidden, in the menu's colours", () => {
  const tray = readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'tray.ps1'), 'utf8');
  assert.match(tray, /\$form\.add_Shown\(\{[^}]*\[NotesBook\.Native\]::ShowWindow\(\$form\.Handle, 5\)/);
  assert.match(tray, /Set-FormTheme \$form/);
});

test('the tray has a menu for the notebook, and its own without it', () => {
  const root = path.join(import.meta.dirname, '..');
  const tray = readFileSync(path.join(root, 'scripts', 'tray.ps1'), 'utf8');
  for (const item of ['itemOpen', 'itemNew', 'itemObsidian']) assert.ok(tray.includes(`$${item}.Visible = $false`), `${item} waits for the service to say the notebook is on`);
  assert.match(tray, /@\(\$itemToday, \$itemHome, \$itemNote, \$itemCapture, \$itemLog\)\) \{ \$i\.Visible = -not \$on \}/);
  // One click opens the notebook as it was left; without it, two open the day's note.
  assert.match(tray, /add_MouseClick\(.*\$script:words -and .*Left\) \{ Open-Screen 'open' \}/);
  assert.match(tray, /add_DoubleClick\(\{ .*elseif \(-not \$script:words\) \{ Open-TodayNote \} \}\)/);
  assert.ok(readFileSync(path.join(root, 'src', 'settings', 'static', 'page', 'notebook.js'), 'utf8').includes("url.hash === '#/open'"));
});

test("the window says it follows the display's scale before anything of it is made, so its text is sharp", () => {
  const window = readFileSync(path.join(import.meta.dirname, '..', 'scripts', 'settings-window.ps1'), 'utf8');
  const said = window.indexOf('::SetProcessDpiAwarenessContext(');
  assert.ok(said > 0);
  assert.ok(said < window.indexOf('EnableVisualStyles()') && said < window.indexOf('New-Object System.Windows.Forms.Form'));
  assert.match(window, /\$form\.Size = .*1280 \* \$scale.*900 \* \$scale/);
});

test("the pages' code calls only what there is: no name that is missing, defined twice, or hidden by another", () => {
  const root = path.join(import.meta.dirname, '..');
  const pages = path.join('src', 'settings', 'static', 'page');
  const tsc = createRequire(import.meta.url).resolve('typescript/package.json').replace(/package\.json$/, 'bin/tsc');
  const { stdout } = spawnSync(process.execPath, [
    tsc, '--ignoreConfig', '--noEmit', '--allowJs', '--checkJs', '--strict', 'false', '--noImplicitAny', 'false', '--skipLibCheck', '--pretty', 'false',
    '--target', 'esnext', '--module', 'esnext', '--moduleResolution', 'bundler', '--lib', 'esnext,dom,dom.iterable',
    ...readdirSync(path.join(root, pages)).filter((f) => f.endsWith('.js')).map((f) => path.join(pages, f)),
  ], { cwd: root, encoding: 'utf8' });
  // The pages have no types, so most of what it says is of no use; that it says some of it shows that it ran.
  assert.match(stdout, /page.notebook\.js\(\d+,\d+\): error TS2339/);
  // Not callable, not found, used before it's there, defined twice.
  const mistakes = stdout.split('\n').filter((l) => /^src.settings.static.page/.test(l) && /error TS(?:2349|2304|2552|2448|2454|2451|1117):/.test(l));
  assert.deepEqual(mistakes, []);
});
