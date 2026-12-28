// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Folders and notes screen. Each part of the vault is a group that folds, its line saying
// what's set (or Off); a field's label and hint on the left, its value on the right.

import { $, el, markDirty, state, said, tr } from './core.js';

/** The groups open on this screen, by title (kept while the page is open, across redraws). */
const opened = new Set();
/** Opens the weekly review's group, which is also a page of its own in the notebook. */
export function openReview() {
  opened.add(tr`Weekly review`);
  const d = document.querySelector('#structure-form [data-group="review"]');
  if (d) d.open = true;
}

/** The folder paths that suggest the vault's folders as you type. */
const FOLDER_FIELDS = new Set(['dailyFolder', 'templatesFolder', 'inboxFolder', 'tasksFolder', 'reviewsFolder', 'mediaFolder', 'peopleFolder', 'linearFolder', 'phone.folder']);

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
  const off = (folder, on) => (folder?.trim() ? on() : tr`Off`);

  const monthlyList = el('div');
  const drawMonthly = () => {
    monthlyList.replaceChildren(
      ...v.monthlyNotes.map((m, i) =>
        el('div', { class: 'monthly' },
          field(tr`Monthly note ${i + 1}`, `monthlyNotes[${i}].note`, text(m, 'note', 'Health/YYYY-MM Health.md'), tr`YYYY-MM is the month. Its folder must exist.`),
          field(tr`Its template`, `monthlyNotes[${i}].template`, text(m, 'template', 'Templates/Health month.md')),
          el('button', { type: 'button', class: 'small', text: tr`Remove this monthly note`, on: { click: () => { v.monthlyNotes.splice(i, 1); drawMonthly(); changed(); } } }),
        )),
      el('button', { type: 'button', class: 'small', text: tr`Add a monthly note`, on: { click: () => { v.monthlyNotes.push({ note: '', template: '' }); drawMonthly(); changed(); } } }),
    );
    showRoleWarnings();
  };

  const DAYS = { friday: tr`Friday`, saturday: tr`Saturday`, sunday: tr`Sunday`, monday: tr`Monday`, never: tr`Never` };
  const hourOf = (h) => `${String(h).padStart(2, '0')}:00`;
  const choose = (key, options) => el('select', { on: { change: (e) => { v.review[key] = key === 'hour' ? Number(e.target.value) : e.target.value; changed(); drawReview(); } } },
    options.map(([value, name]) => el('option', { value, text: name, selected: value === v.review[key] })));
  const hour = field(tr`From`, 'review.hour', choose('hour', Array.from({ length: 24 }, (_, h) => [h, hourOf(h)])), tr`With the PC off then, it's made when the PC is on again, while there is still time.`);
  const parts = el('div', { class: 'field two-col' },
    el('div', { class: 'field-label' }, el('strong', { id: 'review-parts', text: tr`What it has` }), el('div', { class: 'hint', text: tr`From the next review on. What you write in the note is always yours.` })),
    el('div', { class: 'field-input', role: 'group', 'aria-labelledby': 'review-parts', 'data-field': 'vault.review.leaveOut' },
      [['week', tr`The days, with what each one had`], ['issues', tr`The Linear issues you finished, when Linear is connected`], ['clear', tr`What is to clear: the inboxes and the overdue tasks`], ['next', tr`Next week's events`], ['projects', tr`Stalled projects`], ['habits', tr`The habits`], ['media', tr`What you read, watched and made`]].map(([id, name]) =>
        el('label', { class: 'one-of' }, el('input', { type: 'checkbox', checked: !v.review.leaveOut.includes(id), on: { change: (e) => {
          v.review.leaveOut = v.review.leaveOut.filter((p) => p !== id).concat(e.target.checked ? [] : [id]);
          changed();
        } } }), ` ${name}`))));
  const until = el('p', { class: 'hint' });
  const drawReview = () => {
    const { day } = v.review;
    hour.hidden = parts.hidden = day === 'never';
    until.textContent = day === 'never' ? tr`No weekly review is made. The ones you have stay.`
      : day === 'monday' ? tr`It's about the week that just ended, and is kept current until the end of the day.` : tr`It's kept current until the end of Sunday.`;
  };
  drawReview();

  const review = group(tr`Weekly review`, () => off(v.reviewsFolder, () => (v.review.day === 'never' ? tr`Never` : `${DAYS[v.review.day]}, ${hourOf(v.review.hour)} · ${v.reviewsFolder}`)),
      el('p', { class: 'hint', text: tr`A note for the week is made by itself (e.g. 2026-W49 Review), with a summary of it. The notebook shows it as a page, on this PC and on the phone, and it opens in Obsidian too.` }),
      field(tr`Made on`, 'review.day', choose('day', Object.entries(DAYS))), hour, until, parts,
      field(tr`Stalled projects after (days)`, 'staleProjectDays',
        el('input', { type: 'number', min: '1', step: '1', class: 'narrow', value: v.staleProjectDays ?? 30,
          on: { input: (e) => { v.staleProjectDays = e.target.value === '' ? undefined : Number(e.target.value); changed(); } } }),
        tr`The review lists the projects in progress (status: in progress) whose note hasn't changed for longer than this.`),
      field(tr`Folder`, 'reviewsFolder', text(v, 'reviewsFolder'), tr`Where the reviews are kept. Leave it empty for none at all.`),
      field(tr`Template`, 'reviewTemplate', text(v, 'reviewTemplate'), tr`The review is made from it. The summary goes where its review markers are; the vault check's Fix adds them.`),
      field(tr`Monthly review template`, 'monthReviewTemplate', text(v, 'monthReviewTemplate'), tr`In the first 7 days of a month, the review of the month that ended (e.g. 2026-11 Review) is made from it: each habit's month, tasks done, projects started and finished, media finished, the busiest days. Leave it empty for none.`),
      field(tr`Yearly review template`, 'yearReviewTemplate', text(v, 'yearReviewTemplate'), tr`The same in January, for the year that ended (e.g. 2026 Review). Leave it empty for none.`),
  );
  review.dataset.group = 'review';

  const groups = [
    group(tr`Daily notes`, () => `${v.dailyFolder}/${v.dailyFormat}.md`,
      field(tr`Folder`, 'dailyFolder', text(v, 'dailyFolder')),
      field(tr`File name format`, 'dailyFormat', text(v, 'dailyFormat'),
        tr`As in Obsidian's Daily notes plugin (moment.js), e.g. YYYY-MM-DD. A / makes subfolders: YYYY/MM/YYYY-MM-DD.`),
      field(tr`Template`, 'dailyTemplate', text(v, 'dailyTemplate'), tr`New daily notes are made from it.`),
    ),
    group(tr`Folders`, () => tr`Templates: ${v.templatesFolder} · Inbox: ${v.inboxFolder} · Tasks: ${v.tasksFolder}`,
      field(tr`Templates folder`, 'templatesFolder', text(v, 'templatesFolder'), tr`As set in Obsidian's Templates plugin. Tagged tasks in it are never synced.`),
      field(tr`Inbox`, 'inboxFolder', text(v, 'inboxFolder'), tr`Where Obsidian puts new notes, and calendar event notes by default.`),
      field(tr`Tasks folder`, 'tasksFolder', text(v, 'tasksFolder'), tr`Where the synced task lists' mirror notes are.`),
      field(tr`Linear issues folder`, 'linearFolder', text(v, 'linearFolder', 'Linear'), tr`Optional: a note for each open Linear issue, and their board, go there (see the Linear screen). Empty: none.`),
    ),
    group(tr`Notes`, () => tr`Home: ${v.homeNote} · Habits: ${v.habitsNote}`,
      field(tr`Calendar event template`, 'eventTemplate', text(v, 'eventTemplate'), tr`Notes for calendar events are made from it.`),
      field(tr`Habits note`, 'habitsNote', text(v, 'habitsNote'), tr`Its properties are the habits' targets and level thresholds (see Habits).`),
      field(tr`Home note`, 'homeNote', text(v, 'homeNote'), tr`The vault's start page: Open Home in the tray menu and the phone app opens it.`),
    ),
    review,
    group(tr`Media`, () => off(v.mediaFolder, () => `${v.mediaFolder}${v.peopleFolder?.trim() ? tr` · people in ${v.peopleFolder}` : ''}`),
      el('p', { class: 'hint', text: tr`Films, books, series, games: list the day's titles in the daily note's media property. A title's note shows the days it appears and who you were with; the hub shows this week's and this month's. Leave the folder empty for none of it.` }),
      field(tr`Folder`, 'mediaFolder', text(v, 'mediaFolder')),
      field(tr`Hub note`, 'mediaHub', text(v, 'mediaHub'), tr`The media's start page.`),
      field(tr`Template`, 'mediaTemplate', text(v, 'mediaTemplate'), tr`A title's note is made from it.`),
      field(tr`People folder`, 'peopleFolder', text(v, 'peopleFolder'), tr`Optional: where people's notes are, so a title's note lists only people.`),
    ),
    group(tr`Training log`, () => v.trainingLog.note,
      field(tr`Note`, 'trainingLog.note', text(v.trainingLog, 'note'), tr`One per month (YYYY-MM is the month). The daily notes' treino property reads the workouts from it.`),
      field(tr`Template`, 'trainingLog.template', text(v.trainingLog, 'template'), tr`It's created each month from this template. Empty: never created, only read.`),
    ),
    group(tr`Monthly notes`, () => (v.monthlyNotes.length ? v.monthlyNotes.map((m) => m.note || tr`(no note yet)`).join(' · ') : tr`None`),
      el('p', { class: 'hint', text: tr`Created on the first refresh of each month, from their template: {{title}} is the note's name, {{date}} the first of the month. A monthly note with the health markers gets the month's workouts, steps, sleep and health habits.` }),
      monthlyList,
      field(tr`Medication note`, 'medicationNote', text(v, 'medicationNote', 'Health/Medication.md'), tr`Optional: its "### YYYY-MM-DD · …" lines are the changes the monthly health note lists.`),
    ),
    group(tr`Cycle`, () => (v.cycle.hidden && tr`Hidden`) || [v.cycle.property && tr`daily notes' ${v.cycle.property}`, v.cycle.phone && tr`phone`].filter(Boolean).join(' · ') || tr`Off`,
      el('p', { class: 'hint', text: tr`The menstrual cycle: the days of the period, from the daily notes, the phone or both. The daily note then shows the cycle's day and the next period, the health cards mark the period's days, the training log's new entries get the cycle's day and the monthly review the month's periods.` }),
      field(tr`Daily note property`, 'cycle.property', text(v.cycle, 'property', 'period'), tr`A day with any value in it (but false or 0) is a day of the period. Empty: not read from the daily notes.`),
      field(tr`From the phone`, 'cycle.phone', el('input', { type: 'checkbox', checked: !!v.cycle.phone, on: { change: (e) => { v.cycle.phone = e.target.checked; changed(); } } }),
        tr`The phone app also reads the periods Health Connect has (an app like a cycle tracker must write them there). Then allow the new Health Connect access in the app (its Settings): until then the rest still syncs, without the periods.`),
      field(tr`Hide the cycle`, 'cycle.hidden', el('input', { type: 'checkbox', checked: !!v.cycle.hidden, on: { change: (e) => { if (e.target.checked) v.cycle.hidden = true; else delete v.cycle.hidden; changed(); } } }),
        tr`Nothing about it shows, on the PC, on the phone or in the notes NotesBook writes. The days in your notes and the choices above stay.`),
    ),
    group(tr`Phone app`, () => v.phone.folder,
      field(tr`Folder`, 'phone.folder', text(v.phone, 'folder'), tr`Where the NotesBook phone app writes its files. It reads this from NotesBook.json in the vault.`),
      field(tr`Monthly file name`, 'phone.logFile', text(v.phone, 'logFile'), tr`Steps and workouts. YYYY-MM is the month.`),
      field(tr`Data file name`, 'phone.dataFile', text(v.phone, 'dataFile'), tr`Each other data type a habit uses (sleep, water…) gets one per month. {type} is the type, YYYY-MM the month.`),
      field(tr`Status file name`, 'phone.statusFile', text(v.phone, 'statusFile')),
    ),
  ];
  const setAll = (open) => groups.forEach((g) => (g.open = open));
  $('#structure-form').replaceChildren(
    el('div', { class: 'group-tools' },
      el('button', { type: 'button', class: 'link', text: tr`Open all`, on: { click: () => setAll(true) } }),
      el('button', { type: 'button', class: 'link', text: tr`Fold all`, on: { click: () => setAll(false) } })),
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
      target.insertAdjacentElement('afterend', el('div', { class: 'field-warning', text: `⚠️ ${said(w.message)}` }));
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
