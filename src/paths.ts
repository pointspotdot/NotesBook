// SPDX-License-Identifier: GPL-3.0-or-later
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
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

/** Whether a folder is in the temp folder, as the example vault is. Short names (PERSON~1) are the same folder. */
export function inTemp(dir: string): boolean {
  // What isn't there yet is taken from the nearest folder that is: its short name counts too.
  const real = (p: string): string => {
    const full = path.resolve(p);
    try {
      return realpathSync.native(full);
    } catch {
      return path.dirname(full) === full ? full : path.join(real(path.dirname(full)), path.basename(full));
    }
  };
  const rel = path.relative(real(os.tmpdir()), real(dir));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * The folder Linear's key is kept in: with the sign-ins, or, for a vault in the temp folder (the example one), with that
 * setup's own state. The example then never shows whose the real key is, nor changes their issues.
 */
export function linearDir(c: { vaultPath: string; stateDir: string }): string {
  return inTemp(c.vaultPath) ? c.stateDir : localDataDir();
}

/** Development: a scratch vault, its config and its state, in the temp folder. */
export function devDir(): string {
  return path.join(os.tmpdir(), 'notesbook-os-dev');
}
