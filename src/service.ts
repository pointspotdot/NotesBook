// SPDX-License-Identifier: GPL-3.0-or-later
// The long-running service ("run"): one instance at a time, a refresh every few minutes,
// the control connection for the tray icon and startup:*, and the tray icon itself.

import { checkForUpdates, PC_VERSION } from './updates.ts';
import { isInstalled, readUpdateResult, startUpdate } from './updater.ts';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { accountState } from './accounts.ts';
import { attentionItems, attentionLevel, phoneAttention, readAttentionInputs } from './attention.ts';
import { backupDue, makeBackup, readBackups } from './backup.ts';
import { type DaySummary, morningSummary } from './morning.ts';
import { type Config, NOTES_IN, reloadConfig, THEMES } from './config.ts';
import { type ServiceStatus, serviceAnswers, startControl } from './control.ts';
import { exportSettings } from './settings/transfer.ts';
import { localDate } from './dates.ts';
import { lockHolder, processExists, tryLock } from './lock.ts';
import { scopesFor, type TokenInfo, tokenInfo } from './google/oauth.ts';
import { type Log, logPath } from './log.ts';
import { HomeAddress } from './settings/homeAddress.ts';
import { type PageDeps, REPO, SettingsPage } from './settings/server.ts';
import { checkVault } from './settings/vaultCheck.ts';
import { VaultIO } from './vault/io.ts';
import { createCaptureNote } from './capture.ts';
import { writeNotesbookFile } from './vault/notesbookFile.ts';
import { writeSectionColours } from './sectionColours.ts';
import { obsidianRunning } from './settings/phone.ts';
import { dailyNotePath } from './vault/layout.ts';
import { obsidianUri, vaultUri } from './vault/obsidianUri.ts';
import { vaultFile } from './vault/roles.ts';
import type { AgendaDay } from './agenda.ts';
import { readToday } from './today.ts';
import { type WindowLanguage, windowLanguage } from './notebook.ts';
import { forTray, noticesIn } from './trayWords.ts';

export interface RefreshResult {
  warnings: string[];
  needsSignIn: string[];
  /** Google couldn't be read (no internet, for example): the next refresh comes sooner. */
  offline?: boolean;
  /** What's on today, as the refresh read it (for the morning summary); left out when Google couldn't be read. */
  today?: DaySummary;
  /** The day's events and tasks, as the agenda has them (for the Today screen); left out when Google couldn't be read. */
  day?: AgendaDay;
}

/**
 * Minutes until the next refresh. After a failed one (Google unreachable, or the refresh itself failed: the vault
 * folder not there yet, for example), sooner: 1, 2, 4… minutes, never later than the usual interval.
 */
export function nextRefreshMinutes(refreshMinutes: number, failuresInARow: number): number {
  if (failuresInARow <= 0) return refreshMinutes;
  return Math.min(refreshMinutes, 2 ** Math.min(failuresInARow - 1, 10));
}

export interface ServiceOptions {
  configPath: string;
  config: Config;
  /** Extra check for reloaded settings (e.g. --dev). */
  check?: (c: Config) => void;
  /** Started at login: a second start only logs and exits. */
  background: boolean;
  log: Log;
  refresh: (config: Config, warnings: string[]) => Promise<RefreshResult>;
  /** `open`: opens Google's page; without it, the browser does. */
  signIn: (config: Config, account: string, open?: (url: string) => void) => Promise<void>;
  startTray: (config: Config) => void;
  /** Called after a clean stop (Quit in the tray, startup:stop, Ctrl+C). */
  exit: () => void;
  /** Starts a new service (Restart NotesBook in the tray), called after this one stopped and before exit. */
  restart?: () => void;
  /** When NotesBook's files last changed (launch.ts codeStamp); missing: not watched. */
  codeStamp?: () => number;
  /** Turns the notebook on (notebook.ts), while it's being tried out. */
  notebook?: boolean;
  /** Changes nothing in the vault or the settings (scripts/read-only.ts). `refresh` must not either. */
  readOnly?: boolean;
  /** With `readOnly`: the notes can be written in the notebook. Everything else stays as it is. */
  writeNotes?: boolean;
  /** For tests: the settings page's Google calls, repo and docs folders. */
  page?: Partial<Pick<PageDeps, 'google' | 'accounts' | 'obsidian' | 'repo' | 'docsDir' | 'now'>>;
  /** For tests: what's known about an account's sign-in. */
  tokenInfo?: (account: string) => Promise<TokenInfo>;
  /** For tests: the clock, and the vault check (run at most once an hour). */
  now?: () => Date;
  /** Overridable in tests: the update check's requests (updates.ts). */
  fetch?: typeof fetch;
  vaultCheck?: (config: Config) => Promise<{ status: string; title: string }[]>;
}

