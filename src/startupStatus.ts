// SPDX-License-Identifier: GPL-3.0-or-later
// What `npm run startup:status` reports. Pure: the facts are gathered by scripts/startup.ts.

import type { ServiceStatus } from './control.ts';

/** Written by startup:install next to the state: what the login shortcut starts. */
export interface StartupInfo {
  node: string;
  nodeVersion: string;
  installedAt: string;
}

export interface StartupFacts {
  /** The login shortcut's path, if it exists. */
  shortcut: string | null;
  info: StartupInfo | null;
  nodeExists: boolean;
  /** The running service's answer, or null if none answers. */
  running: ServiceStatus | null;
  /** A process holding the lock without answering (not ours, or stuck). */
  silentLockPid: number | null;
  /** The status written after the last refresh (status.json), when not running. */
  lastStatus: (ServiceStatus & { stoppedAt?: string }) | null;
  logPath: string;
  now: Date;
}

const two = (n: number) => String(n).padStart(2, '0');
function when(iso: string, now: Date): string {
  const d = new Date(iso);
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
  const mins = Math.round((now.getTime() - d.getTime()) / 60_000);
  const ago = mins < 1 ? 'just now' : mins < 120 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`;
  return `${day} (${ago})`;
}

/** The report's lines, and whether anything needs attention. */
export function describeStartup(f: StartupFacts): { lines: string[]; problems: number } {
  const lines: string[] = [];
  let problems = 0;
  const warn = (s: string) => {
    problems++;
    lines.push(`  ! ${s}`);
  };

  if (f.shortcut) lines.push(`Start at login: installed (${f.shortcut})`);
  else lines.push('Start at login: not installed (npm run startup:install)');

  if (f.info) {
    lines.push(`Node: ${f.info.nodeVersion} at ${f.info.node}`);
    if (!f.nodeExists) {
      warn(`That Node no longer exists (fnm version changed?). Run "npm run startup:install" again, or it won't start at login.`);
    }
  } else if (f.shortcut) {
    warn('Installed by an older version: run "npm run startup:install" again.');
  }

  if (f.running) {
    lines.push(`Service: running (pid ${f.running.pid}, since ${when(f.running.startedAt, f.now)})`);
  } else if (f.silentLockPid) {
    warn(
      `Service: process ${f.silentLockPid} holds the lock but doesn't answer: an instance started before an ` +
        `update (stop it and start it again), or a stuck one (taskkill /PID ${f.silentLockPid}).`,
    );
  } else {
    const how = f.lastStatus?.stoppedAt ? `stopped ${when(f.lastStatus.stoppedAt, f.now)}` : 'not running';
    lines.push(`Service: ${how} (npm run startup:start)`);
  }

  const s = f.running ?? f.lastStatus;
  lines.push(`Last refresh: ${s?.lastRefresh ? when(s.lastRefresh, f.now) : 'none yet'}`);
  if (s?.lastError) warn(`Last refresh failed: ${s.lastError}`);
  for (const w of s?.warnings ?? []) warn(`Status line: ${w}`);
  if (f.running) lines.push(`Tray icon: ${f.running.tray ? 'on' : 'off (tray: false in the settings)'}`);
  lines.push(`Log: ${f.logPath}`);
  return { lines, problems };
}
