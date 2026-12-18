// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

/**
 * Names one setup's settings window (from its state folder), so the example vault's window and the real one's are
 * two windows, each opening and closing on its own. Hex: it goes into Windows object names.
 */
export function settingsWindowKey(stateDir: string): string {
  return createHash('sha256').update(path.resolve(stateDir).toLowerCase()).digest('hex').slice(0, 12);
}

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
