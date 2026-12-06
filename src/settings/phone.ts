// SPDX-License-Identifier: GPL-3.0-or-later
// The phone section of the settings page: the app's status file, whether Obsidian runs on this PC,
// and the latest built APK. Read-only, except copying the APK to the APK folder.

import { readStatusProperty } from '../vault/phoneLog.ts';
import { execFile } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.ts';
import { phoneLogPath, phoneStatusPath } from '../vault/layout.ts';

export interface PhoneStatus {
  found: boolean;
  lastSync?: string;
  result?: string;
  version?: string;
  background?: boolean;
  /** The last sync is older than the threshold (or unknown). */
  stale: boolean;
  hoursAgo?: number;
}

export function parsePhoneStatus(text: string | null, now: Date, staleHours: number): PhoneStatus {
  if (text === null) return { found: false, stale: true };
  const lastSync = readStatusProperty(text, 'lastSync');
  const when = lastSync ? new Date(lastSync) : null;
  const valid = when !== null && !Number.isNaN(when.getTime());
  const hoursAgo = valid ? Math.max(0, (now.getTime() - when!.getTime()) / 3_600_000) : undefined;
  const bg = readStatusProperty(text, 'background');
  return {
    found: true,
    lastSync: valid ? when!.toISOString() : undefined,
    result: readStatusProperty(text, 'result') || undefined,
    version: readStatusProperty(text, 'version') || undefined,
    background: bg === 'true' ? true : bg === 'false' ? false : undefined,
    stale: hoursAgo === undefined || hoursAgo > staleHours,
    hoursAgo: hoursAgo === undefined ? undefined : Math.round(hoursAgo * 10) / 10,
  };
}

/** The phone app's status file (written and owned by the app, like its monthly logs), read. */
export async function readPhoneStatus(c: Pick<Config, 'vaultPath' | 'vault'>, now: Date, staleHours: number): Promise<PhoneStatus> {
  const text = await fs.readFile(phoneStatusPath(c), 'utf8').catch(() => null);
  return parsePhoneStatus(text, now, staleHours);
}

export interface PhoneFiles {
  /** When the newest of the phone app's files in the vault on this PC last changed (status file, this and last month's files). */
  lastChange?: string;
  hoursAgo?: number;
  /**
   * The files haven't changed on this PC for more than the threshold, though the app should have written since:
   * it rewrites its status file on every run, and with background sync on it runs every few hours.
   * The PC can't tell "the app didn't run" from "its files are still on the phone", so this is the first thing to fix.
   */
  stuck: boolean;
}

/**
 * Whether the phone app's files look stuck on the phone (see PhoneFiles.stuck). Not when background sync is off
 * (the app then writes only when opened), nor with no files at all (no app).
 */
export function phoneFilesStuck(lastChange: Date | undefined, status: PhoneStatus, now: Date, staleHours: number): PhoneFiles {
  if (!lastChange) return { stuck: false };
  const hoursAgo = Math.max(0, (now.getTime() - lastChange.getTime()) / 3_600_000);
  return {
    lastChange: lastChange.toISOString(),
    hoursAgo: Math.round(hoursAgo * 10) / 10,
    stuck: hoursAgo > staleHours && status.background !== false,
  };
}

/** The newest modification time of the phone app's files in the vault: the status file and this and last month's files. */
export async function phoneFilesLastChange(c: Pick<Config, 'vaultPath' | 'vault'>, now: Date): Promise<Date | undefined> {
  const month = (d: Date) => d.toISOString().slice(0, 7);
  const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const files = [phoneStatusPath(c), phoneLogPath(c, month(now)), phoneLogPath(c, month(lastMonth))];
  const times = await Promise.all(files.map((f) => fs.stat(f).then((st) => st.mtimeMs, () => 0)));
  const newest = Math.max(...times);
  return newest > 0 ? new Date(newest) : undefined;
}

/** Whether Obsidian is running on this PC (tasklist; read-only). */
export function obsidianRunning(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq Obsidian.exe', '/NH', '/FO', 'CSV'], { windowsHide: true }, (err, out) => {
      resolve(!err && /"Obsidian\.exe"/i.test(out));
    });
  });
}

export interface ApkInfo {
  built: boolean;
  version?: string;
  versionCode?: number;
  file?: string;
  builtAt?: string;
  buildCommand: string;
}

export const BUILD_COMMAND = 'cd android; $env:JAVA_HOME = "C:\\Program Files\\Android\\Android Studio\\jbr"; .\\gradlew.bat assembleRelease';

/** The latest release APK (android/app/build/outputs/apk/release, signed with the release key), with its version from the build's metadata. */
export async function apkInfo(repo: string): Promise<ApkInfo> {
  const dir = path.join(repo, 'android', 'app', 'build', 'outputs', 'apk', 'release');
  const meta = await fs.readFile(path.join(dir, 'output-metadata.json'), 'utf8').then(JSON.parse).catch(() => null);
  const el = meta?.elements?.[0];
  const file = el?.outputFile ? path.join(dir, el.outputFile) : null;
  if (!file || !existsSync(file)) return { built: false, buildCommand: BUILD_COMMAND };
  const st = await fs.stat(file);
  return { built: true, version: el.versionName, versionCode: el.versionCode, file, builtAt: st.mtime.toISOString(), buildCommand: BUILD_COMMAND };
}

/** Copies the latest APK to the APK folder as NotesBook-<version>.apk. */
export async function copyApk(repo: string, apkFolder: string): Promise<{ copiedTo: string }> {
  const info = await apkInfo(repo);
  if (!info.built) throw new Error('No APK has been built yet.');
  await fs.mkdir(apkFolder, { recursive: true });
  const target = path.join(apkFolder, `NotesBook-${info.version ?? 'debug'}.apk`);
  await fs.copyFile(info.file!, target);
  return { copiedTo: target };
}
