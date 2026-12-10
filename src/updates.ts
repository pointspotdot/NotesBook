// SPDX-License-Identifier: GPL-3.0-or-later
// Update checks: once a day the service asks GitHub for the latest release of NotesBook (anonymously, with no token
// and nothing about the user), and compares it with this PC's version and the phone app's (from its status file).
// A newer version shows as a blue attention item, a line on the Overview, and on the phone.
//
// A release carries the PC installer and the phone app as assets: NotesBook-Setup-<version>.exe (the release's tag is
// the PC version) and NotesBook-<version>.apk (the phone app's own version). Either can be left out of a release.
//
// While the repository is private, GitHub answers 404 to anonymous requests: the check says it can't read the releases.
// It can be turned off on the Notifications screen (no request is made then).

import { promises as fs, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Where the releases are. */
export const RELEASES_REPO = 'pointspotdot/NotesBook';
/** How often the service asks. */
export const CHECK_EVERY_MS = 24 * 3_600_000;
/** Check now (the Overview's button) asks at most this often: GitHub allows 60 anonymous requests an hour. */
export const CHECK_NOW_MIN_MS = 60_000;

export interface ReleaseInfo {
  /** The PC version (the release's tag, without "v"). */
  version: string;
  /** The release notes (Markdown), as written on GitHub. */
  notes: string;
  /** The release's page. */
  url: string;
  setupUrl?: string;
  /** The installer's SHA-256 (hex), when GitHub gives one (an asset's "digest"). */
  setupSha256?: string;
  /** The phone app in this release, and its version. */
  apkUrl?: string;
  apkVersion?: string;
  /** The phone app's SHA-256 (hex), when GitHub gives one. */
  apkSha256?: string;
  publishedAt?: string;
}

/**
 * What a saved check holds. Raise it when the program starts relying on something new in a check (the APK's
 * checksum, at 2): a check saved before is then asked again at once, not up to a day later.
 */
export const CHECK_FORMAT = 2;

export interface UpdateCheck {
  checkedAt: string;
  /** CHECK_FORMAT when it was saved; left out by versions before 0.2.1. */
  format?: number;
  /** ok: the latest release was read. unavailable: no releases can be read (private repository, or none yet). */
  result: 'ok' | 'unavailable' | 'error';
  message?: string;
  latest?: ReleaseInfo;
}

const here = path.dirname(fileURLToPath(import.meta.url));
/** This PC's version (package.json). */
export const PC_VERSION: string = JSON.parse(readFileSync(path.join(here, '..', 'package.json'), 'utf8')).version;

/** Compares two versions (1.2.10 > 1.2.9); a leading "v" and anything after "-" or "+" are ignored. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.trim().replace(/^v/i, '').split(/[-+]/)[0].split('.').map((x) => Number.parseInt(x, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

const VERSION = /^v?(\d+\.\d+\.\d+)$/;

/** A release as GitHub's API gives it; null if it isn't one of NotesBook's (no version tag). */
export function parseRelease(json: any): ReleaseInfo | null {
  const tag = VERSION.exec(String(json?.tag_name ?? '').trim());
  if (!tag || json.draft || json.prerelease) return null;
  const out: ReleaseInfo = { version: tag[1], notes: typeof json.body === 'string' ? json.body : '', url: String(json.html_url ?? '') };
  if (typeof json.published_at === 'string') out.publishedAt = json.published_at;
  for (const a of Array.isArray(json.assets) ? json.assets : []) {
    const name = String(a?.name ?? '');
    const link = String(a?.browser_download_url ?? '');
    if (!link.startsWith('https://github.com/')) continue;
    if (/^NotesBook-Setup-\d+\.\d+\.\d+\.exe$/i.test(name)) {
      out.setupUrl = link;
      const digest = /^sha256:([0-9a-f]{64})$/i.exec(String(a?.digest ?? ''));
      if (digest) out.setupSha256 = digest[1].toLowerCase();
    }
    const apk = /^NotesBook-(\d+\.\d+\.\d+)\.apk$/i.exec(name);
    if (apk) {
      out.apkUrl = link;
      out.apkVersion = apk[1];
      const digest = /^sha256:([0-9a-f]{64})$/i.exec(String(a?.digest ?? ''));
      if (digest) out.apkSha256 = digest[1].toLowerCase();
    }
  }
  return out;
}

/** Asks GitHub for the latest release. Never throws: a failure is in the result. */
export async function fetchLatest(now: Date, fetchImpl: typeof fetch = fetch, repo = RELEASES_REPO): Promise<UpdateCheck> {
  const checkedAt = now.toISOString();
  try {
    const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'NotesBook-update-check' },
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 404) return { checkedAt, result: 'unavailable', message: "The releases can't be read: the repository is private, or has no release yet." };
    if (!res.ok) return { checkedAt, result: 'error', message: `GitHub answered ${res.status}` };
    const latest = parseRelease(await res.json());
    return latest ? { checkedAt, result: 'ok', latest } : { checkedAt, result: 'unavailable', message: 'The latest release has no version tag.' };
  } catch (e) {
    return { checkedAt, result: 'error', message: (e as Error).message };
  }
}

const file = (dir: string) => path.join(dir, 'updates.json');

export async function readUpdateCheck(dir: string): Promise<UpdateCheck | null> {
  try {
    return JSON.parse(await fs.readFile(file(dir), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The last check, asking GitHub again when it's older than a day (or failed over an hour ago). Off: nothing is asked
 * and null comes back. `now` (Check now on the Overview): asks unless the last check is under a minute old.
 */
export async function checkForUpdates(dir: string, enabled: boolean, now: Date, fetchImpl?: typeof fetch, checkNow = false): Promise<UpdateCheck | null> {
  if (!enabled) return null;
  // Never from the test runner, unless a test gives its own requests.
  if (!fetchImpl && process.env.NODE_TEST_CONTEXT) return null;
  const last = await readUpdateCheck(dir);
  const age = last ? now.getTime() - new Date(last.checkedAt).getTime() : Infinity;
  const due = !last || last.format !== CHECK_FORMAT || !(age >= 0) || age > CHECK_EVERY_MS || (last.result === 'error' && age > 3_600_000) || (checkNow && age > CHECK_NOW_MIN_MS);
  if (!due) return last;
  const next: UpdateCheck = { ...(await fetchLatest(now, fetchImpl)), format: CHECK_FORMAT };
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(file(dir), JSON.stringify(next, null, 1) + '\n');
  return next;
}

/** What's newer than what's installed: the PC, and the phone app (when its version is known). */
export function availableUpdates(check: UpdateCheck | null, pcVersion: string, phoneVersion?: string): { pc?: ReleaseInfo; phone?: ReleaseInfo } {
  const latest = check?.result === 'ok' ? check.latest : undefined;
  if (!latest) return {};
  return {
    ...(latest.setupUrl && compareVersions(latest.version, pcVersion) > 0 ? { pc: latest } : {}),
    ...(latest.apkUrl && latest.apkVersion && phoneVersion && /^\d/.test(phoneVersion) && compareVersions(latest.apkVersion, phoneVersion) > 0 ? { phone: latest } : {}),
  };
}
