// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Calendars screen.

import { $, api, el, inbox, markDirty, state, said, tr } from './core.js';
import { buildPart, clearErrors, showErrors } from './save.js';

export function folderSelect(value, onChange) {
  const sel = el('select', { on: { change: (e) => onChange(e.target.value) } });
  const options = state.folders.includes(value) || !value ? state.folders : [value, ...state.folders];
  for (const f of options) sel.append(el('option', { value: f, text: f }));
  sel.value = value || inbox();
  return sel;
}

/** Only asked for where the appointments, the period or the workouts go. */
const WRITE_EVENTS = 'https://www.googleapis.com/auth/calendar.events';

export function accountNotice(key, what) {
  const a = state.accounts.find((x) => x.key === key);
  const g = state.google[key] ?? {};
  const err = what === 'calendars' ? g.calendars?.error : g.taskLists?.error;
  const link = () => el('a', { href: '#/accounts', text: tr`Accounts` });
  if (a?.state === 'signin' || err === 'sign-in') return el('p', { class: 'notice' }, tr`This account must sign in before its ${what} can be listed (`, link(), ').');
  if (err === 'permission' || (what === 'calendars' && a?.state === 'permission' && a.missing?.some((m) => m !== WRITE_EVENTS))) {
    return el('p', { class: 'notice' }, tr`To list all of this account's ${what}, grant the missing permission (`, link(), tr`). Until then, only those already in the settings are shown.`);
  }
  if (err) return el('p', { class: 'notice', text: tr`Could not list the ${what}: ${said(err)}` });
  return null;
}

/** The accounts folded on this screen (kept while the page is open, across redraws). */
const folded = new Set();

const PERSON_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/** An account's part of a screen: a heading with its icon, key, email and a summary, that folds. */
export function accountSection(key, summary, foldedSet) {
  const email = state.accounts.find((x) => x.key === key)?.email;
  const icon = el('span', { class: 'account-icon' });
  icon.innerHTML = PERSON_ICON; // a fixed string
  const sec = el('details', { class: 'account-section', open: !foldedSet.has(key) },
    el('summary', {}, icon, el('strong', { text: key }), email ? el('span', { class: 'muted', text: email }) : null,
      summary ? el('span', { class: 'muted account-summary', text: summary }) : null));
  sec.addEventListener('toggle', () => (sec.open ? foldedSet.delete(key) : foldedSet.add(key)));
  return sec;
}

