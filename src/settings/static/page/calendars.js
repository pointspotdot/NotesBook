// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Calendars screen.

import { $, api, el, inbox, markDirty, state } from './core.js';
import { buildPart, clearErrors, showErrors } from './save.js';

export function folderSelect(value, onChange) {
  const sel = el('select', { on: { change: (e) => onChange(e.target.value) } });
  const options = state.folders.includes(value) || !value ? state.folders : [value, ...state.folders];
  for (const f of options) sel.append(el('option', { value: f, text: f }));
  sel.value = value || inbox();
  return sel;
}

export function accountNotice(key, what) {
  const a = state.accounts.find((x) => x.key === key);
  const g = state.google[key] ?? {};
  const err = what === 'calendars' ? g.calendars?.error : g.taskLists?.error;
  const link = () => el('a', { href: '#/accounts', text: 'Accounts' });
  if (a?.state === 'signin' || err === 'sign-in') return el('p', { class: 'notice' }, `This account must sign in before its ${what} can be listed (`, link(), ').');
  if (err === 'permission' || (what === 'calendars' && a?.state === 'permission')) {
    return el('p', { class: 'notice' }, `To list all of this account's ${what}, grant the missing permission (`, link(), '). Until then, only those already in the settings are shown.');
  }
  if (err) return el('p', { class: 'notice', text: `Could not list the ${what}: ${err}` });
  return null;
}

export function renderCalendars() {
  const box = $('#calendars-list');
  box.replaceChildren();
  for (const a of state.settings.accounts ?? []) {
    box.append(el('h2', { text: a.key }), accountNotice(a.key, 'calendars') ?? '');
    const rows = state.calendarRows.filter((r) => r.account === a.key);
    if (!rows.length) {
      box.append(el('p', { class: 'muted', text: 'No calendars.' }));
      continue;
    }
    const tbody = el('tbody');
    for (const r of rows) {
      const rule = el('div', { class: 'rule' });
      const drawRule = () => {
        const kind = el('select', { 'aria-label': 'Notes for its events', on: { change: (e) => { r.notes.kind = e.target.value; if (r.notes.kind === 'folder') { r.notes.folder ??= inbox(); r.notes.recurring ??= 'series'; } drawRule(); markDirty('calendars'); } } },
          el('option', { value: 'ignore', text: 'No notes' }),
          el('option', { value: 'inbox', text: 'Notes in the Inbox (one per series)' }),
          el('option', { value: 'folder', text: 'Notes in a folder…' }));
        kind.value = r.notes.kind;
        kind.dataset.field = `cal:${r.account}:${r.id}:notes`;
        const parts = [kind];
        if (r.notes.kind === 'folder') {
          const f = folderSelect(r.notes.folder, (v) => { r.notes.folder = v; markDirty('calendars'); });
          f.dataset.field = `cal:${r.account}:${r.id}:notes.folder`;
          const rec = el('select', { on: { change: (e) => { r.notes.recurring = e.target.value; markDirty('calendars'); } } },
            el('option', { value: 'series', text: 'one note per series' }),
            el('option', { value: 'occurrence', text: 'one note per occurrence' }));
          rec.value = r.notes.recurring;
          rec.dataset.field = `cal:${r.account}:${r.id}:notes.recurring`;
          parts.push(f, rec);
        }
        rule.replaceChildren(...parts);
      };
      drawRule();
      const rules = el('div', { class: 'title-rules' });
      const drawRules = () => {
        const f = (k, sub) => `cal:${r.account}:${r.id}:titleRules[${k}].${sub}`;
        rules.replaceChildren(
          ...r.titleRules.map((t, k) => {
            const set = (key) => (e) => { t[key] = e.target.value; markDirty('calendars'); };
            const match = el('select', { 'aria-label': 'How the title matches', 'data-field': f(k, 'match'), on: { change: set('match') } },
              el('option', { value: 'contains', text: 'Title contains' }), el('option', { value: 'startsWith', text: 'Title starts with' }));
            match.value = t.match;
            const folder = folderSelect(t.folder, (v) => { t.folder = v; markDirty('calendars'); });
            folder.dataset.field = f(k, 'folder');
            const rec = el('select', { 'aria-label': 'Recurring events', 'data-field': f(k, 'recurring'), on: { change: set('recurring') } },
              el('option', { value: 'series', text: 'one note per series' }), el('option', { value: 'occurrence', text: 'one note per occurrence' }));
            rec.value = t.recurring;
            return el('div', { class: 'title-rule' },
              el('span', { class: 'muted', text: `${k + 1}.` }), match,
              el('input', { type: 'text', size: 16, value: t.text, placeholder: 'RPG', 'aria-label': 'Words in the title', 'data-field': f(k, 'text'), on: { input: set('text') } }),
              el('span', { class: 'muted', text: '→' }), folder, rec,
              el('input', { type: 'text', size: 24, value: t.template, placeholder: 'the event template', 'aria-label': 'Template', title: 'The template its notes are made from. Empty: the event template (Vault structure).', 'data-field': f(k, 'template'), on: { input: set('template') } }),
              el('button', { type: 'button', class: 'small', text: '↑', title: 'Check this rule earlier', disabled: k === 0, on: { click: () => { r.titleRules.splice(k - 1, 0, ...r.titleRules.splice(k, 1)); drawRules(); markDirty('calendars'); } } }),
              el('button', { type: 'button', class: 'small', text: 'Remove', on: { click: () => { r.titleRules.splice(k, 1); drawRules(); markDirty('calendars'); } } }),
            );
          }),
          el('button', { type: 'button', class: 'small', text: 'Add a title rule', title: 'Events whose title matches go to their own folder, with their own template', on: { click: () => { r.titleRules.push({ match: 'contains', text: '', folder: inbox(), template: '', recurring: 'series' }); drawRules(); markDirty('calendars'); } } }),
        );
      };
      drawRules();
      const name = el('input', { type: 'text', value: r.name, 'aria-label': 'Name', title: 'The name NotesBook shows. Google keeps its own.', on: { input: (e) => { r.name = e.target.value; markDirty('calendars'); } } });
      name.dataset.field = `cal:${r.account}:${r.id}:name`;
      tbody.append(el('tr', {},
        el('td', { class: 'center' }, el('input', { type: 'checkbox', checked: r.agenda, title: 'Show in the agenda', 'aria-label': 'Show in the agenda', on: { change: (e) => { r.agenda = e.target.checked; markDirty('calendars'); } } })),
        el('td', {}, name, el('div', { class: 'muted', text: r.fromGoogle ? (r.title !== r.name ? `In Google: ${r.title}` : '') : 'Not listed by Google' })),
        el('td', {}, rule, rules)));
    }
    box.append(el('table', {}, el('thead', {}, el('tr', {}, el('th', { class: 'center', text: 'Agenda' }), el('th', { text: 'Name' }), el('th', { text: 'Notes for its events' }))), tbody));
  }
  // With no calendar listed there's nothing to set, save or preview yet (an account still to sign in, say).
  const any = state.calendarRows.length > 0;
  $('.savebar[data-part="calendars"]').hidden = !any && !state.dirty.calendars;
  if (!any) return;
  box.append(
    el('p', { class: 'hint', text: 'Title rules: the first rule whose words are in an event\'s title (case and accents don\'t matter) picks its folder and template; other events follow the calendar\'s choice. They apply when a note is made: notes already made stay where they are.' }),
    el('button', { type: 'button', text: 'Preview the next 14 days', on: { click: previewCalendars } }),
    el('div', { id: 'calendars-preview' }),
  );
}

