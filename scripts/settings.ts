// SPDX-License-Identifier: GPL-3.0-or-later
// settings.ts
// Opens the settings page in NotesBook's own window (the same as "Settings" in the tray menu). The Start menu's
// "NotesBook settings" runs it.
//
//   npm run settings [-- <screen>]     a screen's name, as in its address: today, vault, phone…; open: the notebook
//                                      (the installer's last page). With the notes in Obsidian, open and today
//                                      open Obsidian
//
// It asks the running service for a single-use link. When NotesBook isn't running (after Quit in the tray menu, say),
// it starts it first, in the background as at login, with its tray icon.
//
// From the Start menu it has no console window, so a problem is shown in a message box.

import { execFileSync } from 'node:child_process';
import { loadConfig } from '../src/config.ts';
import { callService } from '../src/control.ts';
import { hasObsidian, openLink, openSettings, startService } from '../src/launch.ts';
import { logPath } from '../src/log.ts';
import { defaultConfigPath, localDataDir } from '../src/paths.ts';
import type { SettingsPage } from '../src/settings/server.ts';

let dir = localDataDir();
try {
  dir = loadConfig(defaultConfigPath()).stateDir;
} catch {}

/** Says it on the console, or in a message box when there is none (the Start menu's shortcut). */
function tell(message: string): void {
  if (process.stdout.isTTY) return void console.error(message);
  try {
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', "$null = (New-Object -ComObject WScript.Shell).Popup($env:NB_MESSAGE, 0, 'NotesBook', 48)"],
      { env: { ...process.env, NB_MESSAGE: message }, windowsHide: true, stdio: 'ignore' },
    );
  } catch {
    console.error(message);
  }
}

type Link = ReturnType<SettingsPage['link']>;
async function pageLink(): Promise<Pick<Link, 'url' | 'openIn'> | null> {
  const r = await callService<Link>(dir, 'POST', '/page-token');
  if (!r) return null;
  let its = process.argv[2];
  if (r.notesIn === 'obsidian' && ['open', 'today'].includes(its)) {
    if (r.vaultUri && hasObsidian()) return { url: r.vaultUri, openIn: 'browser' };
    its = 'settings';
  }
  // The notebook opens on the day: Settings is one of its dividers.
  const asked = its === 'open' ? (r.notebook ? 'today' : '') : its;
  const screen = asked ?? (r.notebook ? 'settings' : '');
  return { url: /^[a-z]+$/.test(screen) ? `${r.url}#/${screen}` : r.url, openIn: r.openIn };
}

try {
  let link = await pageLink();
  if (!link) {
    console.log('NotesBook is not running: starting it…');
    const r = await startService(dir);
    if (!r.status) throw new Error(`NotesBook didn't start within 20 seconds. See the log: ${logPath(dir)}`);
    if (!r.already) console.log(`Started in the background (pid ${r.status.pid}).`);
    link = await pageLink();
    if (!link) throw new Error(`NotesBook is running but didn't give a link to the settings page. See the log: ${logPath(dir)}`);
  }
  const where = link.url.startsWith('obsidian:') ? (openLink(link.url), 'obsidian') : openSettings(link.url, dir, link.openIn);
  console.log(where === 'obsidian' ? 'Obsidian opened: the notes are read and written there.' : where === 'window' ? 'The settings opened in their own window.' : 'The settings page opened in your browser.');
} catch (e) {
  tell((e as Error).message);
  process.exitCode = 1;
}
