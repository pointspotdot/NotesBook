// SPDX-License-Identifier: GPL-3.0-or-later
// First run: no settings file yet. The service starts in setup mode: the control connection (so the tray icon, the
// Start menu's "NotesBook settings" and `npm run startup:*` work as usual) with the settings page showing the setup
// steps instead of the screens. Saving makes the vault from what was chosen (newVault.ts) and writes the first settings;
// the service then carries on as usual, and opens the notebook.

import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type Config, type Language, LANGUAGES, validateConfig } from './config.ts';
import { type ServiceStatus, startControl } from './control.ts';
import { clientProblems } from './google/oauth.ts';
import { DEFAULT_HABITS } from './habits.ts';
import { HABITS, PARTS, SPIRIT, chosenIn, folderOf, makeVault, rolesFor } from './newVault.ts';
import { setWindowLanguage } from './notebook.ts';
import { lockHolder, tryLock } from './lock.ts';
import { type Log, logPath } from './log.ts';
import { isRunningInstance, statusPath } from './service.ts';
import { SettingsPage } from './settings/server.ts';
import { DEFAULT_ROLES, type VaultRoles, vaultFile } from './vault/roles.ts';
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
  /** For a vault made here (newVault.ts): the dividers, a tabletop game, and the habits. Without them, the usual places. */
  parts?: unknown;
  game?: unknown;
  habits?: unknown;
  ownHabits?: unknown;
}

/** Where the vault goes by default: in Documents (for the phone, choose a folder your cloud service syncs). */
export function defaultVaultPath(env = process.env): string {
  return path.join(env.USERPROFILE || os.homedir(), 'Documents', 'NotesBook');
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
  /** A Git repository (has .git). */
  git: boolean;
}

/** What's at the folder chosen for the vault. */
export async function inspectVaultFolder(p: unknown, env = process.env): Promise<VaultFolderInfo> {
  const none = { exists: false, obsidian: false, notes: 0, git: false };
  if (typeof p !== 'string' || !p.trim()) return { ...none, problem: 'Choose a folder.' };
  const dir = p.trim();
  if (!path.win32.isAbsolute(dir) || !/^[A-Za-z]:\\/.test(dir.replace(/\//g, '\\'))) return { ...none, problem: 'Give the full path, starting with the drive, like C:\\Users\\you\\Documents\\NotesBook.' };
  const resolved = path.resolve(dir);
  if (path.parse(resolved).root === resolved) return { ...none, problem: "A drive's root can't be the vault: choose a folder." };
  const stat = await fs.stat(resolved).catch(() => null);
  if (!stat) return none;
  if (!stat.isDirectory()) return { ...none, exists: true, problem: 'That is a file, not a folder.' };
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
  return { exists: true, obsidian: existsSync(path.join(resolved, '.obsidian')), notes, git: existsSync(path.join(resolved, '.git')) };
}

/** The first settings, from the setup steps: everything a new install needs, written out (no legacy defaults). */
export function setupConfig(input: SetupInput): { config?: Record<string, unknown>; errors: { field: string; message: string }[] } {
  const errors: { field: string; message: string }[] = [];
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const language: Language = LANGUAGES.includes(input.language as Language) ? (input.language as Language) : 'en';
  const clientId = text(input.clientId);
  const clientSecret = text(input.clientSecret);
  const account = text(input.account) || 'personal';
  // Neither: Google is for later.
  const google = Boolean(clientId || clientSecret);
  if (google) errors.push(...clientProblems(clientId, clientSecret));
  const made = input.parts === undefined ? undefined : chosenIn(input, language);
  if (made) errors.push(...made.errors);
  const chosen = made?.chosen;
  if (google && !/^[A-Za-z0-9_-]{1,40}$/.test(account)) errors.push({ field: 'account', message: 'The key may only use letters, digits, - and _ (at most 40).' });
  const raw = {
    language,
    vaultPath: path.resolve(text(input.vaultPath) || '.'),
    vaultSync: VAULT_SYNC_METHODS.includes(input.vaultSync as VaultSyncMethod) ? input.vaultSync : 'syncthing',
    oauth: { clientId, clientSecret },
    accounts: google ? [{ key: account, taskSync: true, calendars: [] }] : [],
    taskLists: [],
    vault: chosen ? rolesFor(chosen, language) : { ...structuredClone(DEFAULT_ROLES), propertyNames: { ...(language === 'pt' ? PT_PROPERTIES : EN_PROPERTIES) } },
    habits: chosen ? chosen.habits : structuredClone(DEFAULT_HABITS),
    notebook: true,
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
  let begun = '';
  const page = new SettingsPage({
    configPath: o.configPath,
    status: () => status,
    signIn: () => false,
    refresh: () => {},
    docsDir: o.docsDir,
    setup: {
      defaults: async () => ({
        vaultPath: defaultVaultPath(env), obsidianVaults: await obsidianVaults(env), configPath: o.configPath,
        parts: PARTS.map((p) => ({ ...p, folder: { en: folderOf(p, 'en'), pt: folderOf(p, 'pt') } })), spirit: SPIRIT, habits: HABITS,
      }),
      inspect: (p) => inspectVaultFolder(p, env),
      async save(input) {
        if (existsSync(o.configPath)) return { ok: false, errors: [{ field: '', message: `There are settings already (${o.configPath}): restart NotesBook to use them.` }] };
        const info = await inspectVaultFolder(input.vaultPath, env);
        if (info.problem) return { ok: false, errors: [{ field: 'vaultPath', message: info.problem }] };
        // Notes that are there already keep their folders: nothing is made among them. (Unless an earlier try made them.)
        const place = path.resolve(String(input.vaultPath).trim());
        const fresh = input.parts !== undefined && (place === begun || info.notes === 0);
        const r = setupConfig(fresh ? input : { ...input, parts: undefined });
        if (!r.config) return { ok: false, errors: r.errors };
        const vault = r.config.vaultPath as string;
        await fs.mkdir(vault, { recursive: true });
        // The health notes go in a folder that is never made for them: without it, they are off instead of missing.
        const roles = r.config.vault as VaultRoles;
        const kept = (note: string) => existsSync(path.dirname(vaultFile(vault, note)));
        if (!fresh) {
          if (!kept(roles.trainingLog.note)) roles.trainingLog.template = '';
          roles.monthlyNotes = roles.monthlyNotes.filter((m) => kept(m.note));
        }
        await fs.mkdir(path.dirname(o.configPath), { recursive: true });
        const config = { ...validateConfig(r.config).config!, stateDir: o.dir };
        if (fresh) {
          begun = place;
          await makeVault(config, chosenIn(input, config.language).chosen!);
        } else await setWindowLanguage(o.dir, config.language);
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
