// SPDX-License-Identifier: GPL-3.0-or-later
// The fields at the top of a note, each in a box of its own. Only simple ones, a name and
// a value on one line, are shown; what else the note's properties have stays as it is, line by line. A comment in the
// note says what a field takes, as templateMaker.ts writes it: %% status: to try, made · day: YYYY-MM-DD %%
// The phone app shows the same (NoteFields.kt); both are tested on test/fixtures/note-fields.json.

import { el } from './core.js';

const LINE = /^([\p{L}_][\p{L}\p{N}_ -]*):[ \t]*(.*?)[ \t]*$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The names a field for stars goes by, whatever the note says of it. */
const STARS = /^(?:rating|stars|estrelas|avalia[cç][aã]o|classifica[cç][aã]o)$/i;
const APART = /^(?:tags|aliases|cssclass|cssclasses)$/i;
const bare = (v) => {
  if (/^".*"$/.test(v)) {
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  }
  return /^'.*'$/.test(v) ? v.slice(1, -1).replaceAll("''", "'") : /^[[{>|&*!#%@`"']/.test(v) || /\s#/.test(v) ? null : v;
};

/** What the note's comments say of each field: its choices, or that it's a day. */
function said(body) {
  const about = new Map();
  for (const [, inside] of body.matchAll(/^%% (?!vault-sync)(.+?) %%$/gm)) {
    for (const piece of inside.split(' · ')) {
      const m = /^([^:]+): (.+)$/.exec(piece.trim());
      if (!m) continue;
      // What is in brackets only explains, and some examples ("a, b…") aren't all there is to choose from.
      const says = m[2].replace(/\s*\([^)]*\)/g, '').trim();
      const options = says.split(/[,;] /).flatMap((o, i, all) => (i && i === all.length - 1 ? o.split(/ (?:or|ou) /) : [o])).map((o) => o.trim()).filter(Boolean);
      const what = /^(?:YYYY|AAAA)-MM-DD$/.test(says) ? { kind: 'date' } : /^1 (?:to|a) 5$/.test(says) ? { kind: 'stars' } : options.length > 1 && !m[2].includes('…') && !/\b(?:YYYY|AAAA)-MM/.test(says) ? { kind: 'choice', options } : null;
      if (what) for (const name of m[1].split(', ')) about.set(name.trim().toLowerCase(), what);
    }
  }
  return about;
}

/** What each field takes: as the template says, the note itself, and what is known of a title's. */
const aboutAll = (body, known) => new Map([...said(known.template ?? ''), ...said(body), ...Object.entries(known.about ?? {}).map(([k, v]) => [k.toLowerCase(), v])]);

/** One line's field, or null when it isn't a simple one. */
function fieldOf(l, next, about) {
  const m = LINE.exec(l);
  // What goes on in the next lines, a list for one, isn't a simple field.
  if (!m || APART.test(m[1]) || /^(?:[ \t]+\S|- )/.test(next ?? '')) return null;
  const value = bare(m[2]);
  if (value === null) return null;
  const is = about.get(m[1].toLowerCase());
  if (is?.kind === 'choice') return { name: m[1], value, kind: 'choice', options: [...new Set([...(is.options.includes(value) ? [] : [value]), ...is.options])] };
  if (/^(?:true|false)$/.test(m[2])) return { name: m[1], value, kind: 'check' };
  if ((is ? is.kind === 'stars' : STARS.test(m[1])) && /^[1-5]?$/.test(value)) return { name: m[1], value, kind: 'stars' };
  return { name: m[1], value, kind: DAY.test(value) || (is?.kind === 'date' && !value) ? 'date' : 'text' };
}

/**
 * The simple fields of a note: { name, value, kind: 'text' | 'date' | 'check' | 'choice' | 'stars', options }.
 * `known` is what the server knows of it (notebookFields.ts): the ones NotesBook writes are left out.
 */
export function fieldsIn(yaml, body, known = {}) {
  const about = aboutAll(body, known);
  const lines = yaml.split('\n');
  return lines.map((l, i) => fieldOf(l, lines[i + 1], about)).filter((f) => f && !known.own?.includes(f.name));
}

/** The fields the note could have and hasn't: its template's, and one for stars. Empty, as they would be added. */
export function offersIn(yaml, body, known = {}) {
  const about = aboutAll(body, known);
  const there = new Set((yaml ?? '').split('\n').map((l) => /^([^\s:#-][^:]*):/.exec(l)?.[1].trim().toLowerCase()));
  const from = (/^---\n([^]*?)\n---(?:\n|$)/.exec(known.template ?? '')?.[1] ?? '').split('\n');
  const out = from.flatMap((l, i) => {
    const dated = /\{\{date/i.test(l);
    const f = fieldOf(dated ? l.replace(/:.*/, ':') : l, from[i + 1], about);
    if (!f || there.has(f.name.toLowerCase()) || known.own?.includes(f.name)) return [];
    there.add(f.name.toLowerCase());
    return [{ name: f.name, kind: dated && f.kind === 'text' ? 'date' : f.kind }];
  });
  if (known.rating && !there.has(known.rating.toLowerCase()) && ![...there].some((n) => n && (STARS.test(n) || about.get(n)?.kind === 'stars'))) out.push({ name: known.rating, kind: 'stars' });
  return out;
}

/** A heading, said the same whatever its signs and capitals. */
const said1 = (l) => l.replace(/^#+\s*/, '').replace(/[^\p{L}\p{N} ]/gu, '').trim().toLowerCase();
const isPart = (l) => /^## /.test(l);
/** A line to fill in, "Step: ", by its name. */
const toFill = (l) => /^(?:[-*+] )?([\p{L}][^:%]*):\s*$/u.exec(l)?.[1].trim().toLowerCase();

/**
 * The note with what its kind's `template` has and it hasn't: { yaml, body, adds }. `adds` names the fields and parts that
 * are new. What the note has stays where it is, and as it is.
 */
export function withShape(yaml, body, template) {
  const parts = /^---\n([^]*?)\n---(?:\n|$)([^]*)$/.exec(template);
  if (yaml === null || !parts) return { yaml, body, adds: [] };
  const adds = [];
  const there = new Set(yaml.split('\n').map((l) => /^([^\s:#-][^:]*):/.exec(l)?.[1].trim().toLowerCase()));
  const news = parts[1].split('\n').filter((l) => /^([^\s:#-][^:]*):\s*$/.test(l) && !there.has(l.split(':')[0].trim().toLowerCase()));
  adds.push(...news.map((l) => l.split(':')[0].replaceAll('_', ' ')));
  const lines = body.split('\n');
  const cut = (text) => {
    const out = [];
    let code = false;
    for (const l of text) {
      if (/^```/.test(l)) code = !code;
      if (!code && isPart(l)) out.push([l]);
      else out.at(-1)?.push(l);
    }
    return out;
  };
  const its = cut(parts[2].split('\n'));
  const first = lines.findIndex(isPart);
  const top = first < 0 ? lines : lines.slice(0, first);
  const mine = first < 0 ? [] : cut(lines.slice(first));
  const at = (part) => mine.findIndex((m) => said1(m[0]) === said1(part[0]));
  for (const [i, part] of its.entries()) {
    const here = at(part);
    if (here < 0) {
      // Before the first of the next ones that is there, or last.
      const next = its.slice(i + 1).map(at).find((n) => n >= 0) ?? mine.length;
      const before = mine[next - 1] ?? top;
      if (before.at(-1) !== '') before.push('');
      const text = part.slice();
      while (text.length > 1 && text.at(-1) === '') text.pop();
      mine.splice(next, 0, [...text, '']);
      adds.push(part[0].replace(/^#+\s*/, ''));
    } else {
      // The lines to fill in, such as the row: the ones it hasn't go after what is there.
      const has = new Set(mine[here].map((l) => /^(?:[-*+] )?([^:]+):/.exec(l)?.[1].trim().toLowerCase()));
      const more = part.filter((l) => toFill(l) && !has.has(toFill(l)));
      mine[here].splice(mine[here].findLastIndex((l) => l.trim()) + 1, 0, ...more);
      adds.push(...more.map((l) => l.replace(/:\s*$/, '')));
    }
  }
  return { yaml: [...yaml.split('\n').filter((l, i, all) => l || i < all.length - 1), ...news.map((l) => `${l.split(':')[0]}: `)].join('\n'), body: adds.length ? [top, ...mine].flat().join('\n') : body, adds };
}

/** A field's name as it is read: without the _, and with the accents that NotesBook's own names leave out (`fieldNames`). */
export const fieldSaid = (name, w) => (Object.hasOwn(w.fieldNames, name.toLowerCase()) ? w.fieldNames[name.toLowerCase()] : name).replaceAll('_', ' ');

/** Whether a field can have this name, as in the templates (templateMaker.ts). */
export const isFieldName = (name) => /^[\p{L}_][\p{L}\p{N}_ -]*$/u.test(name) && name.length <= 40;

/** The properties with one more field, last; null when they have it already. */
export function withNewField(yaml, name, value) {
  const lines = yaml ? yaml.split('\n') : [];
  if (lines.some((l) => /^([^\s:#-][^:]*):/.exec(l)?.[1].trim().toLowerCase() === name.toLowerCase())) return null;
  return withField([...lines, `${name}: `].join('\n'), name, value);
}

/** The properties with one field's value changed, on its own line. */
export function withField(yaml, name, value) {
  const v = value.replace(/\s+/g, ' ').trim();
  const plain = v === '' || DAY.test(v) || /^(?:true|false|-?\d+(?:\.\d+)?)$/.test(v) || (/^[\p{L}\p{N}][^:#"]*$/u.test(v) && !/^(?:yes|no|on|off|null)$/i.test(v));
  return yaml.split('\n').map((l) => (LINE.exec(l)?.[1] === name ? `${name}:${v ? ` ${plain ? v : JSON.stringify(v)}` : ' '}` : l)).join('\n');
}

/**
 * The boxes: `show(yaml, body)` when the note changed, and `set(name, value)` is called with what was chosen. `known` can be
 * set later; what is in `said` waits behind a button, as another part of the page says it. `add` opens the way to one more,
 * and `addType` the one to another kind of project.
 */
export function noteFields({ words, readOnly, set, add, addType }) {
  const w = words();
  const dom = el('section', { class: 'note-fields', hidden: true, 'aria-label': w.fieldsHead });
  let shown = '';
  let last = null;
  let all = false;
  const stars = (f) => el('div', { class: 'stars', role: 'group', 'aria-label': fieldSaid(f.name, w) }, el('span', { text: fieldSaid(f.name, w) }), el('span', { class: 'five' }, [1, 2, 3, 4, 5].map((n) => {
    const given = Number(f.value);
    const says = n === given ? w.noStars : w.stars(n);
    return el('button', { type: 'button', 'data-key': `${f.name} ${n}`, class: n <= given ? 'on' : '', disabled: readOnly, title: says, 'aria-label': says, text: n <= given ? '★' : '☆', on: { click: () => set(f.name, n === given ? '' : String(n)) } });
  })));
  return {
    dom,
    known: {},
    said: [],
    again() {
      if (last) this.show(...last);
    },
    focus(name) {
      [...dom.querySelectorAll('[data-key]')].find((x) => x.dataset.key === name || x.dataset.key === `${name} 1`)?.focus({ preventScroll: true });
    },
    show(yaml, body) {
      last = [yaml, body];
      const found = yaml === null ? [] : fieldsIn(yaml, body, this.known);
      const fields = all ? found : found.filter((f) => !this.said.includes(f.name.toLowerCase()));
      const waits = fields.length < found.length;
      const now = JSON.stringify([fields, waits, Boolean(this.known.types)]);
      // Not while something is being typed in one: it is drawn again when it's done.
      if (now === shown || dom.contains(document.activeElement) && document.activeElement.type === 'text' && document.activeElement.value !== document.activeElement.defaultValue) return;
      shown = now;
      const on = dom.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      dom.hidden = !found.length;
      dom.replaceChildren(...fields.map((f) => {
        if (f.kind === 'stars') return stars(f);
        // The kind of project, whose list grows here.
        const type = Boolean(this.known.types) && f.name === 'category';
        const attrs = { 'data-key': f.name, disabled: readOnly, on: { change: (e) => {
          if (type && e.target.selectedOptions[0]?.dataset.add) {
            e.target.value = f.value;
            return void addType();
          }
          set(f.name, f.kind === 'check' ? String(e.target.checked) : e.target.value);
        } } };
        const input = f.kind === 'choice' ? el('select', attrs, f.options.map((o) => el('option', { value: o, text: o || '—', selected: o === f.value })), type && !readOnly ? el('option', { value: '+', 'data-add': 'yes', text: w.addTypeHere }) : null)
          : f.kind === 'check' ? el('input', { type: 'checkbox', checked: f.value === 'true', ...attrs })
            : el('input', { type: f.kind, value: f.value, autocomplete: 'off', ...attrs });
        if (input.type === 'text') input.defaultValue = f.value;
        const web = f.kind === 'text' && /^https?:\/\/\S+$/.test(f.value) ? el('a', { href: f.value, target: '_blank', rel: 'noopener noreferrer', text: w.openLink }) : null;
        return el('label', { class: f.kind === 'check' ? 'tick' : '' }, el('span', {}, (this.known.types && w.projectFields[f.name]) || fieldSaid(f.name, w), web), input);
      }), ...[waits ? el('button', { type: 'button', class: 'plain', text: w.allFields, on: { click: () => {
        all = true;
        this.again();
        dom.querySelector('[data-key]')?.focus({ preventScroll: true });
      } } }) : null, readOnly ? null : el('button', { type: 'button', class: 'plain', 'data-key': '+', text: w.addField, on: { click: add } })].filter(Boolean));
      if (on !== null) [...dom.querySelectorAll('[data-key]')].find((x) => x.dataset.key === on)?.focus({ preventScroll: true });
    },
  };
}
