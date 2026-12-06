// SPDX-License-Identifier: GPL-3.0-or-later
// startup.ts
// Starting notesbook-os at login, and controlling the background instance (current user, no admin rights).
//
//   npm run startup:install [-- --node <path>] [-- --start | --no-start]
//   npm run startup:uninstall
//   npm run startup:status
//   npm run startup:start      start it now in the background, as at login
//   npm run startup:stop       stop the background instance (and its tray icon)
//
// The login shortcut runs:  wscript.exe run-hidden.js <node.exe> src/cli.ts run --background
// run-hidden.js starts it with no window at all. The Node path is absolute (resolved at install
// time, past fnm's per-shell link), so it works without node on the Windows PATH.

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, promises as fs, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.ts';
import { type ServiceStatus, callService } from '../src/control.ts';
import { lockHolder, processExists } from '../src/lock.ts';
import { logPath } from '../src/log.ts';
import { defaultConfigPath, localDataDir } from '../src/paths.ts';
import { statusPath } from '../src/service.ts';
import { type StartupInfo, describeStartup } from '../src/startupStatus.ts';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(repo, 'src', 'cli.ts');
const runHidden = path.join(repo, 'scripts', 'run-hidden.js');
const wscript = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'wscript.exe');
const infoPath = path.join(localDataDir(), 'startup.json');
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

function startupFolder(): string {
  // Testing hook, so the real Startup folder isn't touched.
  return process.env.NOTESBOOK_STARTUP_DIR ?? powershell("[Environment]::GetFolderPath('Startup')");
}
/** The shortcut, named as the product: Task Manager's Startup apps lists it by this name. */
function shortcutPath(): string {
  return path.join(startupFolder(), 'NotesBook.lnk');
}
/** The shortcut's name before 0.3.0 of the app (install and uninstall remove it). */
function oldShortcutPath(): string {
  return path.join(startupFolder(), 'notesbook-os.lnk');
}

function readInfo(): StartupInfo | null {
  try {
    return JSON.parse(readFileSync(infoPath, 'utf8'));
  } catch {
    return null;
  }
}

/** The Node 24+ executable to use, as a permanent absolute path. */
function findNode(explicit?: string): { node: string; version: string } {
  // With fnm, process.execPath is a per-shell link (fnm_multishells\...) that disappears;
  // its real path is the installed version's node.exe.
  const node = realpathSync(explicit ?? process.execPath);
  let version: string;
  try {
    version = execFileSync(node, ['-p', 'process.versions.node'], { encoding: 'utf8' }).trim();
  } catch (e) {
    throw new Error(`Could not run ${node}: ${(e as Error).message}`);
  }
  if (Number(version.split('.')[0]) < 24) throw new Error(`${node} is Node ${version}; NotesBook needs Node 24 or later.`);
  if (/fnm_multishells/i.test(node)) throw new Error(`${node} is a temporary fnm link. Pass --node with the real path.`);
  return { node, version: `v${version}` };
}

const launchArgs = (node: string) => ['//B', '//Nologo', '//E:JScript', runHidden, node, cli, 'run', '--background'];

async function running(dir: string): Promise<ServiceStatus | null> {
  return callService<ServiceStatus>(dir, 'GET', '/status');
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
  powershell(
    [
      '$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:NB_LNK)',
      '$s.TargetPath = $env:NB_TARGET',
      '$s.Arguments = $env:NB_ARGS',
      '$s.WorkingDirectory = $env:NB_DIR',
      "$s.Description = 'NotesBook: Obsidian vault and Google sync'",
      '$s.Save()',
    ].join('; '),
    {
      NB_LNK: shortcut,
      NB_TARGET: wscript,
      NB_ARGS: launchArgs(node).map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' '),
      NB_DIR: repo,
    },
  );
  await fs.mkdir(localDataDir(), { recursive: true });
  const info: StartupInfo = { node, nodeVersion: version, installedAt: new Date().toISOString() };
  await fs.writeFile(infoPath, JSON.stringify(info, null, 1));
  await fs.rm(oldLauncher, { force: true });
  await fs.rm(oldShortcutPath(), { force: true });
  console.log(`Shortcut: ${shortcut}`);
  console.log('NotesBook will start hidden, with its tray icon, every time you log in.');
  if (!existsSync(defaultConfigPath())) console.warn(`\nWarning: no settings file at ${defaultConfigPath()} yet: copy config.example.json there and fill it in (see the README, Setup).`);

  if ((await running(stateDir())) !== null) {
    console.log('\nIt is already running now.');
    return;
  }
  const now = args.includes('--start') ? true : args.includes('--no-start') ? false : await ask('\nStart it now in the background? [Y/n] ');
  if (now) await start();
  else console.log('Not started. To start it now: npm run startup:start');
}

async function uninstall(): Promise<void> {
  const removed = [shortcutPath(), oldShortcutPath(), infoPath, oldLauncher].filter((f) => existsSync(f));
  for (const f of removed) await fs.rm(f);
  console.log(removed.length ? `Removed:\n  ${removed.join('\n  ')}` : 'Nothing to remove: it was not installed.');
  const s = await running(stateDir());
  if (s) console.log(`\nIt is still running now (pid ${s.pid}). To stop it: npm run startup:stop`);
}

async function start(): Promise<void> {
  const dir = stateDir();
  const already = await running(dir);
  if (already) {
    console.log(`Already running (pid ${already.pid}).`);
    return;
  }
  const node = readInfo()?.node;
  const useNode = node && existsSync(node) ? node : findNode().node;
  spawn(wscript, launchArgs(useNode), { cwd: repo, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let waited = 0; waited < 20_000; waited += 500) {
    await new Promise((r) => setTimeout(r, 500));
    const s = await running(dir);
    if (s) {
      console.log(`Started in the background (pid ${s.pid}). Tray icon: ${s.tray ? 'on' : 'off'}.`);
      return;
    }
  }
  console.log(`It didn't answer within 20 s. See the log: ${logPath(dir)}`);
  process.exitCode = 1;
}

async function stop(): Promise<void> {
  const dir = stateDir();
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
  const info = readInfo();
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
const commands: Record<string, () => Promise<void>> = {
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
