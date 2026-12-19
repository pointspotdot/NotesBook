// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Vault structure screen.

import { $, el, markDirty, state } from './core.js';

/** The roles as the page edits them: a copy of the stored ones. */
export function renderStructure() {
  const v = (state.structure = structuredClone(state.roles));
  const changed = () => markDirty('structure');
  const field = (label, path, input, hint) => {
    input.dataset.field = `vault.${path}`;
    input.id = `f-vault-${path}`;
    return el('div', { class: 'field' }, el('label', { text: label, for: input.id }), input, hint ? el('div', { class: 'hint', text: hint }) : null);
  };
  /** A text box bound to obj[key]. */
  const text = (obj, key, placeholder = '') =>
    el('input', { type: 'text', value: obj[key] ?? '', size: 60, placeholder, on: { input: (e) => { obj[key] = e.target.value; changed(); } } });
  const group = (title, ...children) => el('fieldset', { class: 'group' }, el('legend', { text: title }), ...children);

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

  $('#structure-form').replaceChildren(
    group('Daily notes',
      field('Folder', 'dailyFolder', text(v, 'dailyFolder')),
      field('File name format', 'dailyFormat', text(v, 'dailyFormat'),
        'As in Obsidian\'s Daily notes plugin (moment.js), e.g. YYYY-MM-DD. A / makes subfolders: YYYY/MM/YYYY-MM-DD.'),
      field('Template', 'dailyTemplate', text(v, 'dailyTemplate'), 'New daily notes are made from it.'),
    ),
    group('Folders',
      field('Templates folder', 'templatesFolder', text(v, 'templatesFolder'), 'As set in Obsidian\'s Templates plugin. Tagged tasks in it are never synced.'),
      field('Inbox', 'inboxFolder', text(v, 'inboxFolder'), 'Where Obsidian puts new notes, and calendar event notes by default.'),
      field('Tasks folder', 'tasksFolder', text(v, 'tasksFolder'), 'Where the synced task lists\' mirror notes are.'),
    ),
    group('Notes',
      field('Calendar event template', 'eventTemplate', text(v, 'eventTemplate'), 'Notes for calendar events are made from it.'),
      field('Habits note', 'habitsNote', text(v, 'habitsNote'), "Its properties are the habits' targets and level thresholds (see Habits)."),
      field('Home note', 'homeNote', text(v, 'homeNote'), "The vault's start page: Open Home in the tray menu and the phone app opens it."),
    ),
    group('Weekly review',
      el('p', { class: 'hint', text: 'On Sunday from 06:00, a note for the week is made in this folder (e.g. 2026-W49 Review), with a summary of the week that is kept current until the end of the day. Leave the folder empty for no review.' }),
      field('Folder', 'reviewsFolder', text(v, 'reviewsFolder')),
      field('Template', 'reviewTemplate', text(v, 'reviewTemplate'), 'The review is made from it. The summary goes where its review markers are; the vault check\'s Fix adds them.'),
      field('Stalled projects after (days)', 'staleProjectDays',
        el('input', { type: 'number', min: '1', step: '1', class: 'narrow', value: v.staleProjectDays ?? 30,
          on: { input: (e) => { v.staleProjectDays = e.target.value === '' ? undefined : Number(e.target.value); changed(); } } }),
        'The review lists the projects in progress (status: in progress) whose note hasn\'t changed for longer than this.'),
    ),
    group('Media',
      el('p', { class: 'hint', text: 'Films, books, series, games: list the day\'s titles in the daily note\'s media property. A title\'s note shows the days it appears and who you were with; the hub shows this week\'s and this month\'s. Leave the folder empty for none of it.' }),
      field('Folder', 'mediaFolder', text(v, 'mediaFolder')),
      field('Hub note', 'mediaHub', text(v, 'mediaHub'), 'The media\'s start page.'),
      field('Template', 'mediaTemplate', text(v, 'mediaTemplate'), 'A title\'s note is made from it.'),
      field('People folder', 'peopleFolder', text(v, 'peopleFolder'), 'Optional: where people\'s notes are, so a title\'s note lists only people.'),
    ),
    group('Training log',
      field('Note', 'trainingLog.note', text(v.trainingLog, 'note'), 'One per month (YYYY-MM is the month). The daily notes\' treino property reads the workouts from it.'),
      field('Template', 'trainingLog.template', text(v.trainingLog, 'template'), 'It\'s created each month from this template. Empty: never created, only read.'),
    ),
    group('Monthly notes',
      el('p', { class: 'hint', text: 'Created on the first refresh of each month, from their template: {{title}} is the note\'s name, {{date}} the first of the month.' }),
      monthlyList,
    ),
    group('Phone app',
      field('Folder', 'phone.folder', text(v.phone, 'folder'), 'Where the NotesBook phone app writes its files. It reads this from NotesBook.json in the vault.'),
      field('Monthly file name', 'phone.logFile', text(v.phone, 'logFile'), 'Steps and workouts. YYYY-MM is the month.'),
      field('Data file name', 'phone.dataFile', text(v.phone, 'dataFile'), 'Each other data type a habit uses (sleep, water…) gets one per month. {type} is the type, YYYY-MM the month.'),
      field('Status file name', 'phone.statusFile', text(v.phone, 'statusFile')),
    ),
  );
  drawMonthly();
}

/** The stored roles' warnings, under their fields (only while the screen shows the stored values). */
export function showRoleWarnings() {
  document.querySelectorAll('#structure-form .field-warning').forEach((e) => e.remove());
  if (state.dirty.structure) return;
  for (const w of state.roleWarnings) {
    const target = document.querySelector(`#structure-form [data-field="${CSS.escape(w.field)}"]`);
    if (target) target.insertAdjacentElement('afterend', el('div', { class: 'field-warning', text: `⚠️ ${w.message}` }));
  }
}
