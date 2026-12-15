// SPDX-License-Identifier: GPL-3.0-or-later
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';
import { format } from 'node:util';

export interface Log {
  info(msg: string): void;
  warn(msg: string): void;
}

const MAX_SIZE = 1024 * 1024;

export const logPath = (dir: string) => path.join(dir, 'notesbook-os.log');

/** Appends one line to notesbook-os.log in `dir` (kept under ~1 MB, plus one .old file). Never throws. */
export function appendToLog(dir: string, level: string, msg: string): void {
  const file = logPath(dir);
  try {
    mkdirSync(dir, { recursive: true });
    if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_SIZE) renameSync(file, file + '.old');
    appendFileSync(file, `${new Date().toISOString()} ${level} ${msg}\n`, 'utf8');
  } catch {
    // Logging must never stop a refresh.
  }
}

/** Set when running in the background: console output goes to the log file instead. */
let consoleDir: string | null = null;

/**
 * Background mode: everything printed with console.* goes to the log file in `dir`.
 * Can be called again to point it at another folder (once the settings are read).
 */
export function sendConsoleToLog(dir: string): void {
  consoleDir = dir;
  const to = (level: string) => (...args: unknown[]) => appendToLog(consoleDir!, level, format(...args));
  console.log = console.info = to('INFO');
  console.warn = to('WARN');
  console.error = to('ERROR');
}

/** Whether console output goes to the log file (the service in the background), not to a terminal. */
export const consoleGoesToLog = (): boolean => consoleDir !== null;

/** Logs to notesbook-os.log in the state folder, and to the console unless running in the background. */
export function fileLog(dir: string): Log {
  const write = (level: string, msg: string) => {
    appendToLog(dir, level, msg);
    if (consoleDir === null) (level === 'WARN' ? console.warn : console.log)(`${new Date().toISOString()} ${level} ${msg}`);
  };
  return { info: (m) => write('INFO', m), warn: (m) => write('WARN', m) };
}
