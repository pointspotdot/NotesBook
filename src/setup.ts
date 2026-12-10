// SPDX-License-Identifier: GPL-3.0-or-later
// First run: no settings file yet. The service starts in setup mode: the control connection (so the tray icon, the
// Start menu's "NotesBook settings" and `npm run startup:*` work as usual) with the settings page showing the setup
// steps instead of the screens. Saving writes the first settings; the service then carries on as usual, and opens
// the settings page on Getting started (sign in, calendars and tasks, the vault, the phone).

import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type Config, type Language, LANGUAGES, validateConfig } from './config.ts';
import { type ServiceStatus, startControl } from './control.ts';
import { DEFAULT_HABITS } from './habits.ts';
import { lockHolder, tryLock } from './lock.ts';
import { type Log, logPath } from './log.ts';
import { isRunningInstance, statusPath } from './service.ts';
import { SettingsPage } from './settings/server.ts';
import { DEFAULT_ROLES } from './vault/roles.ts';
import { PC_VERSION } from './updates.ts';
import { EN_PROPERTIES, PT_PROPERTIES } from './vault/propertyNames.ts';
import { VAULT_SYNC_METHODS, type VaultSyncMethod } from './vaultSync.ts';

export interface SetupInput {
  language?: unknown;
  vaultPath?: unknown;
  vaultSync?: unknown;
  clientId?: unknown;
  clientSecret?: unknown;
  account?: unknown;
}

/** Where the vault goes by default: in OneDrive (so the phone gets it), or in Documents. */
export function defaultVaultPath(env = process.env): string {
  const base = env.OneDrive || env.OneDriveConsumer || path.join(env.USERPROFILE || os.homedir(), 'Documents');
  return path.join(base, 'NotesBook');
}

/** Obsidian's own list of vaults on this PC (%APPDATA%\obsidian\obsidian.json), the ones whose folder is there. */
export async function obsidianVaults(env = process.env): Promise<string[]> {
  const file = path.join(env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'obsidian', 'obsidian.json');
  try {
    const vaults = JSON.parse(await fs.readFile(file, 'utf8')).vaults ?? {};
    return Object.values(vaults)
      .map((v: any) => (typeof v?.path === 'string' ? v.path : ''))
      .filter((p) => p && existsSync(p));
  } catch {
    return [];
  }
}

export interface VaultFolderInfo {
  /** Why it can't be the vault. */
  problem?: string;
  exists: boolean;
  /** Already an Obsidian vault (has .obsidian). */
  obsidian: boolean;
  /** Notes in it (counted up to 1000). */
  notes: number;
  inOneDrive: boolean;
  /** A Git repository (has .git). */
  git: boolean;
}

