// SPDX-License-Identifier: GPL-3.0-or-later
// The next events with someone, for that person's page here and on the phone. Only what repeats is known to be with them
// before its day comes, so the calendars are read ahead only when one of their series has someone, and once an hour.

import { addDays, hhmm, localDate, startOfLocalDay } from './dates.ts';
import type { AheadEvent } from './state.ts';
import type { RefreshContext } from './sync.ts';
import { eventKeys, whoOf } from './whoWith.ts';

const DAYS = 60;
/** How many times of each series. */
const EACH = 3;
const HOUR = 3_600_000;

export async function updateWhoAhead(ctx: RefreshContext, today: string, authFailed: Set<string>): Promise<void> {
  const { config, state, google, now, io } = ctx;
  const who = state.who ?? {};
  const has = (account: string, calendar: string) => Object.entries(who).some(([k, w]) => w.who.length > 0 && k.startsWith(`series:${account}/${calendar}/`));
  const calendars = config.accounts.flatMap((a) => a.calendars.filter((c) => c.agenda && has(a.key, c.id)).map((c) => ({ account: a.key, id: c.id, name: c.name })));
  if (!calendars.length) return void delete state.whoAhead;
  if (calendars.some((c) => authFailed.has(c.account))) return;
  const asked = JSON.stringify([today, calendars, Object.entries(who).filter(([k]) => /^(series|event):/.test(k)).map(([k, w]) => [k, w.who])]);
  const last = state.whoAhead;
  if (last?.asked === asked && now.getTime() - Date.parse(last.at) < HOUR) return;
  const events: AheadEvent[] = [];
  for (const c of calendars) {
    const times = new Map<string, number>();
    const all = await google.events(c.account, c.id, startOfLocalDay(addDays(today, 1)), startOfLocalDay(addDays(today, DAYS)));
    const dayOf = (e: (typeof all)[number]) => (e.allDay ? e.startDate! : localDate(e.start!));
    for (const e of all.filter((x) => dayOf(x) > today).sort((a, b) => dayOf(a).localeCompare(dayOf(b)))) {
      const keys = e.seriesId ? eventKeys(c.account, c.id, e) : undefined;
      const w = keys && whoOf(who, keys, today);
      if (!w?.who.length) continue;
      const n = (times.get(e.seriesId!) ?? 0) + 1;
      times.set(e.seriesId!, n);
      if (n <= EACH) events.push({ date: dayOf(e), ...(e.allDay ? {} : { start: hhmm(e.start!) }), title: e.title, calendar: c.name, who: [...w.who] });
    }
  }
  const when = (e: AheadEvent) => `${e.date} ${e.start ?? ''}`;
  events.sort((a, b) => when(a).localeCompare(when(b)));
  if (!io.dryRun) state.whoAhead = { asked, at: now.toISOString(), events };
}
