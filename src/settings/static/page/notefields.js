// SPDX-License-Identifier: GPL-3.0-or-later
// The fields at the top of a note made from a divider's template, each in a box of its own. Only simple ones, a name and
// a value on one line, are shown; what else the note's properties have stays as it is, line by line. A comment in the
// note says what a field takes, as templateMaker.ts writes it: %% status: to try, made · day: YYYY-MM-DD %%

import { el } from './core.js';

const LINE = /^([\p{L}_][\p{L}\p{N}_ -]*):[ \t]*(.*?)[ \t]*$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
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
      const options = m[2].split(/[,;] /).flatMap((o, i, all) => (i === all.length - 1 ? o.split(/ (?:or|ou) /) : [o])).map((o) => o.trim()).filter(Boolean);
      const what = /^(?:YYYY|AAAA)-MM-DD$/.test(m[2].trim()) ? { kind: 'date' } : options.length > 1 && !/\b(?:YYYY|AAAA)-MM/.test(m[2]) ? { kind: 'choice', options } : null;
      if (what) for (const name of m[1].split(', ')) about.set(name.trim().toLowerCase(), what);
    }
  }
  return about;
}

/** The simple fields of a note: { name, value, kind: 'text' | 'date' | 'check' | 'choice', options }. */
export function fieldsIn(yaml, body) {
  const about = said(body);
  const lines = yaml.split('\n');
  return lines.flatMap((l, i) => {
    const m = LINE.exec(l);
    // What goes on in the next lines, a list for one, isn't a simple field.
    if (!m || /^(?:[ \t]+\S|- )/.test(lines[i + 1] ?? '')) return [];
    const value = bare(m[2]);
    if (value === null) return [];
    const is = about.get(m[1].toLowerCase());
    if (is?.kind === 'choice') return [{ name: m[1], value, kind: 'choice', options: [...new Set([...(is.options.includes(value) ? [] : [value]), ...is.options])] }];
    if (/^(?:true|false)$/.test(m[2])) return [{ name: m[1], value, kind: 'check' }];
    return [{ name: m[1], value, kind: DAY.test(value) || (is?.kind === 'date' && !value) ? 'date' : 'text' }];
  });
}

/** The properties with one field's value changed, on its own line. */
export function withField(yaml, name, value) {
  const v = value.replace(/\s+/g, ' ').trim();
  const plain = v === '' || DAY.test(v) || /^(?:true|false|-?\d+(?:\.\d+)?)$/.test(v) || (/^[\p{L}\p{N}][^:#"]*$/u.test(v) && !/^(?:yes|no|on|off|null)$/i.test(v));
  return yaml.split('\n').map((l) => (LINE.exec(l)?.[1] === name ? `${name}:${v ? ` ${plain ? v : JSON.stringify(v)}` : ' '}` : l)).join('\n');
}

/** The boxes: `show(yaml, body)` when the note changed, and `set(name, value)` is called with what was chosen. */
export function noteFields({ label, readOnly, set }) {
  const dom = el('section', { class: 'note-fields', hidden: true, 'aria-label': label });
  let shown = '';
  return {
    dom,
    show(yaml, body) {
      const fields = yaml === null ? [] : fieldsIn(yaml, body);
      const now = JSON.stringify(fields);
      // Not while something is being typed in one: it is drawn again when it's done.
      if (now === shown || dom.contains(document.activeElement) && document.activeElement.type === 'text' && document.activeElement.value !== document.activeElement.defaultValue) return;
      shown = now;
      const on = dom.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      dom.hidden = !fields.length;
      dom.replaceChildren(...fields.map((f) => {
        const attrs = { 'data-key': f.name, disabled: readOnly, on: { change: (e) => set(f.name, f.kind === 'check' ? String(e.target.checked) : e.target.value) } };
        const input = f.kind === 'choice' ? el('select', attrs, f.options.map((o) => el('option', { value: o, text: o || '—', selected: o === f.value })))
          : f.kind === 'check' ? el('input', { type: 'checkbox', checked: f.value === 'true', ...attrs })
            : el('input', { type: f.kind, value: f.value, autocomplete: 'off', ...attrs });
        if (input.type === 'text') input.defaultValue = f.value;
        return el('label', { class: f.kind === 'check' ? 'tick' : '' }, el('span', { text: f.name.replaceAll('_', ' ') }), input);
      }));
      if (on !== null) [...dom.querySelectorAll('[data-key]')].find((x) => x.dataset.key === on)?.focus({ preventScroll: true });
    },
  };
}
