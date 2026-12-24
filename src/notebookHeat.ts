// SPDX-License-Identifier: GPL-3.0-or-later
// The heatmaps a note asks for with the Heatmap Tracker plugin's code (vaultCheck.ts), answered here from the daily
// notes for the notebook, which has no plugins. Only the property and the folder are read from the code: how strong a
// day is comes from the habit's own levels or goal, and a day without a value is only empty.

import { promises as fs } from 'node:fs';
import type { Config } from './config.ts';
import { linkTarget } from './dailyMedia.ts';
import { addDays, localDate } from './dates.ts';
import { habitRecords, RECORD_DAYS } from './habitRecords.ts';
import { type HabitDef, type HabitValue, isDone, parseValue, readThresholds } from './habits.ts';
import { withTyped } from './notebookDay.ts';
import { dayNotes } from './notebookDays.ts';
import { readProperty } from './vault/frontmatter.ts';
import { habitsNotePath } from './vault/layout.ts';

type C = Pick<Config, 'vaultPath' | 'vault' | 'habits'>;

export interface HeatDay {
  date: string;
  note: string;
  /** 0 for nothing, then 1 to 4. */
  shade: number;
  value?: HabitValue;
  done?: boolean;
}
export interface Heat {
  /** The code as the note has it, without its fence. */
  query: string;
  heat: {
    property: string;
    name: string;
    /** The habit's thresholds, the lowest first, when its strength goes by them; `amount`: by how much. */
    marks?: number[];
    amount?: boolean;
    days: HeatDay[];
    /** Days (weeks, with a weekly goal) in a row up to today. */
    streak: number;
    weeks: boolean;
    today: string;
  };
}

const BLOCK = /^```heatmap-tracker[ \t]*\n([^]*?)\n```[ \t]*$/gm;
const tidy = (folder: string) => folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').normalize('NFC').toLowerCase();
const option = (code: string, key: string) => new RegExp(`^${key}[ \\t]*:[ \\t]*(.*?)[ \\t]*$`, 'm').exec(code)?.[1].replace(/^(["'])(.*)\1$/, '$2');

/** A property that isn't a habit's, by what is written in it. */
function guess(raw: string | undefined): HabitValue | undefined {
  const v = raw?.trim().replace(/^(["'])(.*)\1$/, '$2');
  if (!v || v === '[]') return undefined;
  if (/^(true|false)$/i.test(v)) return /^t/i.test(v);
  return /^-?\d+(?:[.,]\d+)?$/.test(v) ? Number(v.replace(',', '.')) : v;
}

/** The heatmaps in a note's text that can be drawn, each with every day there is a note of, up to today. */
export async function heatmaps(c: C, text: string, now: Date): Promise<Heat[]> {
  const daily = tidy(c.vault.dailyFolder);
  const asked = [...text.replace(/\r\n/g, '\n').matchAll(BLOCK)].flatMap(([, query]) => {
    const property = option(query, 'property');
    const folder = tidy(option(query, 'path') ?? '');
    return property && (!folder || daily === folder || daily.startsWith(`${folder}/`)) ? [{ query, property }] : [];
  });
  if (!asked.length) return [];
  const today = localDate(now);
  const [notes, habitsNote] = await Promise.all([dayNotes(c), fs.readFile(habitsNotePath(c), 'utf8').catch(() => null)]);
  // What was typed by hand counts at once, as on Today.
  const days = notes.filter((d) => d.date <= today).map((d) => ({ ...d, text: withTyped(c.habits, d.text) }));
  const { values: thresholds } = readThresholds(c.habits, habitsNote, '');
  const at = (t: { property: string; default: number }) => thresholds.get(t.property) ?? t.default;
  const texts = new Map(days.map((d) => [d.date, d.text]));
  const first = [days[0]?.date ?? today, addDays(today, 1 - RECORD_DAYS)].sort()[1];
  const dates: string[] = [];
  for (let d = first; d <= today; d = addDays(d, 1)) dates.push(d);
  const rows = dates.map((d) => texts.get(d) ?? null);

  return asked.map(({ query, property }) => {
    const h: HabitDef | undefined = c.habits.find((x) => x.property === property || x.levelProperty === property);
    const values = days.map((d) => {
      const v = h ? parseValue(h.type, readProperty(d.text, h.property)) : guess(readProperty(d.text, property));
      // Templates start a number at 0, and that says nothing yet.
      return v === false || v === 0 || v === '' ? undefined : typeof v === 'string' ? linkTarget(v)?.split('/').at(-1) ?? v : v;
    });
    const numbers = values.filter((v) => typeof v === 'number');
    const marks = h && numbers.length ? [...new Set((h.levels ?? []).flatMap((l) => [l.min, l.max]).filter((t) => t !== undefined).map(at))].sort((a, b) => a - b) : [];
    const goal = h?.done.when === 'atLeast' && h.done.target ? at(h.done.target) : 0;
    const most = goal > 0 ? goal : numbers.reduce((a, b) => Math.max(a, b), 0);
    const shade = (v: HabitValue | undefined) => {
      if (v === undefined) return 0;
      if (typeof v !== 'number') return 4;
      if (marks.length) return 1 + Math.round((3 * marks.filter((m) => v >= m).length) / marks.length);
      return Math.max(1, Math.min(4, 1 + Math.floor((3 * v) / most)));
    };
    const record = h ? habitRecords([h], dates, rows, thresholds)[0] : undefined;
    return {
      query,
      heat: {
        property, name: h?.name ?? property, ...(marks.length ? { marks } : numbers.length ? { amount: true } : {}),
        days: days.map((d, i) => ({
          date: d.date, note: d.note, shade: shade(values[i]), ...(values[i] === undefined ? {} : { value: values[i] }),
          ...((h ? isDone(h, h.type === 'checkbox' ? values[i] === true : values[i], thresholds) : values[i] !== undefined) ? { done: true } : {}),
        })),
        streak: record?.current ?? 0, weeks: record?.weeks ?? false, today,
      },
    };
  });
}
