// SPDX-License-Identifier: GPL-3.0-or-later
// A habit that follows a task: "Vitamins" in Google Tasks, repeated every day, ticks the habit it's linked to. The day's
// note has the task with its tick (the agenda's lines), so nothing more is asked of Google.

import type { HabitDef } from './habits.ts';
import { splitWith } from './whoWith.ts';

/** The words two titles are compared by: their case and their spaces don't matter. */
const words = (s: string) => s.normalize('NFC').replace(/\\([\\`*_[\]<>#~=^$|])/g, '$1').replace(/\s+/g, ' ').trim().toLowerCase();
const LINE = /^(?:> ?)*- \[([ xX])\] (.+?)\s*%%t\d+%%\s*$/;

/** Whether the day's note has the task ticked; undefined when the task isn't in it. In two lists, one tick is enough. */
export function taskTickedIn(note: string, title: string): boolean | undefined {
  const asked = words(title);
  let found: boolean | undefined;
  for (const line of asked ? note.split(/\r?\n/) : []) {
    const m = LINE.exec(splitWith(line).text);
    // After its title comes its list: "- [x] Vitamins · *Health* 🔁 %%t12%%".
    if (m && (words(m[2]) === asked || words(m[2]).startsWith(`${asked} · `))) found = found || m[1] !== ' ';
  }
  return found;
}

/** The titles of the tasks that repeat in a day's note: one already done today is only there. */
export const repeatingIn = (note: string): string[] => note.split(/\r?\n/).flatMap((line) => {
  const m = LINE.exec(splitWith(line).text);
  return m && m[2].includes('🔁') ? [m[2].replace(/\s*🔁.*$/u, '').replace(/ · \*[^*]*\*(?: · .*)?$/, '').replace(/\\([\\`*_[\]<>#~=^$|])/g, '$1').trim()].filter(Boolean) : [];
});

/** Whether two titles are the same task's. */
export const sameTask = (a: string, b: string) => words(a) === words(b);

/** The tasks a habit follows. */
export const tasksOf = (h: Pick<HabitDef, 'sources'>) => h.sources.flatMap((s) => (s.kind === 'task' ? [s.title] : []));

/** What the day's tasks say of a habit; undefined when it follows none of them. */
export function followedTask(h: Pick<HabitDef, 'sources'>, note: string): boolean | undefined {
  const said = tasksOf(h).map((title) => taskTickedIn(note, title)).filter((x) => x !== undefined);
  return said.length ? said.some(Boolean) : undefined;
}
