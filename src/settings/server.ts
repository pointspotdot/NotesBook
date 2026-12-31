// SPDX-License-Identifier: GPL-3.0-or-later
// The settings page, served by the control server (127.0.0.1 only).
//
// Rules for every request: the Host must be exactly 127.0.0.1:<port>, or the notebook's own address when it's on
// (homeAddress.ts), so no DNS-rebinding tricks; a session cookie from a page token is needed, or a remembered
// browser's at that address; requests that change something must come from the page itself (the same Origin). Responses are never cached and the page can't be framed.

import { LINEAR_KEY, LINEAR_KEYS_PAGE, type LinearApi, LinearAuthError, linearApi, readLinearKey, removeLinearKey, saveLinearKey } from '../linear.ts';
import { compareVersions, PC_VERSION, type ReleaseInfo } from '../updates.ts';
import type { UpdateResult } from '../updater.ts';
import type { ServiceStatus } from '../control.ts';
import type { TodayView } from '../today.ts';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, promises as fs, readFileSync } from 'node:fs';
import type http from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type AccountState, SCOPE_NAMES, checkAccount } from '../accounts.ts';
import { vaultUri } from '../vault/obsidianUri.ts';
import { hasObsidian } from '../launch.ts';
import { linearDir } from '../paths.ts';
import { type Config, NOTES_IN, type NotesIn, OPEN_IN, type OpenIn, THEMES, loadConfig, validateConfig } from '../config.ts';
import type { EventInfo } from '../events.ts';
import { googleApi } from '../google/api.ts';
import { calendarPreview } from './calendarPreview.ts';
import { AuthError } from '../google/errors.ts';
import { accessToken, clientProblems, disconnect, scopesFor, tokenInfo } from '../google/oauth.ts';
import { PageAccess, SESSION_COOKIE } from './access.ts';
import { goOn, type HomeAddress, notRemembered } from './homeAddress.ts';
import { windowLanguage } from '../notebook.ts';
import { docTitle, renderMarkdown } from './markdown.ts';
import { makeForGoogle } from '../newVault.ts';
import { connect, obsidianState, type World } from '../obsidian.ts';
import { vaultFile } from '../vault/roles.ts';
import { issuesFolder } from '../linearNotes.ts';
import { isDate } from '../notebook.ts';
import { type Alone, MAX_NOTE_REQUEST, NotebookApi, SENDS_FILE } from './notebookApi.ts';
import { screenGuides } from './screenGuides.ts';
import { apkInfo, copyApk, obsidianRunning, phoneFilesLastChange, phoneFilesStuck, readPhoneStatus } from './phone.ts';
import { editSettings, readSettings, rolesOf, saveSettings } from './save.ts';
import { boardIn } from '../notebookFilters.ts';
import type { HabitDef } from '../habits.ts';
import { habitsNotePath } from '../vault/layout.ts';
import { VaultIO } from '../vault/io.ts';
import { withHeatmapsOf } from './vaultRequirements.ts';
import { applyFixes, previewFixes } from './fixes.ts';
import { readLogTail } from './logTail.ts';
import { logPath } from '../log.ts';
import { checkVault } from './vaultCheck.ts';
import { readBackups } from '../backup.ts';
import { applyImport, exportSettings, previewImport, readObsidianSettings, stateDirOf } from './transfer.ts';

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
  '/setup.css': 'setup.css',
  '/notebook.css': 'notebook.css',
  '/theme.js': 'theme.js',
  '/favicon.svg': STATIC['/favicon.svg'],
};
/** The QR code encoder (vendored, MIT), when it's there. */
const QR_SCRIPT = 'vendor/qrcode.js';
STATIC['/qrcode.js'] = QR_SCRIPT;
SETUP_STATIC['/qrcode.js'] = QR_SCRIPT;
/** The notebook (notebook.ts), while it's being tried out: only when it's turned on. */
const NOTEBOOK_STATIC: Record<string, string> = { '/notebook': 'notebook.html', '/notebook.css': 'notebook.css', '/vendor/codemirror.js': 'vendor/codemirror.js' };
/** The page's modules (static/page/<name>.js), imported by page.js: a plain name only, so nothing else is served. */
const pageModule = (pathname: string) => (/^\/page\/[a-z]+\.js$/.test(pathname) ? pathname.slice(1) : undefined);
const TYPES: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

