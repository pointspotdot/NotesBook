// SPDX-License-Identifier: GPL-3.0-or-later
// launch.ts
// Starting the service in the background, as at login: used by `npm run startup:start` and by the Start menu's
// "NotesBook settings", which starts NotesBook first when it isn't running.
//
// It runs:  wscript.exe run-hidden.js <node.exe> src/cli.ts run --background
// run-hidden.js starts it with no window at all. The Node path is the one saved at install time (startup.json),
// so it works without node on the Windows PATH.
//
// With the login shortcut there, Explorer opens it instead: the service is then started by Windows' own shell, as at
// login, and not by whatever ran this. A service started from a program's terminal (an editor, the Claude app) was
// ended with that program when it closed or updated itself, without a word in the log.

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type ServiceStatus, callService } from './control.ts';
import { localDataDir, settingsWindowKey } from './paths.ts';

export { settingsWindowKey };
import type { OpenIn } from './config.ts';
import type { StartupInfo } from './startupStatus.ts';

export const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(appDir, 'src', 'cli.ts');
const runHidden = path.join(appDir, 'scripts', 'run-hidden.js');
export const wscript = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'wscript.exe');

/** Where `startup:install` saves the Node it chose (read back by start and status). */
export function startupInfoPath(): string {
  return path.join(localDataDir(), 'startup.json');
}

export function readStartupInfo(): StartupInfo | null {
  try {
    return JSON.parse(readFileSync(startupInfoPath(), 'utf8'));
  } catch {
    return null;
  }
}

/** The Node 24+ executable to use, as a permanent absolute path. */
export function findNode(explicit?: string): { node: string; version: string } {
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

/** The folder Windows starts programs from at login. */
export function startupFolder(): string {
  // Testing hook, so the real Startup folder isn't touched.
  if (process.env.NOTESBOOK_STARTUP_DIR) return process.env.NOTESBOOK_STARTUP_DIR;
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "[Environment]::GetFolderPath('Startup')"], { encoding: 'utf8', windowsHide: true }).trim();
}

/** The login shortcut, named as the product: Task Manager's Startup apps lists it by this name. */
export function shortcutPath(): string {
  return path.join(startupFolder(), 'NotesBook.lnk');
}

export const explorer = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe');

/**
 * How the service is started: through Explorer and the login shortcut when there is one, so it's Windows' shell that
 * starts it (as at login); otherwise wscript directly, with `node`.
 */
export function launchCommand(node: string, shortcut: string | null): { file: string; args: string[] } {
  return shortcut ? { file: explorer, args: [shortcut] } : { file: wscript, args: launchArgs(node) };
}

/** wscript.exe's arguments that start the service hidden, with `node`. */
export const launchArgs = (node: string): string[] => ['//B', '//Nologo', '//E:JScript', runHidden, node, cli, 'run', '--background'];

/**
 * wscript.exe's arguments that start this service again, hidden, as it was started (--dev, --config...): Restart
 * NotesBook in the tray, after its files changed.
 */
export function restartArgs(argv = process.argv, node = process.execPath): string[] {
  const args = argv.slice(2);
  return ['//B', '//Nologo', '//E:JScript', runHidden, realpathSync(node), cli, ...args, ...(args.includes('--background') ? [] : ['--background'])];
}

/**
 * When NotesBook's own files last changed (the newest of src\, scripts\ and package.json): a git pull or a copied
 * update. The running service compares it with the one it started with.
 */
export function codeStamp(app = appDir): number {
  let newest = statSync(path.join(app, 'package.json')).mtimeMs;
  for (const folder of ['src', 'scripts']) {
    for (const f of readdirSync(path.join(app, folder), { recursive: true, withFileTypes: true })) {
      if (f.isFile() && /\.(ts|js|ps1|html|css)$/i.test(f.name)) newest = Math.max(newest, statSync(path.join(f.parentPath, f.name)).mtimeMs);
    }
  }
  return newest;
}

/** wscript.exe's arguments that open the settings page, or one of its screens, starting NotesBook first if needed (the Start menu's entries). */
export const settingsArgs = (node: string, ...screen: string[]): string[] => ['//B', '//Nologo', '//E:JScript', runHidden, node, path.join(appDir, 'scripts', 'settings.ts'), ...screen];

/** What a shortcut opens: the service as at login, the settings, or the notebook. */
export type Opens = 'background' | 'settings' | 'today';

/**
 * NotesBook.exe (installer/NotesBook.cs), when it's in the app's folder, it would start this Node, and Windows lets it
 * run (Smart App Control can refuse a program without a signature); null otherwise.
 */
export function launcherExe(node: string, app = appDir): string | null {
  const exe = path.join(app, 'NotesBook.exe');
  if (!existsSync(exe) || path.resolve(node).toLowerCase() !== path.join(app, 'node', 'node.exe').toLowerCase()) return null;
  try {
    execFileSync(exe, ['check'], { stdio: 'ignore', windowsHide: true, timeout: 15_000 });
    return exe;
  } catch {
    return null;
  }
}

