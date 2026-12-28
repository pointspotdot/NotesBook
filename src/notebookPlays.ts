// SPDX-License-Identifier: GPL-3.0-or-later
// The shelf with the actual plays: the tabletop games watched or listened to, whose notes are kept with each game's
// system (liveplay.ts) and not in the media folder. They stand on the first shelf there is, so each is in one place.

import type { Config } from './config.ts';
import { systemOf, systemsAndLiveplays } from './liveplay.ts';
import { dividerPages, type Play, shelves } from './notebook.ts';
import { vaultNotes } from './projects.ts';
import { latelyIn } from './recentMedia.ts';
import { VaultIO } from './vault/io.ts';

type C = Pick<Config, 'vaultPath' | 'vault' | 'language' | 'stateDir' | 'taskLists'>;

/** The actual plays on the pages with games. */
async function plays(c: C, systemsPages: string[]): Promise<Play[]> {
  const notes = (await Promise.all(systemsPages.map((folder) => vaultNotes(c, folder)))).flat();
  if (!notes.length) return [];
  const { systems, liveplays } = await systemsAndLiveplays(c as Config, new VaultIO(true, () => {}), notes);
  return liveplays.map((l) => ({ note: l.rel, text: l.text, system: systemOf(l, systems) }));
}

/** A shelf's page. */
export async function shelfPage(c: C, folder: string, now = new Date()): ReturnType<typeof shelves> {
  const pages = (await dividerPages(c)).filter((d) => d.folder && !d.archive && !d.hidden);
  const first = pages.find((d) => d.kind === 'shelf')?.folder === folder;
  return shelves(c, folder, first ? await plays(c, pages.filter((d) => d.kind === 'systems').map((d) => d.folder)) : [], await latelyIn(c, now));
}
