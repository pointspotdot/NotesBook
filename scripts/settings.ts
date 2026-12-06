// SPDX-License-Identifier: GPL-3.0-or-later
// settings.ts
// Opens the settings page in the browser (the same as "Settings" in the tray menu).
//
//   npm run settings
//
// It asks the running service for a single-use link, so the service must be running.

import { spawn } from 'node:child_process';
import { loadConfig } from '../src/config.ts';
import { callService } from '../src/control.ts';
import { defaultConfigPath, localDataDir } from '../src/paths.ts';

let dir = localDataDir();
try {
  dir = loadConfig(defaultConfigPath()).stateDir;
} catch {}

const r = await callService<{ url: string }>(dir, 'POST', '/page-token');
if (!r?.url) {
  console.error('NotesBook is not running. Start it first: npm run startup:start (or npm start).');
  process.exitCode = 1;
} else {
  spawn('rundll32', ['url.dll,FileProtocolHandler', r.url], { detached: true, stdio: 'ignore' }).unref();
  console.log('The settings page opened in your browser.');
}
