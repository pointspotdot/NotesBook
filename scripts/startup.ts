// SPDX-License-Identifier: GPL-3.0-or-later
// startup.ts
// Starting notesbook-os at login, and controlling the background instance (current user, no admin rights).
//
//   npm run startup:install [-- --node <path>] [-- --start | --no-start]
//                              also adds "NotesBook settings" to the Start menu (it starts NotesBook if needed), and
//                              "NotesBook", which opens the notebook, when the settings turn it on
//   npm run startup:uninstall
//   npm run startup:status
//   npm run startup:start      start it now in the background, as at login (through Explorer and the shortcut)
//   npm run startup:stop       stop the background instance (and its tray icon and settings window)
//
// An installed copy's shortcuts open its NotesBook.exe (installer/NotesBook.cs). From the repository, the login
// shortcut runs:  wscript.exe run-hidden.js <node.exe> src/cli.ts run --background
// run-hidden.js starts it with no window at all. The Node path is absolute (resolved at install
// time, past fnm's per-shell link), so it works without node on the Windows PATH.

import { execFileSync } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { loadConfig } from '../src/config.ts';
import { callService } from '../src/control.ts';
import { appDir, closeSettingsWindow, findNode, launcherExe, type Opens, readStartupInfo, runningService as running, shortcutCommand, shortcutPath, startService, startupFolder, startupInfoPath } from '../src/launch.ts';
import { lockHolder, processExists } from '../src/lock.ts';
import { logPath } from '../src/log.ts';
import { defaultConfigPath, localDataDir } from '../src/paths.ts';
import { statusPath } from '../src/service.ts';
import { type StartupInfo, describeStartup } from '../src/startupStatus.ts';

const repo = appDir;
/** The shortcuts' icon: NotesBook's logo (made by scripts/build-icons.mjs). */
const appIcon = path.join(repo, 'assets', 'logo', 'notesbook.ico');
const infoPath = startupInfoPath();
const oldLauncher = path.join(localDataDir(), 'start-hidden.js'); // from an earlier version

/** The state folder of the real settings (lock, control, log), or the default one. */
function stateDir(): string {
  try {
    return loadConfig(defaultConfigPath()).stateDir;
  } catch {
    return localDataDir();
  }
}

function powershell(script: string, env: Record<string, string> = {}): string {
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  }).trim();
}

/** Start menu → NotesBook → NotesBook settings: the same entry as the installer's (installer/notesbook.iss). */
function startMenuFolder(): string {
  // Testing hook, so the real Start menu isn't touched.
  return process.env.NOTESBOOK_START_MENU_DIR ?? path.join(powershell("[Environment]::GetFolderPath('Programs')"), 'NotesBook');
}
function startMenuShortcutPath(): string {
  return path.join(startMenuFolder(), 'NotesBook settings.lnk');
}

/** The notebook's own entry: with no settings yet (the first run turns it on), or while they turn it on. */
function notebookShortcutPath(): string {
  return path.join(startMenuFolder(), 'NotesBook.lnk');
}
function notebookOn(): boolean {
  if (!existsSync(defaultConfigPath())) return true;
  try {
    return loadConfig(defaultConfigPath()).notebook;
  } catch {
    return false;
  }
}

/** Writes a Windows shortcut (.lnk). The values go through the environment, not the command. */
function writeShortcut(lnk: string, target: string, args: string[], description: string, icon?: string): void {
  powershell(
    [
      '$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:NB_LNK)',
      '$s.TargetPath = $env:NB_TARGET',
      '$s.Arguments = $env:NB_ARGS',
      '$s.WorkingDirectory = $env:NB_DIR',
      '$s.Description = $env:NB_DESCRIPTION',
      'if ($env:NB_ICON) { $s.IconLocation = $env:NB_ICON }',
      '$s.Save()',
    ].join('; '),
    {
      NB_LNK: lnk,
      NB_TARGET: target,
      NB_ARGS: args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' '),
      NB_DIR: repo,
      NB_DESCRIPTION: description,
      NB_ICON: icon ?? '',
    },
  );
}

/** The shortcut's name before 0.3.0 of the app (install and uninstall remove it). */
function oldShortcutPath(): string {
  return path.join(startupFolder(), 'notesbook-os.lnk');
}

async function ask(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    const timer = setTimeout(() => rl.close(), 60_000); // nobody answering: don't wait forever
    let answered = false;
    rl.question(question, (a) => {
      answered = true;
      clearTimeout(timer);
      rl.close();
      resolve(!/^\s*n/i.test(a));
    });
    rl.on('close', () => {
      clearTimeout(timer);
      if (!answered) resolve(false);
    });
  });
}

