// SPDX-License-Identifier: GPL-3.0-or-later
// The settings page, served by the control server (127.0.0.1 only).
//
// Rules for every request: the Host must be exactly 127.0.0.1:<port> (no DNS-rebinding tricks); a
// session cookie from a page token is needed; requests that change something must come from the page
// itself (Origin http://127.0.0.1:<port>). Responses are never cached and the page can't be framed.

import { LINEAR_KEY, LINEAR_KEYS_PAGE, type LinearApi, LinearAuthError, linearApi, readLinearKey, removeLinearKey, saveLinearKey } from '../linear.ts';
import { compareVersions, PC_VERSION, type ReleaseInfo } from '../updates.ts';
import type { UpdateResult } from '../updater.ts';
import type { ServiceStatus } from '../control.ts';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type AccountState, SCOPE_NAMES, checkAccount } from '../accounts.ts';
import { type Config, THEMES, loadConfig, validateConfig } from '../config.ts';
import type { EventInfo } from '../events.ts';
import { googleApi } from '../google/api.ts';
import { calendarPreview } from './calendarPreview.ts';
import { AuthError } from '../google/errors.ts';
import { accessToken, disconnect, tokenInfo } from '../google/oauth.ts';
import { PageAccess, SESSION_COOKIE } from './access.ts';
import { docTitle, renderMarkdown } from './markdown.ts';
import { screenGuides } from './screenGuides.ts';
import { apkInfo, copyApk, obsidianRunning, phoneFilesLastChange, phoneFilesStuck, readPhoneStatus } from './phone.ts';
import { editSettings, readSettings, saveSettings } from './save.ts';
import { applyFixes, previewFixes } from './fixes.ts';
import { readLogTail } from './logTail.ts';
import { logPath } from '../log.ts';
import { checkVault } from './vaultCheck.ts';
import { applyImport, exportSettings, previewImport, readObsidianSettings } from './transfer.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(here, '..', '..');
const STATIC: Record<string, string> = {
  '/': 'page.html',
  '/page.css': 'page.css',
  '/page.js': 'page.js',
  '/theme.js': 'theme.js',
  // The small logo (made for 16-48 px), from the repository's assets.
  '/favicon.svg': '../../../assets/logo/notesbook-logo-small.svg',
};
/** In setup mode (no settings yet: setup.ts), the setup steps instead of the screens. */
const SETUP_STATIC: Record<string, string> = {
  '/': 'setup.html',
  '/setup.js': 'setup.js',
  '/page.css': 'page.css',
  '/theme.js': 'theme.js',
  '/favicon.svg': STATIC['/favicon.svg'],
};
/** The QR code encoder (vendored, MIT), when it's there. */
const QR_SCRIPT = 'vendor/qrcode.js';
STATIC['/qrcode.js'] = QR_SCRIPT;
SETUP_STATIC['/qrcode.js'] = QR_SCRIPT;
/** The page's modules (static/page/<name>.js), imported by page.js: a plain name only, so nothing else is served. */
const pageModule = (pathname: string) => (/^\/page\/[a-z]+\.js$/.test(pathname) ? pathname.slice(1) : undefined);
const TYPES: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

/** The help pages, in this order: docs/<name>.md. */
export const HELP_DOCS = [
  'getting-started', 'google-setup', 'phone-app', 'settings', 'linear', 'vault-roles-and-habits', 'how-it-works', 'obsidian-settings', 'projects', 'kits', 'troubleshooting',
];

/** What the page shows of the running service. */
export interface ServiceSummary {
  lastRefresh: string | null;
  lastError: string | null;
  warnings: string[];
  needsSignIn: string[];
  /** What needs attention (attention.ts); left out by tests that don't need it. */
  attention?: ServiceStatus['attention'];
  updates?: ServiceStatus['updates'];
}

