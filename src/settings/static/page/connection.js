// SPDX-License-Identifier: GPL-3.0-or-later
// @ts-check
// Every request of the pages to the service. A page's session ends after hours without use (the PC asleep, say) and
// when the service restarts. In NotesBook's own window the page doesn't have to be opened again: it says it was let go
// (`notesbookLost`), the window (scripts/settings-window.ps1) sees it and brings a new link, and the request that was
// refused is made again. In a browser nothing brings a link: the page says it has expired,
// and that a browser can be remembered (homeAddress.ts).

/** How long a refused request waits for the window's link. */
const WAIT = 10_000;

/** What the window and the page say to each other. @type {any} */
const shared = globalThis;
/** @type {((back: boolean) => void)[]} */
let waiting = [];

/** Whether this is NotesBook's own window, and not a browser. */
export const inWindow = () => Boolean(shared.notesbookWindow);

/** Waits for a new session. False when none comes. @returns {Promise<boolean>} */
function renewed() {
  if (!inWindow()) return Promise.resolve(false);
  shared.notesbookLost = true;
  return new Promise((done) => {
    const late = setTimeout(() => done(false), WAIT);
    waiting.push((back) => (clearTimeout(late), done(back)));
  });
}

/** fetch(), made again after a new session when this one has ended. @param {string} url @param {RequestInit} [init] */
export async function call(url, init) {
  let res;
  try {
    res = await fetch(url, init);
  } catch (e) {
    // No answer: stopped, or back at another address. It isn't made again here, as it may have been done.
    if (e instanceof TypeError) shared.notesbookLost = true;
    throw e;
  }
  // 403 is said before anything is done with the request, so making it again does nothing twice.
  if (res.status !== 403) shared.notesbookLost = false;
  else if (await renewed()) return fetch(url, init);
  return res;
}

/**
 * The window brings a link. At the same address it starts a new session, with the page as it is. At another one, the
 * page goes there, unless `mayGo` says that something in it isn't saved.
 * @param {string} link
 * @param {() => Promise<boolean>} mayGo
 */
export async function reconnect(link, mayGo) {
  const url = new URL(link);
  if (url.origin !== location.origin) {
    if (await mayGo()) location.href = `${url.origin}${location.pathname}${url.search}${location.hash}`;
    return;
  }
  if (!(await fetch(url.pathname + url.search).then((r) => r.ok, () => false))) return;
  shared.notesbookLost = false;
  const all = waiting;
  waiting = [];
  for (const done of all) done(true);
}