/** The help pages, in this order: docs/<name>.md. */
export const HELP_DOCS = [
  'questions', 'screens', 'notebook', 'getting-started', 'google-setup', 'using-the-phone', 'phone-app', 'settings', 'linear', 'vault-roles-and-habits', 'how-it-works', 'obsidian', 'obsidian-settings', 'projects', 'kits', 'troubleshooting',
];
/** Those about the notebook: only when it's turned on. */
const NOTEBOOK_DOCS = ['questions', 'screens', 'notebook'];

/**
 * What may still be sent when the notebook only reads: finding the notes a text links to, and how this window looks
 * (kept with the window, not in the vault or the settings). Anything new is refused until it is listed here.
 */
const READS = new Set(['/api/notebook/links', '/api/notebook/language', '/api/notebook/kind', '/api/notebook/show', '/api/notebook/going', '/api/notebook/folded']);
const ONLY_READS = 'This notebook only reads for now: nothing was changed.';
/** What writes notes, and nothing else. */
const NOTES = new Set(['project', 'update', 'day', 'sync', 'put-back', 'new', 'inbox', 'file', 'week-project', 'media', 'habit', 'task', 'tick', 'linear-assign', 'linear-project', 'linear-create', 'linear-comment', 'linear-state', 'issue-change', 'linear-change', 'add-task', 'add-note', 'sort', 'add-play', 'sort-play', 'game', 'add-game', 'oracle', 'source', 'page', 'attach', 'add-image', 'add-file', 'add-craft', 'left-off', 'photo', 'training', 'plan', 'plan-done', 'plan-next', 'period', 'medication', 'month-note', 'add-appointment', 'with', 'without', 'who', 'person', 'add-person', 'studying', 'celebration', 'explain', 'add-practice', 'add-study', 'add-drawn', 'add-misc', 'add-recipe', 'shop'].map((r) => `/api/notebook/${r}`));
const ONLY_NOTES = 'This notebook only writes notes for now: the settings were not changed.';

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
  /** Starts the sign-in, in the browser or where `open` puts it; false if there's no such account. */
  signIn: (account: string, open?: (url: string) => void) => boolean;
  /** Asks the service to refresh now (after an account change). */
  refresh: () => void;
  /** The day, for the Today screen (today.ts), or another one by its date; left out by tests that don't need it. */
  today?: (date?: string) => Promise<TodayView>;
  /** Runs a change to the vault's folders between two refreshes (service.ts). */
  alone?: Alone;
  /** Turns the notebook on. For now only on the example vault (--dev). */
  notebook?: boolean;
  /** The notebook's own address, for browsers that are remembered (homeAddress.ts). */
  home?: HomeAddress;
  /** The notebook only reads (scripts/read-only.ts): every request that could change something is refused. */
  readOnly?: boolean;
  /** With `readOnly`: the notes can be written, and only them. */
  writeNotes?: boolean;
  /** Overridable in tests: an account's state, and disconnecting it (revoke + delete the token). */
  accounts?: {
    check(config: Config, account: string, needsSignIn: boolean): Promise<AccountState>;
    disconnect(account: string): Promise<{ revoked: boolean }>;
  };
  /** Overridable in tests: Obsidian on this PC. */
  obsidian?: World;
  /** Overridable in tests: whether this PC opens obsidian:// links. */
  hasObsidian?: () => boolean;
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
  defaults(): Promise<{ vaultPath: string; obsidianVaults: string[]; configPath: string; parts: unknown[]; habits: unknown[] }>;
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
    checkAccount(account, { info: tokenInfo, token: (a, force) => accessToken(config.oauth, a, force) }, needsSignIn, undefined, scopesFor(config.accounts.find((a) => a.key === account))),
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
  readonly notebook = new NotebookApi();

  constructor(deps: PageDeps, access = new PageAccess()) {
    this.deps = deps;
    this.access = access;
  }

  setPort(port: number): void {
    this.port = port;
  }

  /** The URL the tray opens: a new single-use page token. */
  pageUrl(page: '/' | '/notebook' = '/', origin = `http://127.0.0.1:${this.port}`): string {
    return `${origin}${page}?t=${this.access.issueToken()}`;
  }

  /** What the tray and the Start menu open: the notebook when it's on, or else the settings page. */
  link(): { url: string; notebook: boolean; notesIn: NotesIn; openIn: OpenIn; vaultUri?: string } {
    const notebook = Boolean(this.deps.notebook);
    let raw: any = {};
    try {
      raw = JSON.parse(readFileSync(this.deps.configPath, 'utf8'));
    } catch {}
    // In the browser, at its own address when that is on. NotesBook's window only shows 127.0.0.1.
    const home = raw.openIn === 'browser' ? this.deps.home?.origin : null;
    return {
      url: this.pageUrl(notebook ? '/notebook' : '/', home ?? undefined), notebook,
      notesIn: notebook && raw.notesIn === 'obsidian' ? 'obsidian' : 'notesbook', openIn: raw.openIn === 'browser' ? 'browser' : 'window',
      ...(notebook && typeof raw.vaultPath === 'string' ? { vaultUri: vaultUri(raw.vaultPath) } : {}),
    };
  }

  /** Puts in the habits note what was just chosen about each habit's heatmap. The settings are saved even if it can't be. */
  private async heatmapsOf(before: HabitDef[], c: Config): Promise<void> {
    const file = c.vault.habitsNote ? habitsNotePath(c) : '';
    const io = new VaultIO(false, () => {});
    // Read again when something else writes in it meanwhile.
    for (let i = 0; file && i < 3; i++) {
      const text = await io.read(file).catch(() => null);
      const next = text === null ? null : withHeatmapsOf(text, before, c.habits, c.vault.dailyFolder);
      if (next === null || next === text || (await io.update(file, text!, next, "the habits' heatmaps").catch(() => true))) return;
    }
  }

  async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const home = this.deps.home;
    const atHome = Boolean(home?.origin) && req.headers.host === new URL(home!.origin!).host;
    const origin = atHome ? home!.origin! : `http://127.0.0.1:${this.port}`;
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

    if (!atHome && req.headers.host !== `127.0.0.1:${this.port}`) return denied();
    const url = new URL(req.url ?? '/', origin);

    // A page token from the tray: becomes a session, and the token leaves the address bar.
    const t = url.searchParams.get('t');
    const isPage = url.pathname === '/' || (url.pathname === '/notebook' && this.deps.notebook);
    const askHow = async () => {
      const nonce = randomBytes(16).toString('base64');
      const language = await (async () => windowLanguage(loadConfig(this.deps.configPath).stateDir))().catch(() => 'en' as const); // also when the settings can't be read
      res.writeHead(403, { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': `${headers['Content-Security-Policy']}; style-src 'nonce-${nonce}'` });
      res.end(notRemembered(language, nonce));
    };
    if (req.method === 'GET' && isPage && t && atHome) {
      const cookie = await home!.redeem(t);
      if (cookie) {
        res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': cookie });
        return void res.end(goOn());
      }
    }
    if (req.method === 'GET' && isPage && t) {
      const session = this.access.redeem(t);
      if (!session) return atHome ? askHow() : denied();
      res.writeHead(302, { ...headers, Location: url.pathname, 'Set-Cookie': `${SESSION_COOKIE}=${session}; HttpOnly; SameSite=Strict; Path=/` });
      return void res.end();
    }
    const remembered = atHome ? home!.check(req.headers.cookie) : null;
    if (!remembered && !this.access.check(req.headers.cookie)) return atHome && isPage ? askHow() : denied();
    // The address alone is the notebook; the notebook itself still asks for / to get the settings' screens.
    if (atHome && this.deps.notebook && req.method === 'GET' && url.pathname === '/' && req.headers['sec-fetch-dest'] !== 'empty') {
      res.writeHead(302, { ...headers, Location: '/notebook' });
      return void res.end();
    }
    if (req.method !== 'GET' && req.headers.origin !== origin) return denied();

    if (this.deps.notebook && req.method === 'GET' && url.pathname === '/page/notemerge.js') {
      // The same joining of changes on both sides: the page runs the service's own file, without its types.
      const source = await fs.readFile(path.join(here, '..', 'noteMerge.ts'), 'utf8');
      res.writeHead(200, { ...headers, 'Content-Type': 'text/javascript; charset=utf-8' });
      return void res.end(stripTypeScriptTypes(source));
    }
    if (this.deps.notebook && req.method === 'GET' && url.pathname === '/screens.css') {
      // The settings screens inside the notebook keep their own look: page.css, only for what is in .screens.
      const css = await fs.readFile(path.join(here, 'static', 'page.css'), 'utf8');
      res.writeHead(200, { ...headers, 'Content-Type': 'text/css; charset=utf-8' });
      return void res.end(`.screens {\n${css}\n}\n`);
    }
    const notebookFile = this.deps.notebook ? NOTEBOOK_STATIC[url.pathname] : undefined;
    const file = notebookFile ?? (this.deps.setup ? SETUP_STATIC : STATIC)[url.pathname] ?? (!this.deps.setup ? pageModule(url.pathname) : undefined);
    if (req.method === 'GET' && file) {
      const body = await fs.readFile(path.join(here, 'static', file)).catch(() => null);
      if (!body) return json(404, { error: 'not found' });
      if (url.pathname === '/notebook') {
        // The text editor adds its own styles to the page: allowed for this page only, by a word that changes each time.
        // The covers on a shelf are where their notes say, as in Obsidian: images from the web, and nothing else from it.
        const nonce = randomBytes(16).toString('base64');
        res.writeHead(200, { ...headers, ...(remembered ? { 'Set-Cookie': remembered } : {}), 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': `${headers['Content-Security-Policy'].replace("img-src 'self' data:", "img-src 'self' data: https:")}; style-src 'self' 'nonce-${nonce}'` });
        return void res.end(body.toString('utf8').replace('{{style-nonce}}', nonce));
      }
      res.writeHead(200, { ...headers, 'Content-Type': `${TYPES[path.extname(file)]}; charset=utf-8` });
      return void res.end(body);
    }
    if (!url.pathname.startsWith('/api/')) return json(404, { error: 'not found' });
    if (this.deps.readOnly && req.method !== 'GET' && !READS.has(url.pathname) && !(this.deps.writeNotes && NOTES.has(url.pathname))) {
      const error = this.deps.writeNotes ? ONLY_NOTES : ONLY_READS;
      return json(423, { ok: false, error, errors: [{ field: '', message: error }] });
    }
    try {
      if (this.deps.setup) await this.setupApi(this.deps.setup, req, url, json);
      else await this.api(req, url, json, (type, bytes) => {
        // A book opens inside the notebook, in the browser's own reader, which that policy would leave without its parts.
        res.writeHead(200, { ...headers, 'Content-Type': type, ...(type.startsWith('image/') ? { 'Cache-Control': 'private, max-age=300' } : {}), ...(type === 'application/pdf' ? { 'Content-Security-Policy': "frame-ancestors 'self'" } : {}) });
        res.end(bytes);
      });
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
    if (route === 'GET /api/help') return json(200, await this.helpDocs(url.searchParams.get('language')));
    return json(404, { error: 'not found' });
  }

  /** The guides in docs/ (those in HELP_DOCS that are there), by name; in Portuguese those in docs/pt. */
  private async helpSources(language?: string | null): Promise<Map<string, { md: string; title: string }>> {
    const dir = this.deps.docsDir ?? path.join(REPO, 'docs');
    const docs = new Map<string, { md: string; title: string }>();
    for (const name of HELP_DOCS) {
      if (!this.deps.notebook && NOTEBOOK_DOCS.includes(name)) continue;
      const read = (folder: string) => fs.readFile(path.join(folder, `${name}.md`), 'utf8').catch(() => null);
      const md = (language === 'pt' ? await read(path.join(dir, 'pt')) : null) ?? (await read(dir));
      if (md !== null) docs.set(name, { md, title: docTitle(md, name) });
    }
    return docs;
  }

  private async helpDocs(language?: string | null) {
    return [...(await this.helpSources(language))].map(([name, d]) => ({ name, title: d.title, html: renderMarkdown(d.md) }));
  }

  private async api(req: http.IncomingMessage, url: URL, json: (code: number, body: unknown) => void, send: (type: string, bytes: Buffer) => void): Promise<void> {
    const { deps } = this;
    const route = `${req.method} ${url.pathname}`;
    // An import's file has the plugins' settings in it: it may be bigger than other requests.
    const body = deps.notebook && Object.hasOwn(SENDS_FILE, route) ? await readBytes(req, SENDS_FILE[route]) : req.method === 'POST' ? await readBody(req, url.pathname.startsWith('/api/settings/import') ? 10_000_000 : url.pathname.startsWith('/api/notebook/') ? MAX_NOTE_REQUEST : 1_000_000) : null;
    const config = () => loadConfig(deps.configPath);
    const google = deps.google ?? realGoogle;
    const accounts = deps.accounts ?? realAccounts;
    const now = (deps.now ?? (() => new Date()))();

    if (deps.notebook && /^\/api\/notebook(\/|$)/.test(url.pathname)) return this.notebook.handle(route, url, body, config(), now, json, send, { apart: Boolean(deps.readOnly), readOnly: Boolean(deps.readOnly && !deps.writeNotes), configPath: deps.configPath, obsidian: deps.obsidian, alone: deps.alone });
    switch (true) {
      case route === 'GET /api/settings':
        return json(200, await readSettings(deps.configPath));
      case route === 'POST /api/settings': {
        const before = body?.part === 'habits' ? (await readSettings(deps.configPath)).habits : [];
        const folder = body?.part === 'general' ? config().backupFolder : undefined;
        const r = await saveSettings(deps.configPath, body ?? {});
        if (r.ok && body?.part === 'habits') await this.heatmapsOf(before, config());
        // A backup folder just chosen gets its first copy now, and says whether it worked.
        if (r.ok && body?.part === 'general' && config().backupFolder !== folder) deps.refresh();
        return json(r.ok ? 200 : (r as any).conflict ? 409 : 400, r);
      }
      case route === 'POST /api/settings/export':
        // The client secret only when asked for (a POST: only the page itself can ask).
        return json(200, await exportSettings(deps.configPath, { stateDir: await stateDirOf(deps.configPath), includeClientSecret: body?.includeClientSecret === true, now }));
      case route === 'POST /api/settings/import/preview': {
        const r = await previewImport(deps.configPath, body?.file, await stateDirOf(deps.configPath));
        return json('error' in r ? 400 : 200, r);
      }
      case route === 'POST /api/settings/import': {
        const r = await applyImport(deps.configPath, body?.file, String(body?.version ?? ''), await stateDirOf(deps.configPath));
        if (r.ok) deps.refresh();
        return json(r.ok ? 200 : (r as any).conflict ? 409 : 400, r);
      }
      case route === 'GET /api/backup': {
        const c = config();
        const s = await readBackups(c.stateDir);
        const here = (dir: string) => c.backupFolder !== undefined && path.resolve(dir).toLowerCase() === path.resolve(c.backupFolder).toLowerCase();
        const last = s.copies.filter((x) => here(path.dirname(x.dir)) && x.vault.toLowerCase() === path.resolve(c.vaultPath).toLowerCase()).at(-1);
        return json(200, { folder: c.backupFolder ?? '', making: Boolean(s.making), last: last ?? null, failed: s.failed && here(s.failed.folder) ? s.failed : null });
      }
      case route === 'GET /api/obsidian':
        return json(200, await readObsidianSettings(config().vaultPath));
      case route === 'POST /api/theme': {
        if (!THEMES.includes(body?.theme)) return json(400, { error: 'unknown theme' });
        const r = await editSettings(deps.configPath, (raw) => void (raw.theme = body.theme));
        return json(r.ok ? 200 : 400, r);
      }
      case route === 'POST /api/opens': {
        const { notesIn, openIn } = body ?? {};
        if ((notesIn !== undefined && !NOTES_IN.includes(notesIn)) || (openIn !== undefined && !OPEN_IN.includes(openIn))) return json(400, { error: 'unknown choice' });
        const r = await editSettings(deps.configPath, (raw) => void Object.assign(raw, notesIn && { notesIn }, openIn && { openIn }));
        return json(r.ok ? 200 : 400, r);
      }
      case route === 'GET /api/home' && Boolean(deps.home):
        return json(200, { address: deps.home!.origin });
      case route === 'POST /api/home/remember' && Boolean(deps.home): {
        const link = await deps.home!.remember().catch(() => null);
        return link ? json(200, { link, address: deps.home!.origin }) : json(503, { error: 'no port is free' });
      }
      case route === 'POST /api/home/forget' && Boolean(deps.home):
        await deps.home!.forget();
        return json(200, { address: null });
      case route === 'GET /api/today':
        if (url.searchParams.has('date') && !isDate(url.searchParams.get('date')!)) return json(400, { error: 'unknown day' });
        return deps.today ? json(200, await deps.today(url.searchParams.get('date') ?? undefined)) : json(404, { error: 'not found' });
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
        const key = await readLinearKey(deps.linear?.dir ?? linearDir(config()));
        const c = config();
        const folder = c.vault.linearFolder;
        const board = folder ? await boardIn(c, folder) : null;
        const notes = { folder, board: board && { vault: path.basename(c.vaultPath), file: board } };
        if (!key) return json(200, { connected: false, keysPage: LINEAR_KEYS_PAGE, notes });
        try {
          const viewer = await (deps.linear?.api ?? linearApi)(key).viewer();
          return json(200, { connected: true, state: 'connected', viewer, keysPage: LINEAR_KEYS_PAGE, notes });
        } catch (e) {
          return json(200, { connected: true, state: e instanceof LinearAuthError ? 'refused' : 'unknown', error: (e as Error).message, keysPage: LINEAR_KEYS_PAGE, notes });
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
        await saveLinearKey(key, deps.linear?.dir ?? linearDir(config()));
        deps.refresh();
        return json(200, { ok: true, viewer });
      }
      // A note for each issue, in this folder of the vault; none: no more are made, and the ones there stay.
      case route === 'POST /api/linear/notes': {
        const folder = body?.on === true ? await issuesFolder(config().vaultPath) : '';
        const r = await editSettings(deps.configPath, (raw) => {
          // With the defaults: a `vault` block turns off what it leaves out.
          raw.vault = { ...rolesOf(raw), linearFolder: folder };
        });
        if (r.ok) deps.refresh();
        return json(r.ok ? 200 : 400, r.ok ? { ok: true } : r);
      }
      case route === 'POST /api/linear/remove': {
        await removeLinearKey(deps.linear?.dir ?? linearDir(config()));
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
        // Google left for later in the setup: its client comes with the first account.
        const { clientId, clientSecret } = config().oauth;
        const client = clientId && clientSecret ? null : { clientId: String(body?.clientId ?? '').trim(), clientSecret: String(body?.clientSecret ?? '').trim() };
        const missing = client ? clientProblems(client.clientId, client.clientSecret) : [];
        if (missing.length) return json(400, { ok: false, errors: missing });
        const r = await editSettings(deps.configPath, (raw) => {
          raw.accounts = [...(raw.accounts ?? []), { key, taskSync: !raw.accounts?.length, calendars: [] }];
          if (client) raw.oauth = client;
        });
        if (!r.ok) return json(400, r);
        // The first one, in a vault that is set up already: with what only Google needs. Otherwise the vault check asks.
        const c = config();
        if (c.accounts.length === 1 && existsSync(vaultFile(c.vaultPath, c.vault.dailyTemplate))) await makeForGoogle(c);
        // `here`: the page starts the sign-in itself.
        return json(200, { ok: true, signingIn: !body.here && deps.signIn(key) });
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
        const account = url.searchParams.get('account') ?? '';
        // `here`: the page has a window ready for Google's, which can then close itself at the end.
        if (!url.searchParams.has('here')) {
          const ok = deps.signIn(account);
          return json(ok ? 202 : 404, { ok });
        }
        let late: NodeJS.Timeout | undefined;
        const at = await new Promise<string | null>((done) => {
          late = setTimeout(() => done(null), 10_000);
          if (!deps.signIn(account, done)) done(null);
        });
        clearTimeout(late);
        return json(at ? 202 : 404, { ok: !!at, ...(at ? { url: at } : {}) });
      }
      case route === 'GET /api/folders':
        return json(200, await vaultFolders(config().vaultPath));
      case route === 'GET /api/vault-check':
        return json(200, await checkVault(config()));
      case route === 'GET /api/obsidian/state':
        return json(200, await obsidianState(config(), deps.obsidian ?? { running: obsidianRunning }));
      case route === 'POST /api/obsidian/connect': {
        const c = config();
        const r = await connect(c, strings(body?.ids), body?.version, deps.obsidian ?? { running: obsidianRunning }, path.join(c.stateDir, 'backups'), now);
        return json(r.ok ? 200 : 409, r);
      }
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
          (deps.obsidian?.running ?? obsidianRunning)(),
          apkInfo(deps.repo ?? REPO),
        ]);
        const files = phoneFilesStuck(lastChange, status, now, c.phoneFilesStaleHours);
        return json(200, { status, files, obsidianRunning: running, ...(!running && (deps.hasObsidian ?? hasObsidian)() ? { obsidianUri: vaultUri(c.vaultPath) } : {}), apk, apkFolder: c.apkFolder, staleHours: c.phoneStaleHours, filesStaleHours: c.phoneFilesStaleHours });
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
        return json(200, await this.helpDocs(url.searchParams.get('language')));
      case route === 'GET /api/help/screens':
        return json(200, screenGuides(await this.helpSources(), await this.helpSources(url.searchParams.get('language'))));
      default:
        return json(404, { error: 'not found' });
    }
  }
}

const openInDefaultApp = (file: string) => void execFile('explorer.exe', [file], { windowsHide: true }, () => {});

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

async function readBytes(req: http.IncomingMessage, max: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > max) throw new Error('request too large');
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

async function readBody(req: http.IncomingMessage, max = 1_000_000): Promise<any> {
  const text = (await readBytes(req, max)).toString('utf8');
  return text ? JSON.parse(text) : {};
}
