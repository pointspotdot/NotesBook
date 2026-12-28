// SPDX-License-Identifier: GPL-3.0-or-later
// The titles you read, watched, played or listened to lately, for a shelf's first page: the ones in the last days'
// lists, and the ones you started or finished in those days. The phone app does the same (Recent in Shelf.kt); both are
// tested on test/fixtures/media-recent.json.

import type { Config } from './config.ts';
import { dayMediaItems, linkTarget } from './dailyMedia.ts';
import { localDate } from './dates.ts';
import { lastDays, nameKey } from './listedMedia.ts';
import { VaultIO } from './vault/io.ts';
import { dailyNote, vaultFile } from './vault/roles.ts';

/** How many days are lately, today's included. */
export const LATELY = 7;

/** `days`: a day each (YYYY-MM-DD), oldest first, with its note's text. Gives the last day a title was used, by its note and its own days. */
export function lately(days: { date: string; text: string }[]): (note: string, own: string[]) => string | undefined {
  const listed = new Map<string, string>();
  for (const { date, text } of days) {
    for (const item of dayMediaItems(text)) {
      const target = linkTarget(item);
      if (target !== null) listed.set(nameKey(target), date);
    }
  }
  const [from, to] = [days[0]?.date ?? '', days.at(-1)?.date ?? ''];
  return (note, own) => [listed.get(nameKey(note)) ?? '', ...own.filter((d) => d >= from && d <= to)].sort().at(-1) || undefined;
}

export async function latelyIn(c: Pick<Config, 'vaultPath' | 'vault'>, now: Date): Promise<ReturnType<typeof lately>> {
  const io = new VaultIO(true, () => {});
  return lately(await Promise.all(lastDays(localDate(now), LATELY).map(async (date) => ({ date, text: (await io.read(vaultFile(c.vaultPath, dailyNote(c.vault, date)))) ?? '' }))));
}