export interface RunningService {
  status: ServiceStatus;
  stop: () => Promise<void>;
  /** Resolves after each refresh (for tests). */
  refreshed: () => Promise<void>;
  /** A new single-use link to the settings page. */
  pageUrl: (page?: '/' | '/notebook') => string;
}

/** Is `pid` a running notesbook-os? A lock younger than a minute is trusted (the instance may still be starting). */
export const isRunningInstance = (dir: string) => async (pid: number, ageMs: number) =>
  processExists(pid) && (ageMs < 60_000 || (await serviceAnswers(dir, pid)));

/** Obsidian link to the Home note (a Folders and notes role). */
const homeUri = (config: Config) => obsidianUri(config.vaultPath, vaultFile(config.vaultPath, config.vault.homeNote));

/** Starts the service, or returns null if another instance is already running. */
export async function startService(o: ServiceOptions): Promise<RunningService | null> {
  let config = o.config;
  const dir = config.stateDir;
  const release = await tryLock(dir, { isAlive: isRunningInstance(dir) });
  if (!release) {
    const msg = `Not started: NotesBook is already running (pid ${await lockHolder(dir)}).`;
    if (o.background) {
      o.log.info(msg);
      return null;
    }
    throw new Error(`${msg} Stop it with: npm run startup:stop`);
  }

  await notePreviousRun(dir, o.log);

  const today = () => dailyNotePath(config, localDate(new Date()));
  const status: ServiceStatus = {
    pid: process.pid,
    startedAt: new Date().toISOString(),
    lastRefresh: null,
    lastError: null,
    warnings: [],
    needsSignIn: [],
    accounts: config.accounts.map((a) => a.key),
    accountStates: [],
    todayNoteUri: obsidianUri(config.vaultPath, today()),
    homeNoteUri: homeUri(config),
    logPath: logPath(dir),
    tray: config.tray,
    theme: config.theme,
    attention: [],
    attentionLevel: null,
    balloons: config.notifications.balloons,
    version: PC_VERSION,
    ...(o.notebook ? { notebook: true, notesIn: config.notesIn, vaultUri: vaultUri(config.vaultPath) } : {}),
  };

  // The tray speaks the notebook's language. Read again each time the tray asks, for its next question.
  let language: WindowLanguage = 'en';
  const readLanguage = async () => {
    if (o.notebook) language = await windowLanguage(dir).catch(() => language);
  };
  await readLanguage();
  // The theme too, and where the notes are read: the settings are read again only when their file changed.
  let themeFrom = 0;
  const readTheme = async () => {
    const { mtimeMs } = await fs.stat(o.configPath);
    if (mtimeMs === themeFrom) return;
    const { theme, notesIn } = JSON.parse(await fs.readFile(o.configPath, 'utf8'));
    themeFrom = mtimeMs;
    status.theme = THEMES.includes(theme) ? theme : 'system';
    if (o.notebook) status.notesIn = NOTES_IN.includes(notesIn) ? notesIn : 'notesbook';
  };
  /** The day's events and tasks, from the last refresh that could read Google (the Today screen). */
  let agendaDay: AgendaDay | undefined;
  let wake = () => {};
  let stopped = false;
  const refreshWaiters: (() => void)[] = [];
  const signIn = (account: string, open?: (url: string) => void): boolean => {
    if (o.readOnly) return false;
    // The settings as they are now: an account may have just been added on the settings page.
    const current = reloadConfig(o.configPath, config, o.check).config;
    if (!current.accounts.some((a) => a.key === account)) return false;
    o.log.info(`Signing in account "${account}" (requested from the tray icon or the settings page)`);
    o.signIn(current, account, open).then(
      () => wake(),
      (e) => {
        o.log.warn(`Sign-in of "${account}" failed: ${(e as Error).message}`);
        wake(); // a sign-in with a permission left out still saved the token: show its state
      },
    );
    return true;
  };
  // A refresh and a move of the vault's folders never run together: the refresh would write in the old folder.
  let busy: Promise<unknown> = Promise.resolve();
  const hold = async (): Promise<() => void> => {
    const before = busy;
    let free = () => {};
    busy = new Promise<void>((done) => { free = done; });
    await before;
    return free;
  };
  const home = o.notebook && !o.readOnly ? new HomeAddress(dir) : undefined;
  const page = new SettingsPage({
    home,
    alone: async (job) => {
      const free = await hold();
      try {
        return await job();
      } finally {
        config = reloadConfig(o.configPath, config, o.check).config;
        free();
        wake();
      }
    },
    notebook: o.notebook,
    readOnly: o.readOnly,
    writeNotes: o.writeNotes,
    configPath: o.configPath,
    status: () => status,
    signIn,
    refresh: () => wake(),
    today: (date) => readToday({ config, io: new VaultIO(Boolean(o.readOnly), (m) => o.log.info(m)), log: o.log }, agendaDay, now(), Boolean(o.readOnly), date),
    update: {
      installed: () => isInstalled(REPO),
      start: (release) => startUpdate({ release, appDir: REPO, stateDir: dir, from: PC_VERSION, log: (m) => o.log.info(m) }, o.fetch),
      lastResult: () => readUpdateResult(dir),
      checkNow: async () => {
        await checkForUpdates(config.stateDir, config.notifications.updateChecks !== false, now(), o.fetch, true);
        await updateAttention(); // the blue dot and the Overview, from the new check
      },
    },
    ...o.page,
  });
  const readTokenInfo = o.tokenInfo ?? tokenInfo;
  const updateAccountStates = async () => {
    status.accountStates = await Promise.all(
      config.accounts.map(async (a) => {
        const info = await readTokenInfo(a.key).catch((): TokenInfo => ({ signedIn: false }));
        return { key: a.key, state: accountState(a.key, info, status.needsSignIn.includes(a.key), undefined, scopesFor(a)).state };
      }),
    );
  };
  /** What's on today, from the last refresh that could read Google. */
  let dayRead: DaySummary | undefined;
  // The vault check reads every note: once an hour is plenty (and again when the settings change).
  let vaultChecked: { at: number; settings: string; problems: string[] } | null = null;
  const now = o.now ?? (() => new Date());
  const updateAttention = async () => {
    const t = now();
    let vaultProblems: string[] | undefined;
    if (!config.notifications.off.includes('vaultCheck')) {
      const settings = JSON.stringify({ ...config, oauth: undefined });
      if (!vaultChecked || vaultChecked.settings !== settings || t.getTime() - vaultChecked.at > 3_600_000) {
        const items = await (o.vaultCheck ?? checkVault)(config).catch(() => null);
        vaultChecked = { at: t.getTime(), settings, problems: items ? items.filter((i) => i.status === 'warn').map((i) => i.title) : [] };
      }
      vaultProblems = vaultChecked.problems;
    }
    const { updateCheck = null, ...inputs } = await readAttentionInputs(config, t, o.fetch, (m) => o.log.warn(m)).catch(() => ({ updateCheck: null }));
    status.updates = updateCheck;
    const items = attentionItems({ lastError: status.lastError, warnings: status.warnings, accountStates: status.accountStates, vaultProblems, off: config.notifications.off, ...inputs });
    status.attention = items.map((i) => ('note' in i.open ? { ...i, uri: obsidianUri(config.vaultPath, vaultFile(config.vaultPath, i.open.note)) } : i));
    status.attentionLevel = attentionLevel(items);
    status.balloons = config.notifications.balloons;
    // The phone app lists them too, and notifies for some (NotesBook.json goes to the phone with the vault), in the
    // notebook's language, as the app is.
    if (!o.readOnly && !status.lastError && existsSync(config.vaultPath)) {
      await writeNotesbookFile(config, new VaultIO(false, (m) => o.log.info(m)), phoneAttention(noticesIn(items, await windowLanguage(dir).catch(() => 'en' as const)))).catch((e) =>
        o.log.warn(`Could not write NotesBook.json: ${(e as Error).message}`),
      );
      await writeSectionColours(config, o.page?.obsidian ?? { running: obsidianRunning }).catch((e) => o.log.warn(`Could not write the sections' colours for Obsidian: ${(e as Error).message}`));
    }
  };

  // NotesBook's own files, changed under it (a git pull): the old code keeps running until a restart, so the tray
  // offers one. Looked at when the tray asks, at most once a minute.
  const clock = () => (o.now ? o.now().getTime() : Date.now());
  const startStamp = o.codeStamp?.();
  let stampAt = clock();
  const watchFiles = () => {
    if (startStamp === undefined || status.filesChanged || clock() - stampAt < 60_000) return;
    stampAt = clock();
    try {
      if (o.codeStamp!() > startStamp) {
        status.filesChanged = true;
        o.log.info("NotesBook's files changed since it started: Restart NotesBook (tray menu) runs the new ones.");
      }
    } catch {}
  };

  const control = await startControl(
    dir,
    {
      status: () => (watchFiles(), void readLanguage(), void readTheme().catch(() => {}), forTray(status, language)),
      refresh: () => wake(),
      signIn,
      quit: () => void stop().then(o.exit),
      ...(o.restart ? { restart: () => void stop().then(() => (o.log.info('Restarting.'), o.restart!(), o.exit())) } : {}),
      capture: async (input) => {
        if (o.readOnly) return { error: 'This notebook only reads.' };
        const made = await createCaptureNote(config, new VaultIO(false, (m) => o.log.info(m)), input, o.now ? o.now() : new Date());
        if (made === null) return { error: 'The note could not be made.' };
        o.log.info(`${made.what.endsWith('there already') ? 'Opened' : 'Made'} ${made.rel} (${made.what}), from the tray`);
        // A new media note gets its card at once, not at the next refresh.
        if (made.what === 'a media note') wake();
        return { uri: obsidianUri(config.vaultPath, vaultFile(config.vaultPath, made.rel)), note: made.rel };
      },
    },
    page,
  );

  await home?.start((req, res) => void page.handle(req, res).catch(() => (res.headersSent ? res.destroy() : res.writeHead(500).end())))
    .catch((e) => o.log.warn(`The notebook's own address is off: ${(e as Error).message}`));

  // The vault's copy of the day, beside the refreshes: a large vault may take minutes the first time.
  let backingUp: Promise<void> | undefined;
  const backUp = async () => {
    if (o.readOnly || backingUp || stopped || status.lastError || !backupDue(config, await readBackups(dir), now())) return;
    backingUp = makeBackup(config, now(), o.log, () => stopped, () => exportSettings(o.configPath, { stateDir: dir, now: now() }))
      .then(() => updateAttention()).catch((e) => o.log.warn(`Backup: ${(e as Error).message}`)).finally(() => (backingUp = undefined));
  };

  const writeStatus = (extra: object = {}) =>
    fs.writeFile(statusPath(dir), JSON.stringify({ ...status, ...extra }, null, 1)).catch(() => {});

  const stop = async () => {
    if (stopped) return;
    stopped = true;
    wake();
    await backingUp;
    await home?.close().catch(() => {});
    await control.close().catch(() => {});
    // A clean stop: the tray icon sees stoppedAt and closes (after a crash it stays, red).
    await writeStatus({ stoppedAt: new Date().toISOString() });
    await release();
    o.log.info(`Stopped (pid ${process.pid}).`);
  };

  await writeStatus(); // before the tray starts, so it doesn't read an old stoppedAt
  if (config.tray) o.startTray(config);

  void (async () => {
    let failures = 0;
    if (o.notebook && !o.readOnly) {
      await page.notebook.finishMove(config, o.configPath).then(
        (done) => done && o.log.info(`Finished moving a folder to "${done.folder}".`),
        (e) => o.log.warn(`A folder's move could not be finished: ${(e as Error).message}`),
      );
    }
    while (!stopped) {
      const free = await hold();
      if (o.notebook && !o.readOnly) await page.notebook.phoneMoves(o.configPath, now(), o.log).catch((e) => o.log.warn(`What the phone asked for its notes wasn't done: ${(e as Error).message}`));
      // Settings edits take effect on the next refresh; invalid ones keep the last valid settings.
      const reloaded = reloadConfig(o.configPath, config, o.check);
      const trayWasOn = config.tray;
      config = reloaded.config;
      status.tray = config.tray;
      status.accounts = config.accounts.map((a) => a.key);
      status.todayNoteUri = obsidianUri(config.vaultPath, today());
      status.homeNoteUri = homeUri(config);
      if (o.notebook) status.vaultUri = vaultUri(config.vaultPath);
      if (config.tray && !trayWasOn) o.startTray(config);
      try {
        const r = await o.refresh(config, reloaded.warning ? [reloaded.warning] : []);
        status.warnings = r.warnings;
        status.needsSignIn = r.needsSignIn;
        if (r.today) dayRead = r.today;
        if (r.day) agendaDay = r.day;
        status.lastError = null;
        failures = r.offline ? failures + 1 : 0;
      } catch (e) {
        status.lastError = (e as Error).message;
        o.log.warn(`Refresh failed: ${(e as Error).stack ?? e}`);
        failures++;
      }
      await updateAccountStates();
      await updateAttention().catch((e) => o.log.warn(`Attention items: ${(e as Error).message}`));
      free();
      // The morning summary, for the tray: shown once a day (it keeps the ids it showed).
      const attention = status.attention.filter((i) => i.level !== 'blue').length;
      status.morning = morningSummary(config.notifications.morning, now(), dayRead, attention, language);
      status.lastRefresh = new Date().toISOString();
      if (!stopped) await writeStatus();
      await backUp();
      refreshWaiters.splice(0).forEach((r) => r());
      if (stopped) break;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, nextRefreshMinutes(config.refreshMinutes, failures) * 60_000);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
  })();

  return { status, stop, refreshed: () => new Promise((r) => refreshWaiters.push(r)), pageUrl: (p) => page.pageUrl(p) };
}

