// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Vault structure screen. Each part of the vault is a group that folds, its line saying
// what's set (or Off); a field's label and hint on the left, its value on the right.

import { $, el, markDirty, state } from './core.js';

/** The groups open on this screen, by title (kept while the page is open, across redraws). */
const opened = new Set();

/** The folder paths that suggest the vault's folders as you type. */
const FOLDER_FIELDS = new Set(['dailyFolder', 'templatesFolder', 'inboxFolder', 'tasksFolder', 'reviewsFolder', 'mediaFolder', 'peopleFolder', 'phone.folder']);

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The roles as the page edits them: a copy of the stored ones. */
export function renderStructure() {
  const v = (state.structure = structuredClone(state.roles));
  /** Each group's summary line and how to write it, redone when a value changes. */
  const summaries = [];
  const changed = () => {
    markDirty('structure');
    for (const [span, text] of summaries) span.textContent = text();
  };
  const field = (label, path, input, hint) => {
    input.dataset.field = `vault.${path}`;
    input.id = `f-vault-${path}`;
    if (FOLDER_FIELDS.has(path)) input.setAttribute('list', 'vault-folders');
    return el('div', { class: 'field two-col' },
      el('div', { class: 'field-label' }, el('label', { text: label, for: input.id }), hint ? el('div', { class: 'hint', text: hint }) : null),
      el('div', { class: 'field-input' }, input));
  };
  /** A text box bound to obj[key]. */
  const text = (obj, key, placeholder = '') =>
    el('input', { type: 'text', value: obj[key] ?? '', placeholder, on: { input: (e) => { obj[key] = e.target.value; changed(); } } });
  /** A group that folds; `summary` says what's set, on its line. */
  const group = (title, summary, ...children) => {
    const line = el('span', { class: 'group-summary muted', text: summary() });
    summaries.push([line, summary]);
    const d = el('details', { class: 'group', open: opened.has(title), 'data-title': title },
      el('summary', {}, el('strong', { text: title }), line, el('span', { class: 'group-warnings' })),
      ...children);
    d.addEventListener('toggle', () => (d.open ? opened.add(title) : opened.delete(title)));
    return d;
  };
  const off = (folder, on) => (folder?.trim() ? on() : 'Off');

  const monthlyList = el('div');
  const drawMonthly = () => {
    monthlyList.replaceChildren(
      ...v.monthlyNotes.map((m, i) =>
        el('div', { class: 'monthly' },
          field(`Monthly note ${i + 1}`, `monthlyNotes[${i}].note`, text(m, 'note', 'Health/YYYY-MM Health.md'), 'YYYY-MM is the month. Its folder must exist.'),
          field('Its template', `monthlyNotes[${i}].template`, text(m, 'template', 'Templates/Health month.md')),
          el('button', { type: 'button', class: 'small', text: 'Remove this monthly note', on: { click: () => { v.monthlyNotes.splice(i, 1); drawMonthly(); changed(); } } }),
        )),
      el('button', { type: 'button', class: 'small', text: 'Add a monthly note', on: { click: () => { v.monthlyNotes.push({ note: '', template: '' }); drawMonthly(); changed(); } } }),
    );
    showRoleWarnings();
  };

  const groups = [
    group('Daily notes', () => `${v.dailyFolder}/${v.dailyFormat}.md`,
      field('Folder', 'dailyFolder', text(v, 'dailyFolder')),
      field('File name format', 'dailyFormat', text(v, 'dailyFormat'),
        'As in Obsidian\'s Daily notes plugin (moment.js), e.g. YYYY-MM-DD. A / makes subfolders: YYYY/MM/YYYY-MM-DD.'),
      field('Template', 'dailyTemplate', text(v, 'dailyTemplate'), 'New daily notes are made from it.'),
    ),
    group('Folders', () => `Templates: ${v.templatesFolder} · Inbox: ${v.inboxFolder} · Tasks: ${v.tasksFolder}`,
      field('Templates folder', 'templatesFolder', text(v, 'templatesFolder'), 'As set in Obsidian\'s Templates plugin. Tagged tasks in it are never synced.'),
      field('Inbox', 'inboxFolder', text(v, 'inboxFolder'), 'Where Obsidian puts new notes, and calendar event notes by default.'),
      field('Tasks folder', 'tasksFolder', text(v, 'tasksFolder'), 'Where the synced task lists\' mirror notes are.'),
    ),
    group('Notes', () => `Home: ${v.homeNote} · Habits: ${v.habitsNote}`,
      field('Calendar event template', 'eventTemplate', text(v, 'eventTemplate'), 'Notes for calendar events are made from it.'),
      field('Habits note', 'habitsNote', text(v, 'habitsNote'), "Its properties are the habits' targets and level thresholds (see Habits)."),
      field('Home note', 'homeNote', text(v, 'homeNote'), "The vault's start page: Open Home in the tray menu and the phone app opens it."),
    ),
    group('Weekly review', () => off(v.reviewsFolder, () => `${v.reviewsFolder} · stalled projects after ${plural(v.staleProjectDays ?? 30, 'day', 'days')}`),
      el('p', { class: 'hint', text: 'On Sunday from 06:00, a note for the week is made in this folder (e.g. 2026-W49 Review), with a summary of the week that is kept current until the end of the day. Leave the folder empty for no review.' }),
      field('Folder', 'reviewsFolder', text(v, 'reviewsFolder')),
      field('Template', 'reviewTemplate', text(v, 'reviewTemplate'), 'The review is made from it. The summary goes where its review markers are; the vault check\'s Fix adds them.'),
      field('Monthly review template', 'monthReviewTemplate', text(v, 'monthReviewTemplate'), 'In the first 7 days of a month, the review of the month that ended (e.g. 2026-11 Review) is made from it: each habit\'s month, tasks done, projects started and finished, media finished, the busiest days. Leave it empty for none.'),
      field('Yearly review template', 'yearReviewTemplate', text(v, 'yearReviewTemplate'), 'The same in January, for the year that ended (e.g. 2026 Review). Leave it empty for none.'),
      field('Stalled projects after (days)', 'staleProjectDays',
        el('input', { type: 'number', min: '1', step: '1', class: 'narrow', value: v.staleProjectDays ?? 30,
          on: { input: (e) => { v.staleProjectDays = e.target.value === '' ? undefined : Number(e.target.value); changed(); } } }),
        'The review lists the projects in progress (status: in progress) whose note hasn\'t changed for longer than this.'),
    ),
    group('Media', () => off(v.mediaFolder, () => `${v.mediaFolder}${v.peopleFolder?.trim() ? ` · people in ${v.peopleFolder}` : ''}`),
      el('p', { class: 'hint', text: 'Films, books, series, games: list the day\'s titles in the daily note\'s media property. A title\'s note shows the days it appears and who you were with; the hub shows this week\'s and this month\'s. Leave the folder empty for none of it.' }),
      field('Folder', 'mediaFolder', text(v, 'mediaFolder')),
      field('Hub note', 'mediaHub', text(v, 'mediaHub'), 'The media\'s start page.'),
      field('Template', 'mediaTemplate', text(v, 'mediaTemplate'), 'A title\'s note is made from it.'),
      field('People folder', 'peopleFolder', text(v, 'peopleFolder'), 'Optional: where people\'s notes are, so a title\'s note lists only people.'),
    ),
    group('Training log', () => v.trainingLog.note,
      field('Note', 'trainingLog.note', text(v.trainingLog, 'note'), 'One per month (YYYY-MM is the month). The daily notes\' treino property reads the workouts from it.'),
      field('Template', 'trainingLog.template', text(v.trainingLog, 'template'), 'It\'s created each month from this template. Empty: never created, only read.'),
    ),
    group('Monthly notes', () => (v.monthlyNotes.length ? v.monthlyNotes.map((m) => m.note || '(no note yet)').join(' · ') : 'None'),
      el('p', { class: 'hint', text: 'Created on the first refresh of each month, from their template: {{title}} is the note\'s name, {{date}} the first of the month. A monthly note with the health markers gets the month\'s workouts, steps, sleep and health habits.' }),
      monthlyList,
      field('Medication note', 'medicationNote', text(v, 'medicationNote', 'Health/Medication.md'), 'Optional: its "### YYYY-MM-DD · …" lines are the changes the monthly health note lists.'),
    ),
    group('Cycle', () => [v.cycle.property && `daily notes' ${v.cycle.property}`, v.cycle.phone && 'phone'].filter(Boolean).join(' · ') || 'Off',
      el('p', { class: 'hint', text: 'The menstrual cycle: the days of the period, from the daily notes, the phone or both. The daily note then shows the cycle\'s day and the next period, the health cards mark the period\'s days, the training log\'s new entries get the cycle\'s day and the monthly review the month\'s periods.' }),
      field('Daily note property', 'cycle.property', text(v.cycle, 'property', 'period'), 'A day with any value in it (but false or 0) is a day of the period. Empty: not read from the daily notes.'),
      field('From the phone', 'cycle.phone', el('input', { type: 'checkbox', checked: !!v.cycle.phone, on: { change: (e) => { v.cycle.phone = e.target.checked; changed(); } } }),
        'The phone app also reads the periods Health Connect has (an app like a cycle tracker must write them there). Then allow the new Health Connect access in the app (its Settings): until then the rest still syncs, without the periods.'),
    ),
    group('Phone app', () => v.phone.folder,
      field('Folder', 'phone.folder', text(v.phone, 'folder'), 'Where the NotesBook phone app writes its files. It reads this from NotesBook.json in the vault.'),
      field('Monthly file name', 'phone.logFile', text(v.phone, 'logFile'), 'Steps and workouts. YYYY-MM is the month.'),
      field('Data file name', 'phone.dataFile', text(v.phone, 'dataFile'), 'Each other data type a habit uses (sleep, water…) gets one per month. {type} is the type, YYYY-MM the month.'),
      field('Status file name', 'phone.statusFile', text(v.phone, 'statusFile')),
    ),
  ];
  const setAll = (open) => groups.forEach((g) => (g.open = open));
  $('#structure-form').replaceChildren(
    el('div', { class: 'group-tools' },
      el('button', { type: 'button', class: 'link', text: 'Open all', on: { click: () => setAll(true) } }),
      el('button', { type: 'button', class: 'link', text: 'Fold all', on: { click: () => setAll(false) } })),
    el('datalist', { id: 'vault-folders' }, ...(state.folders ?? []).map((f) => el('option', { value: f }))),
    ...groups,
  );
  drawMonthly();
}

/**
 * The stored roles' warnings, under their fields (only while the screen shows the stored values). A group with
 * warnings says how many on its line, and opens.
 */
export function showRoleWarnings() {
  document.querySelectorAll('#structure-form .field-warning').forEach((e) => e.remove());
  const counts = new Map();
  if (!state.dirty.structure) {
    for (const w of state.roleWarnings) {
      const target = document.querySelector(`#structure-form [data-field="${CSS.escape(w.field)}"]`);
      if (!target) continue;
      target.insertAdjacentElement('afterend', el('div', { class: 'field-warning', text: `⚠️ ${w.message}` }));
      const g = target.closest('details.group');
      if (g) counts.set(g, (counts.get(g) ?? 0) + 1);
    }
  }
  for (const g of document.querySelectorAll('#structure-form details.group')) {
    const n = counts.get(g) ?? 0;
    g.querySelector('.group-warnings').textContent = n ? `⚠️ ${n}` : '';
    if (n) g.open = true;
  }
}