/** Where the next 14 days' events would get their notes, with the screen's settings as they are now (saved or not). */
export async function previewCalendars() {
  const out = $('#calendars-preview');
  out.replaceChildren(el('p', { class: 'muted', text: 'Reading the calendars…' }));
  const { value, where } = buildPart('calendars');
  const r = await api('POST', '/api/calendars/preview', { calendars: value });
  if (r.status === 400) {
    showErrors(r.data.errors, where);
    return out.replaceChildren(el('p', { class: 'notice', text: 'Correct the marked fields to see the preview.' }));
  }
  clearErrors();
  const { rows, failed, warnings } = r.data;
  const place = (x) => {
    if (!x.folder) return el('span', { class: 'muted', text: 'no note' });
    const how = x.rule >= 0 ? `title rule ${x.rule + 1}` : 'the calendar\'s rule';
    return el('span', {}, x.folder, el('span', { class: 'muted', text: ` · ${how}${x.series ? ' · one note for the series' : ''}${x.template ? ` · ${x.template}` : ''}` }));
  };
  const warn = (w) => {
    let field = w.field;
    for (const [prefix, page] of Object.entries(where)) if (field.startsWith(prefix + '.')) field = page + ':' + field.slice(prefix.length + 1);
    const target = document.querySelector(`[data-field="${CSS.escape(field)}"]`);
    if (target) target.insertAdjacentElement('afterend', el('div', { class: 'field-warning', text: `⚠️ ${w.message}` }));
    return el('li', { text: w.message });
  };
  document.querySelectorAll('#calendars-list .field-warning').forEach((e) => e.remove());
  out.replaceChildren(
    warnings.length ? el('div', { class: 'notice' }, el('p', { text: 'Not blocking, but no notes are made for these until they exist:' }), el('ul', {}, warnings.map(warn))) : '',
    ...failed.map((f) => el('p', { class: 'notice', text: `${f.account} · ${f.calendar}: couldn't be read (${f.message}).` })),
    rows.length
      ? el('table', {},
          el('thead', {}, el('tr', {}, el('th', { text: 'Date' }), el('th', { text: 'Calendar' }), el('th', { text: 'Event' }), el('th', { text: 'Its note' }))),
          el('tbody', {}, rows.map((x) => el('tr', {}, el('td', { text: x.date }), el('td', { text: x.calendar }), el('td', { text: x.title }), el('td', {}, place(x))))))
      : el('p', { class: 'muted', text: 'No events in the next 14 days in calendars with notes or title rules.' }),
  );
}
