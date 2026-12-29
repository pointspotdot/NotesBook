// SPDX-License-Identifier: GPL-3.0-or-later
// What needs the user's attention: one list, built after every refresh, that the tray icon (its dot, the items at the
// top of its menu, a balloon for each amber or red one), the settings page and the phone app (through NotesBook.json)
// all show. Each kind can be turned off on the Notifications screen.
//
//   red:   something is broken (the last refresh failed)
//   amber: something needs doing (sign in, a warning in the agenda, the phone's files stuck, the vault check, a habit's
//          streak at risk today)
//   blue:  something is ready (this week's review, a new version)

import { availableUpdates, checkForUpdates, PC_VERSION, type ReleaseInfo, type UpdateCheck } from './updates.ts';
import { backupLate, readBackups } from './backup.ts';
import { ensurePhoneApk, type PhoneApk, phoneApkText } from './phoneApk.ts';
import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import type { Config } from './config.ts';
import { addDays, localDate } from './dates.ts';
import { REVIEW, reviewNote, reviewSunday } from './review.ts';
import { type PhoneFiles, type PhoneStatus, phoneFilesLastChange, phoneFilesStuck, readPhoneStatus } from './settings/phone.ts';
import { vaultFile } from './vault/roles.ts';
import { findSection } from './vault/sections.ts';
import { phoneOnly, STREAK_FROM, type StreakAtRisk, streaksAtRisk, streakWindow } from './streakRisk.ts';

export const ATTENTION_KINDS = ['refreshFailed', 'signIn', 'warnings', 'phoneFiles', 'phoneSync', 'streak', 'review', 'vaultCheck', 'backup', 'update'] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];
export type AttentionLevel = 'blue' | 'amber' | 'red';

/** For the Notifications screen: what each kind is, and its level. */
export const ATTENTION_KIND_INFO: Record<AttentionKind, { label: string; level: AttentionLevel; detail: string }> = {
  refreshFailed: { label: 'The refresh failed', level: 'red', detail: "Nothing was updated: the vault folder is missing, or something unexpected went wrong (it's in the log)." },
  signIn: { label: 'An account needs to sign in', level: 'amber', detail: 'Its sign-in expired or was revoked, or a permission is missing.' },
  warnings: { label: "Warnings in the agenda's status line", level: 'amber', detail: "A calendar or task list that couldn't be read, a template that's missing, and the like." },
  phoneFiles: { label: "The phone's files haven't reached this PC", level: 'amber', detail: 'With background sync on, after the hours set below. The phone app notifies you too.' },
  phoneSync: { label: "The phone app hasn't synced", level: 'amber', detail: 'Its last sync is older than the hours set below.' },
  streak: { label: "A habit's streak is at risk today", level: 'amber', detail: "Late in the day, a habit done some days in a row and not yet today, like \"Read: 12 days in a row, not done yet today\". A habit from the phone waits for the phone's sync of today. Sleep is never at risk: its night is over." },
  review: { label: "This week's review is ready", level: 'blue', detail: 'From the day and hour you chose and through the day after, until its checklist is ticked. The phone app notifies you too.' },
  vaultCheck: { label: 'The vault check found something to fix', level: 'amber', detail: 'Checked once an hour; Vault check on this page shows what, and fixes most of it.' },
  backup: { label: "The vault's backup isn't being made", level: 'amber', detail: 'With a backup folder chosen: the copies have failed for more than two days, or the first one did.' },
  update: { label: 'A new version is available', level: 'blue', detail: "For this PC or the phone app. The check itself is the switch below." },
};

export interface AttentionItem {
  /** Stable while the same thing needs attention: a balloon (and a phone notification) is shown once per id. */
  id: string;
  kind: AttentionKind;
  level: AttentionLevel;
  /** One line, the same every refresh while nothing changes (it goes to the phone in NotesBook.json). */
  text: string;
  /** What clicking it opens: a note (its path in the vault) or a settings page screen. */
  open: { note: string } | { screen: string };
  /** A web page to open instead, on the phone (the new phone app's download). */
  url?: string;
}

export interface NotificationSettings {
  /** The kinds that are turned off. */
  off: AttentionKind[];
  /** Tray balloons for amber and red items. */
  balloons: boolean;
  /** Ask GitHub once a day for a new version (updates.ts). Left out: on. */
  updateChecks?: boolean;
  /** The morning summary's time, "HH:MM" (morning.ts). Left out: no morning summary. */
  morning?: string;
  /** From when a streak at risk is shown, "HH:MM" (streakRisk.ts). Left out: 19:00. */
  streakFrom?: string;
  /** The shortest streak that's shown at risk, in days. Left out: 3. */
  streakDays?: number;
}

