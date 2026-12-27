// SPDX-License-Identifier: GPL-3.0-or-later
// notesbook-os command line.
//
//   node src/cli.ts auth <account>   sign in one Google account
//   node src/cli.ts once             one refresh
//   node src/cli.ts run              refresh every few minutes while the PC is on
//                                    (with no settings file yet: the setup steps first, on the settings page)
//   node src/cli.ts settings export <file>   write the settings to a file, to move them to another PC
//   node src/cli.ts settings import <file>   replace the settings with a file's (this PC's paths are kept)
//
// Options:
//   --dry-run          show what would be written or sent, change nothing
//   --dev              use the scratch vault made by `npm run dev:vault`
//   --config <file>    use another settings file
//   --with-secret      (settings export) put the OAuth client secret in the file too
//   --background       (run only) as started at login: no console output, everything goes
//                      to the log file, and if another instance is running, exit quietly

import { spawn } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Config, type TaskListConfig, loadConfig } from './config.ts';
import { runSetup } from './setup.ts';
import { googleApi } from './google/api.ts';
import { linearApi, readLinearKey } from './linear.ts';
import { signIn } from './google/oauth.ts';
import { type Release, lockHolder, tryLock } from './lock.ts';
import { type Log, fileLog, sendConsoleToLog } from './log.ts';
import { type RefreshResult, isRunningInstance, startService } from './service.ts';
import { appDir, codeStamp, openSettings, restartArgs, wscript } from './launch.ts';
import { defaultConfigPath, devDir, localDataDir } from './paths.ts';
import { loadState, saveState } from './state.ts';
import { refresh } from './sync.ts';
import { VaultIO } from './vault/io.ts';
import { vaultFile } from './vault/roles.ts';
import { applyImport, exportSettings, previewImport } from './settings/transfer.ts';
import { addTaskLists } from './settings/save.ts';
import { vaultRescans } from './syncthing.ts';

