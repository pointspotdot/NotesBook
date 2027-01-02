// SPDX-License-Identifier: GPL-3.0-or-later
// The local control connection: how the tray icon and `npm run startup:*` talk to the running service.
//
// HTTP on 127.0.0.1 only, on a random port, and the same one at the next start when it's free, so that an open window
// finds the service again (the port is no secret: what lets anyone in is the token, or a session). The port and a random token are written to
// control.json in the state folder (in the user's own profile); every request must send the token
// in the `X-NotesBook-Token` header. Requests from web pages (with an Origin header) are refused.

import type { NotesIn, Theme } from './config.ts';
import type { TrayWords } from './trayWords.ts';
import type { UpdateCheck } from './updates.ts';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AttentionItem, AttentionLevel } from './attention.ts';
import type { SettingsPage } from './settings/server.ts';
import { settingsWindowKey } from './paths.ts';
import { listenLocally } from './localPort.ts';

export interface ServiceStatus {
  pid: number;
  startedAt: string;
  /** When the last refresh finished, if any. */
  lastRefresh: string | null;
  /** The last refresh failed altogether (e.g. the vault folder was missing). */
  lastError: string | null;
  /** The agenda's status line warnings. */
  warnings: string[];
  /** Accounts that must sign in again. */
  needsSignIn: string[];
  /** All account keys. */
  accounts: string[];
  /** Each account's state, for the tray's sign-in menu (see accounts.ts). */
  accountStates: { key: string; state: 'connected' | 'permission' | 'signin' }[];
  /** obsidian:// link to today's note. */
  todayNoteUri: string;
  /** obsidian:// link to the Home note (Folders and notes). */
  homeNoteUri: string;
  logPath: string;
  /** False when the tray icon is turned off in the settings: the tray then closes itself. */
  tray: boolean;
  /** What needs attention (attention.ts), most urgent first, with obsidian:// links for the notes. */
  attention: (AttentionItem & { uri?: string })[];
  /** The most urgent item's level: the tray's dot. */
  attentionLevel: AttentionLevel | null;
  /** Tray balloons for amber and red items (Notifications screen). */
  balloons: boolean;
  /** The last update check (null: turned off, or not done yet). */
  updates?: UpdateCheck | null;
  /** This PC's NotesBook version (the updater waits for the new one to answer). */
  version?: string;
  /** The notebook is on (while it's being tried out): the tray offers Open NotesBook. */
  notebook?: boolean;
  /** The theme set in the settings: the tray's menu follows it. */
  theme?: Theme;
  /** With the notebook: "obsidian" when the notes are read and written there, and the tray opens it. */
  notesIn?: NotesIn;
  /** With the notebook: obsidian:// link to the vault, and the tray's words in the notebook's language (trayWords.ts). */
  vaultUri?: string;
  words?: TrayWords;
  /** NotesBook's files changed since it started (a git pull, say): the tray offers Restart NotesBook. */
  filesChanged?: boolean;
  /** The morning summary to show now (morning.ts): the tray shows it once, as a balloon that opens today's note. */
  morning?: { id: string; text: string };
}

export interface ControlHandlers {
  status(): ServiceStatus;
  refresh(): void;
  signIn(account: string): boolean;
  quit(): void;
  /** Stops, and starts again with the files as they are now. Missing: no /restart. */
  restart?(): void;
  /** A new note in the inbox (the tray's "New note in the inbox"): an Obsidian link to it, and its path in the vault. Missing: no /capture. */
  capture?(input: { title?: string; text?: string }): Promise<{ uri: string; note?: string } | { error: string }>;
}

export interface ControlInfo {
  pid: number;
  port: number;
  token: string;
}

export const controlPath = (dir: string) => path.join(dir, 'control.json');
const portPath = (dir: string) => path.join(dir, 'last-port.txt');
/** The port of the last start; 0 when there is none to go by. */
async function lastPort(dir: string): Promise<number> {
  const port = Number(await fs.readFile(portPath(dir), 'utf8').catch(() => ''));
  return Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : 0;
}
const HEADER = 'x-notesbook-token';

