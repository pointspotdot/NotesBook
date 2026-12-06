// SPDX-License-Identifier: GPL-3.0-or-later
// Update now (installed copies only: the installer's folder, with its own Node and uninstaller).
//
// The service:   downloads the new NotesBook-Setup-<version>.exe from the GitHub release (checked against the
//                release's SHA-256 when GitHub gives one), copies the program folder to <folder>.previous, and
//                starts the updater from that copy (so nothing it runs is in the folder being replaced).
// The updater:   (scripts/update.ts) runs the setup silently (it stops the service, replaces the program, and starts
//                it again), then waits up to 60 s for the service to answer with the new version. If it doesn't, it
//                puts the previous folder back and starts that. Its result goes to update-result.json in the state
//                folder, and the Overview shows it.

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { ReleaseInfo } from './updates.ts';

/** How long the new version has to answer before the previous one is put back. */
export const UPDATE_TIMEOUT_MS = 60_000;

/** True for a copy the installer made (it has its own node.exe and uninstaller); false for a clone of the repository. */
export function isInstalled(appDir: string): boolean {
  return existsSync(path.join(appDir, 'node', 'node.exe')) && existsSync(path.join(appDir, 'unins000.exe'));
}

export const previousDir = (appDir: string) => `${appDir.replace(/[\\/]+$/, '')}.previous`;
export const resultPath = (stateDir: string) => path.join(stateDir, 'update-result.json');

export interface UpdateResult {
  at: string;
  from: string;
  to: string;
  ok: boolean;
  /** Put back to `from` after the new version didn't start. */
  rolledBack?: boolean;
  message: string;
}

export async function readUpdateResult(stateDir: string): Promise<UpdateResult | null> {
  try {
    return JSON.parse(await fs.readFile(resultPath(stateDir), 'utf8'));
  } catch {
    return null;
  }
}

/** Downloads the release's setup into dir, checked; returns its path. Throws on anything unexpected. */
export async function downloadSetup(release: ReleaseInfo, dir: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const url = release.setupUrl;
  if (!url || !url.startsWith('https://github.com/')) throw new Error('This release has no installer on GitHub.');
  const res = await fetchImpl(url, { headers: { 'User-Agent': 'NotesBook-update' }, signal: AbortSignal.timeout(600_000) });
  if (!res.ok) throw new Error(`The download failed: GitHub answered ${res.status}.`);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length < 1_000_000 || data.subarray(0, 2).toString('latin1') !== 'MZ') throw new Error("The download isn't an installer.");
  if (release.setupSha256) {
    const actual = createHash('sha256').update(data).digest('hex');
    if (actual !== release.setupSha256) throw new Error("The download doesn't match the release's checksum: not installed.");
  }
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `NotesBook-Setup-${release.version}.exe`);
  await fs.writeFile(file, data);
  return file;
}

export interface UpdaterDeps {
  /** Runs the setup silently; resolves with its exit code. */
  runSetup(setup: string): Promise<number>;
  /** The running service's version, or null when it doesn't answer. */
  serviceVersion(): Promise<string | null>;
  /** Stops whatever NotesBook is running (and ends it if it doesn't answer). */
  stopService(): Promise<void>;
  /** Makes `to` an exact copy of `from`. */
  mirror(from: string, to: string): Promise<void>;
  /** Starts the service from the program folder. */
  startService(): Promise<void>;
  writeResult(r: UpdateResult): Promise<void>;
  log(message: string): void;
  sleep(ms: number): Promise<void>;
  now(): Date;
}

/** The updater's steps (scripts/update.ts gives the real deps; tests give fakes). */
export async function runUpdate(o: { setup: string; appDir: string; previous: string; from: string; to: string; timeoutMs?: number }, d: UpdaterDeps): Promise<UpdateResult> {
  const result = (ok: boolean, message: string, rolledBack?: boolean): UpdateResult => ({ at: d.now().toISOString(), from: o.from, to: o.to, ok, ...(rolledBack ? { rolledBack } : {}), message });
  d.log(`Updating ${o.from} → ${o.to} with ${o.setup}`);
  let code = -1;
  try {
    code = await d.runSetup(o.setup);
  } catch (e) {
    d.log(`The setup didn't run: ${(e as Error).message}`);
  }
  d.log(`The setup ended with code ${code}`);
  let answered: string | null = null;
  if (code === 0) {
    const until = d.now().getTime() + (o.timeoutMs ?? UPDATE_TIMEOUT_MS);
    while (d.now().getTime() < until) {
      answered = await d.serviceVersion();
      if (answered === o.to) break;
      await d.sleep(2000);
    }
  }
  if (code === 0 && answered === o.to) {
    const r = result(true, `Updated to ${o.to}.`);
    await d.writeResult(r);
    d.log(r.message);
    return r;
  }
  const why = code !== 0 ? `the setup failed (code ${code})` : answered ? `it answered as ${answered}, not ${o.to}` : `it didn't answer within ${Math.round((o.timeoutMs ?? UPDATE_TIMEOUT_MS) / 1000)} s`;
  d.log(`Rolling back: ${why}`);
  try {
    await d.stopService();
    await d.mirror(o.previous, o.appDir);
    await d.startService();
    const r = result(false, `The update to ${o.to} didn't work (${why}): ${o.from} was put back.`, true);
    await d.writeResult(r);
    d.log(r.message);
    return r;
  } catch (e) {
    const r = result(false, `The update to ${o.to} didn't work (${why}), and putting ${o.from} back failed: ${(e as Error).message}. Run the installer again, or copy ${o.previous} back by hand.`);
    await d.writeResult(r);
    d.log(r.message);
    return r;
  }
}

/**
 * The service's part: download, keep the previous version, start the updater from it. Resolves once the updater is
 * running (the service is then stopped by the setup).
 */
export async function startUpdate(
  o: { release: ReleaseInfo; appDir: string; stateDir: string; from: string; log: (m: string) => void },
  fetchImpl: typeof fetch = fetch,
  spawnImpl: (file: string, args: string[]) => void = (file, args) =>
    void spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref(),
): Promise<void> {
  if (!isInstalled(o.appDir)) throw new Error('This copy runs from the repository, not from the installer: update it with git pull.');
  o.log(`Update to ${o.release.version}: downloading ${o.release.setupUrl}`);
  const setup = await downloadSetup(o.release, path.join(o.stateDir, 'updates'), fetchImpl);
  const previous = previousDir(o.appDir);
  o.log(`Update to ${o.release.version}: keeping this version in ${previous}`);
  await fs.rm(previous, { recursive: true, force: true });
  await fs.cp(o.appDir, previous, { recursive: true });
  await fs.rm(resultPath(o.stateDir), { force: true });
  spawnImpl(path.join(previous, 'node', 'node.exe'), [
    path.join(previous, 'scripts', 'update.ts'),
    '--setup', setup, '--app', o.appDir, '--previous', previous, '--state', o.stateDir, '--from', o.from, '--to', o.release.version,
  ]);
  o.log(`Update to ${o.release.version}: the updater is running (its log: ${path.join(o.stateDir, 'update.log')})`);
}