interface Args {
  command?: string;
  positional: string[];
  dryRun: boolean;
  dev: boolean;
  background: boolean;
  withSecret: boolean;
  config?: string;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { positional: [], dryRun: false, dev: false, background: false, withSecret: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--background') args.background = true;
    else if (a === '--dev') args.dev = true;
    else if (a === '--with-secret') args.withSecret = true;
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

/** One refresh. `configPath`: the settings file, where new task lists of accounts with "sync new lists" on are added. */
async function refreshOnce(config: Config, configPath: string, dryRun: boolean, warnings: string[] = []): Promise<RefreshResult> {
  // Never write into a vault folder that isn't there (e.g. its cloud folder not available yet).
  if (!existsSync(config.vaultPath)) throw new Error(`Vault folder not found: ${config.vaultPath}`);
  // A dry run only prints: the io prints what would change, and nothing goes to the log file.
  const log: Log = dryRun ? { info() {}, warn: (m) => console.warn(`[dry-run] ${m}`) } : fileLog(config.stateDir);
  const state = await loadState(config.stateDir);
  const io = new VaultIO(dryRun);
  const report: RefreshResult = { warnings: [], needsSignIn: [], offline: false };
  const saveTaskLists = (lists: TaskListConfig[]) => addTaskLists(configPath, lists);
  // Linear, when its API key is saved (the Accounts screen).
  const linearKey = await readLinearKey();
  await refresh({ config, google: googleApi(config.oauth), linear: linearKey ? linearApi(linearKey) : null, state, io, log, now: new Date(), warnings, report, saveTaskLists, ...(dryRun ? {} : { saveState: () => saveState(config.stateDir, state) }) });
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

/** settings export <file> [--with-secret] | settings import <file> [--dry-run] */
async function settingsCommand(configPath: string, args: Args): Promise<void> {
  const [action, file] = args.positional;
  if (!file || (action !== 'export' && action !== 'import')) throw new Error('Usage: settings export <file> [--with-secret] | settings import <file> [--dry-run]');
  if (action === 'export') {
    const out = await exportSettings(configPath, { includeClientSecret: args.withSecret });
    await fs.writeFile(file, JSON.stringify(out, null, 2) + '\n');
    const plugins = out.obsidian?.plugins.length ?? 0;
    console.log(`Settings written to ${file}, with the settings of ${plugins} Obsidian plugin${plugins === 1 ? '' : 's'}.`);
    console.log(out.includesClientSecret ? 'It has the OAuth client secret in it: keep it like a password.' : 'It has no secrets in it (no client secret, no Google sign-ins).');
    return;
  }
  let data: unknown;
  try {
    data = JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (e) {
    throw new Error(`Could not read ${file}: ${(e as Error).message}`);
  }
  const p = await previewImport(configPath, data);
  if ('error' in p) throw new Error(p.error);
  console.log(`Settings exported ${p.exportedAt}. Changes: ${p.changes.length ? p.changes.join(', ') : 'none'}.`);
  for (const n of p.notes) console.log(`Note: ${n}`);
  if (p.obsidian.length) {
    console.log("This vault's Obsidian settings differ from the file's (the import doesn't change them):");
    for (const d of p.obsidian) console.log(`  ${d.about}: ${d.message}${d.settings ? ` ${d.settings.slice(0, 10).join(', ')}${d.settings.length > 10 ? ', …' : ''}` : ''}`);
  }
  if (!p.ok) throw new Error(`Not imported: ${p.errors.map((e) => e.message).join(' ')}`);
  if (args.dryRun) return void console.log('[dry-run] Nothing was changed.');
  const r = await applyImport(configPath, data, p.version);
  if (!r.ok) throw new Error('error' in r ? r.error : 'conflict' in r && r.conflict ? 'The settings changed while importing: try again.' : `Not imported: ${r.errors.map((e) => e.message).join(' ')}`);
  console.log(`Imported. The previous settings are kept as ${configPath}.bak. Sign in to each Google account on this PC if it asks.`);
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
        await refreshOnce(config, configPath, true);
        return;
      }
      const release = await acquireLock(config.stateDir);
      try {
        await refreshOnce(config, configPath, false);
      } finally {
        await release();
      }
      return;
    }
    case 'settings': {
      await settingsCommand(configPath, args);
      return;
    }
    case 'run': {
      if (args.dryRun) throw new Error('Use "once --dry-run" to see what a refresh would do.');
      const log = fileLog(config.stateDir);
      // With Syncthing: what a refresh wrote goes out once the vault is still (syncthing.ts).
      let latest = config;
      const rescans = vaultRescans(() => latest, log);
      const service = await startService({
        configPath,
        config,
        check: checkDev,
        background: args.background,
        log,
        refresh: async (c, warnings) => {
          const r = await refreshOnce(c, configPath, false, warnings);
          latest = c;
          rescans.request();
          return r;
        },
        signIn: (c, account) => signIn(c.oauth, account, c.accounts.find((a) => a.key === account)?.email, c.language),
        startTray,
        exit: () => process.exit(0),
        restart: () => spawn(wscript, restartArgs(), { cwd: appDir, detached: true, stdio: 'ignore', windowsHide: true }).unref(),
        codeStamp: () => codeStamp(),
        notebook: args.dev || config.notebook,
      });
      if (!service) return; // already running: logged, and this start exits
      // Just set up: the notebook, on its first day; with Google to sign in to, or notes from before, on Getting started.
      const begins = config.accounts.length || !existsSync(vaultFile(config.vaultPath, config.vault.homeNote)) ? 'welcome' : 'today';
      if (fromSetup) openSettings(`${service.pageUrl('/notebook')}#/${begins}`, config.stateDir, config.openIn);
      log.info(
        `Started${args.background ? ' at login' : ''} (pid ${process.pid}). Vault: ${config.vaultPath}. ` +
          `Refreshing every ${config.refreshMinutes} min.${args.background ? '' : ' Ctrl+C to stop.'}`,
      );
      if (args.dev) console.log(`The notebook, within a minute: ${service.pageUrl('/notebook')}`);
      const stop = () => void service.stop().finally(() => process.exit(0));
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
      return;
    }
    default:
      console.log('Usage: node src/cli.ts <auth <account> | once | run [--background] | settings <export|import> <file>> [--dry-run] [--dev] [--config <file>]');
      process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(`Error: ${(e as Error).message}`);
  process.exit(1);
});
