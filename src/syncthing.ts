// SPDX-License-Identifier: GPL-3.0-or-later
// With Syncthing (vaultSync "syncthing"), each refresh ends by asking the Syncthing on this PC to rescan the vault, so
// what the refresh wrote goes out now instead of at Syncthing's next look. Nothing to set: the address of Syncthing's
// web page, its API key and the folder holding the vault are read from Syncthing's own config.xml. Without it, or
// with no folder holding the vault, nothing is asked.

import { promises as fs } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

export interface SyncthingTarget {
  /** Where Syncthing's REST API is: "http://127.0.0.1:8384". */
  base: string;
  apiKey: string;
  folder: string;
  /** The vault's path inside the folder, with "/"; '' when the folder is the vault. */
  sub: string;
}

/** Where Syncthing keeps config.xml on this PC (its default places), first found first. */
export function syncthingConfigPaths(env: NodeJS.ProcessEnv = process.env): string[] {
  const home = os.homedir();
  return [
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Syncthing', 'config.xml'),
    env.XDG_STATE_HOME ? path.join(env.XDG_STATE_HOME, 'syncthing', 'config.xml') : path.join(home, '.local', 'state', 'syncthing', 'config.xml'),
    path.join(home, '.config', 'syncthing', 'config.xml'),
    path.join(home, 'Library', 'Application Support', 'Syncthing', 'config.xml'),
  ].filter((p): p is string => Boolean(p));
}

const unescape = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e]!);
const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? unescape(m[1]) : undefined;
};
const norm = (p: string, win: boolean) => {
  const n = path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '');
  return win ? n.toLowerCase() : n;
};

/**
 * What to ask for the vault, from config.xml's text: the GUI's address and API key, and the folder that is the vault
 * or holds it (the deepest, when folders nest). Null when the GUI is off, has no key, or no folder holds the vault.
 */
export function syncthingTarget(configXml: string, vaultPath: string, win = process.platform === 'win32'): SyncthingTarget | null {
  const gui = /<gui\b[^>]*>([\s\S]*?)<\/gui>/.exec(configXml);
  if (!gui || attr(gui[0].slice(0, gui[0].indexOf('>') + 1), 'enabled') === 'false') return null;
  const guiTag = gui[0].slice(0, gui[0].indexOf('>') + 1);
  const address = unescape(/<address>([^<]*)<\/address>/.exec(gui[1])?.[1]?.trim() ?? '');
  const apiKey = unescape(/<apikey>([^<]*)<\/apikey>/.exec(gui[1])?.[1]?.trim() ?? '');
  if (!address || !apiKey || address.startsWith('unix:') || address.startsWith('/')) return null;
  // A GUI listening on every address is reached on this PC's own.
  const [, host = '127.0.0.1', port = '8384'] = /^(?:\[?([^\]]*?)\]?):(\d+)$/.exec(address) ?? [];
  const local = !host || host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  const scheme = attr(guiTag, 'tls') === 'true' ? 'https' : 'http';

  const vault = norm(vaultPath, win);
  let best: { folder: string; root: string } | null = null;
  for (const m of configXml.matchAll(/<folder\b[^>]*>/g)) {
    const id = attr(m[0], 'id');
    let dir = attr(m[0], 'path');
    if (!id || !dir) continue;
    if (dir.startsWith('~')) dir = path.join(os.homedir(), dir.slice(1));
    const root = norm(dir, win);
    if ((vault === root || vault.startsWith(`${root}/`)) && (!best || root.length > best.root.length)) best = { folder: id, root };
  }
  if (!best) return null;
  // The sub-path keeps the vault's own spelling (case), cut at the folder's length.
  const original = path.resolve(vaultPath).replace(/\\/g, '/').replace(/\/+$/, '');
  const sub = original.slice(best.root.length).replace(/^\/+/, '');
  return { base: `${scheme}://${local.includes(':') ? `[${local}]` : local}:${port}`, apiKey, folder: best.folder, sub };
}

/** Asks Syncthing to rescan: POST /rest/db/scan. Its own self-signed certificate is accepted (it's on this PC). */
export function requestScan(t: SyncthingTarget, timeoutMs = 10_000): Promise<void> {
  const url = new URL('/rest/db/scan', t.base);
  url.searchParams.set('folder', t.folder);
  if (t.sub) url.searchParams.set('sub', t.sub);
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(url, {
      method: 'POST',
      headers: { 'X-API-Key': t.apiKey },
      timeout: timeoutMs,
      ...(url.protocol === 'https:' ? { rejectUnauthorized: false } : {}),
    }, (res) => {
      res.resume();
      res.on('end', () => (res.statusCode && res.statusCode < 300 ? resolve() : reject(new Error(`Syncthing answered ${res.statusCode}`))));
    });
    req.on('timeout', () => req.destroy(new Error('Syncthing did not answer')));
    req.on('error', reject);
    req.end();
  });
}

let lastProblem: string | null = null;

/**
 * At the end of a refresh: asks the Syncthing on this PC to rescan the vault. A problem is logged once, until it
 * changes or goes away (Syncthing not running is common, and not the refresh's fault).
 */
export async function rescanVault(
  config: { vaultPath: string; vaultSync?: string },
  log: { info: (m: string) => void },
  readFile: (p: string) => Promise<string | null> = (p) => fs.readFile(p, 'utf8').catch(() => null),
  scan: (t: SyncthingTarget) => Promise<void> = requestScan,
): Promise<boolean> {
  if ((config.vaultSync ?? 'syncthing') !== 'syncthing') return false;
  let problem: string | null = null;
  let done = false;
  let xml: string | null = null;
  for (const p of syncthingConfigPaths()) if ((xml = await readFile(p)) !== null) break;
  const target = xml === null ? null : syncthingTarget(xml, config.vaultPath);
  if (!xml) problem = "Syncthing's config.xml not found: the vault isn't rescanned after a refresh";
  else if (!target) problem = "No Syncthing folder holds the vault (or its web page is off): the vault isn't rescanned after a refresh";
  else {
    try {
      await scan(target);
      done = true;
    } catch (e) {
      problem = `Syncthing didn't rescan the vault: ${(e as Error).message}`;
    }
  }
  if (problem !== lastProblem) log.info(problem ?? 'Syncthing rescans the vault after each refresh again');
  lastProblem = problem;
  return done;
}

/** For tests: forget the last problem logged. */
export function resetRescanLog(): void {
  lastProblem = null;
}