/** A calendar that something of the health section goes to (`key` of its row), the words its events have, and what `more` asks of it. */
function linkedBox(key, about) {
  const { usual, title, says, label, after, more } = about;
  const rows = state.calendarRows;
  const chosen = rows.find((r) => r[key] !== undefined);
  const id = (r) => `${r.account} ${r.id}`;
  const redraw = () => { box.replaceWith(linkedBox(key, about)); markDirty('calendars'); };
  const which = el('select', { id: `${key}-calendar`, on: { change: (e) => {
    const words = chosen?.[key] ?? usual;
    const least = chosen?.workoutsFrom;
    for (const r of rows) r[key] = id(r) === e.target.value ? words : undefined;
    if (key === 'workouts') for (const r of rows) r.workoutsFrom = r[key] === undefined ? undefined : least;
    redraw();
    $(`#${key}-calendar`).focus();
  } } }, el('option', { value: '', text: tr`None` }), rows.map((r) => el('option', { value: id(r), text: (state.settings.accounts ?? []).length > 1 ? `${r.name} · ${r.account}` : r.name })));
  which.value = chosen ? id(chosen) : '';
  const words = chosen && el('input', { type: 'text', maxlength: 40, value: chosen[key], 'data-field': `cal:${chosen.account}:${chosen.id}:${key}`, on: { input: (e) => { chosen[key] = e.target.value; markDirty('calendars'); } } });
  const lacks = chosen && state.accounts.find((a) => a.key === chosen.account)?.missing?.includes(WRITE_EVENTS);
  const box = el('section', { class: 'card appointments' }, el('h2', { text: title }),
    el('p', { class: 'muted', text: says }),
    el('div', { class: 'appointments-line' }, el('label', {}, tr`Calendar`, which), words ? el('label', {}, label, words) : null, chosen && more ? more(chosen) : null),
    chosen ? el('p', { class: 'hint', text: after }) : null,
    lacks ? el('p', { class: 'notice' }, tr`Google must let NotesBook add events to this account first: use Grant permission in `, el('a', { href: '#/accounts', text: tr`Accounts` }), '.') : null);
  return box;
}
/** Where the health section's appointments go, and what their events start with. */
const appointmentsBox = () => linkedBox('appointments', {
  usual: `${tr`Appointment`}:`, title: tr`Appointments`, label: tr`Events start with`,
  says: tr`An appointment you add to the health section becomes an event in this calendar, and an event here that starts with the prefix gets its note there.`,
  after: tr`This also sends the appointments already written from today on. The day, the hour and the place are then changed in the calendar.`,
});
/** The calendar with the period, and the title of its events. */
const periodBox = () => linkedBox('period', {
  usual: tr`Period`, title: tr`Period`, label: tr`Event title`,
  says: tr`An event with this title in this calendar writes its days as the period in your daily notes, and a period you write down makes the event, or changes it.`,
  after: tr`Everyone who sees this calendar sees these events. To start, each side gets the days of the last six months that only the other has. Take a period out on one side and it goes from the other. Events that repeat are left alone.`,
});
/** The calendar the workouts go to, planned and done. */
const workoutsBox = () => linkedBox('workouts', {
  usual: `${tr`Workout`}:`, title: tr`Workouts`, label: tr`Events start with`,
  says: tr`The training plan's workouts that have days go to this calendar for the next two weeks, and so do the workouts done in the last seven days. Nothing comes from the calendar to your notes.`,
  after: tr`A planned workout gets a ✓ once it's in the training log, and the hours the phone recorded if you join the two. An event you move or delete in the calendar stays so. Shorter workouts recorded by the phone aren't sent, unless they're joined to the plan.`,
  more: (r) => el('label', {}, tr`Recorded, from (minutes)`, el('input', { type: 'number', min: 0, max: 600, step: 5, value: r.workoutsFrom ?? 30, 'data-field': `cal:${r.account}:${r.id}:workoutsFrom`, on: { input: (e) => { r.workoutsFrom = e.target.value === '' ? undefined : Number(e.target.value); markDirty('calendars'); } } })),
});

