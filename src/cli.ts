// SPDX-License-Identifier: GPL-3.0-or-later
// notesbook-os command line.
//
//   node src/cli.ts auth <account>   sign in one Google account
//   node src/cli.ts once             one refresh
//   node src/cli.ts run              refresh every few minutes while the PC is on
//                                    (with no settings file yet: the setup steps first, on the settings page)
//
// Options:
//   --dry-run          show what would be written or sent, change nothing
//   --dev              use the scratch vault made by `npm run dev:vault`
//   --config <file>    use another settings file
//   --background       (run only) as started at login: no console output, everything goes
//                      to the log file, and if another instance is running, exit quietly

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Config, loadConfig } from './config.ts';
import { runSetup } from './setup.ts';
import { googleApi } from './google/api.ts';
import { signIn } from './google/oauth.ts';
import { type Release, lockHolder, tryLock } from './lock.ts';
import { type Log, fileLog, sendConsoleToLog } from './log.ts';
import { type RefreshResult, isRunningInstance, startService } from './service.ts';
import { defaultConfigPath, devDir, localDataDir } from './paths.ts';
import { loadState, saveState } from './state.ts';
import { refresh } from './sync.ts';
import { VaultIO } from './vault/io.ts';

interface Args {
  command?: string;
  positional: string[];
  dryRun: boolean;
  dev: boolean;
  background: boolean;
  config?: string;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { positional: [], dryRun: false, dev: false, background: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--background') args.background = true;
    else if (a === '--dev') args.dev = true;
    else if (a === '--config') args.config = argv[++i];
    else if (a.startsWith('--')) throw new Error(`Unknown option: ${a}`);
    else if (!args.command) args.command = a;
    else args.positional.push(a);
  }
  return args;
}

function isInside(child: string, parent: string): boolean {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

async function acquireLock(dir: string): Promise<Release> {
  const release = await tryLock(dir, { isAlive: isRunningInstance(dir) });
  if (!release) throw new Error(`NotesBook is already running (pid ${await lockHolder(dir)}). Stop it with: npm run startup:stop`);
  return release;
}

async function refreshOnce(config: Config, dryRun: boolean, warnings: string[] = []): Promise<RefreshResult> {
  // Never write into a vault folder that isn't there (e.g. OneDrive not available yet).
  if (!existsSync(config.vaultPath)) throw new Error(`Vault folder not found: ${config.vaultPath}`);
  // A dry run only prints: the io prints what would change, and nothing goes to the log file.
  const log: Log = dryRun ? { info() {}, warn: (m) => console.warn(`[dry-run] ${m}`) } : fileLog(config.stateDir);
  const state = await loadState(config.stateDir);
  const io = new VaultIO(dryRun);
  const report = { warnings: [] as string[], needsSignIn: [] as string[] };
  await refresh({ config, google: googleApi(config.oauth), state, io, log, now: new Date(), warnings, report });
  if (dryRun) console.log(`[dry-run] ${io.writes} file change(s) would be made. Nothing was written or sent.`);
  else await saveState(config.stateDir, state);
  return report;
}

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Starts the tray icon (scripts/tray.ps1) through scripts/run-hidden.js, so no console window
 * ever appears, not even briefly. A tray that is already running keeps running instead.
 */
function startTray(config: Config): void {
  const wscript = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'wscript.exe');
  const args = [
    '//B', '//Nologo', '//E:JScript', path.join(repo, 'scripts', 'run-hidden.js'),
    'powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA',
    '-File', path.join(repo, 'scripts', 'tray.ps1'), '-StateDir', config.stateDir,
  ];
  try {
    spawn(wscript, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch (e) {
    console.warn(`Could not start the tray icon: ${(e as Error).message}`);
  }
}

/** Opens a link in the default browser. */
function openBrowser(url: string): void {
  spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

async function main(): Promise<void> {
  const background = process.argv.includes('--background');
  if (background) {
    // No console window: send everything to the log, including errors before the settings are read.
    sendConsoleToLog(localDataDir());
    process.on('uncaughtException', (e) => {
      console.error(`Unexpected error: ${e.stack ?? e}`);
      process.exit(1);
    });
  }
  const args = parseArgs(process.argv.slice(2));
  if (args.background && args.command !== 'run') throw new Error('--background only works with "run".');
  const configPath = args.config ?? (args.dev ? path.join(devDir(), 'config.json') : defaultConfigPath());
  const checkDev = (c: Config) => {
    if (args.dev && !isInside(c.vaultPath, os.tmpdir())) {
      throw new Error(`--dev, but the vault in ${configPath} is not in the temp folder: ${c.vaultPath}`);
    }
  };
  // First run: no settings yet. The setup steps write them, then the service carries on with them.
  let config: Config;
  let fromSetup = false;
  if (args.command === 'run' && !args.dev && !args.config && !existsSync(configPath)) {
    const saved = await runSetup({ configPath, dir: localDataDir(), background: args.background, log: fileLog(localDataDir()), startTray, openBrowser });
    if (!saved) return void process.exit(0);
    config = saved;
    fromSetup = true;
  } else {
    config = loadConfig(configPath);
  }
  if (background) sendConsoleToLog(config.stateDir);
  checkDev(config);
  if (!existsSync(config.vaultPath)) throw new Error(`Vault folder not found: ${config.vaultPath}`);

  switch (args.command) {
    case 'auth': {
      const key = args.positional[0];
      const account = config.accounts.find((a) => a.key === key);
      if (!account) throw new Error(`Usage: auth <account>. Accounts: ${config.accounts.map((a) => a.key).join(', ')}`);
      await signIn(config.oauth, account.key, account.email, config.language);
      return;
    }
    case 'once': {
      console.log(`Vault: ${config.vaultPath}${args.dryRun ? '  (dry run)' : ''}`);
      if (args.dryRun) {
        await refreshOnce(config, true);
        return;
      }
      const release = await acquireLock(config.stateDir);
      try {
        await refreshOnce(config, false);
      } finally {
        await release();
      }
      return;
    }
    case 'run': {
      if (args.dryRun) throw new Error('Use "once --dry-run" to see what a refresh would do.');
      const log = fileLog(config.stateDir);
      const service = await startService({
        configPath,
        config,
        check: checkDev,
        background: args.background,
        log,
        refresh: (c, warnings) => refreshOnce(c, false, warnings),
        signIn: (c, account) => signIn(c.oauth, account, c.accounts.find((a) => a.key === account)?.email, c.language),
        startTray,
        exit: () => process.exit(0),
      });
      if (!service) return; // already running: logged, and this start exits
      // Just set up: on to Getting started (sign in, calendars, the phone), in a new tab.
      if (fromSetup) openBrowser(`${service.pageUrl()}#/welcome`);
      log.info(
        `Started${args.background ? ' at login' : ''} (pid ${process.pid}). Vault: ${config.vaultPath}. ` +
          `Refreshing every ${config.refreshMinutes} min.${args.background ? '' : ' Ctrl+C to stop.'}`,
      );
      const stop = () => void service.stop().finally(() => process.exit(0));
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
      return;
    }
    default:
      console.log('Usage: node src/cli.ts <auth <account> | once | run [--background]> [--dry-run] [--dev] [--config <file>]');
      process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(`Error: ${(e as Error).message}`);
  process.exit(1);
});