/** The last status, written after every refresh (read by startup:status when the service isn't running). */
export const statusPath = (dir: string) => path.join(dir, 'status.json');

/**
 * How the previous run ended, from the status file it left: a clean stop writes stoppedAt, so nothing to say. Without
 * it, the process was ended from outside, where it couldn't log: by Windows shutting down (the file was last written
 * before Windows started), or by something else while Windows ran, which is worth a warning. lastWrite is the file's
 * last change: the previous run's last refresh, or its start.
 */
export function previousRunNote(prev: Partial<ServiceStatus> & { stoppedAt?: string }, lastWrite: Date, windowsStarted: Date, pid = process.pid): { level: 'info' | 'warn'; text: string } | null {
  if (!prev.pid || prev.stoppedAt || prev.pid === pid) return null;
  if (lastWrite < windowsStarted) return { level: 'info', text: `The previous run (pid ${prev.pid}) ended with Windows (a shutdown or restart).` };
  return {
    level: 'warn',
    text: `The previous run (pid ${prev.pid}) ended without stopping, while Windows was running: the process was ended ` +
      `from outside, so it couldn't log why. It was last seen at ${lastWrite.toISOString()}` +
      (prev.lastRefresh ? `, after a refresh.` : `, before its first refresh.`),
  };
}

async function notePreviousRun(dir: string, log: Log): Promise<void> {
  try {
    const file = statusPath(dir);
    const [text, stat] = await Promise.all([fs.readFile(file, 'utf8'), fs.stat(file)]);
    const note = previousRunNote(JSON.parse(text), stat.mtime, new Date(Date.now() - os.uptime() * 1000));
    if (note) log[note.level](note.text);
  } catch {} // no status file yet (the first run), or an unreadable one: nothing to say
}
