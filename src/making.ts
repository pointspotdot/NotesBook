// SPDX-License-Identifier: GPL-3.0-or-later
// The projects you worked on in a day: the daily note's `making` list ([[Scarf]], [[Projects/Course|Course]]). A day
// that links a project counts as it moving (the weekly review's stalled projects), the project's note lists its days
// (a Dataview block, projectDaysBlock), a habit can follow it (a day with anything in it), and the reviews count the
// days spent on each project.

import { linkTarget, mediaKey } from './dailyMedia.ts';
import type { Texts } from './i18n.ts';
import { readListProperty } from './vault/frontmatter.ts';

/** The daily notes' list of the projects worked on that day. */
export const MAKING_PROPERTY = 'making';

/** The day's projects, as written: links or plain text, without repeats. */
export function dayMaking(text: string): string[] {
  return [...new Set(readListProperty(text, MAKING_PROPERTY).map((i) => i.trim()).filter(Boolean))];
}

/** A project worked on in a period: the item as written (a link stays a link), its days, and the latest of them. */
export interface Made {
  item: string;
  days: number;
  last: string;
}

/** What a list item names: its note's name or path for a link, the text otherwise; compared like a link (mediaKey). */
const itemKey = (item: string) => mediaKey(linkTarget(item) ?? item);

/**
 * The projects worked on in the days' notes (`dates[i]` is `notes[i]`'s day; null: no note), in the order first
 * seen. Links to the same note in another form ([[Scarf]], [[Projects/Scarf|the scarf]]) are told apart only by what
 * they name, so the same name counts once.
 */
export function madeIn(dates: string[], notes: (string | null)[]): Made[] {
  const out = new Map<string, Made>();
  notes.forEach((text, i) => {
    for (const item of text ? dayMaking(text) : []) {
      const key = itemKey(item).split('/').at(-1)!;
      const had = out.get(key);
      if (!had) out.set(key, { item, days: 1, last: dates[i] });
      else {
        had.days++;
        if (dates[i] > had.last) had.last = dates[i];
      }
    }
  });
  return [...out.values()];
}

/** Whether a day's item names the project (its note's path, or its name: links in Obsidian may give either). */
export function namesProject(item: string, project: { note: string; name: string }): boolean {
  const key = itemKey(item);
  return key === mediaKey(project.note) || key === mediaKey(project.name);
}

/** The latest of the days (YYYY-MM-DD) whose item names the project; undefined when none does. */
export function lastMade(project: { note: string; name: string }, made: Made[]): string | undefined {
  return made.filter((m) => namesProject(m.item, project)).reduce<string | undefined>((last, m) => (!last || m.last > last ? m.last : last), undefined);
}

/** A project note's days (Dataview): the daily notes whose `making` links it, oldest first. */
export function projectDaysBlock(dailyFolder: string, t: Texts): string[] {
  const daily = dailyFolder.replace(/\\/g, '/').replace(/\/+$/, '');
  return ['', t.mediaDays, '```dataview', `TABLE WITHOUT ID file.link AS "${t.columns.day}"`, `FROM "${daily}"`, `WHERE contains(${MAKING_PROPERTY}, this.file.link)`, 'SORT file.day ASC', '```'];
}
