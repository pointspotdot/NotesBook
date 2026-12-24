// SPDX-License-Identifier: GPL-3.0-or-later
// read-only.ts
// Opens the notebook on a vault to look at it, changing nothing, or to write in its notes and change nothing else:
//
//   npm run notebook:read  [-- --config <settings file>]     without one, this PC's own settings
//   npm run notebook:notes [-- --config <settings file>]
//
// It can run next to the NotesBook of every day: it has its own state folder (.notesbook-notebook in the user's
// folder, with a copy of the settings without their secrets), no tray icon, and never talks to Google. Ctrl+C stops it.
// What a note held before the notebook changed it is kept in the state folder, in note-copies.
//
// Two things keep the vault as it is. The service refuses every request that could change something (readOnly in
// settings/server.ts). And the service's process is started with Node's permission model: it may write only in its own
// state folder and start no other program, so not even a mistake in the code reaches the vault. With --notes it may
// write in the vault too, and the service refuses all but the requests that write notes.

import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config.ts';
import { callService } from '../src/control.ts';
import { closeSettingsWindow, openSettings } from '../src/launch.ts';
import { defaultConfigPath } from '../src/paths.ts';
import { startService } from '../src/service.ts';

/** The settings for looking: another state folder, nothing that asks the internet, and no secrets. */
export function settingsToLook(raw: any, stateDir: string): any {
  const { tmdbKey: _t, igdbKey: _i, ...rest } = raw;
  return {
    ...rest, stateDir, tray: false,
    oauth: { clientId: 'not-used', clientSecret: 'not-used' },
    notifications: { ...raw.notifications, updateChecks: false },
  };
}

/** Node's arguments for a process that can write in `stateDir` and nowhere else; or, to write notes, in `vault` too. */
export const lookArgs = (stateDir: string, configPath: string, vault?: string): string[] => [
  '--permission', '--allow-fs-read=*',
  ...[stateDir, ...(vault ? [vault] : [])].flatMap((d) => [`--allow-fs-write=${d}`, `--allow-fs-write=${path.join(d, '*')}`]),
  import.meta.filename, '--serve', configPath, ...(vault ? ['--notes'] : []),
];

async function serve(configPath: string, notes: boolean): Promise<void> {
  const config = loadConfig(configPath);
  const may = (process as any).permission?.has;
  if (!may || may('child') || may('fs.write', defaultConfigPath()) || (!notes && (may('fs.write', config.vaultPath) || may('fs.write', path.join(config.vaultPath, 'x.md'))))) {
    throw new Error(`Not started: this process could write in ${notes ? 'the settings' : 'the vault'}.`);
  }
  const signedOut = { error: 'sign-in' as const };
  const log = { info: (m: string) => console.log(m), warn: (m: string) => console.warn(m) };
  const service = await startService({
    notebook: true, readOnly: true, writeNotes: notes, configPath, config, background: false, log,
    refresh: async () => ({ warnings: [], needsSignIn: [] }) as any,
    signIn: async () => {},
    startTray: () => {},
    exit: () => process.exit(0),
    tokenInfo: async () => ({ signedIn: false }),
    page: {
      accounts: { check: async (_c, key) => ({ key, state: 'signin' }) as any, disconnect: async () => ({ revoked: false }) },
      google: { calendars: async () => signedOut, taskLists: async () => signedOut, upcoming: async () => [] },
    },
  });
  const stop = () => void service?.stop().finally(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

async function open(from: string, own: boolean, notes: boolean): Promise<void> {
  const raw = JSON.parse(await fs.readFile(from, 'utf8'));
  // Not in the temp folder: the copies of the notes must last. Another setup's (--config) is next to its file.
  // Long names only (no PERSON~1): the permission is for this path as it is written.
  const stateDir = own ? path.join(await fs.realpath(os.homedir()), '.notesbook-notebook') : path.join(await fs.realpath(path.dirname(from)), 'notebook-window');
  await fs.mkdir(stateDir, { recursive: true });
  closeSettingsWindow(stateDir); // one left from another time, on a service that is gone: nothing can be written in it
  const configPath = path.join(stateDir, 'config.json');
  await fs.writeFile(configPath, JSON.stringify(settingsToLook(raw, stateDir), null, 2));
  const child = spawn(process.execPath, lookArgs(stateDir, configPath, notes ? loadConfig(configPath).vaultPath : undefined), { stdio: 'inherit', windowsHide: true });
  let ended = false;
  child.on('exit', (code) => {
    ended = true;
    process.exitCode = code ?? 1;
  });
  process.on('SIGINT', () => {}); // the service gets it too, and stops; then this ends
  for (let i = 0; i < 60 && !ended; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const r = await callService<{ url: string }>(stateDir, 'POST', '/page-token');
    if (!r) continue;
    openSettings(r.url, stateDir);
    return;
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const notes = args.includes('--notes');
  const config = args[args.indexOf('--config') + 1];
  if (args[0] === '--serve') await serve(args[1], notes);
  else if (args.includes('--config') && config) await open(path.resolve(config), false, notes);
  else await open(defaultConfigPath(), true, notes);
}
