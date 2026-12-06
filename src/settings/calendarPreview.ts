// SPDX-License-Identifier: GPL-3.0-or-later
// The Calendars screen's preview: for the settings it would save, where each of the next 14 days' events would get its
// note (the title rule that matches it, or the calendar's own rule), and the rules' folders and templates that aren't in
// the vault (warnings: they never block saving).

import { existsSync } from 'node:fs';
import type { Config } from '../config.ts';
import { eventKey, notePlace } from '../eventNotes.ts';
import { type EventInfo, whenDate, whenStart } from '../events.ts';
import { vaultFile } from '../vault/roles.ts';
import type { FieldError } from '../config.ts';

export const PREVIEW_DAYS = 14;

export interface PreviewRow {
  account: string;
  calendar: string;
  calendarId: string;
  title: string;
  date: string;
  /** The folder its note would go in; null: no note. */
  folder: string | null;
  /** The template, when not the event template. */
  template: string | null;
  /** The title rule that matched (its index), or -1 for the calendar's own rule. */
  rule: number;
  /** One note for the whole series. */
  series: boolean;
}

export interface CalendarPreview {
  rows: PreviewRow[];
  /** Calendars that couldn't be read (sign-in needed, offline…). */
  failed: { account: string; calendar: string; message: string }[];
  /** Folders and templates the rules name that aren't in the vault, by field (as in the settings file). */
  warnings: FieldError[];
}

/** Each calendar with notes or title rules: its next 14 days' events, one row per note (a series once). */
export async function calendarPreview(
  config: Config,
  upcoming: (account: string, calendarId: string, from: Date, to: Date) => Promise<EventInfo[]>,
  now: Date,
): Promise<CalendarPreview> {
  const rows: PreviewRow[] = [];
  const failed: CalendarPreview['failed'] = [];
  const warnings: FieldError[] = [];
  const has = (rel: string) => existsSync(vaultFile(config.vaultPath, rel));
  const to = new Date(now.getTime() + PREVIEW_DAYS * 86_400_000);

  for (const [i, a] of config.accounts.entries()) {
    for (const [j, cal] of a.calendars.entries()) {
      const field = `accounts[${i}].calendars[${j}]`;
      (cal.titleRules ?? []).forEach((r, k) => {
        if (r.folder && !has(r.folder)) warnings.push({ field: `${field}.titleRules[${k}].folder`, message: `The folder "${r.folder}" isn't in the vault yet: no notes are made for these events until it is.` });
        if (r.template && !has(r.template)) warnings.push({ field: `${field}.titleRules[${k}].template`, message: `"${r.template}" isn't in the vault yet: no notes are made for these events until it is.` });
      });
      if (cal.notes.kind !== 'folder' && !cal.titleRules?.length) continue;
      let events: EventInfo[];
      try {
        events = await upcoming(a.key, cal.id, now, to);
      } catch (e) {
        failed.push({ account: a.key, calendar: cal.name, message: (e as Error).message });
        continue;
      }
      const seen = new Set<string>();
      for (const ev of events.filter((e) => !e.cancelled && !e.declined).sort((x, y) => whenStart(x.when) - whenStart(y.when))) {
        const place = notePlace(cal, ev.title ?? '', config.vault.eventTemplate);
        const series = !!place && !!ev.seriesId && place.perSeries;
        const k = eventKey(a.key, cal.id, series ? ev.seriesId! : ev.id);
        if (seen.has(k)) continue;
        seen.add(k);
        rows.push({
          account: a.key,
          calendar: cal.name,
          calendarId: cal.id,
          title: ev.title,
          date: whenDate(ev.when),
          folder: place?.folder ?? null,
          // Only a rule's own template: the event template is the usual case.
          template: place && place.template !== config.vault.eventTemplate ? place.template : null,
          rule: place?.rule ?? -1,
          series,
        });
      }
    }
  }
  rows.sort((x, y) => x.date.localeCompare(y.date) || x.calendar.localeCompare(y.calendar) || x.title.localeCompare(y.title));
  return { rows, failed, warnings };
}
