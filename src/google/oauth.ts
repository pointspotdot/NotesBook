// SPDX-License-Identifier: GPL-3.0-or-later
// Google sign-in for a desktop app: OAuth 2.0 with PKCE and a loopback redirect.
// Tokens are stored per account in %LOCALAPPDATA%\notesbook-os\tokens\<account>.json.

import { readSecretJson, removeSecret, writeSecretJson } from '../secrets.ts';
import type { Language } from '../config.ts';
import { texts } from '../i18n.ts';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { tokensDir } from '../paths.ts';
import { consoleGoesToLog } from '../log.ts';
import { AuthError } from './errors.ts';
import { listenLocally } from '../localPort.ts';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events.readonly',
  // The list of calendars, for the settings page (names and IDs only).
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/tasks',
];
/** Asked for only from the account whose calendar gets the appointments (appointments.ts), the period (periodCalendar.ts) or the workouts (workoutCalendar.ts). */
export const WRITE_EVENTS = 'https://www.googleapis.com/auth/calendar.events';

/** The permissions an account needs, by what the settings ask of it. */
export const scopesFor = (account?: { calendars: { appointments?: string; period?: string; workouts?: string }[] }): string[] =>
  account?.calendars.some((c) => c.appointments || c.period || c.workouts) ? [...SCOPES, WRITE_EVENTS] : SCOPES;

export interface OAuthClient {
  clientId: string;
  clientSecret: string;
}

interface TokenFile {
  refresh_token: string;
  access_token?: string;
  /** ms since epoch */
  expires_at?: number;
  /** The permissions Google granted (missing in tokens saved by older versions, until the next refresh). */
  scopes?: string[];
  /** When the account signed in (ms since epoch). Older tokens don't have it. */
  signed_in_at?: number;
  /** signed_in_at was estimated from an older token file's creation time (when it was encrypted). */
  signed_in_estimated?: boolean;
}

/** The token folder; tests point it elsewhere. */
let dir = () => tokensDir();
export function setTokensDirForTests(d: string): void {
  dir = () => d;
}
const tokenPath = (account: string) => path.join(dir(), `${account}.json`);
const base64url = (b: Buffer) => b.toString('base64url');

async function readTokens(account: string): Promise<TokenFile | null> {
  try {
    // Encrypted for this Windows user (secrets.ts). A plain one from an older version is encrypted now; its creation
    // time, the estimate of when it signed in, is kept first.
    return await readSecretJson<TokenFile>(tokenPath(account), (t: TokenFile, created) =>
      t?.signed_in_at || !created ? t : { ...t, signed_in_at: created, signed_in_estimated: true },
    );
  } catch {
    return null;
  }
}

async function writeTokens(account: string, t: TokenFile): Promise<void> {
  await writeSecretJson(tokenPath(account), t);
}

async function tokenRequest(params: Record<string, string>): Promise<any> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(30_000),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`token request failed: ${res.status} ${body.error ?? ''} ${body.error_description ?? ''}`.trim());
    (err as any).oauthError = body.error;
    throw err;
  }
  return body;
}

/** A valid access token for the account, refreshing it when needed. Throws AuthError if the account must sign in again. */
export async function accessToken(client: OAuthClient, account: string, forceRefresh = false): Promise<string> {
  const t = await readTokens(account);
  if (!t?.refresh_token) throw new AuthError(account, `account "${account}" is not signed in`);
  if (!forceRefresh && t.access_token && (t.expires_at ?? 0) > Date.now() + 60_000) return t.access_token;

  let body: any;
  try {
    body = await tokenRequest({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: t.refresh_token,
      grant_type: 'refresh_token',
    });
  } catch (e) {
    if ((e as any).oauthError === 'invalid_grant') {
      throw new AuthError(account, `account "${account}" must sign in again (${(e as Error).message})`);
    }
    throw e;
  }
  await writeTokens(account, {
    ...t,
    refresh_token: body.refresh_token ?? t.refresh_token,
    access_token: body.access_token,
    expires_at: Date.now() + Number(body.expires_in ?? 3600) * 1000,
    ...(body.scope ? { scopes: String(body.scope).split(' ') } : {}),
  });
  return body.access_token;
}

/** What's known about an account's sign-in, without asking Google. */
export interface TokenInfo {
  signedIn: boolean;
  /** Undefined: not known yet (a token saved by an older version). */
  scopes?: string[];
  /** When it signed in; for older tokens, when the token file was created (estimated). */
  signedInAt?: number;
  estimated?: boolean;
}

