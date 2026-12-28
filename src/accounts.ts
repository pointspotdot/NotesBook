// SPDX-License-Identifier: GPL-3.0-or-later
// Each Google account's state, as the settings page and the tray show it:
//   connected   signed in with every permission notesbook-os needs
//   permission  signed in, but a permission was left unticked (or is new): "Grant permission"
//   signin      not signed in, or the sign-in expired or was revoked: "Sign in"

import { AuthError } from './google/errors.ts';
import { SCOPES, type TokenInfo } from './google/oauth.ts';

export type AccountStateKind = 'connected' | 'permission' | 'signin';

export interface AccountState {
  key: string;
  state: AccountStateKind;
  /** The permissions it lacks (state "permission"). */
  missing?: string[];
  signedInAt?: string;
  /** When the sign-in stops working while the Google app is in Testing (refresh tokens last 7 days). */
  expiresAt?: string;
  /** The dates are estimated (a token saved before sign-in dates were recorded). */
  estimated?: boolean;
  /** Google couldn't be asked just now (offline): the state is what was known before. */
  checkError?: string;
}

/** While a Google app's publishing status is "Testing", its refresh tokens expire after 7 days. */
export const TESTING_TOKEN_DAYS = 7;
const DAY = 86_400_000;

/** The state from the token file and the service's last refresh, without asking Google. */
export function accountState(key: string, info: TokenInfo, needsSignIn: boolean, now = Date.now(), scopes = SCOPES): AccountState {
  if (!info.signedIn || needsSignIn) return { key, state: 'signin' };
  const dates: Partial<AccountState> = {};
  if (info.signedInAt !== undefined) {
    dates.signedInAt = new Date(info.signedInAt).toISOString();
    const expires = info.signedInAt + TESTING_TOKEN_DAYS * DAY;
    // Still working after 7 days: the app isn't in Testing, so there's no expiry to show.
    if (expires > now) dates.expiresAt = new Date(expires).toISOString();
    if (info.estimated) dates.estimated = true;
  }
  const missing = info.scopes ? scopes.filter((s) => !info.scopes!.includes(s)) : [];
  if (missing.length) return { key, state: 'permission', missing, ...dates };
  return { key, state: 'connected', ...dates };
}

export interface AccountDeps {
  info(account: string): Promise<TokenInfo>;
  /** Gets an access token (refreshing it when `force`): throws AuthError when the sign-in no longer works. */
  token(account: string, force: boolean): Promise<unknown>;
}

/**
 * The state, checked with Google: the sign-in still works, and (for tokens saved by older versions)
 * which permissions it has.
 */
export async function checkAccount(key: string, deps: AccountDeps, needsSignIn: boolean, now = Date.now(), scopes = SCOPES): Promise<AccountState> {
  const before = await deps.info(key);
  const known = accountState(key, before, needsSignIn, now, scopes);
  if (!before.signedIn) return known;
  try {
    await deps.token(key, before.scopes === undefined || needsSignIn);
  } catch (e) {
    if (e instanceof AuthError) return { key, state: 'signin' };
    return { ...known, checkError: (e as Error).message };
  }
  return accountState(key, await deps.info(key), false, now, scopes);
}

/** Readable names of permissions, for the page. */
export const SCOPE_NAMES: Record<string, string> = {
  'https://www.googleapis.com/auth/calendar.events.readonly': 'See events on your calendars',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly': "See the list of Google calendars you're subscribed to",
  'https://www.googleapis.com/auth/calendar.events': 'View and edit events on all your calendars',
  'https://www.googleapis.com/auth/tasks': 'Create, edit, organize and delete all your tasks',
};
