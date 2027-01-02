// SPDX-License-Identifier: GPL-3.0-or-later
// A port of this PC's own for a local server, one that a browser opens. Browsers refuse some ports whatever answers
// there (the Fetch standard's "bad ports"), and Windows can hand one out: the window would then stay empty.

import type { Server } from 'node:http';

/** The refused ones that can be handed out: those from 1024. */
export const REFUSED_PORTS: ReadonlySet<number> = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
]);

/**
 * Starts the server on a free port of 127.0.0.1, and gives the port: `first` when it's free, so that what was open at
 * that address still works. A refused one is let go, and another asked for.
 */
export async function listenLocally(server: Pick<Server, 'listen' | 'close' | 'address' | 'once' | 'off'>, first = 0): Promise<number> {
  const listen = (port: number) => new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  for (let tries = 0; tries < 100; tries++) {
    if (tries || !first) await listen(0);
    else await listen(first).catch(() => listen(0)); // another program has it
    const { port } = server.address() as { port: number };
    if (!REFUSED_PORTS.has(port)) return port;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  throw new Error('No port that a browser opens is free on this PC.');
}
