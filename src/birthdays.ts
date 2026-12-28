// SPDX-License-Identifier: GPL-3.0-or-later
// The birthdays in the people's notes, as all-day events: in the day's agenda, in the morning summary and among next
// week's events in the weekly review. They are only read, never sent to Google; one that a calendar has already is left
// to it.

import type { CalendarEvent } from './agenda.ts';
import type { Config } from './config.ts';
import { addDays } from './dates.ts';
import { texts } from './i18n.ts';
import { fold } from './notebook.ts';
import { readBirthdays, nextBirthday } from './notebookPeople.ts';
import type { RefreshContext } from './sync.ts';
import { eventKeys } from './whoWith.ts';

const SAYS_BIRTHDAY = /🎂|\b(?:birthday|aniversario|anos)\b/u;
const words = (s: string) => ` ${fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** Whether an event that day is this person's birthday already: it says so, and has their name. */
const saysIt = (e: CalendarEvent, name: string, date: string) =>
  e.allDay && e.startDate! <= date && date < e.endDate! && SAYS_BIRTHDAY.test(fold(e.title)) && words(e.title).includes(words(name));

/** The birthdays on these days that `events` don't have. A failure to read them never holds up the agenda. */
export async function birthdayEvents(ctx: { config: Config; log: Pick<RefreshContext['log'], 'warn'> }, dates: string[], events: CalendarEvent[]): Promise<CalendarEvent[]> {
  const { config, log } = ctx;
  const t = texts(config.language);
  try {
    const people = await readBirthdays(config);
    return dates.flatMap((date) => people.flatMap(({ note, name, birthday }): CalendarEvent[] => {
      const next = nextBirthday(birthday, date);
      if (next.date !== date || events.some((e) => saysIt(e, name, date))) return [];
      const whoKeys = eventKeys('people', 'birthdays', { id: `${date}/${note}` });
      return [{ title: `🎂 ${t.birthday(name, next.turns)}`, calendar: t.birthdays, allDay: true, startDate: date, endDate: addDays(date, 1), note, ...(whoKeys ? { whoKeys } : {}) }];
    }));
  } catch (e) {
    log.warn(`Could not read the people's birthdays: ${(e as Error).message}`);
    return [];
  }
}
