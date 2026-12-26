// SPDX-License-Identifier: GPL-3.0-or-later
// Finding a section's notes by their fields: which ones they can be found by, and which notes are left. The server
// reads the notes (notebookFilters.ts), the page filters them, and the phone app does the same by itself (NoteFilters.kt).
// Both are tested on test/fixtures/note-filters.json.

import { fieldsIn } from './notefields.js';

/** Fewer notes than this with a field, and there is nothing to choose between. */
const ENOUGH = 2;
/** A note's properties, and the rest of it. */
const PROPERTIES = /^---\n([^]*?)\n---[ \t]*(?:\n|$)/;
const TAKES = { stars: /^[1-5]$/, date: /^\d{4}-\d{2}-\d{2}$/, check: /^(?:true|false)$/, choice: /./ };

/**
 * `notes`: { note, text } each; `template`: the text new ones start from, whose order of fields and choices comes first.
 * Gives { fields: [{ name, kind: 'choice' | 'check' | 'stars' | 'date', options? }], values: { note: { field: value } } }.
 * What is only words isn't here: the search is for those.
 */
export function factsOf(notes, template = '') {
  const found = new Map();
  const values = {};
  const read = (text, note) => {
    const all = text.replace(/\r\n/g, '\n');
    const m = PROPERTIES.exec(all);
    if (!m) return;
    for (const f of fieldsIn(m[1], all.slice(m[0].length), { template })) {
      const key = f.name.toLowerCase();
      if (!found.has(key) && f.kind !== 'text') found.set(key, { name: f.name, kind: f.kind, options: [], used: new Set() });
      const is = found.get(key);
      if (!is) continue;
      if (is.kind === 'choice' && f.options) is.options.push(...f.options.filter((o) => !is.options.includes(o)));
      if (!note || !TAKES[is.kind].test(f.value)) continue;
      if (is.kind === 'choice' && !is.options.includes(f.value)) is.options.push(f.value);
      is.used.add(f.value);
      (values[note] ??= {})[is.name] = f.value;
    }
  };
  read(template);
  for (const n of notes) read(n.text, n.note);
  const count = (name) => Object.values(values).filter((v) => v[name] !== undefined).length;
  return {
    fields: [...found.values()].filter((f) => count(f.name) >= ENOUGH)
      .map(({ name, kind, options, used }) => ({ name, kind, ...(kind === 'choice' ? { options: options.filter((o) => used.has(o)) } : {}) })),
    values,
  };
}

/** What can be asked of a field; nothing of a day, which only orders. */
export const asksOf = (f) => ({ choice: f.options, check: ['true', 'false'], stars: ['3', '4', '5'] })[f.kind] ?? [];

/**
 * The notes left, in the order chosen: { by: { field: value }, sort: '' (as they came) | 'name' | 'by:' and a field }.
 * Stars are "this many or more". By stars or a day, the most and the latest come first, and those without one last.
 */
export function left(notes, { fields, values }, { by = {}, sort = '' } = {}) {
  const of = (n, f) => values[n.note]?.[f.name] ?? '';
  const on = fields.filter((f) => asksOf(f).includes(by[f.name]));
  const some = notes.filter((n) => on.every((f) => (f.kind === 'stars' ? of(n, f) >= by[f.name] : of(n, f) === by[f.name])));
  if (sort === 'name') return some.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const f = fields.find((x) => `by:${x.name}` === sort && ['stars', 'date'].includes(x.kind));
  return f ? some.sort((a, b) => (of(a, f) < of(b, f) ? 1 : of(a, f) > of(b, f) ? -1 : 0)) : some;
}