/** What's at the folder chosen for the vault. */
export async function inspectVaultFolder(p: unknown, env = process.env): Promise<VaultFolderInfo> {
  const none = { exists: false, obsidian: false, notes: 0, inOneDrive: false, git: false };
  if (typeof p !== 'string' || !p.trim()) return { ...none, problem: 'Choose a folder.' };
  const dir = p.trim();
  if (!path.win32.isAbsolute(dir) || !/^[A-Za-z]:\\/.test(dir.replace(/\//g, '\\'))) return { ...none, problem: 'Give the full path, starting with the drive, like C:\\Users\\you\\OneDrive\\NotesBook.' };
  const resolved = path.resolve(dir);
  if (path.parse(resolved).root === resolved) return { ...none, problem: "A drive's root can't be the vault: choose a folder." };
  const oneDrives = [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].filter((x): x is string => !!x).map((x) => path.resolve(x).toLowerCase());
  const inOneDrive = oneDrives.some((o) => resolved.toLowerCase().startsWith(o + path.sep));
  const stat = await fs.stat(resolved).catch(() => null);
  if (!stat) return { ...none, inOneDrive };
  if (!stat.isDirectory()) return { ...none, exists: true, inOneDrive, problem: 'That is a file, not a folder.' };
  let notes = 0;
  const walk = async (d: string, depth: number): Promise<void> => {
    if (depth > 6 || notes >= 1000) return;
    for (const e of await fs.readdir(d, { withFileTypes: true }).catch(() => [])) {
      if (e.name.startsWith('.')) continue;
      if (e.isDirectory()) await walk(path.join(d, e.name), depth + 1);
      else if (e.name.toLowerCase().endsWith('.md')) notes++;
    }
  };
  await walk(resolved, 0);
  return { exists: true, obsidian: existsSync(path.join(resolved, '.obsidian')), notes, inOneDrive, git: existsSync(path.join(resolved, '.git')) };
}

/** The first settings, from the setup steps: everything a new install needs, written out (no legacy defaults). */
export function setupConfig(input: SetupInput): { config?: Record<string, unknown>; errors: { field: string; message: string }[] } {
  const errors: { field: string; message: string }[] = [];
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const language: Language = LANGUAGES.includes(input.language as Language) ? (input.language as Language) : 'en';
  const clientId = text(input.clientId);
  const clientSecret = text(input.clientSecret);
  const account = text(input.account) || 'personal';
  if (!clientId.endsWith('.apps.googleusercontent.com')) errors.push({ field: 'clientId', message: 'The client ID ends with .apps.googleusercontent.com: load the client file from Google Cloud, or paste it.' });
  if (!clientSecret) errors.push({ field: 'clientSecret', message: 'Paste the client secret too (it is in the client file).' });
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(account)) errors.push({ field: 'account', message: 'The key may only use letters, digits, - and _ (at most 40).' });
  const raw = {
    language,
    vaultPath: path.resolve(text(input.vaultPath) || '.'),
    vaultSync: VAULT_SYNC_METHODS.includes(input.vaultSync as VaultSyncMethod) ? input.vaultSync : 'onedrive',
    oauth: { clientId, clientSecret },
    accounts: [{ key: account, taskSync: true, calendars: [] }],
    taskLists: [],
    vault: { ...structuredClone(DEFAULT_ROLES), propertyNames: { ...(language === 'pt' ? PT_PROPERTIES : EN_PROPERTIES) } },
    habits: structuredClone(DEFAULT_HABITS),
    tray: true,
    theme: 'system',
  };
  if (!errors.length) {
    const v = validateConfig(raw);
    errors.push(...v.errors);
  }
  return errors.length ? { errors } : { config: raw, errors };
}

export interface SetupOptions {
  configPath: string;
  /** The state folder (the default one: there are no settings to name another). */
  dir: string;
  background: boolean;
  log: Log;
  startTray: (config: Config) => void;
  openBrowser: (url: string) => void;
  /** For tests. */
  docsDir?: string;
  env?: NodeJS.ProcessEnv;
  /** For tests: called with the page once it's listening. */
  started?: (page: SettingsPage) => void;
}

/**
 * Runs setup until the settings are saved (returns them, validated) or the service is asked to quit (null).
 * Null too when another instance is already running and this one started at login.
 */
export async function runSetup(o: SetupOptions): Promise<Config | null> {
  const release = await tryLock(o.dir, { isAlive: isRunningInstance(o.dir) });
  if (!release) {
    const msg = `Not started: NotesBook is already running (pid ${await lockHolder(o.dir)}).`;
    if (o.background) {
      o.log.info(msg);
      return null;
    }
    throw new Error(`${msg} Stop it with: npm run startup:stop`);
  }
  const env = o.env ?? process.env;
  let finish: (c: Config | null) => void = () => {};
  const done = new Promise<Config | null>((r) => (finish = r));

  const status: ServiceStatus = {
    pid: process.pid,
    startedAt: new Date().toISOString(),
    lastRefresh: null,
    lastError: null,
    warnings: [],
    needsSignIn: [],
    accounts: [],
    accountStates: [],
    todayNoteUri: '',
    homeNoteUri: '',
    logPath: logPath(o.dir),
    tray: true,
    attention: [{ id: 'setup', kind: 'warnings', level: 'amber', text: 'Finish setting up NotesBook', open: { screen: '' } }],
    attentionLevel: 'amber',
    balloons: false,
    version: PC_VERSION,
  };
  const page = new SettingsPage({
    configPath: o.configPath,
    status: () => status,
    signIn: () => false,
    refresh: () => {},
    docsDir: o.docsDir,
    setup: {
      defaults: async () => ({ vaultPath: defaultVaultPath(env), obsidianVaults: await obsidianVaults(env), configPath: o.configPath }),
      inspect: (p) => inspectVaultFolder(p, env),
      async save(input) {
        if (existsSync(o.configPath)) return { ok: false, errors: [{ field: '', message: `There are settings already (${o.configPath}): restart NotesBook to use them.` }] };
        const r = setupConfig(input);
        if (!r.config) return { ok: false, errors: r.errors };
        const vault = r.config.vaultPath as string;
        const info = await inspectVaultFolder(vault, env);
        if (info.problem) return { ok: false, errors: [{ field: 'vaultPath', message: info.problem }] };
        await fs.mkdir(vault, { recursive: true });
        await fs.mkdir(path.dirname(o.configPath), { recursive: true });
        await fs.writeFile(o.configPath, JSON.stringify(r.config, null, 2) + '\n', { flag: 'wx' });
        o.log.info(`Setup: settings saved to ${o.configPath} (vault ${vault}).`);
        // After the answer has gone out: the service starts with the new settings.
        setTimeout(() => finish(validateConfig(r.config).config), 200);
        return { ok: true };
      },
    },
  });
  const control = await startControl(o.dir, { status: () => status, refresh() {}, signIn: () => false, quit: () => finish(null) }, page);
  await fs.writeFile(statusPath(o.dir), JSON.stringify(status, null, 1)).catch(() => {});
  o.started?.(page);
  o.log.info(`Setup: no settings yet (${o.configPath}). Waiting for the setup steps on the settings page (pid ${process.pid}).`);
  o.startTray({ stateDir: o.dir } as Config);
  if (!o.background) {
    const url = page.pageUrl();
    console.log(`No settings yet: the setup opens in your browser. If it doesn't, open ${url}`);
    o.openBrowser(url);
  }
  const config = await done;
  await control.close().catch(() => {});
  if (!config) await fs.writeFile(statusPath(o.dir), JSON.stringify({ ...status, stoppedAt: new Date().toISOString() }, null, 1)).catch(() => {});
  await release();
  if (!config) o.log.info(`Stopped during setup (pid ${process.pid}).`);
  return config;
}