/** A shortcut's program and arguments: NotesBook.exe when there is one, or else wscript.exe with run-hidden.js. */
export function shortcutCommand(opens: Opens, node: string, exe: string | null): { file: string; args: string[] } {
  if (exe) return { file: exe, args: opens === 'today' ? [] : [opens] };
  return { file: wscript, args: opens === 'background' ? launchArgs(node) : settingsArgs(node, ...(opens === 'today' ? ['today'] : [])) };
}

export async function runningService(dir: string): Promise<ServiceStatus | null> {
  return callService<ServiceStatus>(dir, 'GET', '/status');
}

export type StartResult = { already: true; status: ServiceStatus } | { already: false; status: ServiceStatus | null };

/**
 * Starts the service in the background unless it is already running, and waits up to `waitMs` for it to answer.
 * `status` is null when it didn't answer in time (the log says why).
 */
export async function startService(dir: string, waitMs = 20_000): Promise<StartResult> {
  const already = await runningService(dir);
  if (already) return { already: true, status: already };
  const saved = readStartupInfo()?.node;
  const node = saved && existsSync(saved) ? saved : findNode().node;
  // Explorer starts it with the PC's own folders: a test, with folders of its own, starts it itself.
  const testing = Boolean(process.env.NOTESBOOK_STARTUP_DIR);
  let shortcut: string | null = null;
  try {
    shortcut = shortcutPath();
  } catch {}
  const { file, args } = launchCommand(node, shortcut && existsSync(shortcut) && !testing ? shortcut : null);
  spawn(file, args, { cwd: appDir, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let waited = 0; waited < waitMs; waited += 500) {
    await new Promise((r) => setTimeout(r, 500));
    const s = await runningService(dir);
    if (s) return { already: false, status: s };
  }
  return { already: false, status: null };
}

// --- The settings window ------------------------------------------------------------------------------------

/** Where the settings window keeps its own profile (cookies of the page only), in NotesBook's state folder. */
export const settingsWindowDataDir = (stateDir: string) => path.join(stateDir, 'settings-window');

/** True when the WebView2 SDK is here (npm run webview2, or the installer): the settings get their own window. */
export function hasSettingsWindow(app = appDir): boolean {
  return existsSync(path.join(app, 'webview2', 'Microsoft.Web.WebView2.WinForms.dll'));
}

/** wscript's arguments for scripts/settings-window.ps1, started hidden (no console flash) like the tray icon. */
export function settingsWindowArgs(url: string, stateDir: string, app = appDir): string[] {
  return [
    '//B', '//Nologo', '//E:JScript', path.join(app, 'scripts', 'run-hidden.js'),
    'powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA',
    '-File', path.join(app, 'scripts', 'settings-window.ps1'), '-Url', url, '-DataDir', settingsWindowDataDir(stateDir),
    '-Key', settingsWindowKey(stateDir),
  ];
}

/**
 * Closes a setup's settings window, if it's open (before the installer replaces its DLLs, say), and waits for it to
 * go: at most 5 seconds.
 */
export function closeSettingsWindow(stateDir: string): void {
  const k = settingsWindowKey(stateDir);
  const script =
    `try { $e = [Threading.EventWaitHandle]::OpenExisting("Local\\notesbook-os-settings-close-${k}") } catch { exit 0 }; $null = $e.Set(); ` +
    `for ($i = 0; $i -lt 50; $i++) { try { $m = [Threading.Mutex]::OpenExisting("Local\\notesbook-os-settings-window-${k}"); $m.Dispose(); Start-Sleep -Milliseconds 100 } catch { exit 0 } }`;
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: 'ignore', timeout: 15_000 });
  } catch {}
}

/**
 * Opens a page of the service (a single-use link to 127.0.0.1): in NotesBook's own window (WebView2) when it can,
 * otherwise, or when the settings say so, in the default browser. The window itself falls back to the browser when the WebView2 Runtime is missing.
 */
export function openSettings(url: string, stateDir: string, openIn: OpenIn = 'window'): OpenIn {
  if (openIn === 'window' && hasSettingsWindow()) {
    spawn(wscript, settingsWindowArgs(url, stateDir), { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    return 'window';
  }
  openLink(url);
  return 'browser';
}

/** Opens a link in the program Windows has for it: the browser, or Obsidian. */
export const openLink = (url: string): void => spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();

/** True when this PC has a program for obsidian:// links. */
export function hasObsidian(): boolean {
  try {
    execFileSync('reg.exe', ['query', 'HKCR\\obsidian', '/ve'], { stdio: 'ignore', windowsHide: true });
    return true;
  } catch {
    return false;
  }
}