export interface PageDeps {
  configPath: string;
  /** The running service's last status. */
  status: () => ServiceSummary;
  /** Starts the sign-in in the browser; false if there's no such account. */
  signIn: (account: string) => boolean;
  /** Asks the service to refresh now (after an account change). */
  refresh: () => void;
  /** Overridable in tests: an account's state, and disconnecting it (revoke + delete the token). */
  accounts?: {
    check(config: Config, account: string, needsSignIn: boolean): Promise<AccountState>;
    disconnect(account: string): Promise<{ revoked: boolean }>;
  };
  /** Overridable in tests. */
  google?: {
    calendars(config: Config, account: string): Promise<GoogleList>;
    taskLists(config: Config, account: string): Promise<GoogleList>;
    /** A calendar's events between two instants (for the Calendars screen's preview). */
    upcoming?(config: Config, account: string, calendarId: string, from: Date, to: Date): Promise<EventInfo[]>;
  };
  repo?: string;
  docsDir?: string;
  /** Opens a file in its default app (the Log screen's Open log file); overridable in tests. */
  openFile?: (file: string) => void;
  now?: () => Date;
  /** Setup mode (setup.ts): there are no settings yet, and only the setup steps are served. */
  setup?: SetupDeps;
  /** Linear (linear.ts): where its key is kept, and its API; overridable in tests. */
  linear?: { dir?: string; api?: (apiKey: string) => LinearApi };
  /** Update now (updater.ts); left out by tests that don't need it. */
  update?: {
    installed(): boolean;
    start(release: ReleaseInfo): Promise<void>;
    lastResult(): Promise<UpdateResult | null>;
    /** Check now: asks GitHub (unless it was asked a minute ago), and updates the attention items. */
    checkNow?(): Promise<void>;
  };
}

export interface SetupDeps {
  defaults(): Promise<{ vaultPath: string; obsidianVaults: string[]; configPath: string }>;
  inspect(path: unknown): Promise<unknown>;
  save(input: Record<string, unknown>): Promise<{ ok: boolean; errors?: { field: string; message: string }[] }>;
}

export type GoogleList = { items: { id: string; title: string; primary?: boolean }[] } | { error: 'sign-in' | 'permission' | string };

async function googleGet(config: Config, account: string, url: string): Promise<any> {
  const token = await accessToken(config.oauth, account);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 401) throw new AuthError(account, 'sign in again');
  if (res.status === 403) throw Object.assign(new Error('permission'), { permission: true });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

const realAccounts = {
  check: (config: Config, account: string, needsSignIn: boolean) =>
    checkAccount(account, { info: tokenInfo, token: (a, force) => accessToken(config.oauth, a, force) }, needsSignIn),
  disconnect,
};

/** Account keys: letters, digits, - and _; unique ignoring case (they name token files). */
export function checkNewAccountKey(key: unknown, existing: string[]): string | null {
  if (typeof key !== 'string' || !key.trim()) return 'Choose a short key for the account, like "trabalho".';
  if (!/^[A-Za-z0-9_-]+$/.test(key)) return 'The key may only use letters, digits, - and _.';
  if (key.length > 40) return 'The key must be at most 40 characters.';
  if (existing.some((k) => k.toLowerCase() === key.toLowerCase())) return `There is already an account "${key}".`;
  return null;
}

const realGoogle = {
  async calendars(config: Config, account: string): Promise<GoogleList> {
    try {
      const d = await googleGet(config, account, 'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=250');
      return { items: (d.items ?? []).map((c: any) => ({ id: c.id, title: c.summaryOverride ?? c.summary ?? c.id, primary: c.primary === true })) };
    } catch (e) {
      return { error: e instanceof AuthError ? 'sign-in' : (e as any).permission ? 'permission' : (e as Error).message };
    }
  },
  upcoming: (config: Config, account: string, calendarId: string, from: Date, to: Date) => googleApi(config.oauth).upcomingEvents(account, calendarId, from, to),
  async taskLists(config: Config, account: string): Promise<GoogleList> {
    try {
      const d = await googleGet(config, account, 'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=100');
      return { items: (d.items ?? []).map((l: any) => ({ id: l.id, title: l.title ?? '' })) };
    } catch (e) {
      return { error: e instanceof AuthError ? 'sign-in' : (e as any).permission ? 'permission' : (e as Error).message };
    }
  },
};

