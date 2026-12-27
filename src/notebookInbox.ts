// SPDX-License-Identifier: GPL-3.0-or-later
// The Inbox page: what waits to be filed, together: the vault's inbox and the one of each area (an association, a job).
// The notes stay in their folders until each one is filed or deleted.

import type { Config } from './config.ts';
import { type AreaInbox, areaInboxes } from './notebookArea.ts';
import { dividerPages, inboxFiles, inboxNotes, inboxOf, type NoteItem } from './notebook.ts';

type C = Pick<Config, 'vaultPath' | 'vault' | 'taskLists' | 'stateDir' | 'language'>;

export interface InboxPage {
  /** The vault's own; null without one. */
  own: NoteItem[] | null;
  /** Those of the areas that have something, each with where its notes can go. */
  areas: (AreaInbox & { divider: string })[];
}

/** The dividers with inboxes of their own. */
export const withInboxes = (pages: Awaited<ReturnType<typeof dividerPages>>): string[] => pages.filter((d) => d.kind === 'area' && !d.hidden && !d.archive).map((d) => d.folder);

export async function readInbox(c: C): Promise<InboxPage> {
  const mine = inboxOf(c);
  const areas = (await Promise.all(withInboxes(await dividerPages(c)).map(async (divider) => (await areaInboxes(c, divider, [mine])).map((a) => ({ ...a, divider }))))).flat();
  return { own: mine ? await inboxNotes(c) : null, areas: areas.filter((a) => a.notes.length) };
}

/** How many notes wait, without reading them. `areas`: the dividers with inboxes, when they're known. */
export async function waiting(c: C, areas?: string[]): Promise<number> {
  const mine = inboxOf(c);
  const counts = await Promise.all((areas ?? withInboxes(await dividerPages(c))).map(async (d) => (await areaInboxes(c, d, [mine], false)).reduce((n, a) => n + a.waiting, 0)));
  return (await inboxFiles(c)).length + counts.reduce((a, b) => a + b, 0);
}
