// SPDX-License-Identifier: GPL-3.0-or-later
// phoneApk.ts
// A new phone app, put where the phone can open it: when the update check finds a newer phone app than the one on the
// phone, the PC downloads it from the GitHub release into the APK folder (OneDrive\NotesBook-os by default), which
// syncs to the phone. The phone app has no internet access of its own, and the phone's browser can leave a download
// pending forever; this way the phone opens a file that's already there.
//
// Only a file that matches the release's SHA-256 (the asset's "digest" on GitHub) is kept: without one, nothing is
// downloaded and the phone gets the link, as before.

import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import type { ReleaseInfo } from './updates.ts';

export interface PhoneApk {
  /** The file in the APK folder. */
  file: string;
  version: string;
}

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

/** The APK file name for a version (the one "Copy the app to OneDrive" uses too). */
export const apkFileName = (version: string) => `NotesBook-${version}.apk`;

/**
 * The release's phone app in `folder`, downloaded and checked if it isn't there yet. Null when it can't be (no folder,
 * no checksum, a failed download or a wrong file: then logged, and the link is used instead). Never throws.
 */
export async function ensurePhoneApk(
  release: Pick<ReleaseInfo, 'apkUrl' | 'apkVersion' | 'apkSha256'>,
  folder: string,
  fetchImpl: typeof fetch = fetch,
  warn: (message: string) => void = () => {},
): Promise<PhoneApk | null> {
  const { apkUrl, apkVersion, apkSha256 } = release;
  if (!folder || !apkUrl || !apkVersion || !apkSha256 || !/^\d+\.\d+\.\d+$/.test(apkVersion) || !apkUrl.startsWith('https://github.com/')) return null;
  const file = path.join(folder, apkFileName(apkVersion));
  try {
    if (existsSync(file) && sha256(await fs.readFile(file)) === apkSha256) return { file, version: apkVersion };
    const res = await fetchImpl(apkUrl, { signal: AbortSignal.timeout(300_000) });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    if (sha256(data) !== apkSha256) throw new Error("the download doesn't match the release's SHA-256: not kept");
    // Written beside it, then renamed: the folder syncs to the phone, which never sees half a file.
    await fs.mkdir(folder, { recursive: true });
    const part = `${file}.part`;
    await fs.writeFile(part, data);
    await fs.rename(part, file);
    return { file, version: apkVersion };
  } catch (e) {
    warn(`Could not put the phone app ${apkVersion} in ${folder}: ${(e as Error).message}`);
    return null;
  }
}

/** The line the phone shows: which file to open, and where (the OneDrive app, when the folder is in OneDrive). */
export function phoneApkText(apk: PhoneApk): string {
  const folder = path.dirname(apk.file);
  const inOneDrive = folder.split(path.sep).some((p) => /^OneDrive\b/i.test(p));
  return `The phone app ${apk.version} is available: on the phone, open ${path.basename(apk.file)} in the ${path.basename(folder)} folder${inOneDrive ? ' of the OneDrive app' : ''}`;
}
