// SPDX-License-Identifier: GPL-3.0-or-later
// What you cooked in a day: the daily note's `cooking` list ([[Tomato soup]]), apart from the projects in `making`, so
// that a dinner is no day on a project and ticks no habit that follows them. The list is added to a day's note the
// first time something is cooked in it. A recipe's note lists its days (a Dataview block, recipeDaysBlock).

import type { Texts } from './i18n.ts';
import { readListProperty } from './vault/frontmatter.ts';

/** The daily notes' list of what was cooked that day. */
export const COOKING_PROPERTY = 'cooking';

/** A habit called `cooking` has a tick or a number there: it isn't something cooked. The phone app says the same (DayNote.items). */
const HABITS_OWN = /^(?:true|false|\d+(?:[.,]\d+)?)$/i;

/** The day's dishes, as written: links or plain text, without repeats. */
export function dayCooking(text: string): string[] {
  return [...new Set(readListProperty(text, COOKING_PROPERTY).map((i) => i.trim()).filter((i) => i && !HABITS_OWN.test(i)))];
}

/** A recipe note's days (Dataview): the daily notes whose `cooking` links it, the latest first. */
export function recipeDaysBlock(dailyFolder: string, t: Texts): string[] {
  const daily = dailyFolder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  return ['', t.mediaDays, '```dataview', `TABLE WITHOUT ID file.link AS "${t.columns.day}"`, `FROM "${daily}"`, `WHERE contains(${COOKING_PROPERTY}, this.file.link)`, 'SORT file.day DESC', '```'];
}