async function install(args: string[]): Promise<void> {
  const i = args.indexOf('--node');
  const { node, version } = findNode(i >= 0 ? args[i + 1] : undefined);
  console.log(`Node ${version}: ${node}`);

  const shortcut = shortcutPath();
  const menu = startMenuShortcutPath();
  await fs.mkdir(path.dirname(menu), { recursive: true });
  const notebook = notebookOn();
  const writeAll = (exe: string | null) => {
    const write = (lnk: string, opens: Opens, description: string) => {
      const { file, args } = shortcutCommand(opens, node, exe);
      writeShortcut(lnk, file, args, description, appIcon);
    };
    write(shortcut, 'background', 'NotesBook: Obsidian vault and Google sync');
    write(menu, 'settings', 'Open the NotesBook settings (starts NotesBook if it is not running)');
    if (notebook) write(notebookShortcutPath(), 'today', 'Open NotesBook (starts it if it is not running)');
  };
  const exe = launcherExe(node);
  writeAll(exe);
  if (!notebook) await fs.rm(notebookShortcutPath(), { force: true });
  await fs.mkdir(localDataDir(), { recursive: true });
  const info: StartupInfo = { node, nodeVersion: version, installedAt: new Date().toISOString() };
  await fs.writeFile(infoPath, JSON.stringify(info, null, 1));
  await fs.rm(oldLauncher, { force: true });
  await fs.rm(oldShortcutPath(), { force: true });
  console.log(`Shortcut: ${shortcut}`);
  console.log('NotesBook will start hidden, with its tray icon, every time you log in.');
  console.log(`Start menu: ${menu}`);
  console.log('"NotesBook settings" in the Start menu opens the settings page, and starts NotesBook first if it is not running.');
  if (notebook) console.log('"NotesBook" there opens the notebook.');
  if (!existsSync(defaultConfigPath())) console.warn(`\nWarning: no settings file at ${defaultConfigPath()} yet: copy config.example.json there and fill it in (see the README, Setup).`);

  if ((await running(stateDir())) !== null) {
    console.log('\nIt is already running now.');
    return;
  }
  const now = args.includes('--start') ? true : args.includes('--no-start') ? false : await ask('\nStart it now in the background? [Y/n] ');
  if (now) {
    // An update that doesn't start is undone, and the version put back may have no NotesBook.exe: the shortcuts then
    // go the way that every version has.
    if (!(await start()) && exe) writeAll(null);
  } else console.log('Not started. To start it now: npm run startup:start');
}

async function uninstall(): Promise<void> {
  const removed = [shortcutPath(), oldShortcutPath(), startMenuShortcutPath(), notebookShortcutPath(), infoPath, oldLauncher].filter((f) => existsSync(f));
  for (const f of removed) await fs.rm(f);
  // The tray's app ID (its balloons' name and icon), registered by scripts/tray.ps1. Not in a test: it's the PC's.
  if (!process.env.NOTESBOOK_STARTUP_DIR) try {
    execFileSync('reg.exe', ['delete', 'HKCU\\Software\\Classes\\AppUserModelId\\NotesBook.Tray', '/f'], { stdio: 'ignore', windowsHide: true });
  } catch {}
  // The Start menu folder too, once empty (the installer's "Uninstall NotesBook" may still be in it).
  await fs.rmdir(startMenuFolder()).catch(() => {});
  console.log(removed.length ? `Removed:\n  ${removed.join('\n  ')}` : 'Nothing to remove: it was not installed.');
  const s = await running(stateDir());
  if (s) console.log(`\nIt is still running now (pid ${s.pid}). To stop it: npm run startup:stop`);
}

/** False when it didn't answer. */
async function start(): Promise<boolean> {
  const dir = stateDir();
  const r = await startService(dir);
  if (r.already) console.log(`Already running (pid ${r.status.pid}).`);
  else if (r.status) console.log(`Started in the background (pid ${r.status.pid}). Tray icon: ${r.status.tray ? 'on' : 'off'}.`);
  else {
    console.log(`It didn't answer within 20 s. See the log: ${logPath(dir)}`);
    process.exitCode = 1;
    return false;
  }
  return true;
}

async function stop(): Promise<void> {
  const dir = stateDir();
  closeSettingsWindow(dir);
  const s = await running(dir);
  if (!s) {
    const pid = await lockHolder(dir);
    if (pid && processExists(pid)) {
      console.log(`Process ${pid} holds the lock but doesn't answer. To end it: taskkill /PID ${pid}`);
      process.exitCode = 1;
    } else {
      console.log('Not running.');
    }
    return;
  }
  await callService(dir, 'POST', '/quit');
  for (let waited = 0; waited < 10_000; waited += 250) {
    if (!processExists(s.pid)) {
      console.log(`Stopped (pid ${s.pid}). Its tray icon closes by itself.`);
      return;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  console.log(`Asked to stop, but pid ${s.pid} is still running. To end it: taskkill /PID ${s.pid}`);
  process.exitCode = 1;
}

async function status(): Promise<void> {
  const dir = stateDir();
  const info = readStartupInfo();
  const shortcut = [shortcutPath(), oldShortcutPath()].find((f) => existsSync(f)) ?? null;
  const live = await running(dir);
  const holder = live ? null : await lockHolder(dir);
  let last = null;
  try {
    last = JSON.parse(await fs.readFile(statusPath(dir), 'utf8'));
  } catch {}
  const { lines, problems } = describeStartup({
    shortcut,
    info,
    nodeExists: info ? existsSync(info.node) : false,
    running: live,
    silentLockPid: holder && processExists(holder) ? holder : null,
    lastStatus: last,
    logPath: logPath(dir),
    now: new Date(),
  });
  console.log(lines.join('\n'));
  if (problems) process.exitCode = 1;
}

const [command, ...args] = process.argv.slice(2);
const commands: Record<string, () => Promise<unknown>> = {
  install: () => install(args),
  uninstall,
  start,
  stop,
  status,
};
try {
  if (!commands[command]) throw new Error('Usage: node scripts/startup.ts <install|uninstall|status|start|stop>');
  await commands[command]();
} catch (e) {
  console.error(`Error: ${(e as Error).message}`);
  process.exitCode = 1;
}