/** Starts the control server and writes control.json. Returns a function that stops it and removes the file. */
/** The control routes; every other path belongs to the settings page (its own rules: see settings/server.ts). */
const CONTROL_ROUTES = new Set(['/status', '/refresh', '/signin', '/quit', '/restart', '/page-token', '/capture']);
/** The largest body /capture takes. */
const MAX_BODY = 256 * 1024;

export async function startControl(
  dir: string,
  handlers: ControlHandlers,
  page?: SettingsPage,
): Promise<{ info: ControlInfo; close: () => Promise<void> }> {
  const token = randomBytes(24).toString('base64url');
  const expected = Buffer.from(token);

  const server = http.createServer((req, res) => {
    const send = (code: number, body?: unknown) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (!CONTROL_ROUTES.has(pathname)) {
      if (!page) return send(403, { error: 'forbidden' });
      page.handle(req, res).catch(() => {
        if (!res.headersSent) send(500, { error: 'error' });
      });
      return;
    }
    const given = Buffer.from(String(req.headers[HEADER] ?? ''));
    if (req.headers.origin !== undefined || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      return send(403, { error: 'forbidden' });
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/status') return send(200, handlers.status());
    if (req.method === 'POST' && url.pathname === '/refresh') {
      handlers.refresh();
      return send(202, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/signin') {
      const ok = handlers.signIn(url.searchParams.get('account') ?? '');
      return send(ok ? 202 : 404, { ok });
    }
    if (req.method === 'POST' && url.pathname === '/quit') {
      send(202, { ok: true });
      setImmediate(() => handlers.quit());
      return;
    }
    if (req.method === 'POST' && url.pathname === '/restart' && handlers.restart) {
      send(202, { ok: true });
      const restart = handlers.restart;
      setImmediate(() => restart());
      return;
    }
    if (req.method === 'POST' && url.pathname === '/capture' && handlers.capture) {
      const capture = handlers.capture;
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY) req.destroy();
        else chunks.push(c);
      });
      req.on('end', () => {
        let input: { title?: unknown; text?: unknown };
        try {
          input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        } catch {
          return send(400, { error: 'not JSON' });
        }
        const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
        capture({ title: str(input?.title), text: str(input?.text) }).then(
          (r) => send('uri' in r ? 200 : 500, r),
          (e) => send(500, { error: (e as Error).message }),
        );
      });
      return;
    }
    // A single-use link to the settings page (asked for by the tray icon or npm run settings), and which settings
    // window is this setup's.
    if (req.method === 'POST' && url.pathname === '/page-token' && page) return send(200, { ...page.link(), windowKey: settingsWindowKey(dir) });
    send(404, { error: 'not found' });
  });
  const info: ControlInfo = { pid: process.pid, port: await listenLocally(server, await lastPort(dir)), token };
  page?.setPort(info.port);

  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(portPath(dir), String(info.port), 'utf8').catch(() => {}); // without it, only another port next time
  await fs.writeFile(controlPath(dir), JSON.stringify(info), { encoding: 'utf8', mode: 0o600 });

  return {
    info,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      // Only remove the file if it is still ours.
      const current = await readControl(dir);
      if (current?.token === token) await fs.rm(controlPath(dir), { force: true });
    },
  };
}

export async function readControl(dir: string): Promise<ControlInfo | null> {
  try {
    return JSON.parse(await fs.readFile(controlPath(dir), 'utf8'));
  } catch {
    return null;
  }
}

/** Calls the running service. Returns null when it doesn't answer (not running, or not this service). */
export async function callService<T = unknown>(dir: string, method: 'GET' | 'POST', route: string, timeoutMs = 3000): Promise<T | null> {
  const c = await readControl(dir);
  if (!c) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${c.port}${route}`, {
      method,
      headers: { 'X-NotesBook-Token': c.token },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const text = await res.text();
    return (text ? JSON.parse(text) : {}) as T;
  } catch {
    return null;
  }
}

/** True if process `pid` is the notesbook-os answering on the control connection. */
export async function serviceAnswers(dir: string, pid: number): Promise<boolean> {
  const status = await callService<ServiceStatus>(dir, 'GET', '/status');
  return status?.pid === pid;
}