export function renderCalendars() {
  const box = $('#calendars-list');
  box.replaceChildren();
  for (const a of state.settings.accounts ?? []) {
    const rows = state.calendarRows.filter((r) => r.account === a.key);
    const shown = rows.filter((r) => r.agenda).length;
    const sec = accountSection(a.key, rows.length ? tr`${rows.length} calendar${rows.length === 1 ? '' : 's'}, ${shown} in the agenda` : '', folded);
    box.append(sec);
    sec.append(accountNotice(a.key, tr`calendars`) ?? '');
    if (!rows.length) {
      sec.append(el('p', { class: 'muted', text: tr`No calendars.` }));
      continue;
    }
    const tbody = el('tbody');
    for (const r of rows) {
      const field = (sub) => `cal:${r.account}:${r.id}:${sub}`;
      // The calendar's choice for its events' notes: one line.
      const rule = el('div', { class: 'rule' });
      const drawRule = () => {
        const kind = el('select', { 'aria-label': tr`Notes for its events`, on: { change: (e) => { r.notes.kind = e.target.value; if (r.notes.kind === 'folder') { r.notes.folder ??= inbox(); r.notes.recurring ??= 'series'; } drawRule(); markDirty('calendars'); } } },
          el('option', { value: 'ignore', text: tr`No notes` }),
          el('option', { value: 'inbox', text: tr`In the Inbox, one per series` }),
          el('option', { value: 'folder', text: tr`In a folder…` }));
        kind.value = r.notes.kind;
        kind.dataset.field = field('notes');
        const parts = [kind];
        if (r.notes.kind === 'folder') {
          const f = folderSelect(r.notes.folder, (v) => { r.notes.folder = v; markDirty('calendars'); });
          f.dataset.field = field('notes.folder');
          f.setAttribute('aria-label', 'Folder');
          const rec = el('select', { 'aria-label': tr`Recurring events`, on: { change: (e) => { r.notes.recurring = e.target.value; markDirty('calendars'); } } },
            el('option', { value: 'series', text: tr`one per series` }),
            el('option', { value: 'occurrence', text: tr`one per occurrence` }));
          rec.value = r.notes.recurring;
          rec.dataset.field = field('notes.recurring');
          parts.push(f, rec);
        }
        rule.replaceChildren(...parts);
      };
      drawRule();

      // Title rules: under the calendar, each one a sentence, in a box of their own.
      const rulesRow = el('tr', { class: 'title-rules-row' });
      const addRule = el('button', { type: 'button', class: 'link', text: tr`+ Title rule`, title: tr`Events whose title matches go to their own folder, with their own template`,
        on: { click: () => { r.titleRules.push({ match: 'contains', text: '', folder: inbox(), template: '', recurring: 'series' }); drawRules(); markDirty('calendars'); [...rulesRow.querySelectorAll('input[aria-label="Words in the title"]')].at(-1)?.focus(); } } });
      const drawRules = () => {
        rulesRow.hidden = !r.titleRules.length;
        addRule.textContent = r.titleRules.length ? tr`+ Another title rule` : tr`+ Title rule`;
        const f = (k, sub) => field(`titleRules[${k}].${sub}`);
        const lines = r.titleRules.map((t, k) => {
          const set = (key) => (e) => { t[key] = e.target.value; markDirty('calendars'); };
          const match = el('select', { 'aria-label': tr`How the title matches`, 'data-field': f(k, 'match'), on: { change: set('match') } },
            el('option', { value: 'contains', text: tr`contains` }), el('option', { value: 'startsWith', text: tr`starts with` }));
          match.value = t.match;
          const folder = folderSelect(t.folder, (v) => { t.folder = v; markDirty('calendars'); });
          folder.dataset.field = f(k, 'folder');
          folder.setAttribute('aria-label', 'Folder');
          const rec = el('select', { 'aria-label': tr`Recurring events`, 'data-field': f(k, 'recurring'), on: { change: set('recurring') } },
            el('option', { value: 'series', text: tr`one per series` }), el('option', { value: 'occurrence', text: tr`one per occurrence` }));
          rec.value = t.recurring;
          return el('div', { class: 'title-rule' },
            el('span', { class: 'muted', text: k === 0 ? tr`If the title` : tr`Else, if it` }), match,
            el('input', { type: 'text', size: 9, value: t.text, placeholder: 'RPG', 'aria-label': tr`Words in the title`, 'data-field': f(k, 'text'), on: { input: set('text') } }),
            el('span', { class: 'muted', text: tr`→ notes in` }), folder, rec,
            el('input', { type: 'text', size: 16, value: t.template, placeholder: tr`default template`, 'aria-label': tr`Template`, title: tr`The template its notes are made from. Empty: the event template (Folders and notes).`, 'data-field': f(k, 'template'), on: { input: set('template') } }),
            el('span', { class: 'rule-buttons' },
              el('button', { type: 'button', class: 'small', text: '↑', title: tr`Check this rule earlier`, 'aria-label': tr`Check this rule earlier`, disabled: k === 0, on: { click: () => { r.titleRules.splice(k - 1, 0, ...r.titleRules.splice(k, 1)); drawRules(); markDirty('calendars'); } } }),
              el('button', { type: 'button', class: 'small', text: '✕', title: tr`Remove this rule`, 'aria-label': tr`Remove this rule`, on: { click: () => { r.titleRules.splice(k, 1); drawRules(); markDirty('calendars'); } } })));
        });
        rulesRow.replaceChildren(el('td', { colspan: '3' }, el('div', { class: 'title-rules' },
          el('div', { class: 'hint', text: tr`Title rules: the first that matches (case and accents aside) decides; other events follow the line above.` }),
          ...lines)));
      };
      drawRules();

      const name = el('input', { type: 'text', value: r.name, 'aria-label': tr`Name`, title: tr`The name NotesBook shows. Google keeps its own.`, on: { input: (e) => { r.name = e.target.value; markDirty('calendars'); } } });
      name.dataset.field = field('name');
      tbody.append(
        el('tr', { class: 'calendar' },
          el('td', { class: 'center' }, el('input', { type: 'checkbox', checked: r.agenda, title: tr`Show in the agenda`, 'aria-label': tr`Show in the agenda`, on: { change: (e) => { r.agenda = e.target.checked; markDirty('calendars'); } } })),
          el('td', {}, name, el('div', { class: 'muted', text: r.fromGoogle ? (r.title !== r.name ? tr`In Google: ${r.title}` : '') : tr`Not listed by Google` })),
          el('td', {}, el('div', { class: 'notes-line' }, rule, addRule))),
        rulesRow);
    }
    sec.append(el('table', { class: 'calendars' }, el('thead', {}, el('tr', {}, el('th', { class: 'center', text: tr`Agenda` }), el('th', { text: tr`Name` }), el('th', { text: tr`Notes for its events` }))), tbody));
  }
  // With no calendar listed there's nothing to set, save or preview yet (an account still to sign in, say).
  const any = state.calendarRows.length > 0;
  $('.savebar[data-part="calendars"]').hidden = !any && !state.dirty.calendars;
  if (!any) return;
  // The period's only where the cycle is read, or to take it off.
  const { property, phone, hidden } = state.settings.vault?.cycle ?? {};
  const cycle = (!hidden && (property || phone)) || state.calendarRows.some((r) => r.period !== undefined);
  box.prepend(appointmentsBox(), ...(cycle ? [periodBox()] : []), workoutsBox());
  box.append(
    el('p', { class: 'hint', text: tr`Title rules apply when a note is made: notes already made stay where they are.` }),
    el('button', { type: 'button', text: tr`Preview the next 14 days`, on: { click: previewCalendars } }),
    el('div', { id: 'calendars-preview' }),
  );
}

