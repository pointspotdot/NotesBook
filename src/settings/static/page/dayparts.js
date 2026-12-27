// SPDX-License-Identifier: GPL-3.0-or-later
// Which part of a daily note is the person's to write in, on the Today page. The phone app chooses it the same way (DayText.kt).

const FRONTMATTER = /^---\n([^]*?)\n---[ \t]*(?:\n|$)/;
const AGENDA_START = /^%% vault-sync:start agenda %%[ \t]*$/m;
const SECTION_END = /^%% vault-sync:end .+? %%[ \t]*(?:\n|$)/gm;
const SECTIONS = /^%% vault-sync:start (.+?) %%[^]*?^%% vault-sync:end \1 %%[ \t]*(?:\n|$)/gm;
const NOTES = /^#{1,6}[ \t]+[^\p{L}\p{N}\n]*(?:notes|notas)[ \t]*$/imu;
const AGENDA_END = /^%% vault-sync:end agenda %%[ \t]*(?:\n|$)\n?/m;

/** Whether there is anything besides headings, comments and empty bullets. */
const written = (text) => text.replace(/%%[^]*?%%/g, '').split('\n').some((l) => l.trim() && !/^\s*#{1,6}\s/.test(l) && !/^\s*[-*+]\s*$/.test(l));

/** Whether the note has words of the person's that `dayParts` leaves out, above or below the part it shows. */
export function besides(text) {
  const { before, after = '' } = dayParts(text);
  return [before.replace(FRONTMATTER, ''), after].some((t) => written(t.replace(SECTIONS, '')));
}

/** Whether an agenda is written in the note, in whatever form: the first ones were plain lists, which Today doesn't read. */
export const agendaIn = (text) => /^(?:> ?)*- /m.test([...text.matchAll(SECTIONS)].find((m) => m[1] === 'agenda')?.[0] ?? '');

/**
 * The day's: the properties and the agenda are kept, and what follows is the day's text; or its Notes, when they're
 * above the agenda (`after`: what comes below them).
 */
export function dayParts(text) {
  const agenda = AGENDA_END.exec(text);
  const top = FRONTMATTER.exec(text)?.[0].length ?? 0;
  const at = agenda ? agenda.index + agenda[0].length : top;
  const start = AGENDA_START.exec(text)?.index ?? -1;
  if (agenda && start >= top) {
    const from = Math.max(top, ...[...text.slice(0, start).matchAll(SECTION_END)].map((m) => m.index + m[0].length));
    const own = text.slice(from, start);
    if (NOTES.test(own) && (written(own) || !written(text.slice(at)))) {
      const begins = from + /^\s*/.exec(own)[0].length;
      const ends = from + own.trimEnd().length;
      return { before: text.slice(0, begins), yaml: null, between: '', body: text.slice(begins, ends), after: text.slice(ends) };
    }
  }
  return { before: text.slice(0, at), yaml: null, between: '', body: text.slice(at) };
}