export const DEFAULT_NOTIFICATIONS: NotificationSettings = { off: [], balloons: true };

export interface AttentionInput {
  lastError: string | null;
  warnings: string[];
  accountStates: { key: string; state: 'connected' | 'permission' | 'signin' }[];
  phone?: { status: PhoneStatus; files: PhoneFiles; staleHours: number; filesStaleHours: number };
  /** The habits whose streak is at risk now (streakRisk.ts). */
  streaks?: StreakAtRisk[];
  /** This week's review note (path in the vault), when it's there and its checklist isn't all ticked. */
  review?: string;
  /** The vault check's ⚠️ items (titles). */
  vaultProblems?: string[];
  /** The day of the last backup (YYYY-MM-DD) when they fail, '' when there was never one (backupLate). */
  backup?: string;
  /** Newer versions than the ones installed (updates.ts). */
  updates?: { pc?: ReleaseInfo; phone?: ReleaseInfo };
  /** The new phone app, already in the APK folder (phoneApk.ts): the phone opens it from there, not from a link. */
  phoneApk?: PhoneApk | null;
  off: AttentionKind[];
}

const short = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 10);
const hours = (n: number) => `${n} ${n === 1 ? 'hour' : 'hours'}`;
const RANK: Record<AttentionLevel, number> = { red: 0, amber: 1, blue: 2 };

/** The items, most urgent first. */
export function attentionItems(a: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  const add = (kind: AttentionKind, id: string, text: string, open: AttentionItem['open'], url?: string) => {
    if (!a.off.includes(kind)) items.push({ id, kind, level: ATTENTION_KIND_INFO[kind].level, text, open, ...(url ? { url } : {}) });
  };
  if (a.lastError) add('refreshFailed', 'refresh-failed', `The refresh failed: ${a.lastError}`, { screen: 'overview' });
  for (const s of a.accountStates) {
    if (s.state === 'connected') continue;
    add('signIn', `account:${s.key}=${s.state}`, s.state === 'permission' ? `Account "${s.key}" is missing a permission` : `Account "${s.key}" needs to sign in`, { screen: 'accounts' });
  }
  for (const w of a.warnings) add('warnings', `warning:${short(w)}`, w, { screen: 'overview' });
  if (a.phone?.files.stuck) {
    add('phoneFiles', 'phone-files', `The phone's files haven't reached this PC for over ${hours(a.phone.filesStaleHours)}: on the phone, tap Open Home in the NotesBook app`, { screen: 'phone' });
  } else if (a.phone?.status.found && a.phone.status.stale && a.phone.status.background !== false) {
    add('phoneSync', 'phone-sync', `The phone app hasn't synced for over ${hours(a.phone.staleHours)}`, { screen: 'phone' });
  }
  for (const s of a.streaks ?? []) {
    const text = s.needed ? `${s.name}: ${s.days} ${s.days === 1 ? 'week' : 'weeks'} in a row, ${s.needed} more ${s.needed === 1 ? 'day' : 'days'} this week` : `${s.name}: ${s.days} days in a row, not done yet today`;
    add('streak', `streak:${s.note}:${s.name}`, text, { note: s.note });
  }
  if (a.review) add('review', `review:${a.review}`, "This week's review is ready", { note: a.review });
  if (a.vaultProblems?.length) {
    const n = a.vaultProblems.length;
    add('vaultCheck', `vault-check:${short([...a.vaultProblems].sort().join('\n'))}`, `The vault check found ${n} ${n === 1 ? 'thing' : 'things'} to fix`, { screen: 'vault' });
  }
  if (a.backup !== undefined) add('backup', `backup:${a.backup}`, a.backup ? `The last backup of the vault is from ${a.backup}` : 'The vault could not be backed up', { screen: 'general/backup' });
  if (a.updates?.pc) add('update', `update:pc:${a.updates.pc.version}`, `NotesBook ${a.updates.pc.version} is available`, { screen: 'overview' });
  if (a.updates?.phone) {
    const id = `update:phone:${a.updates.phone.apkVersion}`;
    if (a.phoneApk && a.phoneApk.version === a.updates.phone.apkVersion) add('update', id, phoneApkText(a.phoneApk), { screen: 'phone' });
    else add('update', id, `The phone app ${a.updates.phone.apkVersion} is available`, { screen: 'phone' }, a.updates.phone.apkUrl);
  }
  return items.sort((x, y) => RANK[x.level] - RANK[y.level]);
}