/** Where the next 14 days' events would get their notes, with the screen's settings as they are now (saved or not). */
export async function previewCalendars() {
  const out = $('#calendars-preview');
  out.replaceChildren(el('p', { class: 'muted', text: tr`Reading the calendars…` }));
  const { value, where } = buildPart('calendars');
  const r = await api('POST', '/api/calendars/preview', { calendars: value });
  if (r.status === 400) {
    showErrors(r.data.errors, where);
    return out.replaceChildren(el('p', { class: 'notice', text: tr`Correct the marked fields to see the preview.` }));
  }
  clearErrors();
  const { rows, failed, warnings } = r.data;
  const place = (x) => {
    if (!x.folder) return el('span', { class: 'muted', text: tr`no note` });
    const how = x.rule >= 0 ? tr`title rule ${x.rule + 1}` : tr`the calendar's rule`;
    return el('span', {}, x.folder, el('span', { class: 'muted', text: ` · ${how}${x.series ? tr` · one note for the series` : ''}${x.template ? ` · ${x.template}` : ''}` }));
  };
  const warn = (w) => {
    let field = w.field;
    for (const [prefix, page] of Object.entries(where)) if (field.startsWith(prefix + '.')) field = page + ':' + field.slice(prefix.length + 1);
    const target = document.querySelector(`[data-field="${CSS.escape(field)}"]`);
    if (target) target.insertAdjacentElement('afterend', el('div', { class: 'field-warning', text: `⚠️ ${said(w.message)}` }));
    return el('li', { text: said(w.message) });
  };
  document.querySelectorAll('#calendars-list .field-warning').forEach((e) => e.remove());
  out.replaceChildren(
    warnings.length ? el('div', { class: 'notice' }, el('p', { text: tr`Not blocking, but no notes are made for these until they exist:` }), el('ul', {}, warnings.map(warn))) : '',
    ...failed.map((f) => el('p', { class: 'notice', text: tr`${f.account} · ${f.calendar}: couldn't be read (${said(f.message)}).` })),
    rows.length
      ? el('table', {},
          el('thead', {}, el('tr', {}, el('th', { text: tr`Date` }), el('th', { text: tr`Calendar` }), el('th', { text: tr`Event` }), el('th', { text: tr`Its note` }))),
          el('tbody', {}, rows.map((x) => el('tr', {}, el('td', { text: x.date }), el('td', { text: x.calendar }), el('td', { text: x.title }), el('td', {}, place(x))))))
      : el('p', { class: 'muted', text: tr`No events in the next 14 days in calendars with notes or title rules.` }),
  );
}
