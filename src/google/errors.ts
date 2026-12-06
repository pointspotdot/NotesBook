// SPDX-License-Identifier: GPL-3.0-or-later
/** The account must sign in again (no token, or the refresh token was revoked or expired). */
export class AuthError extends Error {
  readonly account: string;
  constructor(account: string, message: string) {
    super(message);
    this.account = account;
  }
}

/** A Google API call failed with an HTTP status. */
export class GoogleError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
