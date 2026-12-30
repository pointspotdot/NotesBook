// SPDX-License-Identifier: GPL-3.0-or-later
// The settings page: access, the settings API, the vault check, the phone status, the help renderer.

import { LinearAuthError, linearKeyPath } from '../src/linear.ts';
import { PC_VERSION } from '../src/updates.ts';
import assert from 'node:assert/strict';
import { existsSync, promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { accountState, checkAccount } from '../src/accounts.ts';
import { type Config, validateConfig } from '../src/config.ts';
import { callService, startControl } from '../src/control.ts';
import { settingsWindowKey } from '../src/paths.ts';
import { AuthError } from '../src/google/errors.ts';
import { SCOPES } from '../src/google/oauth.ts';
import { PageAccess } from '../src/settings/access.ts';
import { renderMarkdown } from '../src/settings/markdown.ts';
import { addTaskLists } from '../src/settings/save.ts';
import { exportSettings } from '../src/settings/transfer.ts';
import { apkInfo, copyApk, parsePhoneStatus, phoneFilesLastChange, phoneFilesStuck } from '../src/settings/phone.ts';
import { HELP_DOCS, SettingsPage } from '../src/settings/server.ts';
import { checkVault } from '../src/settings/vaultCheck.ts';
import { readLogTail } from '../src/settings/logTail.ts';
import { noteRequirements } from '../src/settings/vaultRequirements.ts';

import { DEFAULT_HABITS, PHONE_TYPES } from '../src/habits.ts';
import { PT_PROPERTIES } from '../src/vault/propertyNames.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';
import { PT_LAYOUT, PT_SETTINGS, PT_SLEEP_HABIT, ptHabits } from './helpers.ts';
import { hasConflictMarkers } from '../src/vaultSync.ts';

let dir: string;
let vault: string;
let configPath: string;
const SECRET = 'GOCSPX-super-secret-value';

const settings = () => ({
  vaultPath: vault,
  oauth: { clientId: 'client-id', clientSecret: SECRET },
  accounts: [
    { key: 'personal', calendars: [{ id: 'primary', name: 'Events' }] },
    { key: 'work', taskSync: false, calendars: [{ id: 'primary', name: 'Book Club', notes: { folder: 'Club', recurring: 'occurrence' } }] },
  ],
  taskLists: [{ key: 'casa', account: 'personal', listId: 'L1', note: 'Casa', recurring: true }],
  ...PT_SETTINGS(),
});

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
  vault = path.join(dir, 'NotesBook');
  await fs.mkdir(path.join(vault, '.obsidian'), { recursive: true });
  configPath = path.join(dir, 'config.json');
  await fs.writeFile(configPath, JSON.stringify(settings(), null, 2));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

// --- Access ------------------------------------------------------------------------------------

test('a page token works once, and only for a minute; a session ends after 8 idle hours', () => {
  let t = 0;
  const access = new PageAccess(() => t);
  const token = access.issueToken();
  const session = access.redeem(token);
  assert.ok(session);
  assert.equal(access.redeem(token), null, 'used');
  const late = access.issueToken();
  t += 61_000;
  assert.equal(access.redeem(late), null, 'expired');
  assert.equal(access.check(`nb_session=${session}`), true);
  assert.equal(access.check('nb_session=guess'), false);
  assert.equal(access.check(undefined), false);
  t += 9 * 3_600_000;
  assert.equal(access.check(`nb_session=${session}`), false, 'idle too long');
});

const GOOD_LINEAR_KEY = 'lin_api_' + 'a'.repeat(40);

/** A control server with the settings page, as the service runs it. */
async function startPage(extra: Partial<ConstructorParameters<typeof SettingsPage>[0]> = {}) {
  const signIns: string[] = [];
  const disconnected: string[] = [];
  let refreshes = 0;
  const page = new SettingsPage({
    configPath,
    status: () => ({ lastRefresh: '2026-12-01T10:00:00.000Z', lastError: null, warnings: ['1 marcação por enviar ao Google'], needsSignIn: [] }),
    signIn: (a, open) => (a !== 'nobody' && (signIns.push(a), open?.(`https://google.example/${a}`), true)),
    refresh: () => void refreshes++,
    accounts: {
      // personal: everything; work: signed in before the calendar list permission existed.
      check: async (_c, key) => (key === 'personal' ? { key, state: 'connected' } : accountState(key, { signedIn: true, scopes: SCOPES.filter((x) => !x.includes('calendarlist')) }, false)),
      disconnect: async (key) => (disconnected.push(key), { revoked: true }),
    },
    google: {
      calendars: async () => ({ items: [{ id: 'primary', title: 'Events', primary: true }, { id: 'x@group', title: 'Health' }] }),
      taskLists: async () => ({ items: [{ id: 'L1', title: '🏠: Home list' }] }),
    },
    repo: dir,
    docsDir: path.join(dir, 'docs'),
    // Linear: the key lands in the test folder; Linear accepts only GOOD_LINEAR_KEY.
    linear: {
      dir,
      api: (key) => ({
        viewer: async () => {
          if (key !== GOOD_LINEAR_KEY) throw new LinearAuthError('refused');
          return { name: 'Pat', email: 'pat@example.test', organization: 'Example' };
        },
        issues: async () => [], withOthers: async () => [], byId: async () => [], states: async () => [],
        setDone: async () => {}, setState: async () => {}, texts: async () => new Map(), describe: async () => '', comment: async () => { throw new Error('not here'); }, change: async () => {}, people: async () => [], assign: async () => {}, projects: async () => [], project: async () => [], me: async () => ({ id: 'me', teams: [] }), create: async () => { throw new Error('not here'); },
      }),
    },
    ...extra,
  });
  const control = await startControl(dir, { status: () => ({}) as any, refresh() {}, signIn: () => true, quit() {} }, page);
  const base = `http://127.0.0.1:${control.info.port}`;
  return { page, control, base, signIns, disconnected, refreshes: () => refreshes };
}

/** Opens the page as the browser would: the token URL, then the cookie. */
async function openPage(base: string, page: SettingsPage): Promise<string> {
  const res = await fetch(page.pageUrl(), { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/');
  const cookie = res.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly; SameSite=Strict; Path=\//);
  return cookie.split(';')[0];
}

test('the page opens with a token from the tray, and only then', async () => {
  const { page, control, base } = await startPage();
  try {
    assert.equal((await fetch(`${base}/`)).status, 403, 'no session');
    assert.equal((await fetch(`${base}/?t=made-up`)).status, 403, 'unknown token');
    const cookie = await openPage(base, page);
    const html = await fetch(`${base}/`, { headers: { cookie } });
    assert.equal(html.status, 200);
    assert.match(await html.text(), /NotesBook settings/);
    const icon = await fetch(`${base}/favicon.svg`, { headers: { cookie } });
    assert.equal(icon.headers.get('content-type'), 'image/svg+xml; charset=utf-8');
    assert.match(await icon.text(), /<svg/);
    assert.match(html.headers.get('content-security-policy')!, /frame-ancestors 'none'/);
    // The tray gets the link over the control connection, which needs the control token.
    const fromTray = await callService<{ url: string; windowKey: string }>(dir, 'POST', '/page-token');
    assert.match(fromTray!.url, new RegExp(`^${base}/\\?t=`));
    assert.equal(fromTray!.windowKey, settingsWindowKey(dir), "and which settings window is this setup's");
    assert.equal((fromTray as any).notebook, false);
    assert.equal((await fetch(`${base}/page-token`, { method: 'POST' })).status, 403);
  } finally {
    await control.close();
  }
});

test('other host names and other origins are refused', async () => {
  const { page, control, base } = await startPage();
  try {
    const cookie = await openPage(base, page);
    const port = control.info.port;
    // A different Host (DNS rebinding: evil.example resolving to 127.0.0.1).
    const rebinding = await new Promise<number>((resolve) => {
      import('node:http').then(({ default: http }) =>
        http.get({ host: '127.0.0.1', port, path: '/api/settings', headers: { host: `evil.example:${port}`, cookie } }, (r) => resolve(r.statusCode!)),
      );
    });
    assert.equal(rebinding, 403);
    const post = (origin?: string) =>
      fetch(`${base}/api/signin?account=personal`, { method: 'POST', headers: { cookie, ...(origin ? { origin } : {}) } });
    assert.equal((await post('https://example.com')).status, 403, 'another website');
    assert.equal((await post()).status, 403, 'no origin');
    assert.equal((await post(base)).status, 202, 'the page itself');
  } finally {
    await control.close();
  }
});

// --- Settings API ---------------------------------------------------------------------------------

async function withPage(fn: (call: (method: string, route: string, body?: unknown) => Promise<{ status: number; data: any }>, x: Awaited<ReturnType<typeof startPage>>) => Promise<void>, extra: Parameters<typeof startPage>[0] = {}) {
  const x = await startPage(extra);
  const cookie = await openPage(x.base, x.page);
  const call = async (method: string, route: string, body?: unknown) => {
    const res = await fetch(`${x.base}${route}`, {
      method,
      headers: { cookie, origin: x.base, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  };
  try {
    await fn(call, x);
  } finally {
    await x.control.close();
  }
}

/** Each screen saves its own part: what the page read for that part, changed by `change`. */
async function savePart(call: Call, part: 'calendars' | 'tasks' | 'structure' | 'habits' | 'apps' | 'notifications' | 'general', change: (value: any) => void, extra: object = {}) {
  const r = await call('GET', '/api/settings');
  const s = r.data.settings;
  const value =
    part === 'calendars' ? Object.fromEntries(s.accounts.map((a: any) => [a.key, a.calendars]))
    : part === 'tasks' ? { taskSync: Object.fromEntries(s.accounts.map((a: any) => [a.key, a.taskSync ?? true])), taskLists: s.taskLists }
    : part === 'structure' ? r.data.roles
    : part === 'habits' ? r.data.habits
    : part === 'apps' ? (s.apps ?? [])
    : part === 'notifications' ? { notifications: s.notifications, phoneStaleHours: s.phoneStaleHours, phoneFilesStaleHours: s.phoneFilesStaleHours }
    : { vaultPath: s.vaultPath, refreshMinutes: s.refreshMinutes, tray: s.tray, apkFolder: s.apkFolder, clientId: s.oauth.clientId };
  change(value);
  return call('POST', '/api/settings', { part, value, version: r.data.versions[part], ...extra });
}
type Call = (method: string, route: string, body?: unknown) => Promise<{ status: number; data: any }>;
const file = async () => JSON.parse(await fs.readFile(configPath, 'utf8'));

test('the client secret is never sent to the page, and is kept when saving', async () => {
  await withPage(async (call) => {
    const r = await call('GET', '/api/settings');
    assert.equal(r.data.settings.oauth.clientSecret, undefined);
    assert.equal(r.data.clientSecretSet, true);
    assert.ok(!JSON.stringify(r.data).includes(SECRET));
    const saved = await savePart(call, 'general', (v) => (v.refreshMinutes = 3));
    assert.equal(saved.status, 200);
    assert.equal((await file()).refreshMinutes, 3);
    assert.equal((await file()).oauth.clientSecret, SECRET, 'kept');
    assert.equal(JSON.parse(await fs.readFile(configPath + '.bak', 'utf8')).refreshMinutes, undefined, 'previous version kept');
    assert.ok(!JSON.stringify(saved.data).includes(SECRET));
  });
});

test('the TMDB key is write-only: set and cleared from the Apps screen, never sent to the page or exported', async () => {
  const KEY = 'tmdb-fake-key-0123456789';
  await withPage(async (call) => {
    let r = await call('GET', '/api/settings');
    assert.equal(r.data.tmdbKeySet, false);
    assert.equal((await savePart(call, 'apps', () => {}, { newTmdbKey: `  ${KEY} ` })).status, 200);
    assert.equal((await file()).tmdbKey, KEY);
    r = await call('GET', '/api/settings');
    assert.equal(r.data.tmdbKeySet, true);
    assert.ok(!JSON.stringify(r.data).includes(KEY));
    assert.ok(!JSON.stringify(await exportSettings(configPath)).includes(KEY), 'not in an export');
    // Saving the apps without a new key keeps it; clearing removes it.
    await savePart(call, 'apps', (v) => v.push({ name: 'Letterboxd', type: 'films', url: 'https://letterboxd.com/someone' }));
    assert.equal((await file()).tmdbKey, KEY);
    await savePart(call, 'apps', () => {}, { clearTmdbKey: true });
    assert.equal((await file()).tmdbKey, undefined);
  });
});

test("IGDB's client ID and secret are write-only too, kept together, and never in an error or an export", async () => {
  const KEY = 'fake-client-id-123:fake-client-secret-456';
  await withPage(async (call) => {
    let r = await call('GET', '/api/settings');
    assert.equal(r.data.igdbKeySet, false);
    assert.equal((await savePart(call, 'apps', () => {}, { newIgdbKey: KEY })).status, 200);
    assert.equal((await file()).igdbKey, KEY);
    r = await call('GET', '/api/settings');
    assert.equal(r.data.igdbKeySet, true);
    assert.ok(!JSON.stringify(r.data).includes('fake-client-secret'));
    assert.ok(!JSON.stringify(await exportSettings(configPath)).includes('fake-client-secret'), 'not in an export');
    await savePart(call, 'apps', () => {}, { clearIgdbKey: true });
    assert.equal((await file()).igdbKey, undefined);
  });
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  assert.deepEqual(validateConfig({ ...base, igdbKey: 'only-one-part' }).errors.map((e) => e.field), ['igdbKey']);
  assert.equal(validateConfig({ ...base, igdbKey: ' a1:b2 ' }).config!.igdbKey, 'a1:b2');
});

test('a new client secret can be set, write-only', async () => {
  await withPage(async (call) => {
    await savePart(call, 'general', () => {}, { newClientSecret: 'GOCSPX-new' });
    assert.equal((await file()).oauth.clientSecret, 'GOCSPX-new');
  });
});

test('invalid settings are refused with every error next to its field, and nothing is written', async () => {
  await withPage(async (call) => {
    const before = await fs.readFile(configPath, 'utf8');
    const general = await savePart(call, 'general', (v) => (v.refreshMinutes = 0));
    assert.deepEqual(general.data.errors.map((e: any) => e.field), ['refreshMinutes']);
    const cals = await savePart(call, 'calendars', (v) => (v.work[0].name = ''));
    assert.deepEqual(cals.data.errors.map((e: any) => e.field), ['accounts[1].calendars[0].name']);
    const tasks = await savePart(call, 'tasks', (v) => (v.taskLists[0].key = '123'));
    assert.deepEqual(tasks.data.errors.map((e: any) => e.field), ['taskLists[0].key']);
    for (const r of [general, cals, tasks]) assert.equal(r.status, 400);
    assert.equal(await fs.readFile(configPath, 'utf8'), before);
    await assert.rejects(fs.stat(configPath + '.bak'));
  });
});

test('the vault folder must exist, and be a folder', async () => {
  await withPage(async (call) => {
    for (const [vaultPath, message] of [
      [path.join(dir, 'nowhere'), /doesn't exist/],
      [configPath, /doesn't exist/],
    ] as const) {
      const saved = await savePart(call, 'general', (v) => (v.vaultPath = vaultPath));
      assert.equal(saved.status, 400);
      assert.equal(saved.data.errors[0].field, 'vaultPath');
      assert.match(saved.data.errors[0].message, message);
    }
  });
});

test('a vault never opened in Obsidian: every screen saves, and another folder can be chosen', async () => {
  await fs.rm(path.join(vault, '.obsidian'), { recursive: true });
  await withPage(async (call) => {
    assert.equal((await savePart(call, 'habits', () => {})).status, 200);
    assert.equal((await savePart(call, 'general', (v) => (v.refreshMinutes = 7))).status, 200);
    assert.equal((await file()).refreshMinutes, 7);
    const other = path.join(dir, 'Other');
    await fs.mkdir(other);
    assert.equal((await savePart(call, 'general', (v) => (v.vaultPath = other))).status, 200);
  });
});

test('each screen saves only its part: a change elsewhere is kept, a change to the same part is refused', async () => {
  await withPage(async (call) => {
    const r = await call('GET', '/api/settings');
    // Changed elsewhere since the page was read: the theme and the General screen's refresh time.
    await fs.writeFile(configPath, JSON.stringify({ ...settings(), refreshMinutes: 9, theme: 'dark' }, null, 2));
    const cals = Object.fromEntries(r.data.settings.accounts.map((a: any) => [a.key, a.calendars]));
    cals.personal[0].name = 'Eventos';
    const ok = await call('POST', '/api/settings', { part: 'calendars', value: cals, version: r.data.versions.calendars });
    assert.equal(ok.status, 200);
    assert.equal((await file()).accounts[0].calendars[0].name, 'Eventos');
    assert.equal((await file()).refreshMinutes, 9, 'the other change is kept');
    assert.equal((await file()).theme, 'dark');
    const general = { ...r.data.settings, clientId: 'client-id', refreshMinutes: 4 };
    const refused = await call('POST', '/api/settings', { part: 'general', value: general, version: r.data.versions.general });
    assert.equal(refused.status, 409);
    assert.equal((await file()).refreshMinutes, 9, 'not overwritten');
  });
});

// --- Folders and notes ---------------------------------------------------------------------------------------

test("Folders and notes: a file without a vault block shows a new user's layout; saving writes it as the block", async () => {
  const { vault: _, ...noBlock } = settings();
  await fs.writeFile(configPath, JSON.stringify(noBlock, null, 2));
  await withPage(async (call) => {
    const r = await call('GET', '/api/settings');
    const defaults = { ...structuredClone(DEFAULT_ROLES), propertyNames: PT_PROPERTIES };
    assert.deepEqual(r.data.roles, defaults, 'in the language of the settings');
    // The vault has only .obsidian: every folder and template is a warning, by its field.
    assert.ok(r.data.roleWarnings.some((w: any) => w.field === 'vault.dailyFolder' && /isn't in the vault yet/.test(w.message)));
    assert.ok(r.data.roleWarnings.some((w: any) => w.field === 'vault.trainingLog.template'));
    // Saved unchanged: the same layout, now as an explicit block. Warnings don't block saving.
    const saved = await savePart(call, 'structure', () => {});
    assert.equal(saved.status, 200);
    assert.ok(saved.data.roleWarnings.length > 0);
    const f = await file();
    assert.deepEqual(f.vault, defaults);
    assert.deepEqual(validateConfig(f).config!.vault, defaults);
    assert.equal(f.oauth.clientSecret, SECRET, 'the rest of the file is kept');
  });
});

test('Folders and notes: a mistake is refused next to its field; a folder that exists is no warning', async () => {
  await fs.mkdir(path.join(vault, 'Journal'));
  await withPage(async (call) => {
    const before = await fs.readFile(configPath, 'utf8');
    const bad = await savePart(call, 'structure', (v) => {
      v.dailyFormat = 'YYYY-MM';
      v.monthlyNotes = [{ note: 'Health/Health.md', template: 'Templates/Health.md' }];
      v.phone.logFile = 'Phone.md';
    });
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.data.errors.map((e: any) => e.field), ['vault.dailyFormat', 'vault.monthlyNotes[0].note', 'vault.phone.logFile']);
    assert.equal(await fs.readFile(configPath, 'utf8'), before);
    const ok = await savePart(call, 'structure', (v) => (v.dailyFolder = 'Journal'));
    assert.equal(ok.status, 200);
    assert.equal(ok.data.roles.dailyFolder, 'Journal');
    assert.ok(!ok.data.roleWarnings.some((w: any) => w.field === 'vault.dailyFolder'));
    assert.ok(ok.data.roleWarnings.some((w: any) => w.field === 'vault.inboxFolder'));
    // Another screen's save leaves the block alone.
    await savePart(call, 'general', (v) => (v.refreshMinutes = 7));
    assert.equal((await file()).vault.dailyFolder, 'Journal');
  });
});

// --- Habits ------------------------------------------------------------------------------------------------

test("Habits: a file without a habits list shows a new user's habits; saving writes the list", async () => {
  const { habits: _, ...noList } = settings();
  await fs.writeFile(configPath, JSON.stringify(noList, null, 2));
  await withPage(async (call) => {
    const r = await call('GET', '/api/settings');
    assert.deepEqual(r.data.habits, DEFAULT_HABITS);
    // Every phone type but the period's, which is the cycle's, not a habit's.
    const { period: _, ...habitTypes } = PHONE_TYPES;
    assert.deepEqual(r.data.habitCatalog.phoneTypes, habitTypes);
    const ok = await savePart(call, 'habits', (v) => v.push(PT_SLEEP_HABIT));
    assert.equal(ok.status, 200);
    assert.deepEqual((await file()).habits, [...DEFAULT_HABITS, PT_SLEEP_HABIT]);
    // Another screen's save leaves the list alone.
    await savePart(call, 'general', (v) => (v.refreshMinutes = 7));
    assert.equal((await file()).habits.length, 5);
  });
});

test('Habits: a mistake is refused next to its field, and nothing is written', async () => {
  await withPage(async (call) => {
    const before = await fs.readFile(configPath, 'utf8');
    const bad = await savePart(call, 'habits', (v) => {
      v[0].property = 'tem espaço';
      v[3].sources[0].summary = 'average';
      v.push({ ...v[1] });
    });
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.data.errors.map((e: any) => e.field), ['habits[0].property', 'habits[3].sources[0].summary', 'habits[5]']);
    assert.equal(await fs.readFile(configPath, 'utf8'), before);
  });
});

// --- Theme -------------------------------------------------------------------------------------------

test('the theme: System by default, Light or Dark, saved at once and kept by other saves', async () => {
  assert.equal(validateConfig(settings()).config!.theme, 'system');
  assert.deepEqual(validateConfig({ ...settings(), theme: 'blue' }).errors.map((e) => e.field), ['theme']);
  await withPage(async (call) => {
    for (const theme of ['dark', 'light', 'system']) {
      assert.equal((await call('POST', '/api/theme', { theme })).status, 200);
      assert.equal((await file()).theme, theme);
      assert.equal((await call('GET', '/api/settings')).data.settings.theme, theme);
    }
    assert.equal((await call('POST', '/api/theme', { theme: 'blue' })).status, 400);
    await call('POST', '/api/theme', { theme: 'dark' });
    await savePart(call, 'general', (v) => (v.refreshMinutes = 7));
    assert.equal((await file()).theme, 'dark', 'saving a screen keeps the theme');
  });
});

// --- Accounts ------------------------------------------------------------------------------------------

test('account states: connected (with when the sign-in expires), missing permission, sign in needed', () => {
  const day = 86_400_000;
  const now = Date.UTC(2026, 11, 1, 12);
  const signedInAt = now - 2 * day;
  assert.deepEqual(accountState('p', { signedIn: true, scopes: SCOPES, signedInAt }, false, now), {
    key: 'p', state: 'connected', signedInAt: new Date(signedInAt).toISOString(), expiresAt: new Date(signedInAt + 7 * day).toISOString(),
  });
  // Still working after 7 days: the Google app isn't in Testing, so no expiry is shown.
  assert.equal(accountState('p', { signedIn: true, scopes: SCOPES, signedInAt: now - 30 * day }, false, now).expiresAt, undefined);
  const partial = accountState('p', { signedIn: true, scopes: SCOPES.filter((s) => !s.includes('calendarlist')), signedInAt }, false, now);
  assert.equal(partial.state, 'permission');
  assert.deepEqual(partial.missing, ['https://www.googleapis.com/auth/calendar.calendarlist.readonly']);
  assert.equal(accountState('p', { signedIn: false }, false, now).state, 'signin');
  assert.equal(accountState('p', { signedIn: true, scopes: SCOPES }, true, now).state, 'signin', 'the service found the sign-in expired');
  assert.equal(accountState('p', { signedIn: true }, false, now).state, 'connected', 'permissions not known yet');
});

test('checking an account with Google: older tokens learn their permissions; expired or revoked: sign in', async () => {
  let scopes: string[] | undefined;
  const forced: boolean[] = [];
  const deps = {
    info: async () => ({ signedIn: true, scopes }),
    token: async (_: string, force: boolean) => {
      forced.push(force);
      scopes = SCOPES.slice(0, 1); // what Google says on refresh
    },
  };
  assert.equal((await checkAccount('p', deps, false)).state, 'permission');
  assert.deepEqual(forced, [true], 'a token without known permissions is refreshed once to learn them');
  assert.equal((await checkAccount('p', deps, false)).state, 'permission');
  assert.deepEqual(forced, [true, false]);
  const revoked = { ...deps, token: async () => { throw new AuthError('p', 'invalid_grant'); } };
  assert.equal((await checkAccount('p', revoked, false)).state, 'signin');
  const offline = { info: async () => ({ signedIn: true, scopes: SCOPES }), token: async () => { throw new Error('fetch failed'); } };
  assert.deepEqual(await checkAccount('p', offline, false), { key: 'p', state: 'connected', checkError: 'fetch failed' });
});

test('the page shows each account\'s state, with the missing permission by name', async () => {
  await withPage(async (call) => {
    const accounts = await call('GET', '/api/accounts');
    assert.deepEqual(accounts.data.map((a: any) => [a.key, a.state, a.taskSync]), [['personal', 'connected', true], ['work', 'permission', false]]);
    assert.deepEqual(accounts.data[1].missingNames, ["See the list of Google calendars you're subscribed to"]);
    assert.equal((await call('POST', '/api/signin?account=personal')).status, 202, 'Sign in / Grant permission start the sign-in');
    const here = await call('POST', '/api/signin?account=personal&here=1');
    assert.deepEqual([here.status, here.data.url], [202, 'https://google.example/personal'], 'the page opens Google\'s itself');
    assert.equal((await call('POST', '/api/signin?account=nobody&here=1')).status, 404);
  });
});

test('adding an account: a new key, then sign-in; it starts with everything off', async () => {
  await withPage(async (call, x) => {
    const r = await call('POST', '/api/accounts/add', { key: 'trabalho' });
    assert.equal(r.status, 200);
    assert.deepEqual(x.signIns, ['trabalho']);
    assert.deepEqual((await file()).accounts[2], { key: 'trabalho', taskSync: false, calendars: [] });
    assert.equal((await file()).oauth.clientSecret, SECRET);
  });
});

test('without Obsidian (no .obsidian in the folder), an account is added and settings are saved', async () => {
  await fs.rm(path.join(vault, '.obsidian'), { recursive: true });
  await withPage(async (call, x) => {
    assert.equal((await call('POST', '/api/accounts/add', { key: 'trabalho' })).status, 200);
    assert.deepEqual(x.signIns, ['trabalho']);
    assert.equal((await savePart(call, 'general', (v) => (v.refreshMinutes = 7))).status, 200);
  });
});

test('the first account, with Google left for later in the setup: its client is asked for, and saved with it', async () => {
  const raw = await file();
  await fs.writeFile(configPath, JSON.stringify({ ...raw, accounts: [], taskLists: [], oauth: { clientId: '', clientSecret: '' } }));
  await withPage(async (call, x) => {
    const { roles } = (await call('GET', '/api/settings')).data;
    await fs.mkdir(path.dirname(path.join(vault, roles.dailyTemplate)), { recursive: true });
    await fs.writeFile(path.join(vault, roles.dailyTemplate), '');
    const refused = await call('POST', '/api/accounts/add', { key: 'personal' });
    assert.equal(refused.status, 400);
    assert.deepEqual(refused.data.errors.map((e: any) => e.field), ['clientId', 'clientSecret']);
    const client = { clientId: 'abc123.apps.googleusercontent.com', clientSecret: 'GOCSPX-super-secret-value' };
    assert.equal((await call('POST', '/api/accounts/add', { key: 'personal', ...client })).status, 200);
    assert.deepEqual([(await file()).oauth, (await file()).accounts], [client, [{ key: 'personal', taskSync: true, calendars: [] }]]);
    assert.deepEqual(x.signIns, ['personal']);
    assert.equal(existsSync(path.join(vault, (await call('GET', '/api/settings')).data.roles.tasksFolder)), true, 'a vault set up already gets what Google needs');
    // Another one uses the same client, whatever is sent with it.
    assert.equal((await call('POST', '/api/accounts/add', { key: 'work', clientId: 'other' })).status, 200);
    assert.deepEqual((await file()).oauth, client);
  });
});

test('adding an account: a duplicate key (in any case) or a key with other characters is refused', async () => {
  await withPage(async (call, x) => {
    const before = await fs.readFile(configPath, 'utf8');
    for (const [key, message] of [['personal', /already an account/], ['Personal', /already an account/], ['meu email', /letters, digits/], ['', /Choose a short key/]] as const) {
      const r = await call('POST', '/api/accounts/add', { key });
      assert.equal(r.status, 400, key);
      assert.equal(r.data.errors[0].field, 'newAccount');
      assert.match(r.data.errors[0].message, message);
    }
    assert.equal(await fs.readFile(configPath, 'utf8'), before, 'nothing written');
    assert.deepEqual(x.signIns, []);
  });
});

test('removing an account: what uses it first, then its settings, task lists and sign-in go', async () => {
  await withPage(async (call, x) => {
    const usage = await call('GET', '/api/accounts/usage?account=personal');
    assert.deepEqual(usage.data, { calendars: ['Events'], taskLists: ['Casa'], onlyAccount: false });
    const r = await call('POST', '/api/accounts/remove', { key: 'personal' });
    assert.equal(r.status, 200);
    const f = await file();
    assert.deepEqual(f.accounts.map((a: any) => a.key), ['work']);
    assert.deepEqual(f.taskLists, []);
    assert.deepEqual(x.disconnected, ['personal'], 'revoked and its token deleted');
    assert.equal(x.refreshes(), 1);
    // The last account can't go.
    assert.equal((await call('GET', '/api/accounts/usage?account=work')).data.onlyAccount, true);
    assert.equal((await call('POST', '/api/accounts/remove', { key: 'work' })).status, 400);
    assert.equal((await call('POST', '/api/accounts/remove', { key: 'nobody' })).status, 404);
    assert.deepEqual(x.disconnected, ['personal']);
  });
});

test('disconnecting an account keeps its settings', async () => {
  await withPage(async (call, x) => {
    const before = await fs.readFile(configPath, 'utf8');
    assert.equal((await call('POST', '/api/accounts/disconnect', { key: 'work' })).status, 200);
    assert.deepEqual(x.disconnected, ['work']);
    assert.equal(await fs.readFile(configPath, 'utf8'), before);
  });
});

// --- Linear --------------------------------------------------------------------------------------------------

test('Linear: a key is tried before it is kept, never goes into the settings, and can be removed', async () => {
  await withPage(async (call, x) => {
    const settingsBefore = await fs.readFile(configPath, 'utf8');
    assert.equal((await call('GET', '/api/linear')).data.connected, false);

    const malformed = await call('POST', '/api/linear', { apiKey: 'my password' });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.data.errors[0].field, 'linearKey');

    const refused = await call('POST', '/api/linear', { apiKey: 'lin_api_' + 'b'.repeat(40) });
    assert.equal(refused.status, 400);
    assert.match(refused.data.errors[0].message, /Linear refused this key/);
    assert.equal(existsSync(linearKeyPath(dir)), false, 'a refused key is not kept');

    const ok = await call('POST', '/api/linear', { apiKey: `  ${GOOD_LINEAR_KEY} ` });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.viewer.name, 'Pat');
    assert.equal(x.refreshes(), 1, 'the agenda is refreshed');
    const got = (await call('GET', '/api/linear')).data;
    assert.equal(got.state, 'connected');
    assert.ok(!JSON.stringify(got).includes(GOOD_LINEAR_KEY), 'the key is never sent back to the page');
    assert.equal(await fs.readFile(configPath, 'utf8'), settingsBefore, 'not in the settings');
    assert.ok(!JSON.stringify((await call('POST', '/api/settings/export', {})).data).includes(GOOD_LINEAR_KEY), 'not in an export');

    assert.deepEqual(got.notes, { folder: '', board: null });
    const review = JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8')).vault?.reviewsFolder;
    assert.equal((await call('POST', '/api/linear/notes', { on: true })).status, 200);
    const vault = JSON.parse(readFileSync(path.join(dir, 'config.json'), 'utf8')).vault;
    assert.equal(vault.linearFolder, 'Linear');
    if (review !== undefined) assert.equal(vault.reviewsFolder, review);
    assert.equal((await call('GET', '/api/linear')).data.notes.folder, 'Linear');
    assert.equal((await call('POST', '/api/linear/notes', { on: false })).status, 200);
    assert.equal((await call('GET', '/api/linear')).data.notes.folder, '');
    // Where the other folders have icons a new one has its own, and one that is there already is always kept.
    const on = async () => {
      await call('POST', '/api/linear/notes', { on: true });
      return (await call('GET', '/api/linear')).data.notes.folder;
    };
    await fs.mkdir(path.join(dir, 'NotesBook/✅ Tasks'));
    assert.equal(await on(), '📋 Linear');
    await fs.mkdir(path.join(dir, 'NotesBook/35 linear'));
    assert.equal(await on(), '35 linear');
    assert.equal((await call('POST', '/api/linear/remove')).status, 200);
    assert.equal((await call('GET', '/api/linear')).data.connected, false);
  });
});

// --- The Tasks switch ------------------------------------------------------------------------------------

test('Tasks switch off: its lists stop syncing, mirror notes untouched; a list can\'t be synced while off', async () => {
  await withPage(async (call) => {
    await fs.mkdir(path.join(vault, '05 ✅ Tarefas'), { recursive: true });
    const mirror = path.join(vault, '05 ✅ Tarefas', 'Casa.md');
    await fs.writeFile(mirror, '%% vault-sync:start tarefas %%\n- [ ] Comprar %%t1%%\n%% vault-sync:end tarefas %%\n');
    // Off while a list is still synced: refused, with the list's field.
    const refused = await savePart(call, 'tasks', (v) => (v.taskSync.personal = false));
    assert.equal(refused.status, 400);
    assert.deepEqual(refused.data.errors.map((e: any) => e.field), ['taskLists[0].account']);
    assert.match(refused.data.errors[0].message, /Tasks are off/);
    // Off, with its lists no longer synced (what the page sends after confirming).
    const off = await savePart(call, 'tasks', (v) => {
      v.taskSync.personal = false;
      v.taskLists = [];
    });
    assert.equal(off.status, 200);
    assert.equal((await file()).accounts[0].taskSync, false);
    assert.deepEqual((await file()).taskLists, []);
    assert.equal(await fs.readFile(mirror, 'utf8'), '%% vault-sync:start tarefas %%\n- [ ] Comprar %%t1%%\n%% vault-sync:end tarefas %%\n');
  });
});

test('Tasks switch on: no list is synced by itself', async () => {
  await withPage(async (call) => {
    const on = await savePart(call, 'tasks', (v) => (v.taskSync.work = true));
    assert.equal(on.status, 200);
    const f = await file();
    assert.equal(f.accounts[1].taskSync, true);
    assert.deepEqual(f.taskLists.map((l: any) => l.key), ['casa'], 'the same lists as before');
  });
});

test('Sync new lists: saved per account; lists the service adds are kept, and a page read before is refused', async () => {
  await withPage(async (call) => {
    const on = await savePart(call, 'tasks', (v) => (v.syncNewLists = { personal: true }));
    assert.equal(on.status, 200);
    assert.equal((await file()).accounts[0].syncNewLists, true);
    assert.equal((await file()).accounts[1].syncNewLists, undefined, 'only where it is on');
    const before = await call('GET', '/api/settings');
    // The service finds a new list (and the same one again: not added twice).
    const list = { key: 'geral', account: 'personal', listId: 'L_new', note: 'geral', recurring: false };
    assert.equal(await addTaskLists(configPath, [list]), true);
    assert.equal(await addTaskLists(configPath, [list]), true);
    assert.deepEqual((await file()).taskLists.map((l: any) => l.key), ['casa', 'geral']);
    assert.equal((await file()).taskLists[1].recurring, undefined, 'written as the page writes it');
    // A list that would make the file invalid (its tag taken) isn't written.
    assert.equal(await addTaskLists(configPath, [{ ...list, listId: 'L_other' }]), false);
    // The page read before the list was added can't save over it.
    const stale = await call('POST', '/api/settings', { part: 'tasks', value: { taskSync: { personal: true, work: false }, taskLists: before.data.settings.taskLists }, version: before.data.versions.tasks });
    assert.equal(stale.status, 409);
    const off = await savePart(call, 'tasks', (v) => (v.syncNewLists = { personal: false }));
    assert.equal(off.status, 200);
    assert.equal((await file()).accounts[0].syncNewLists, undefined);
    assert.deepEqual((await file()).taskLists.map((l: any) => l.key), ['casa', 'geral'], 'lists stay synced');
  });
});

test('every route that changes something needs the page itself', async () => {
  await withPage(async (_call, x) => {
    const cookie = await openPage(x.base, x.page);
    for (const route of ['/api/settings', '/api/theme', '/api/accounts/add', '/api/accounts/remove', '/api/accounts/disconnect', '/api/fix/preview', '/api/fix/apply', '/api/apk/copy', '/api/log/open']) {
      const noOrigin = await fetch(`${x.base}${route}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{"key":"personal","theme":"dark"}' });
      assert.equal(noOrigin.status, 403, route);
      const noSession = await fetch(`${x.base}${route}`, { method: 'POST', headers: { origin: x.base, 'content-type': 'application/json' }, body: '{}' });
      assert.equal(noSession.status, 403, route);
    }
    for (const route of ['/api/settings', '/api/accounts', '/api/status', '/api/accounts/usage?account=personal', '/api/log']) {
      assert.equal((await fetch(`${x.base}${route}`)).status, 403, route);
    }
    assert.deepEqual(x.disconnected, []);
    assert.equal((await file()).theme, undefined);
  });
});

test('the service\'s status for the overview: last refresh and warnings', async () => {
  await withPage(async (call) => {
    const r = await call('GET', '/api/status');
    assert.deepEqual(r.data, { lastRefresh: '2026-12-01T10:00:00.000Z', lastError: null, warnings: ['1 marcação por enviar ao Google'], attention: [], version: PC_VERSION, updates: null, installed: false, lastUpdate: null });
  });
});

test('the lists from Google and the vault folders', async () => {
  await withPage(async (call) => {
    const g = await call('GET', '/api/google?account=personal');
    assert.deepEqual(g.data.calendars.items.map((c: any) => c.title), ['Events', 'Health']);
    assert.deepEqual(g.data.taskLists.items.map((l: any) => l.title), ['🏠: Home list']);
    await fs.mkdir(path.join(vault, 'Clubs', 'Book Club'), { recursive: true });
    assert.deepEqual((await call('GET', '/api/folders')).data, ['Clubs', 'Clubs/Book Club'], 'no hidden folders');
  });
});

// --- Vault check ------------------------------------------------------------------------------------

async function goodVault() {
  const o = path.join(vault, '.obsidian');
  await fs.writeFile(path.join(o, 'community-plugins.json'), JSON.stringify(['remotely-save', 'homepage', 'dataview', 'heatmap-tracker']));
  for (const id of ['remotely-save', 'homepage', 'dataview', 'heatmap-tracker']) {
    await fs.mkdir(path.join(o, 'plugins', id), { recursive: true });
    await fs.writeFile(path.join(o, 'plugins', id, 'manifest.json'), '{}');
  }
  await fs.writeFile(path.join(o, 'plugins', 'remotely-save', 'data.json'), '{"refresh_token":"never read"}');
  await fs.writeFile(path.join(o, 'core-plugins.json'), JSON.stringify({ 'daily-notes': true, templates: true, graph: false }));
  await fs.writeFile(path.join(o, 'templates.json'), JSON.stringify({ folder: '80 🧩 Templates' }));
  await fs.writeFile(path.join(o, 'daily-notes.json'), JSON.stringify({ format: 'YYYY/MM/YYYY-MM-DD', folder: '50 📔 Diário', template: '80 🧩 Templates/Diário.md' }));
  await fs.writeFile(path.join(o, 'app.json'), JSON.stringify({ newFileLocation: 'folder', newFileFolderPath: '00 📥 Inbox', alwaysUpdateLinks: true }));
  const w = async (rel: string, text: string) => {
    await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
    await fs.writeFile(path.join(vault, rel), text);
  };
  // The notes as a fix (or the setup script) would create them.
  for (const r of noteRequirements(config())) if (r.create) await w(r.path, r.create);
  await w('05 ✅ Tarefas/Casa.md', '%% vault-sync:start tarefas %%\n%% vault-sync:end tarefas %%\n%% vault-sync:start outras %%\n%% vault-sync:end outras %%\n');
  // The monthly notes' templates and folders, as the setup script makes them.
  await w('80 🧩 Templates/Saúde mensal.md', '# Saúde {{title}}\n');
  await w('80 🧩 Templates/Treinos do mês.md', '# Treinos {{title}}\n');
  await fs.mkdir(path.join(vault, '40 💪 Saúde/Mensal'), { recursive: true });
  await fs.mkdir(path.join(vault, '40 💪 Saúde/Treino/Diário'), { recursive: true });
  await fs.mkdir(path.join(vault, 'Club'));
  await fs.mkdir(path.join(vault, '00 📥 Inbox')); // the Events calendar's notes go to the Inbox (the default)
}
const config = (): Config => validateConfig(settings()).config!;

test('a vault set up right: all ✅, Meld Encrypt as ℹ️; with Syncthing, nothing about Advanced URI', async () => {
  await goodVault();
  const items = await checkVault(config());
  assert.deepEqual(items.filter((i) => i.status === 'warn'), []);
  const info = items.filter((i) => i.status === 'info');
  assert.deepEqual(info.map((i) => i.title), ['Meld Encrypt (optional) is not installed', 'Vault sync: Syncthing', 'Attachments go next to their note']);
  assert.ok(!items.some((i) => i.title.startsWith('Advanced URI')), 'Syncthing has no command for it to run');
});

test('Advanced URI is recommended when the vault sync has a command: Git\'s, or one of your own', async () => {
  await goodVault();
  const advanced = async (extra: object) => (await checkVault(validateConfig({ ...settings(), ...extra }).config!)).find((i) => i.title.startsWith('Advanced URI'));
  const git = await advanced({ vaultSync: 'git' });
  assert.equal(git?.title, 'Advanced URI (recommended) is not installed');
  assert.match(git!.detail!, /sync plugin's command/);
  assert.equal(await advanced({ vaultSync: 'other' }), undefined, 'no command');
  assert.ok(await advanced({ vaultSync: 'other', syncCommand: 'remotely-save:start-sync' }), 'a command of your own');
});

test('the vault check follows Vault sync: its plugin, and for Git a repository', async () => {
  await goodVault();
  const withSync = (vaultSync: string) => validateConfig({ ...settings(), vaultSync }).config!;
  const git = await checkVault(withSync('git'));
  assert.deepEqual(git.filter((i) => i.status === 'warn').map((i) => i.title), ['The vault is a Git repository']);
  const plugin = git.find((i) => i.title.startsWith('Git plugin'))!;
  assert.equal(plugin.status, 'info');
  assert.equal(plugin.title, 'Git plugin is not installed');
  assert.ok(!git.some((i) => /Syncthing/.test(i.title)), 'nothing about Syncthing');

  await fs.mkdir(path.join(vault, '.git'));
  const o = path.join(vault, '.obsidian');
  await fs.mkdir(path.join(o, 'plugins', 'obsidian-git'), { recursive: true });
  await fs.writeFile(path.join(o, 'plugins', 'obsidian-git', 'manifest.json'), '{}');
  await fs.writeFile(path.join(o, 'community-plugins.json'), JSON.stringify(['obsidian-git', 'homepage', 'dataview', 'heatmap-tracker']));
  const ready = await checkVault(withSync('git'));
  assert.deepEqual(ready.filter((i) => i.status === 'warn'), []);
  assert.ok(ready.some((i) => i.status === 'ok' && i.title === 'Git plugin installed and enabled'));

  const other = await checkVault(withSync('other'));
  assert.deepEqual(other.filter((i) => i.status === 'warn'), []);
  assert.ok(other.some((i) => i.status === 'info' && i.title === 'Vault sync: Something else'));
});

test('Advanced URI installed and enabled: ✅', async () => {
  await goodVault();
  const o = path.join(vault, '.obsidian');
  await fs.mkdir(path.join(o, 'plugins', 'obsidian-advanced-uri'), { recursive: true });
  await fs.writeFile(path.join(o, 'plugins', 'obsidian-advanced-uri', 'manifest.json'), '{}');
  await fs.writeFile(path.join(o, 'community-plugins.json'), JSON.stringify(['remotely-save', 'homepage', 'dataview', 'heatmap-tracker', 'obsidian-advanced-uri']));
  const items = await checkVault(validateConfig({ ...settings(), vaultSync: 'git' }).config!);
  assert.ok(items.some((i) => i.status === 'ok' && i.title === 'Advanced URI installed and enabled'));
});

test('connecting Obsidian, as the page does it: refused while it is open, then written, with a copy', async () => {
  await goodVault();
  await fs.writeFile(path.join(vault, '.obsidian', 'app.json'), '{"vimMode":true}');
  await fs.mkdir(path.join(dir, 'obsidian'), { recursive: true });
  await fs.writeFile(path.join(dir, 'obsidian', 'obsidian.json'), JSON.stringify({ vaults: { abc123: { path: vault, open: true } } }));
  let running = true;
  await withPage(async (call) => {
    const s = (await call('GET', '/api/obsidian/state')).data;
    assert.deepEqual([s.known, s.open, s.settings.map((x: any) => x.id)], [true, true, ['newNotes', 'links', 'look']]);
    const send = () => call('POST', '/api/obsidian/connect', { ids: ['links'], version: s.version });
    assert.deepEqual(await send(), { status: 409, data: { ok: false, why: 'open' } });
    running = false;
    const r = await send();
    assert.equal(r.status, 200);
    assert.equal(await fs.readFile(path.join(r.data.backupDir, 'app.json'), 'utf8'), '{"vimMode":true}');
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(vault, '.obsidian', 'app.json'), 'utf8')), { vimMode: true, alwaysUpdateLinks: true });
    assert.deepEqual(await send(), { status: 409, data: { ok: false, why: 'changed' } });
  }, { obsidian: { env: { APPDATA: dir }, running: async () => running } });
});

test('no request of the page is written twice: the second would never answer', async () => {
  const code = await fs.readFile(path.join(import.meta.dirname, '..', 'src', 'settings', 'server.ts'), 'utf8');
  const all = [...code.matchAll(/case route === '([A-Z]+ [^']+)'/g)].map((m) => m[1]);
  assert.ok(all.length > 30);
  assert.deepEqual(all.filter((r, i) => all.indexOf(r) !== i), []);
});

test('the vault check never reads data.json and never writes anything', async () => {
  await goodVault();
  const read = fs.readFile;
  const opened: string[] = [];
  (fs as any).readFile = (p: any, ...rest: any[]) => (opened.push(String(p)), (read as any)(p, ...rest));
  const listing = async (d: string): Promise<string[]> =>
    (await fs.readdir(d, { recursive: true, withFileTypes: true })).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort();
  const before = await Promise.all((await listing(vault)).map(async (f) => [f, (await fs.stat(f)).mtimeMs]));
  try {
    await checkVault(config());
  } finally {
    (fs as any).readFile = read;
  }
  assert.ok(opened.length > 5);
  assert.deepEqual(opened.filter((p) => p.endsWith('data.json')), []);
  const after = await Promise.all((await listing(vault)).map(async (f) => [f, (await fs.stat(f)).mtimeMs]));
  assert.deepEqual(after, before);
});

test('each problem is a ⚠️ with one sentence on how to fix it in Obsidian', async () => {
  await goodVault();
  const o = path.join(vault, '.obsidian');
  await fs.writeFile(path.join(o, 'community-plugins.json'), JSON.stringify(['homepage'])); // Dataview, Heatmap off
  await fs.rm(path.join(o, 'plugins', 'heatmap-tracker'), { recursive: true }); // not installed
  await fs.writeFile(path.join(o, 'core-plugins.json'), JSON.stringify(['templates'])); // old list format, Daily notes off
  await fs.writeFile(path.join(o, 'daily-notes.json'), JSON.stringify({ format: 'YYYY-MM-DD', folder: '50 📔 Diário', template: '80 🧩 Templates/Diário', autorun: true }));
  await fs.writeFile(path.join(o, 'app.json'), '{}');
  await fs.writeFile(path.join(vault, '50 📔 Diário/📉 Hábitos.md'), '---\nobjetivo_ativo: muitos\n---\n');
  await fs.rm(path.join(vault, 'Club'), { recursive: true });
  const warns = (await checkVault(config())).filter((i) => i.status === 'warn');
  assert.deepEqual(warns.map((w) => w.title), [
    'Dataview installed and enabled',
    'Heatmap Tracker installed and enabled',
    'Daily notes is turned on',
    'Daily notes: date format is YYYY/MM/YYYY-MM-DD',
    '"Open daily note on startup" is off',
    'New notes go to "00 📥 Inbox"',
    '"Automatically update internal links" is on',
    'Habits note has the properties objetivo_ativo, objetivo_power',
    'Habits note has a heatmap for each habit',
    'Habits note: objetivo_ativo is a number',
    'Folder "Club" (for calendar notes)',
  ]);
  // objetivo_power and the heatmaps are missing: fixable; objetivo_ativo is there but wrong: only by hand.
  assert.deepEqual(warns.filter((w) => w.fix).map((w) => w.fix), ['habits-note|properties', 'habits-note|blocks']);
  assert.ok(warns.every((w) => w.detail && /\.$/.test(w.detail)));
  assert.match(warns[1].detail!, /Browse → search "Heatmap Tracker" → Install/);
  assert.match(warns[0].detail!, /turn on Dataview/);
});

test("monthly notes: a missing template or folder is a ⚠️ that says what to do; none while they're off", async () => {
  await goodVault();
  await fs.rm(path.join(vault, '80 🧩 Templates/Treinos do mês.md'));
  await fs.rm(path.join(vault, '40 💪 Saúde/Mensal'), { recursive: true });
  const warns = (await checkVault(config())).filter((i) => i.status === 'warn');
  assert.deepEqual(warns.map((w) => [w.title, w.fix]), [
    ['Folder "40 💪 Saúde/Mensal" (for the monthly note "YYYY-MM Saúde")', undefined],
    ['Template "80 🧩 Templates/Treinos do mês.md" (for the training log)', undefined],
  ]);
  assert.match(warns[1].detail!, /or change the template under Folders and notes\.$/);
  const off = validateConfig({ ...settings(), vault: { ...PT_LAYOUT, monthlyNotes: [], trainingLog: { ...PT_LAYOUT.trainingLog, template: '' } } }).config!;
  assert.deepEqual((await checkVault(off)).filter((i) => i.status === 'warn'), []);
});

test("the phone app's folder: ✅ when there, only ℹ️ when not (the phone app is optional)", async () => {
  await goodVault();
  assert.ok((await checkVault(config())).some((i) => i.status === 'ok' && i.title === `Folder "40 💪 Saúde/Treino/Diário" (for the phone app's files)`));
  const elsewhere = validateConfig({ ...settings(), vault: { ...PT_LAYOUT, phone: { ...PT_LAYOUT.phone, folder: 'Phone' } } }).config!;
  const items = await checkVault(elsewhere);
  assert.deepEqual(items.filter((i) => i.status === 'warn'), []);
  assert.ok(items.some((i) => i.status === 'info' && i.title === `Folder "Phone" (for the phone app's files) doesn't exist yet`));
});

test("an empty file the phone app writes is ⚠️ (it didn't arrive whole); other notes in its folder aren't its", async () => {
  await goodVault();
  const folder = path.join(vault, ...PT_LAYOUT.phone.folder.split('/'));
  await fs.writeFile(path.join(folder, '2026-11 Sono (telemóvel).md'), '');
  await fs.writeFile(path.join(folder, '2026-11 Treinos (telemóvel).md'), '# ok\n');
  // The training log can live in the same folder: empty, it's not the app's (the service fills it at its refresh).
  await fs.writeFile(path.join(folder, '2026-12 Treinos.md'), '');
  const warns = (await checkVault(config())).filter((i) => i.status === 'warn');
  assert.deepEqual(warns.map((i) => i.title), [`Phone app file "${PT_LAYOUT.phone.folder}/2026-11 Sono (telemóvel).md" is empty`]);
  assert.match(warns[0].detail!, /didn't arrive whole/);
});

test('a missing mirror note is ℹ️ (the service creates it); missing markers are ⚠️', async () => {
  await goodVault();
  await fs.writeFile(path.join(vault, '05 ✅ Tarefas/Casa.md'), 'sem marcadores');
  let items = await checkVault(config());
  const casa = items.filter((i) => i.status === 'warn' && i.title.startsWith('Mirror note "Casa"'));
  assert.deepEqual(casa.map((i) => [i.title, i.fix]), [
    ['Mirror note "Casa" has the tarefas markers', 'mirror:casa|section:tarefas'],
    ['Mirror note "Casa" has the outras markers', 'mirror:casa|section:outras'],
  ]);
  await fs.rm(path.join(vault, '05 ✅ Tarefas/Casa.md'));
  items = await checkVault(config());
  assert.ok(items.some((i) => i.status === 'info' && i.title === 'Mirror note "Casa" "05 ✅ Tarefas/Casa.md" doesn\'t exist yet' && !i.fix));
});

// --- Phone ----------------------------------------------------------------------------------------------

const status = (when: string) =>
  `---\nultima_sincronizacao: ${when}\nresultado: "OK: 3 workouts in 7 days, 5000 steps today. Nothing changed."\nversao_app: 0.2.0\nsincronizacao_em_segundo_plano: true\n---\n`;

test('the phone status file: fresh, stale, missing, garbled', () => {
  const now = new Date('2026-12-01T22:00:00Z');
  const fresh = parsePhoneStatus(status('2026-12-01T20:00:00Z'), now, 12);
  assert.deepEqual(fresh, {
    found: true, lastSync: '2026-12-01T20:00:00.000Z', result: 'OK: 3 workouts in 7 days, 5000 steps today. Nothing changed.',
    version: '0.2.0', background: true, stale: false, hoursAgo: 2,
  });
  assert.equal(parsePhoneStatus(status('2026-12-01T09:00:00Z'), now, 12).stale, true, '13 hours');
  assert.deepEqual(parsePhoneStatus(null, now, 12), { found: false, stale: true });
  const garbled = parsePhoneStatus('não é frontmatter', now, 12);
  assert.equal(garbled.found, true);
  assert.equal(garbled.stale, true);
  assert.equal(garbled.lastSync, undefined);
});

test('the phone status file in English reads the same as in Portuguese', () => {
  const now = new Date('2026-12-02T10:00:00Z');
  const read = (f: string) => parsePhoneStatus(readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8'), now, 12);
  const en = read('phone-status-en.md');
  assert.deepEqual(en, read('phone-status.md'));
  assert.equal(en.version, '0.2.0');
  assert.equal(en.background, true);
});

test("the phone app's last sync failed only when its result says so", async () => {
  const { syncFailed } = await import(new URL('../src/settings/static/page/core.js', import.meta.url).href);
  assert.equal(syncFailed('OK: 3 workouts in 7 days, 5000 steps today. Nothing changed.'), false);
  assert.equal(syncFailed('Failed: the vault folder is gone'), true);
  assert.equal(syncFailed(undefined), false, 'no result yet');
});

test('the Phone screen offers to open Obsidian only while it is closed, and only where it is installed', async () => {
  for (const [running, installed, offered] of [[false, true, true], [true, true, false], [false, false, false]]) {
    const x = await startPage({ obsidian: { running: async () => running }, hasObsidian: () => installed });
    try {
      const res = await fetch(`${x.base}/api/phone`, { headers: { cookie: await openPage(x.base, x.page) } });
      const data: any = await res.json();
      assert.equal(data.obsidianRunning, running);
      assert.equal(data.obsidianUri, offered ? `obsidian://open?vault=${encodeURIComponent(path.basename(vault))}` : undefined);
    } finally {
      await x.control.close();
    }
  }
});

test("the phone app's files: stuck when none changed on this PC for longer than the threshold, unless background sync is off", () => {
  const now = new Date('2026-12-01T22:00:00Z');
  const sevenHoursAgo = new Date('2026-12-01T15:00:00Z');
  // As on the PC: the status file arrives with the other files, so its last sync is never after their change.
  const on = parsePhoneStatus(status('2026-12-01T14:58:00Z'), now, 12);
  assert.deepEqual(phoneFilesStuck(sevenHoursAgo, on, now, 6), { lastChange: '2026-12-01T15:00:00.000Z', hoursAgo: 7, stuck: true });
  assert.equal(phoneFilesStuck(sevenHoursAgo, on, now, 8).stuck, false, 'within the threshold');
  assert.equal(phoneFilesStuck(new Date('2026-12-01T20:00:00Z'), on, now, 6).stuck, false, 'changed recently');
  const off = parsePhoneStatus(status('2026-12-01T14:58:00Z').replace('segundo_plano: true', 'segundo_plano: false'), now, 12);
  assert.equal(phoneFilesStuck(sevenHoursAgo, off, now, 6).stuck, false, 'background sync off: the app writes only when opened');
  assert.equal(phoneFilesStuck(sevenHoursAgo, parsePhoneStatus(null, now, 12), now, 6).stuck, true, 'only monthly files, no status file');
  assert.equal(phoneFilesStuck(undefined, parsePhoneStatus(null, now, 12), now, 6).stuck, false, 'no phone files at all');
});

test("the phone app's files: the newest of the status file and this and last month's files", async () => {
  const c = config();
  const now = new Date('2026-12-01T22:00:00Z');
  assert.equal(await phoneFilesLastChange(c, now), undefined);
  const folder = path.join(c.vaultPath, c.vault.phone.folder);
  await fs.mkdir(folder, { recursive: true });
  const write = async (name: string, when: string) => {
    const f = path.join(folder, name);
    await fs.writeFile(f, 'x');
    await fs.utimes(f, new Date(when), new Date(when));
  };
  await write(c.vault.phone.statusFile, '2026-12-01T10:00:00Z');
  await write(c.vault.phone.logFile.replace('YYYY-MM', '2026-11'), '2026-12-01T12:00:00Z');
  await write(c.vault.phone.logFile.replace('YYYY-MM', '2026-10'), '2026-12-01T21:00:00Z');
  assert.equal((await phoneFilesLastChange(c, now))?.toISOString(), '2026-12-01T12:00:00.000Z', "October's file isn't one the app still writes");
});

test('the shared example of the status file reads as the app writes it', async () => {
  const text = await fs.readFile(new URL('./fixtures/phone-status.md', import.meta.url), 'utf8');
  const s = parsePhoneStatus(text, new Date('2026-12-02T10:00:00Z'), 12);
  assert.equal(s.version, '0.2.0');
  assert.equal(s.background, true);
  assert.equal(s.lastSync, '2026-12-02T09:30:00.000Z');
  assert.equal(s.result, 'OK: 2 workouts in 7 days, 7421 steps today. Updated 2026-12.');
});

test('the APK: none built (the build command), then built (its version), then copied; only the release build counts', async () => {
  assert.deepEqual((await apkInfo(dir)).built, false);
  assert.match((await apkInfo(dir)).buildCommand, /gradlew\.bat assembleRelease/);
  await assert.rejects(copyApk(dir, path.join(dir, 'out')), /No APK/);
  // A debug build (signed with the debug key) is never offered for the phone.
  const debug = path.join(dir, 'android', 'app', 'build', 'outputs', 'apk', 'debug');
  await fs.mkdir(debug, { recursive: true });
  await fs.writeFile(path.join(debug, 'app-debug.apk'), 'DEBUG');
  await fs.writeFile(path.join(debug, 'output-metadata.json'), JSON.stringify({ elements: [{ versionCode: 9, versionName: '0.9.0', outputFile: 'app-debug.apk' }] }));
  assert.equal((await apkInfo(dir)).built, false);
  const out = path.join(dir, 'android', 'app', 'build', 'outputs', 'apk', 'release');
  await fs.mkdir(out, { recursive: true });
  await fs.writeFile(path.join(out, 'app-release.apk'), 'APK');
  await fs.writeFile(path.join(out, 'output-metadata.json'), JSON.stringify({ elements: [{ versionCode: 2, versionName: '0.2.0', outputFile: 'app-release.apk' }] }));
  const info = await apkInfo(dir);
  assert.equal(info.version, '0.2.0');
  const { copiedTo } = await copyApk(dir, path.join(dir, 'Cloud', 'NotesBook-os'));
  assert.equal(path.basename(copiedTo), 'NotesBook-0.2.0.apk');
  assert.equal(await fs.readFile(copiedTo, 'utf8'), 'APK');
});

// --- Log ------------------------------------------------------------------------------------------------

/** The page with its state folder in the test's folder, and what Open log file was asked to open. */
async function withLogPage(fn: (call: Call, log: string, opened: string[]) => Promise<void>) {
  const stateDir = path.join(dir, 'state');
  await fs.writeFile(configPath, JSON.stringify({ ...settings(), stateDir }, null, 2));
  const opened: string[] = [];
  const x = await startPage({ openFile: (f) => void opened.push(f) });
  const cookie = await openPage(x.base, x.page);
  const call: Call = async (method, route, body) => {
    const res = await fetch(`${x.base}${route}`, { method, headers: { cookie, origin: x.base, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    assert.match(res.headers.get('content-type') ?? '', /^application\/json/, 'JSON, never HTML');
    return { status: res.status, data: await res.json() };
  };
  try {
    await fn(call, path.join(stateDir, 'notesbook-os.log'), opened);
  } finally {
    await x.control.close();
  }
}

test('the Log screen: no log file yet is no lines, and nothing to open', async () => {
  await withLogPage(async (call, log, opened) => {
    const r = await call('GET', '/api/log');
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { path: log, exists: false, lines: [], more: false });
    assert.equal((await call('POST', '/api/log/open')).status, 404);
    assert.deepEqual(opened, []);
  });
});

test('the Log screen: the end of the log, each line with its level; the text as it is, for the page to show as text', async () => {
  await withLogPage(async (call, log, opened) => {
    await fs.mkdir(path.dirname(log), { recursive: true });
    const lines = Array.from({ length: 600 }, (_, i) => `2026-12-01T10:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}.000Z INFO line ${i}`);
    lines.push('2026-12-01T11:00:00.000Z WARN Daily/<b>Note</b> & "Other": could not read <script>alert(1)</script>');
    lines.push('2026-12-01T11:00:01.000Z ERROR Error: boom', '    at refresh (sync.ts:1:1)');
    await fs.writeFile(log, lines.join('\n') + '\n');
    const r = await call('GET', '/api/log');
    assert.equal(r.status, 200);
    assert.equal(r.data.exists, true);
    assert.equal(r.data.more, true);
    assert.equal(r.data.lines.length, 500, 'only the end');
    assert.deepEqual(r.data.lines[0], { time: '2026-12-01T10:01:43.000Z', level: 'INFO', text: 'line 103' });
    assert.deepEqual(r.data.lines.slice(-3), [
      { time: '2026-12-01T11:00:00.000Z', level: 'WARN', text: 'Daily/<b>Note</b> & "Other": could not read <script>alert(1)</script>' },
      { time: '2026-12-01T11:00:01.000Z', level: 'ERROR', text: 'Error: boom' },
      { time: null, level: 'ERROR', text: '    at refresh (sync.ts:1:1)' },
    ]);
    assert.equal((await call('POST', '/api/log/open')).status, 200);
    assert.deepEqual(opened, [log]);
  });
});

test('the Log screen shows the log as text, never as HTML', async () => {
  const js = await fs.readFile(path.join(import.meta.dirname, '..', 'src', 'settings', 'static', 'page', 'log.js'), 'utf8');
  const render = js.slice(js.indexOf('function renderLog'), js.indexOf('async function openLogFile'));
  assert.ok(render.includes("el('td', { class: 'log-text', text: shortPaths(full), title: full === shortPaths(full) ? undefined : full })"));
  assert.doesNotMatch(render, /innerHTML|insertAdjacentHTML|outerHTML/);
});

test('the log tail reads only the end of a big file, and never a half line', async () => {
  const log = path.join(dir, 'big.log');
  const line = (i: number) => `2026-12-01T10:00:00.000Z INFO ${'x'.repeat(200)} ${i}`;
  await fs.writeFile(log, Array.from({ length: 5000 }, (_, i) => line(i)).join('\r\n') + '\r\n');
  const t = await readLogTail(log, 2000);
  assert.ok(t.lines.length < 2000, 'not the whole ~1 MB');
  assert.ok(t.lines.every((l) => l.time !== null && l.level === 'INFO'), 'each line whole');
  assert.equal(t.lines.at(-1)!.text, `${'x'.repeat(200)} 4999`);
  assert.equal(t.more, true);
  const small = path.join(dir, 'small.log');
  await fs.writeFile(small, `${line(1)}\n`);
  assert.deepEqual(await readLogTail(small), { path: small, exists: true, lines: [{ time: '2026-12-01T10:00:00.000Z', level: 'INFO', text: `${'x'.repeat(200)} 1` }], more: false });
});

// --- Help ------------------------------------------------------------------------------------------------

test('help pages: the Markdown in docs/ as HTML, escaped', () => {
  const html = renderMarkdown(
    '# Title\n\nSome **bold**, *italic*, `code <b>` and [a doc](troubleshooting.md), [Google](https://google.com), [a file](../README.md).\n\n' +
      '- one\n- two\n  continued\n\n1. first\n2. second\n\n```powershell\nnpm run x <y>\n```\n\n| A | B |\n|---|---|\n| 1 | <script> |\n\n<script>alert(1)</script>\n',
  );
  assert.match(html, /<h2>Title<\/h2>/);
  assert.match(html, /<strong>bold<\/strong>, <em>italic<\/em>, <code>code &lt;b&gt;<\/code>/);
  assert.ok(html.includes('<a href="#/help/troubleshooting">a doc</a>'));
  assert.match(html, /<a href="https:\/\/google.com" target="_blank" rel="noopener noreferrer">Google<\/a>/);
  assert.match(html, /, a file\./, 'links to repo files become plain text');
  assert.match(html, /<ul><li>one<\/li><li>two continued<\/li><\/ul>/);
  assert.match(html, /<ol><li>first<\/li><li>second<\/li><\/ol>/);
  assert.match(html, /<pre><code>npm run x &lt;y&gt;<\/code><\/pre>/);
  assert.match(html, /<td>&lt;script&gt;<\/td>/);
  assert.ok(!html.includes('<script>'));
});

test('help pages: images are left out', () => {
  assert.equal(renderMarkdown('Text.\n\n![The overview](images/overview.png)\n\nMore ![x](a.png) here.\n'), '<p>Text.</p>\n<p>More  here.</p>');
});

test('help pages: an indented code block belongs to its list item, and the list continues', () => {
  const html = renderMarkdown('1. Build it:\n\n   ```powershell\n   cd android\n   .\\gradlew.bat x\n   ```\n\n2. Copy it.\n3. Open it.\n');
  assert.equal(html, '<ol><li>Build it:<pre><code>cd android\n.\\gradlew.bat x</code></pre></li><li>Copy it.</li><li>Open it.</li></ol>');
});

test("help pages: the lines after an item's code block are one paragraph", () => {
  assert.equal(renderMarkdown('- One:\n\n  ```\n  x\n  ```\n\n  Then **two\n  words** more.\n'), '<ul><li>One:<pre><code>x</code></pre><p>Then <strong>two words</strong> more.</p></li></ul>');
});

test('help pages: a longer fence shows a code block inside it', () => {
  assert.equal(renderMarkdown('````markdown\n## A\n```dataview\nLIST\n```\n````\n\nText.\n'), '<pre><code>## A\n```dataview\nLIST\n```</code></pre>\n<p>Text.</p>');
});

test('the help docs in docs/ are served, each with its title', async () => {
  await withPage(async (call) => {
    await fs.mkdir(path.join(dir, 'docs'));
    await fs.writeFile(path.join(dir, 'docs', 'troubleshooting.md'), '# Troubleshooting\n\nText.');
    await fs.writeFile(path.join(dir, 'docs', 'google-setup.md'), '# Google setup\n');
    const r = await call('GET', '/api/help');
    assert.deepEqual(r.data.map((d: any) => [d.name, d.title]), [['google-setup', 'Google setup'], ['troubleshooting', 'Troubleshooting']]);
    // In Portuguese: the ones there are, and the others in English. No other language is a folder to read from.
    await fs.mkdir(path.join(dir, 'docs', 'pt'));
    await fs.writeFile(path.join(dir, 'docs', 'pt', 'troubleshooting.md'), '# Resolução de problemas\n');
    const titles = async (language: string) => (await call('GET', `/api/help?language=${language}`)).data.map((d: any) => d.title);
    assert.deepEqual(await titles('pt'), ['Google setup', 'Resolução de problemas']);
    assert.deepEqual(await titles('..%2Fdocs%2Fpt'), ['Google setup', 'Troubleshooting']);
    // The notebook's own guides are only there with the notebook.
    await fs.writeFile(path.join(dir, 'docs', 'questions.md'), '# Questions\n');
    assert.deepEqual(await titles('en'), ['Google setup', 'Troubleshooting']);
  });
});

test("the guides: every one in docs/ is a help page, and none has the developer's own vault or accounts", async () => {
  const docs = path.join(import.meta.dirname, '..', 'docs');
  const files = (await fs.readdir(docs)).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort();
  assert.deepEqual(files, [...HELP_DOCS].sort());
  assert.deepEqual((await fs.readdir(path.join(docs, 'pt'))).sort(), files.map((n) => `${n}.md`).sort(), 'the same guides in Portuguese');
  for (const n of files) assert.doesNotMatch(await fs.readFile(path.join(docs, 'pt', `${n}.md`), 'utf8'), /pessoal\b|no meu vault|\/(Diário|Saúde|Treino|Tarefas)\b/i, `pt/${n}`);
  for (const f of [...files.map((n) => path.join(docs, `${n}.md`)), path.join(docs, '..', 'README.md'), path.join(docs, '..', 'CONTRIBUTING.md')]) {
    const text = await fs.readFile(f, 'utf8');
    for (const personal of [/pessoal/i, /Diário|Saúde|Treino|Tarefas|Revisão|telemóvel/, /in my vault/i]) {
      assert.doesNotMatch(text, personal, path.basename(f));
    }
  }
});

test('the Apps screen saves its own part; a bad address is refused, and an empty list removes it', async () => {
  await withPage(async (call) => {
    const r = await call('GET', '/api/settings');
    assert.equal(r.data.appTypes.books, '📚 Books');
    const ok = await savePart(call, 'apps', (v) => v.push({ name: 'StoryGraph', type: 'books', url: 'https://app.thestorygraph.com/profile/x' }));
    assert.equal(ok.status, 200);
    assert.deepEqual((await file()).apps, [{ name: 'StoryGraph', type: 'books', url: 'https://app.thestorygraph.com/profile/x' }]);
    const bad = await savePart(call, 'apps', (v) => v.push({ name: '', type: 'films', url: 'javascript:alert(1)' }));
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.data.errors.map((e: any) => e.field), ['apps[1].name', 'apps[1].url']);
    assert.equal((await file()).apps.length, 1, 'nothing saved');
    assert.equal((await savePart(call, 'apps', (v) => v.splice(0))).status, 200);
    assert.equal((await file()).apps, undefined);
  });
});

test('the Notifications screen saves its own part: kinds off, balloons, the phone hours; an unknown kind is refused', async () => {
  await withPage(async (call) => {
    const r = await call('GET', '/api/settings');
    assert.equal(r.data.attentionKinds.review.level, 'blue');
    assert.equal(r.data.attentionKinds.refreshFailed.level, 'red');
    const ok = await savePart(call, 'notifications', (v) => {
      v.notifications = { off: ['vaultCheck'], balloons: false };
      v.phoneFilesStaleHours = 8;
    });
    assert.equal(ok.status, 200);
    const f = await file();
    assert.deepEqual(f.notifications, { off: ['vaultCheck'], balloons: false });
    assert.equal(f.phoneFilesStaleHours, 8);
    const bad = await savePart(call, 'notifications', (v) => (v.notifications = { off: ['everything'] }));
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.data.errors.map((e: any) => e.field), ['notifications.off[0]']);
    // Back to the defaults: left out of the file.
    assert.equal((await savePart(call, 'notifications', (v) => { v.notifications = undefined; v.phoneFilesStaleHours = undefined; })).status, 200);
    assert.equal((await file()).notifications, undefined);
    assert.equal((await file()).phoneFilesStaleHours, undefined);
    // The General screen no longer touches the phone hours.
    await savePart(call, 'notifications', (v) => (v.phoneStaleHours = 20));
    await savePart(call, 'general', (v) => (v.refreshMinutes = 4));
    assert.equal((await file()).phoneStaleHours, 20);
  });
});

test('the QR code encoder (vendored) is served to the page, as a script', async () => {
  const { page, control, base } = await startPage();
  try {
    const cookie = await openPage(base, page);
    const res = await fetch(`${base}/qrcode.js`, { headers: { cookie } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type')!, /text\/javascript/);
    assert.match(await res.text(), /var qrcode = function/);
  } finally {
    await control.close();
  }
});

test('the notebook is only there when turned on, and only for the page opened with a token', async () => {
  for (const notebook of [false, true]) {
    const { page, control, base } = await startPage({ notebook });
    try {
      const cookie = await openPage(base, page);
      const status = async (p: string, init: RequestInit = {}) => (await fetch(base + p, { ...init, headers: { cookie, ...init.headers } })).status;
      for (const p of ['/notebook', '/notebook.css', '/screens.css', '/vendor/codemirror.js', '/page/notemerge.js', '/api/notebook']) assert.equal(await status(p), notebook ? 200 : 404, p);
      if (!notebook) continue;
      const html = await fetch(`${base}/notebook`, { headers: { cookie } });
      const nonce = /'nonce-([^']{20,})'/.exec(html.headers.get('content-security-policy')!)![1];
      assert.ok((await html.text()).includes(`content="${nonce}"`), 'the editor may add its styles');
      assert.doesNotMatch((await fetch(base, { headers: { cookie } })).headers.get('content-security-policy')!, /nonce/);
      assert.match(await (await fetch(`${base}/page/notemerge.js`, { headers: { cookie } })).text(), /export function mergeNotes\(/);
      for (const note of ['../settings.json', 'C:/x.md', '.obsidian/x.md']) assert.equal(await status(`/api/notebook/note?note=${encodeURIComponent(note)}`), 422, note);
      assert.equal(await status('/api/notebook/sync', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json', Origin: base } }), 422);
      const save = { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json', Origin: 'https://example.com' } };
      assert.equal(await status('/api/notebook/sync', save), 403, 'another site');
      assert.notEqual((await fetch(`${base}/api/notebook`)).status, 200, 'without the session');
      const opened = await fetch(page.pageUrl('/notebook'), { redirect: 'manual' });
      assert.equal(opened.headers.get('location'), '/notebook');
      // What the tray and the Start menu open.
      const given = await callService<{ url: string; notebook: boolean }>(dir, 'POST', '/page-token');
      assert.match(given!.url, /^http:\/\/127\.0\.0\.1:\d+\/notebook\?t=/);
      assert.equal(given!.notebook, true);
      // Only as a service, and in the browser: chosen on the page, and what opens NotesBook is told.
      const choose = (body: object) => status('/api/opens', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', Origin: base } });
      const told = async () => {
        const { notesIn, openIn, vaultUri } = (await callService<any>(dir, 'POST', '/page-token'))!;
        return [notesIn, openIn, vaultUri.startsWith('obsidian://')];
      };
      assert.deepEqual(await told(), ['notesbook', 'window', true]);
      assert.equal(await choose({ notesIn: 'obsidian' }), 200);
      assert.deepEqual(await told(), ['obsidian', 'window', true]);
      assert.equal(await choose({ openIn: 'browser' }), 200);
      assert.deepEqual(await told(), ['obsidian', 'browser', true]);
      assert.equal(await choose({ openIn: 'a file' }), 400);
      const book: any = await (await fetch(`${base}/api/notebook`, { headers: { cookie } })).json();
      assert.deepEqual([book.notesIn, book.openIn], ['obsidian', 'browser']);
    } finally {
      await control.close();
    }
  }
});

test("the page's modules are served as scripts, and nothing else under /page/", async () => {
  const { page, control, base } = await startPage();
  try {
    const cookie = await openPage(base, page);
    const res = await fetch(`${base}/page/core.js`, { headers: { cookie } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type')!, /text\/javascript/);
    assert.match(await res.text(), /export function el\(/);
    assert.match(await (await fetch(`${base}/page.js`, { headers: { cookie } })).text(), /from '\.\/page\/core\.js'/);
    for (const p of ['/page/nothing.js', '/page/Core.js', '/page/%2e%2e%2fserver.ts', '/page/core.ts']) {
      assert.equal((await fetch(`${base}${p}`, { headers: { cookie } })).status, 404, p);
    }
    // Without the page's session, nothing.
    assert.notEqual((await fetch(`${base}/page/core.js`)).status, 200);
  } finally {
    await control.close();
  }
});

test("the page's scripts parse: a syntax error would leave every screen blank", async () => {
  const { execFileSync } = await import('node:child_process');
  const dir = path.join(import.meta.dirname, '..', 'src', 'settings', 'static');
  const scripts = (await fs.readdir(dir, { recursive: true })).filter((f) => f.endsWith('.js'));
  assert.ok(scripts.includes('page.js'));
  assert.ok(scripts.includes(path.join('page', 'core.js')));
  for (const f of scripts) execFileSync(process.execPath, ['--check', path.join(dir, f)], { stdio: 'pipe' });
});

// --- Vault sync --------------------------------------------------------------------------------------

test('vault sync: left out it is Syncthing; the cloud methods it replaced are "other"; an unknown method or a malformed command is refused', () => {
  const v = (extra: object) => validateConfig({ ...settings(), ...extra });
  assert.equal(v({}).config!.vaultSync, 'syncthing');
  for (const former of ['onedrive', 'google-drive']) assert.equal(v({ vaultSync: former }).config!.vaultSync, 'other', former);
  assert.equal(v({}).config!.syncCommand, '');
  assert.equal(v({ vaultSync: 'git', syncCommand: ' obsidian-git:pull ' }).config!.syncCommand, 'obsidian-git:pull');
  assert.deepEqual(v({ vaultSync: 'dropbox' }).errors.map((e) => e.field), ['vaultSync']);
  assert.deepEqual(v({ syncCommand: 'Sync now' }).errors.map((e) => e.field), ['syncCommand']);
  assert.deepEqual(v({ syncCommand: 3 }).errors.map((e) => e.field), ['syncCommand']);
});

test('Git conflict markers: only the three kinds of marker lines together', () => {
  assert.equal(hasConflictMarkers('<<<<<<< HEAD\na\n=======\nb\n>>>>>>> origin/main\n'), true);
  assert.equal(hasConflictMarkers('Title\n=======\n\ntext\n'), false, 'a Setext heading underline');
  assert.equal(hasConflictMarkers('> <<<<<<< quoted\n'), false);
  assert.equal(hasConflictMarkers('<<<<<<< HEAD\nonly one side'), false);
});

// --- Today --------------------------------------------------------------------------------------------

test("the Today screen's data needs the page's session", async () => {
  const x = await startPage({ today: async () => ({ date: '2026-12-01' }) as any });
  try {
    assert.equal((await fetch(`${x.base}/api/today`)).status, 403);
    const cookie = await openPage(x.base, x.page);
    const res = await fetch(`${x.base}/api/today`, { headers: { cookie } });
    assert.deepEqual([res.status, await res.json()], [200, { date: '2026-12-01' }]);
  } finally {
    await x.control.close();
  }
});

test('a task is followed on the health page and let go, each kept once in the settings', async () => {
  await fs.mkdir(path.join(vault, 'Daily'), { recursive: true });
  await withPage(async (call) => {
    const follow = (body: object) => call('POST', '/api/notebook/follow', body);
    assert.equal((await follow({ title: ' Vitamins ' })).status, 200);
    await follow({ title: 'vitamins' });
    await follow({ title: 'Stretch' });
    assert.deepEqual((await file()).healthTasks, ['vitamins', 'Stretch']);
    assert.notEqual((await follow({ title: ' ' })).status, 200);
    assert.equal((await call('GET', '/api/notebook/follow')).status, 200);
    await follow({ title: 'Vitamins', off: true });
    await follow({ title: 'Stretch', off: true });
    assert.equal((await file()).healthTasks, undefined);
  }, { notebook: true });
});

test("turning a habit's heatmap off takes it out of the habits note", async () => {
  await withPage(async (call) => {
    const { roles, habits } = (await call('GET', '/api/settings')).data;
    const note = path.join(vault, roles.habitsNote);
    await fs.mkdir(path.dirname(note), { recursive: true });
    const habit = habits.find((h: any) => h.type === 'checkbox');
    await fs.writeFile(note, `# H\n\n## ${habit.name}\n\`\`\`heatmap-tracker\nproperty: ${habit.property}\n\`\`\`\n`);
    const set = (off: boolean) => savePart(call, 'habits', (v) => { const h = v.find((x: any) => x.property === habit.property); if (off) h.heatmap = false; else delete h.heatmap; });
    assert.equal((await set(true)).status, 200);
    assert.equal((await fs.readFile(note, 'utf8')).trim(), '# H');
    assert.equal((await set(false)).status, 200);
    assert.ok((await fs.readFile(note, 'utf8')).includes(`property: ${habit.property}`));
  });
});
