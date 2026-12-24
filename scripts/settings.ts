// SPDX-License-Identifier: GPL-3.0-or-later
// settings.ts
// Opens the settings page in NotesBook's own window (the same as "Settings" in the tray menu). The Start menu's
// "NotesBook settings" runs it.
//
//   npm run settings [-- <screen>]     a screen's name, as in its address: today, vault, phone…; open: the notebook
//                                      (the installer's last page)
//
// It asks the running service for a single-use link. When NotesBook isn't running (after Quit in the tray menu, say),
// it starts it first, in the background as at login, with its tray icon.
//
// From the Start menu it has no console window, so a problem is shown in a message box.

import { execFileSync } from 'node:child_process';
import { loadConfig } from '../src/config.ts';
import { callService } from '../src/control.ts';
import { openSettings, startService } from '../src/launch.ts';
import { logPath } from '../src/log.ts';
import { defaultConfigPath, localDataDir } from '../src/paths.ts';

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

async function pageUrl(): Promise<string | null> {
  const r = await callService<{ url: string; notebook?: boolean }>(dir, 'POST', '/page-token');
  if (!r) return null;
  // The notebook opens on the day: Settings is one of its dividers.
  const asked = process.argv[2] === 'open' ? (r.notebook ? 'today' : '') : process.argv[2];
  const screen = asked ?? (r.notebook ? 'settings' : '');
  return /^[a-z]+$/.test(screen) ? `${r.url}#/${screen}` : r.url;
}

try {
  let url = await pageUrl();
  if (!url) {
    console.log('NotesBook is not running: starting it…');
    const r = await startService(dir);
    if (!r.status) throw new Error(`NotesBook didn't start within 20 seconds. See the log: ${logPath(dir)}`);
    if (!r.already) console.log(`Started in the background (pid ${r.status.pid}).`);
    url = await pageUrl();
    if (!url) throw new Error(`NotesBook is running but didn't give a link to the settings page. See the log: ${logPath(dir)}`);
  }
  const where = openSettings(url, dir);
  console.log(where === 'window' ? 'The settings opened in their own window.' : 'The settings page opened in your browser.');
} catch (e) {
  tell((e as Error).message);
  process.exitCode = 1;
}
