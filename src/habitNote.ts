// SPDX-License-Identifier: GPL-3.0-or-later
// A habit's note with a part for each day (HabitDef.parts): a course, thirty short readings, a list of quotes. Each "##"
// heading begins a part. A day has the next one after those of the days the habit was done, so a day missed skips none,
// and after the last comes the first again. The phone app picks the same (HabitNote.kt); both are tested on
// test/fixtures/habit-note.json.

import type { Config } from './config.ts';
import { addDays } from './dates.ts';
import { habitDays } from './habitStats.ts';
import type { HabitDef } from './habits.ts';
import { plain } from './notebook.ts';
import { withTyped } from './notebookDay.ts';
import type { VaultIO } from './vault/io.ts';
import { dailyNotePath } from './vault/layout.ts';
import { vaultFile } from './vault/roles.ts';

export interface NotePart {
  /** Its heading as the note has it, to link to. */
  heading: string;
  /** The heading as it reads. */
  title: string;
  /** What it says in short: its first quote, or its first paragraph without one. */
  says?: string;
}

/** The part a habit's note has for a day. */
export interface HabitPart extends NotePart {
  habit: string;
  property: string;
  note: string;
}

const SAYS_MAX = 220;
const blank = (m: string) => m.replace(/[^\n]/g, ' ');

/** The parts of a note, in its order. */
export function noteParts(text: string): NotePart[] {
  // The properties, the comments and the code aren't read, nor is a heading in them one.
  const lines = text.replace(/\r\n/g, '\n').replace(/^---\n[^]*?\n---(?:\n|$)/, blank).replace(/%%[^]*?%%/g, blank).replace(/^(```|~~~)[^]*?^\1[^\n]*$/gm, blank).split('\n');
  const parts: { heading: string; lines: string[] }[] = [];
  let open = false;
  for (const l of lines) {
    const m = /^(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(l);
    if (m && m[1].length <= 2) {
      open = m[1].length === 2 && m[2] !== '';
      if (open) parts.push({ heading: m[2], lines: [] });
    } else if (open) parts.at(-1)!.lines.push(m ? '' : l);
  }
  return parts.map((p) => {
    const says = shortOf(p.lines);
    return { heading: p.heading, title: plain(p.heading), ...(says ? { says } : {}) };
  });
}

function shortOf(lines: string[]): string {
  const quoted = (l: string) => /^\s*>/.test(l);
  /** The first lines together that `is` takes. */
  const first = (is: (l: string) => boolean, words: (l: string) => string) => {
    const said: string[] = [];
    for (const l of lines) {
      const text = is(l) ? words(l) : '';
      if (text) said.push(text);
      else if (said.length) break;
    }
    return said.join(' ');
  };
  const picture = /^!\[\[[^\]]*\]\]$|^!\[[^\]]*\]\([^)]*\)$/;
  const line = (l: string) => { const s = l.trim(); return picture.test(s) || /^(?:-{3,}|\*{3,}|_{3,})$/.test(s) ? '' : s.replace(/^(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, ''); };
  // A callout's own mark is no words, but a title after it is.
  const said = first(quoted, (l) => line(l.replace(/^[\s>]+/, '').replace(/^\[![^\]]*\][+-]?/, ''))) || first((l) => !quoted(l), line);
  // "**Today's reminder:** …": what comes after says it, here where every day has the same words before it.
  const bare = said.replace(/^(\*\*|__)[^*_]{1,60}?(?::\1|\1:)\s*(?=\S)/, '');
  const text = plain(bare).replace(/\s+/g, ' ');
  return text.length > SAYS_MAX ? `${text.slice(0, SAYS_MAX).replace(/\s+\S*$/, '')}…` : text;
}

/** Which part a day has, from what the habit's days before it say, from its first one (`dates[i]` is `notes[i]`'s day). */
export function partOn(h: HabitDef, count: number, dates: string[], notes: (string | null)[], thresholds: Map<string, number>): number {
  return habitDays(h, notes.map((n) => (n === null ? null : withTyped([h], n))), thresholds, dates).filter((d) => d.done).length % count;
}

/** The parts the habits' notes have for a day, in the habits' order. A note that isn't there, or has no parts, has none. */
export async function habitParts(
  config: Pick<Config, 'vaultPath' | 'vault' | 'habits'>, io: Pick<VaultIO, 'read'>, date: string, thresholds: Map<string, number>,
): Promise<HabitPart[]> {
  const found = await Promise.all(config.habits.map(async (h): Promise<HabitPart | null> => {
    if (!h.parts || date < h.parts.since) return null;
    const text = await io.read(vaultFile(config.vaultPath, h.parts.note));
    const parts = text === null ? [] : noteParts(text);
    if (!parts.length) return null;
    const dates: string[] = [];
    for (let d = h.parts.since; d < date; d = addDays(d, 1)) dates.push(d);
    const notes = await Promise.all(dates.map((d) => io.read(dailyNotePath(config, d))));
    return { habit: h.name, property: h.property, note: h.parts.note, ...parts[partOn(h, parts.length, dates, notes, thresholds)] };
  }));
  return found.filter((p) => p !== null);
}

/** A wikilink to the part, shown with its title. What a link can't have in a heading, Obsidian reads as a space. */
export function partLink(p: Pick<HabitPart, 'note' | 'heading' | 'title'>): string {
  const heading = p.heading.replace(/[#|^\\[\]]|%%/g, ' ').replace(/\s+/g, ' ').trim();
  return `[[${p.note.replace(/\\/g, '/').replace(/\.md$/i, '')}#${heading}|${p.title.replace(/[|\][]/g, ' ').replace(/\s+/g, ' ').trim()}]]`;
}
