// SPDX-License-Identifier: GPL-3.0-or-later
// secrets.ts
// Files that hold a secret (the Google sign-ins, the Linear API key), encrypted with Windows' data protection (DPAPI,
// for the current user): only this Windows user, on this PC, can read them. A copy of the file (a backup, another
// user of the PC, a disk taken out) is useless. It doesn't stop a program already running as you, which could ask
// Windows the same way: nothing stored on the PC can.
//
// On disk: { "protected": "dpapi-user", "data": "<base64>" }. A file from an older version, in plain JSON, is still
// read, and is encrypted the first time it's read.
//
// Windows' API is reached through PowerShell (.NET's ProtectedData), the secret passing on its standard input, never
// on a command line. Each file is decrypted once and kept in memory while it doesn't change, so a refresh doesn't
// start PowerShell for every Google request.

import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const FORMAT = 'dpapi-user';
/** Ties the encryption to NotesBook: another program's DPAPI blob can't be passed off as ours, nor ours as its. */
const ENTROPY = 'notesbook-os secrets v1';

const SCRIPT = (op: 'Protect' | 'Unprotect') =>
  'Add-Type -AssemblyName System.Security; $in = [Console]::In.ReadToEnd().Trim(); ' +
  `$e = [Text.Encoding]::UTF8.GetBytes('${ENTROPY}'); ` +
  (op === 'Protect'
    ? '$b = [Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String($in), $e, "CurrentUser"); '
    : '$b = [Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($in), $e, "CurrentUser"); ') +
  '[Console]::Out.Write([Convert]::ToBase64String($b))';

/** Runs PowerShell with `input` on its standard input; resolves with its output. */
function powershell(script: string, input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(`Windows data protection failed: ${err.trim() || `exit ${code}`}`))));
    child.stdin.end(input);
  });
}

/** Encrypts text for this Windows user (base64 of the DPAPI blob). */
export async function protect(text: string): Promise<string> {
  return powershell(SCRIPT('Protect'), Buffer.from(text, 'utf8').toString('base64'));
}

/** Decrypts what protect() made, as this Windows user. */
export async function unprotect(data: string): Promise<string> {
  return Buffer.from(await powershell(SCRIPT('Unprotect'), data), 'base64').toString('utf8');
}

// Decrypted files, while they don't change on disk (their time and size).
const cache = new Map<string, { stamp: string; value: unknown }>();
const stampOf = async (file: string) => {
  const s = await fs.stat(file);
  return `${s.mtimeMs}:${s.size}`;
};

/**
 * Reads a secret file: null when there's none or it can't be read (not valid, or encrypted by another Windows user).
 * A plain one (an older version's) is encrypted as it's read.
 */
export async function readSecretJson<T>(file: string, migrate?: (plain: any, created: number) => any): Promise<T | null> {
  let text: string;
  let stamp: string;
  let created: number;
  try {
    const s = await fs.stat(file);
    stamp = `${s.mtimeMs}:${s.size}`;
    created = s.birthtimeMs;
    const hit = cache.get(file);
    if (hit && hit.stamp === stamp) return structuredClone(hit.value) as T;
    text = await fs.readFile(file, 'utf8');
  } catch {
    return null;
  }
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (raw?.protected === FORMAT && typeof raw.data === 'string') {
    try {
      const value = JSON.parse(await unprotect(raw.data));
      cache.set(file, { stamp, value });
      return structuredClone(value) as T;
    } catch {
      return null;
    }
  }
  // Plain, from before: encrypted now (if that fails, it's still read, and tried again next time). The rewrite makes a
  // new file, so `migrate` can first keep what the old one's creation time told.
  if (migrate) raw = migrate(raw, created);
  await writeSecretJson(file, raw).catch(() => {});
  return raw as T;
}

/** Writes a secret file, encrypted: to a temporary file first, so a failure never leaves half a file. */
export async function writeSecretJson(file: string, value: unknown): Promise<void> {
  const data = await protect(JSON.stringify(value));
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify({ protected: FORMAT, data }, null, 1) + '\n', { encoding: 'utf8', mode: 0o600 });
  await fs.rename(temp, file);
  cache.set(file, { stamp: await stampOf(file), value: structuredClone(value) });
}

/** Deletes a secret file (and forgets it). */
export async function removeSecret(file: string): Promise<void> {
  cache.delete(file);
  await fs.rm(file, { force: true });
}