/** The tray dot: the most urgent level, or none. */
export const attentionLevel = (items: AttentionItem[]): AttentionLevel | null => items[0]?.level ?? null;

/**
 * This week's review, when it should be shown: from when it's made to the end of the day after the last it's
 * refreshed on (Monday; chosen for Monday, Tuesday), while its note is there with a box still to tick. Returns its path in the vault.
 */
export async function pendingReview(c: Pick<Config, 'vaultPath' | 'vault'> & { language?: Config['language'] }, now: Date): Promise<string | undefined> {
  if (!c.vault.reviewsFolder) return undefined;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59);
  const sunday = reviewSunday(now, c.vault.review) ?? reviewSunday(yesterday, c.vault.review);
  if (!sunday) return undefined;
  const rel = reviewNote(c.vault.reviewsFolder, sunday, c.language);
  const text = await fs.readFile(vaultFile(c.vaultPath, rel), 'utf8').catch(() => null);
  if (text === null) return undefined;
  // The checklist is the user's: the boxes in the service's section (a stalled project's Pause and Finish) don't count.
  const sec = findSection(text, REVIEW);
  const own = sec ? text.slice(0, sec.innerStart) + text.slice(sec.innerEnd) : text;
  return /^\s*(?:>\s*)*[-*] \[ \]/m.test(own) ? rel : undefined;
}

/** Everything attentionItems needs that the service doesn't keep itself: the phone, the review. */
export async function readAttentionInputs(
  c: Config,
  now: Date,
  fetchImpl?: typeof fetch,
  warn?: (message: string) => void,
): Promise<Pick<AttentionInput, 'phone' | 'review' | 'updates' | 'phoneApk' | 'streaks' | 'backup'> & { updateCheck: UpdateCheck | null }> {
  const off = c.notifications.off;
  const updateCheck = await checkForUpdates(c.stateDir, c.notifications.updateChecks !== false, now, fetchImpl);
  const phoneVersion = updateCheck?.latest?.apkUrl && existsSync(c.vaultPath) ? (await readPhoneStatus(c, now, c.phoneStaleHours)).version : undefined;
  const out: Pick<AttentionInput, 'phone' | 'review' | 'updates' | 'phoneApk' | 'streaks' | 'backup'> & { updateCheck: UpdateCheck | null } = { updateCheck, updates: availableUpdates(updateCheck, PC_VERSION, phoneVersion) };
  // A new phone app: into the APK folder, which syncs to the phone (checked against the release's SHA-256).
  if (out.updates?.phone && !c.notifications.off.includes('update')) out.phoneApk = await ensurePhoneApk(out.updates.phone, c.apkFolder, fetchImpl, warn);
  if (!(off.includes('phoneFiles') && off.includes('phoneSync')) && existsSync(c.vaultPath)) {
    const status = await readPhoneStatus(c, now, c.phoneStaleHours);
    const files = phoneFilesStuck(await phoneFilesLastChange(c, now), status, now, c.phoneFilesStaleHours);
    out.phone = { status, files, staleHours: c.phoneStaleHours, filesStaleHours: c.phoneFilesStaleHours };
  }
  if (!off.includes('backup')) out.backup = backupLate(c, await readBackups(c.stateDir), now);
  if (!off.includes('review')) out.review = await pendingReview(c, now);
  if (!off.includes('streak') && existsSync(c.vaultPath) && streakWindow(now, c.notifications.streakFrom ?? STREAK_FROM)) {
    // A habit from the phone only: once the phone has synced today.
    const last = c.habits.some(phoneOnly) ? (await readPhoneStatus(c, now, c.phoneStaleHours)).lastSync : undefined;
    const phoneToday = !!last && !Number.isNaN(new Date(last).getTime()) && localDate(new Date(last)) === localDate(now);
    out.streaks = await streaksAtRisk(c, now, (f) => fs.readFile(f, 'utf8').catch(() => null), phoneToday);
  }
  return out;
}

/** What the phone app gets in NotesBook.json: the items, with a note to open where there is one. */
export const phoneAttention = (items: AttentionItem[]) =>
  items.map((i) => ({ id: i.id, kind: i.kind, level: i.level, text: i.text, ...('note' in i.open ? { note: i.open.note } : {}), ...(i.url ? { url: i.url } : {}) }));