export async function tokenInfo(account: string): Promise<TokenInfo> {
  const t = await readTokens(account);
  if (!t?.refresh_token) return { signedIn: false };
  if (t.signed_in_at) return { signedIn: true, scopes: t.scopes, signedInAt: t.signed_in_at, ...(t.signed_in_estimated ? { estimated: true } : {}) };
  const created = await fs.stat(tokenPath(account)).then((s) => s.birthtimeMs, () => undefined);
  return { signedIn: true, scopes: t.scopes, signedInAt: created, estimated: created !== undefined };
}

/** Asks Google to revoke the account's sign-in (best effort), then deletes its token file. */
export async function disconnect(account: string): Promise<{ revoked: boolean }> {
  const t = await readTokens(account);
  let revoked = false;
  if (t?.refresh_token) {
    try {
      const res = await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: t.refresh_token }),
        signal: AbortSignal.timeout(20_000),
      });
      // 400 invalid_token: already revoked or expired, which is what we want.
      revoked = res.ok || res.status === 400;
    } catch {
      revoked = false;
    }
  }
  await removeSecret(tokenPath(account));
  return { revoked };
}

function openBrowser(url: string): void {
  try {
    spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore' }).unref();
  } catch {
    // The URL is printed too.
  }
}

/**
 * Interactive sign-in: opens the browser, waits for Google to redirect back, stores the tokens. [open]: where Google's page
 * opens. A browser only lets a page close itself when another page opened it, or when nothing was clicked on the way.
 */
export async function signIn(client: OAuthClient, account: string, loginHint?: string, language: Language = 'pt', scopes = SCOPES, open: (url: string) => void = openBrowser): Promise<void> {
  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash('sha256').update(verifier).digest());
  const state = base64url(randomBytes(16));

  const server = http.createServer();
  const port = await listenLocally(server);
  const redirectUri = `http://127.0.0.1:${port}`;

  const params = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  });
  if (loginHint) params.set('login_hint', loginHint);
  const url = `${AUTH_URL}?${params}`;

  // In a terminal, the link in case the browser doesn't open. Never in the log file: it names the client and the
  // account's email address, and the browser has it anyway.
  if (consoleGoesToLog()) console.log(`Signing in account "${account}": Google's sign-in page opens in the browser.`);
  else console.log(`Signing in account "${account}". If the browser doesn't open, visit:\n\n${url}\n`);
  open(url);

  let code: string;
  try {
    code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out after 5 minutes')), 5 * 60_000);
      server.on('request', (req, res) => {
        const q = new URL(req.url ?? '/', redirectUri).searchParams;
        if (!q.has('code') && !q.has('error')) {
          res.writeHead(404).end();
          return;
        }
        const ok = q.get('state') === state && q.has('code');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<p>${ok ? texts(language).signedIn : texts(language).signInFailed}</p>${ok ? '<script>window.close()</script>' : ''}`);
        clearTimeout(timer);
        if (ok) resolve(q.get('code')!);
        else reject(new Error(`sign-in failed: ${q.get('error') ?? 'state mismatch'}`));
      });
    });
  } finally {
    server.close();
  }

  const body = await tokenRequest({
    client_id: client.clientId,
    client_secret: client.clientSecret,
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  if (!body.refresh_token) throw new Error('Google returned no refresh token. Remove the app from your account permissions and try again.');
  const granted = String(body.scope ?? '').split(' ').filter(Boolean);

  // Saved even when a permission was left unticked: the account then shows "Missing permission".
  await writeTokens(account, {
    refresh_token: body.refresh_token,
    access_token: body.access_token,
    expires_at: Date.now() + Number(body.expires_in ?? 3600) * 1000,
    scopes: granted,
    signed_in_at: Date.now(),
  });
  const missing = scopes.filter((s) => !granted.includes(s));
  if (missing.length) throw new Error(`Signed in, but not all permissions were granted (missing: ${missing.join(', ')}). Sign in again and allow every permission.`);
  console.log(`Account "${account}" signed in. Tokens saved in ${tokenPath(account)}`);
}

/** What is wrong with a Google client, if anything. */
export function clientProblems(clientId: string, clientSecret: string): { field: string; message: string }[] {
  const errors: { field: string; message: string }[] = [];
  if (!clientId.endsWith('.apps.googleusercontent.com')) errors.push({ field: 'clientId', message: 'The client ID ends with .apps.googleusercontent.com: load the client file from Google Cloud, or paste it.' });
  if (!clientSecret) errors.push({ field: 'clientSecret', message: 'Paste the client secret too (it is in the client file).' });
  return errors;
}