async function vaultFolders(vault: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(rel: string, depth: number): Promise<void> {
    if (depth > 5) return;
    const entries = await fs.readdir(path.join(vault, rel), { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      const name = e.name.normalize('NFC');
      if (!e.isDirectory() || name.startsWith('.')) continue;
      const child = rel ? `${rel}/${name}` : name;
      out.push(child);
      await walk(child, depth + 1);
    }
  }
  await walk('', 0);
  return out.sort((a, b) => a.localeCompare(b));
}

export class SettingsPage {
  readonly access: PageAccess;
  private port = 0;
  private updating = false;
  private readonly deps: PageDeps;

  constructor(deps: PageDeps, access = new PageAccess()) {
    this.deps = deps;
    this.access = access;
  }

  setPort(port: number): void {
    this.port = port;
  }

  /** The URL the tray opens: a new single-use page token. */
  pageUrl(): string {
    return `http://127.0.0.1:${this.port}/?t=${this.access.issueToken()}`;
  }

  async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const origin = `http://127.0.0.1:${this.port}`;
    const headers = {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    };
    const json = (code: number, body: unknown) => {
      res.writeHead(code, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };
    const denied = () => {
      res.writeHead(403, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('This link has expired or is not valid. Open Settings from the NotesBook tray icon again.');
    };

    if (req.headers.host !== `127.0.0.1:${this.port}`) return denied();
    const url = new URL(req.url ?? '/', origin);

    // A page token from the tray: becomes a session, and the token leaves the address bar.
    const t = url.searchParams.get('t');
    if (req.method === 'GET' && url.pathname === '/' && t) {
      const session = this.access.redeem(t);
      if (!session) return denied();
      res.writeHead(302, { ...headers, Location: '/', 'Set-Cookie': `${SESSION_COOKIE}=${session}; HttpOnly; SameSite=Strict; Path=/` });
      return void res.end();
    }
    if (!this.access.check(req.headers.cookie)) return denied();
    if (req.method !== 'GET' && req.headers.origin !== origin) return denied();

    const file = (this.deps.setup ? SETUP_STATIC : STATIC)[url.pathname] ?? (!this.deps.setup ? pageModule(url.pathname) : undefined);
    if (req.method === 'GET' && file) {
      const body = await fs.readFile(path.join(here, 'static', file)).catch(() => null);
      if (!body) return json(404, { error: 'not found' });
      res.writeHead(200, { ...headers, 'Content-Type': `${TYPES[path.extname(file)]}; charset=utf-8` });
      return void res.end(body);
    }
    if (!url.pathname.startsWith('/api/')) return json(404, { error: 'not found' });
    try {
      if (this.deps.setup) await this.setupApi(this.deps.setup, req, url, json);
      else await this.api(req, url, json);
    } catch (e) {
      json(500, { error: (e as Error).message });
    }
  }

  /** Setup mode's routes: the setup steps, and the help pages. */
  private async setupApi(setup: SetupDeps, req: http.IncomingMessage, url: URL, json: (code: number, body: unknown) => void): Promise<void> {
    const route = `${req.method} ${url.pathname}`;
    const body = req.method === 'POST' ? await readBody(req) : null;
    if (route === 'GET /api/setup') return json(200, { ...(await setup.defaults()), version: PC_VERSION });
    if (route === 'POST /api/setup/vault') return json(200, await setup.inspect(body?.path));
    if (route === 'POST /api/setup/save') {
      const r = await setup.save(body ?? {});
      return json(r.ok ? 200 : 400, r);
    }
    if (route === 'GET /api/help') return json(200, await this.helpDocs());
    return json(404, { error: 'not found' });
  }

  /** The guides in docs/ (those in HELP_DOCS that are there), by name. */
  private async helpSources(): Promise<Map<string, { md: string; title: string }>> {
    const dir = this.deps.docsDir ?? path.join(REPO, 'docs');
    const docs = new Map<string, { md: string; title: string }>();
    for (const name of HELP_DOCS) {
      const md = await fs.readFile(path.join(dir, `${name}.md`), 'utf8').catch(() => null);
      if (md !== null) docs.set(name, { md, title: docTitle(md, name) });
    }
    return docs;
  }

  private async helpDocs() {
    return [...(await this.helpSources())].map(([name, d]) => ({ name, title: d.title, html: renderMarkdown(d.md) }));
  }

  private async api(req: http.IncomingMessage, url: URL, json: (code: number, body: unknown) => void): Promise<void> {
    const { deps } = this;
    const route = `${req.method} ${url.pathname}`;
    // An import's file has the plugins' settings in it: it may be bigger than other requests.
    const body = req.method === 'POST' ? await readBody(req, url.pathname.startsWith('/api/settings/import') ? 10_000_000 : 1_000_000) : null;
    const config = () => loadConfig(deps.configPath);
    const google = deps.google ?? realGoogle;
    const accounts = deps.accounts ?? realAccounts;
    const now = (deps.now ?? (() => new Date()))();

    switch (true) {
      case route === 'GET /api/settings':
        return json(200, await readSettings(deps.configPath));
      case route === 'POST /api/settings': {
        const r = await saveSettings(deps.configPath, body ?? {});
        return json(r.ok ? 200 : (r as any).conflict ? 409 : 400, r);
      }
      case route === 'POST /api/settings/export':
        // The client secret only when asked for (a POST: only the page itself can ask).
        return json(200, await exportSettings(deps.configPath, { includeClientSecret: body?.includeClientSecret === true, now }));
      case route === 'POST /api/settings/import/preview': {
        const r = await previewImport(deps.configPath, body?.file);
        return json('error' in r ? 400 : 200, r);
      }
      case route === 'POST /api/settings/import': {
        const r = await applyImport(deps.configPath, body?.file, String(body?.version ?? ''));
        if (r.ok) deps.refresh();
        return json(r.ok ? 200 : (r as any).conflict ? 409 : 400, r);
      }
      case route === 'GET /api/obsidian':
        return json(200, await readObsidianSettings(config().vaultPath));
      case route === 'POST /api/theme': {
        if (!THEMES.includes(body?.theme)) return json(400, { error: 'unknown theme' });
        const r = await editSettings(deps.configPath, (raw) => void (raw.theme = body.theme));
        return json(r.ok ? 200 : 400, r);
      }
      case route === 'GET /api/status': {
        const st = deps.status();
        return json(200, {
          lastRefresh: st.lastRefresh, lastError: st.lastError, warnings: st.warnings, attention: st.attention ?? [], version: PC_VERSION, updates: st.updates ?? null,
          installed: deps.update?.installed() ?? false,
          lastUpdate: (await deps.update?.lastResult()) ?? null,
        });
      }
      case route === 'POST /api/updates/check': {
        if (!deps.update?.checkNow) return json(404, { error: 'not found' });
        if (config().notifications.updateChecks === false) return json(400, { error: 'Update checks are off: turn them on under Notifications.' });
        await deps.update.checkNow();
        return json(200, { updates: deps.status().updates ?? null });
      }
      case route === 'POST /api/update': {
        // Only the release the last check found, and only when it's newer than this version.
        const st = deps.status().updates;
        const latest = st?.result === 'ok' ? st.latest : undefined;
        if (!deps.update || !deps.update.installed()) return json(400, { error: 'This copy runs from the repository, not from the installer: update it with git pull.' });
        if (!latest?.setupUrl || compareVersions(latest.version, PC_VERSION) <= 0) return json(400, { error: 'There is no newer version to install.' });
        if (body?.version !== latest.version) return json(409, { error: 'The available version has changed: reload the page.' });
        if (this.updating) return json(409, { error: 'The update is already under way.' });
        this.updating = true;
        try {
          await deps.update.start(latest);
          return json(202, { ok: true, version: latest.version });
        } catch (e) {
          this.updating = false;
          return json(500, { error: (e as Error).message });
        }
      }
      // Linear: its API key, kept on this PC only (never in the settings, so never in an export or the vault).
      case route === 'GET /api/linear': {
        const key = await readLinearKey(deps.linear?.dir);
        if (!key) return json(200, { connected: false, keysPage: LINEAR_KEYS_PAGE });
        try {
          const viewer = await (deps.linear?.api ?? linearApi)(key).viewer();
          return json(200, { connected: true, state: 'connected', viewer, keysPage: LINEAR_KEYS_PAGE });
        } catch (e) {
          return json(200, { connected: true, state: e instanceof LinearAuthError ? 'refused' : 'unknown', error: (e as Error).message, keysPage: LINEAR_KEYS_PAGE });
        }
      }
      case route === 'POST /api/linear': {
        const key = String(body?.apiKey ?? '').trim();
        if (!LINEAR_KEY.test(key)) {
          return json(400, { ok: false, errors: [{ field: 'linearKey', message: 'A Linear API key starts with lin_api_, followed by letters and digits.' }] });
        }
        // Tried first: a key Linear refuses is never saved.
        let viewer;
        try {
          viewer = await (deps.linear?.api ?? linearApi)(key).viewer();
        } catch (e) {
          const message = e instanceof LinearAuthError ? 'Linear refused this key: check it, or make a new one.' : (e as Error).message;
          return json(400, { ok: false, errors: [{ field: 'linearKey', message }] });
        }
        await saveLinearKey(key, deps.linear?.dir);
        deps.refresh();
        return json(200, { ok: true, viewer });
      }
      case route === 'POST /api/linear/remove': {
        await removeLinearKey(deps.linear?.dir);
        deps.refresh();
        return json(200, { ok: true });
      }
      case route === 'GET /api/accounts': {
        const c = config();
        const needs = deps.status().needsSignIn;
        const states = await Promise.all(c.accounts.map((a) => accounts.check(c, a.key, needs.includes(a.key))));
        return json(200, c.accounts.map((a, i) => ({
          ...states[i],
          email: a.email ?? null,
          taskSync: a.taskSync,
          missingNames: states[i].missing?.map((m) => SCOPE_NAMES[m] ?? m),
        })));
      }
      case route === 'POST /api/accounts/add': {
        const key = body?.key;
        const problem = checkNewAccountKey(key, config().accounts.map((a) => a.key));
        if (problem) return json(400, { ok: false, errors: [{ field: 'newAccount', message: problem }] });
        const r = await editSettings(deps.configPath, (raw) => {
          raw.accounts = [...(raw.accounts ?? []), { key, taskSync: false, calendars: [] }];
        });
        if (!r.ok) return json(400, r);
        return json(200, { ok: true, signingIn: deps.signIn(key) });
      }
      case route === 'GET /api/accounts/usage': {
        const c = config();
        const key = url.searchParams.get('account') ?? '';
        const acc = c.accounts.find((a) => a.key === key);
        if (!acc) return json(404, { error: 'unknown account' });
        return json(200, {
          calendars: acc.calendars.map((cal) => cal.name),
          taskLists: c.taskLists.filter((l) => l.account === key).map((l) => l.note),
          onlyAccount: c.accounts.length === 1,
        });
      }
      case route === 'POST /api/accounts/remove': {
        const key = body?.key;
        const c = config();
        if (!c.accounts.some((a) => a.key === key)) return json(404, { error: 'unknown account' });
        if (c.accounts.length === 1) return json(400, { ok: false, errors: [{ field: '', message: "The only account can't be removed: add another one first." }] });
        // Its settings first (if they can't be saved, nothing else happens), then its sign-in.
        const r = await editSettings(deps.configPath, (raw) => {
          raw.accounts = (raw.accounts ?? []).filter((a: any) => a?.key !== key);
          raw.taskLists = (raw.taskLists ?? []).filter((l: any) => l?.account !== key);
        });
        if (!r.ok) return json(400, r);
        const { revoked } = await accounts.disconnect(key);
        deps.refresh();
        return json(200, { ok: true, revoked });
      }
      case route === 'POST /api/accounts/disconnect': {
        const key = body?.key;
        if (!config().accounts.some((a) => a.key === key)) return json(404, { error: 'unknown account' });
        const { revoked } = await accounts.disconnect(key);
        deps.refresh();
        return json(200, { ok: true, revoked });
      }
      case route === 'GET /api/google': {
        const c = config();
        const account = url.searchParams.get('account') ?? '';
        if (!c.accounts.some((a) => a.key === account)) return json(404, { error: 'unknown account' });
        const [calendars, taskLists] = await Promise.all([google.calendars(c, account), google.taskLists(c, account)]);
        return json(200, { calendars, taskLists });
      }
      case route === 'POST /api/calendars/preview': {
        // The Calendars screen's preview, of what it would save: where each of the next 14 days' events would get its note.
        const raw = JSON.parse(await fs.readFile(deps.configPath, 'utf8'));
        const value = body?.calendars ?? {};
        for (const a of Array.isArray(raw.accounts) ? raw.accounts : []) if (Array.isArray(value[a.key])) a.calendars = value[a.key];
        const v = validateConfig(raw);
        if (!v.config) return json(400, { errors: v.errors });
        const upcoming = google.upcoming ?? realGoogle.upcoming;
        return json(200, await calendarPreview(v.config, (account, id, from, to) => upcoming(v.config!, account, id, from, to), now));
      }
      case route === 'POST /api/signin': {
        const ok = deps.signIn(url.searchParams.get('account') ?? '');
        return json(ok ? 202 : 404, { ok });
      }
      case route === 'GET /api/folders':
        return json(200, await vaultFolders(config().vaultPath));
      case route === 'GET /api/vault-check':
        return json(200, await checkVault(config()));
      case route === 'POST /api/fix/preview':
        return json(200, await previewFixes(config(), strings(body?.ids)));
      case route === 'POST /api/fix/apply': {
        const c = config();
        const r = await applyFixes(c, strings(body?.ids), body?.versions ?? {}, path.join(c.stateDir, 'backups'));
        return json(r.ok ? 200 : 409, r);
      }
      case route === 'GET /api/phone': {
        const c = config();
        const [status, lastChange, running, apk] = await Promise.all([
          readPhoneStatus(c, now, c.phoneStaleHours),
          phoneFilesLastChange(c, now),
          obsidianRunning(),
          apkInfo(deps.repo ?? REPO),
        ]);
        const files = phoneFilesStuck(lastChange, status, now, c.phoneFilesStaleHours);
        return json(200, { status, files, obsidianRunning: running, apk, apkFolder: c.apkFolder, staleHours: c.phoneStaleHours, filesStaleHours: c.phoneFilesStaleHours });
      }
      case route === 'POST /api/apk/copy':
        return json(200, await copyApk(deps.repo ?? REPO, config().apkFolder));
      case route === 'GET /api/log':
        return json(200, await readLogTail(logPath(config().stateDir)));
      case route === 'POST /api/log/open': {
        // Only the log itself, in its default app, like the tray's Open log.
        const file = logPath(config().stateDir);
        if (!(await fs.stat(file).catch(() => null))) return json(404, { error: 'There is no log file yet.' });
        (deps.openFile ?? openInDefaultApp)(file);
        return json(200, { ok: true });
      }
      case route === 'GET /api/help':
        return json(200, await this.helpDocs());
      case route === 'GET /api/help/screens':
        return json(200, screenGuides(await this.helpSources()));
      default:
        return json(404, { error: 'not found' });
    }
  }
}

const openInDefaultApp = (file: string) => void execFile('explorer.exe', [file], { windowsHide: true }, () => {});

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

async function readBody(req: http.IncomingMessage, max = 1_000_000): Promise<any> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > max) throw new Error('request too large');
    chunks.push(c as Buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}
