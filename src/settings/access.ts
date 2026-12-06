// SPDX-License-Identifier: GPL-3.0-or-later
// Who may open the settings page: whoever got a page token from the tray (through the control
// connection, which needs the control token). A page token works once, within a minute, and becomes
// a session cookie. Sessions end after 8 hours without use, or when the service stops.

import { randomBytes } from 'node:crypto';

const TOKEN_TTL = 60_000;
const SESSION_IDLE = 8 * 3_600_000;
export const SESSION_COOKIE = 'nb_session';

export class PageAccess {
  private tokens = new Map<string, number>(); // token → expires at
  private sessions = new Map<string, number>(); // session → last used at
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** A new page token, valid once, for a minute. */
  issueToken(): string {
    const t = randomBytes(24).toString('base64url');
    this.tokens.set(t, this.now() + TOKEN_TTL);
    return t;
  }

  /** Swaps a page token for a new session; null if it's unknown, used or expired. */
  redeem(token: string): string | null {
    const expires = this.tokens.get(token);
    this.tokens.delete(token);
    if (expires === undefined || expires < this.now()) return null;
    const session = randomBytes(24).toString('base64url');
    this.sessions.set(session, this.now());
    return session;
  }

  /** Whether the request's session cookie is a live session (and marks it used). */
  check(cookieHeader: string | undefined): boolean {
    const session = parseCookies(cookieHeader)[SESSION_COOKIE];
    const last = session ? this.sessions.get(session) : undefined;
    if (last === undefined || this.now() - last > SESSION_IDLE) {
      if (session) this.sessions.delete(session);
      return false;
    }
    this.sessions.set(session!, this.now());
    return true;
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
