// SPDX-License-Identifier: GPL-3.0-or-later
// The notebook's own address, http://notesbook.localhost: always the same, to keep as a bookmark or as a browser's home
// page. Browsers take every name under .localhost as this PC, so nothing is set up in Windows, and it is served on the
// loopback addresses only, never on the network.
//
// Off until a browser is remembered: only then is a port taken. Port 80 needs no number in the address; when another
// program has it, one of the others is used, and the one first given is the first tried at each start.
//
// A remembered browser has a cookie that lasts, and opens the notebook without a link from the tray. Only the cookie's
// SHA-256 is kept (browsers.json in the state folder): the file doesn't let anyone in.

import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { settingsWindowKey } from '../paths.ts';
import { PageAccess, parseCookies } from './access.ts';

export const HOME_HOST = 'notesbook.localhost';
const PORTS = [80, 31130, 31131];
const DAY = 86_400_000;
/** How long a browser is remembered without being used: also the longest that Chrome keeps a cookie. */
const KEPT_DAYS = 400;
const MOST_BROWSERS = 20;

interface Kept {
  port?: number;
  browsers: { hash: string; used: number }[];
}

const hashOf = (value: string) => createHash('sha256').update(value).digest('hex');

/** Whether a program answers there. One listening on every address wouldn't stop NotesBook from taking its place. */
const answers = (host: string, port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = net.connect({ host, port });
    const done = (yes: boolean) => (socket.destroy(), resolve(yes));
    socket.setTimeout(500, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });

export class HomeAddress {
  /** Where it is served now ("http://notesbook.localhost"); null when it's off. */
  origin: string | null = null;
  private readonly links: PageAccess;
  private readonly file: string;
  private readonly cookie: string;
  private readonly now: () => number;
  private readonly ports: number[];
  private kept: Kept = { browsers: [] };
  private servers: http.Server[] = [];
  private opening: Promise<void> | null = null;
  private writing: Promise<void> = Promise.resolve();
  private handler: http.RequestListener = (_req, res) => void res.writeHead(503).end();

  constructor(dir: string, { ports = PORTS, now = Date.now }: { ports?: number[]; now?: () => number } = {}) {
    this.file = path.join(dir, 'browsers.json');
    // Cookies are shared by all the ports of a name: the example vault's isn't the real one's.
    this.cookie = `nb_browser_${settingsWindowKey(dir)}`;
    this.links = new PageAccess(now);
    this.now = now;
    this.ports = ports;
  }

  /** Reads which browsers are remembered, and serves the address if there are any. */
  async start(handler: http.RequestListener): Promise<void> {
    this.handler = handler;
    const raw = await fs.readFile(this.file, 'utf8').then(JSON.parse).catch(() => null);
    const browsers = Array.isArray(raw?.browsers) ? raw.browsers.filter((b: any) => typeof b?.hash === 'string' && typeof b.used === 'number') : [];
    this.kept = { ...(Number.isInteger(raw?.port) ? { port: raw.port } : {}), browsers: browsers.filter((b: Kept['browsers'][number]) => !this.old(b)) };
    if (this.kept.browsers.length) await this.open();
  }

  /** A link that works once, within a minute, and has the browser it opens in remembered. Turns the address on. */
  async remember(): Promise<string> {
    await this.open();
    return `${this.origin}/notebook?t=${this.links.issueToken()}`;
  }

  /** Remembers the browser that brings a link of remember(): the cookie to give it, or null if the link isn't good. */
  async redeem(token: string): Promise<string | null> {
    if (!this.links.redeem(token)) return null;
    const value = randomBytes(32).toString('base64url');
    this.kept.browsers = [...this.kept.browsers, { hash: hashOf(value), used: this.now() }].slice(-MOST_BROWSERS);
    this.kept.port = Number(new URL(this.origin!).port || 80);
    await this.write();
    return this.cookieOf(value);
  }

  /** The cookie of a remembered browser, to give it again so that it lasts from now; null for any other. */
  check(cookies: string | undefined): string | null {
    const value = parseCookies(cookies)[this.cookie];
    const hash = value ? hashOf(value) : '';
    const browser = this.kept.browsers.find((b) => b.hash === hash);
    if (!browser || this.old(browser)) return null;
    if (this.now() - browser.used > DAY) {
      browser.used = this.now();
      this.write().catch(() => {}); // Kept in memory: written with the next change.
    }
    return this.cookieOf(value);
  }

