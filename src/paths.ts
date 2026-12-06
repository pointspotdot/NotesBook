// SPDX-License-Identifier: GPL-3.0-or-later
import os from 'node:os';
import path from 'node:path';

/** Settings: %APPDATA%\notesbook-os\config.json (roaming is fine for settings). */
export function defaultConfigPath(): string {
  const roaming = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(roaming, 'notesbook-os', 'config.json');
}

/** Tokens, state and log: %LOCALAPPDATA%\notesbook-os (stays on this PC). */
export function localDataDir(): string {
  const local = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local');
  return path.join(local, 'notesbook-os');
}

/** Google tokens are per account, shared by the real and the development setup. */
export function tokensDir(): string {
  return path.join(localDataDir(), 'tokens');
}

/** Development: a scratch vault, its config and its state, in the temp folder. */
export function devDir(): string {
  return path.join(os.tmpdir(), 'notesbook-os-dev');
}
