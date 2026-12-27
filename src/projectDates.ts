// SPDX-License-Identifier: GPL-3.0-or-later
// The day a project finished, when its status was changed outside NotesBook (a card dragged on Obsidian's board, or the
// property typed by hand): the monthly and yearly reviews read it. A project that goes on again loses it, as it does when
// that is chosen in the notebook. Only a change seen here counts: projects finished before are left as they are.

import { promises as fs } from 'node:fs';
import { localDate } from './dates.ts';
import { projectState } from './notebook.ts';
import { vaultNotes } from './projects.ts';
import type { RefreshContext } from './sync.ts';
import { readProperty, setOrAddProperties, setProperties } from './vault/frontmatter.ts';
import { vaultFile } from './vault/roles.ts';

export async function followProjects(ctx: Pick<RefreshContext, 'config' | 'io' | 'log' | 'state' | 'now'>): Promise<void> {
  const { config, io, log, state } = ctx;
  const seen = (state.projectStates ??= {});
  const media = config.vault.mediaFolder?.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').normalize('NFC').toLowerCase();
  const present = new Set<string>();
  for (const name of await vaultNotes(config)) {
    // Titles have a status too, with days of their own (mediaStatus.ts).
    if (media && name.toLowerCase().startsWith(`${media}/`)) continue;
    const rel = `${name}.md`;
    const file = vaultFile(config.vaultPath, rel);
    const text = await io.read(file);
    if (text === null || !readProperty(text, 'status')?.trim()) continue;
    const now = projectState(text);
    const finished = readProperty(text, 'finished')?.trim();
    // Another kind of note can have a status of its own: a project says when it finished, or was in progress or paused.
    if (now === 'other' && finished === undefined) continue;
    present.add(rel);
    const before = seen[rel];
    if (before && before !== now) {
      let next: string | null = null;
      if (now === 'finished' && !finished) {
        // The note's last change is the day the card was dragged, also when the PC was off then.
        const changed = localDate((await fs.stat(file).catch(() => null))?.mtime ?? ctx.now);
        const today = localDate(ctx.now);
        next = setOrAddProperties(text, { finished: changed < today ? changed : today });
      } else if (before === 'finished' && finished) next = setProperties(text, { finished: '' });
      if (next && next !== text) {
        // Changed meanwhile: seen again at the next refresh.
        if (!(await io.update(file, text, next, 'finished'))) continue;
        log.info(`Updated ${rel}: ${now === 'finished' ? 'the day it finished' : 'not finished any more'}`);
      }
    }
    seen[rel] = now;
  }
  for (const rel of Object.keys(seen)) if (!present.has(rel)) delete seen[rel];
}