  /** Forgets every browser and turns the address off. What is being answered still is. */
  async forget(): Promise<void> {
    this.kept = { browsers: [] };
    await this.write();
    this.origin = null;
    for (const s of this.servers.splice(0)) s.close();
  }

  async close(): Promise<void> {
    await this.opening?.catch(() => {});
    this.origin = null;
    await Promise.all(this.servers.splice(0).map((s) => new Promise<void>((done) => (s.close(() => done()), s.closeAllConnections()))));
    await this.writing.catch(() => {});
  }

  private old = (b: { used: number }) => this.now() - b.used > KEPT_DAYS * DAY;
  private cookieOf = (value: string) => `${this.cookie}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${(KEPT_DAYS * DAY) / 1000}`;

  private write(): Promise<void> {
    const text = JSON.stringify(this.kept);
    return (this.writing = this.writing.catch(() => {}).then(async () => {
      await fs.writeFile(`${this.file}.tmp`, text, { encoding: 'utf8', mode: 0o600 });
      await fs.rename(`${this.file}.tmp`, this.file);
    }));
  }

  private open(): Promise<void> {
    if (this.origin) return Promise.resolve();
    return (this.opening ??= this.listen().finally(() => (this.opening = null)));
  }

  private async listen(): Promise<void> {
    for (const port of new Set([...(this.kept.port ? [this.kept.port] : []), ...this.ports])) {
      if ((await Promise.all(['127.0.0.1', '::1'].map((host) => answers(host, port)))).includes(true)) continue;
      const servers: http.Server[] = [];
      try {
        // A browser may try either address first: with only one, another program could be behind the other.
        for (const host of ['127.0.0.1', '::1']) {
          const server = http.createServer((req, res) => this.handler(req, res));
          const there = await new Promise<boolean>((resolve, reject) => {
            server.once('error', (e: NodeJS.ErrnoException) => (host === '::1' && ['EADDRNOTAVAIL', 'EAFNOSUPPORT'].includes(e.code ?? '') ? resolve(false) : reject(e)));
            server.listen(port, host, () => resolve(true));
          });
          if (there) servers.push(server);
        }
      } catch {
        for (const s of servers) s.close();
        continue;
      }
      this.servers = servers;
      this.origin = new URL(`http://${HOME_HOST}:${port}`).origin;
      return;
    }
    throw new Error(`No port is free for http://${HOME_HOST}.`);
  }
}

const WORDS = {
  en: { title: 'This browser isn’t remembered', how: 'To open your notebook here, click the NotesBook icon next to the clock. In it, go to Settings → Appearance and choose “Remember the browser”.', again: 'Try again' },
  pt: { title: 'Este browser não está lembrado', how: 'Para abrires aqui o teu caderno, clica no ícone do NotesBook, ao lado do relógio. Lá dentro, em Definições → Aspeto, escolhe “Lembrar o browser”.', again: 'Tentar outra vez' },
};
const page = (language: string, title: string, head: string, body: string) =>
  `<!DOCTYPE html>\n<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><title>${title}</title>${head}</head><body>${body}</body></html>\n`;

/** What a browser that isn't remembered sees at the address. The link also helps one that is: it sends no cookie when another site's link brought it. */
export const notRemembered = (language: 'en' | 'pt', nonce: string) => {
  const w = WORDS[language];
  return page(language, 'NotesBook', `<style nonce="${nonce}">body{font:18px/1.5 Georgia,serif;max-width:32em;margin:15vh auto;padding:0 1em}</style>`,
    `<h1>${w.title}</h1><p>${w.how}</p><p><a href="/notebook">${w.again}</a></p>`);
};

/** After a link that remembers: the page goes on by itself. A redirect would still count as coming from the page with the button, another site, and the browser would hold the new cookie back. */
export const goOn = () => page('en', 'NotesBook', '<meta http-equiv="refresh" content="0;url=/notebook">', '');
