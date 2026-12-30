// SPDX-License-Identifier: GPL-3.0-or-later
// NotesBook settings page: the Habits screen.

import { $, confirmDialog, el, markDirty, state, said, tr } from './core.js';

export const SOURCE_KINDS = { manual: tr`Typed in the note`, phone: tr`Phone (Health Connect)`, vault: tr`Training log`, media: tr`Media in the day's note`, making: tr`Projects in the day's note`, task: tr`A task` };
/** The media types a habit can follow (habits.ts MEDIA_SOURCE_TYPES). */
const MEDIA_TYPE_NAMES = { book: tr`a book`, film: tr`a film`, series: tr`a series`, game: tr`a game`, ttrpg: tr`a TTRPG`, music: tr`music`, podcast: tr`a podcast`, artist: tr`a musical artist`, other: tr`other media` };
export const SUMMARY_NAMES = { total: tr`Total of the day`, duration: tr`Duration`, last: tr`Last reading`, average: tr`Average of the day`, exists: tr`Any data (yes/no)` };
export const COMBINE_NAMES = { highest: tr`The highest value`, sum: tr`The sum`, any: tr`Any: ticked if any source is (or the first value)` };
export const DONE_NAMES = { ticked: tr`Ticked`, unticked: tr`Not ticked (a habit to avoid)`, filled: tr`Filled in`, atLeast: tr`At least the target`, atMost: tr`At most the target`, equals: tr`Equal to the target` };
export const TYPE_NAMES = { checkbox: tr`Checkbox`, number: tr`Number`, text: tr`Text` };
export const NEEDS_TARGET = ['atLeast', 'atMost', 'equals'];
/** The days of the week, Monday first, by their number (0 Sunday … 6 Saturday: habits.ts restDays). */
const WEEKDAYS = [[1, tr`Mon`], [2, tr`Tue`], [3, tr`Wed`], [4, tr`Thu`], [5, tr`Fri`], [6, tr`Sat`], [0, tr`Sun`]];
/** A habit's goal: every day, or a number of days a week (habits.ts perWeek). */
const GOAL_NAMES = { '': tr`Every day`, ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [String(n), tr`${n} ${n === 1 ? tr`day` : tr`days`} a week`])) };

/** A <select> of choices (value → label), bound to obj[key]. */
export function choice(obj, key, names, onChange, field) {
  const s = el('select', { 'data-field': field, on: { change: (e) => { obj[key] = e.target.value; onChange(); } } },
    ...Object.entries(names).map(([v, label]) => el('option', { value: v, text: label, selected: obj[key] === v })));
  return s;
}

/** The habits open on the screen (the others show one line each): kept across redraws, cleared when the screen reloads. */
let open = new WeakSet();

/** The habits as the page edits them: a copy of the stored ones. */
export function renderHabits() {
  const habits = (state.habitsEdit = structuredClone(state.habits));
  open = new WeakSet();
  const cat = state.habitCatalog;
  if (!cat) return;
  const form = $('#habits-form');
  const changed = () => markDirty('habits');
  const redraw = () => { draw(); changed(); };
  const phoneNames = Object.fromEntries(Object.entries(cat.phoneTypes).map(([k, t]) => [k, said(t.label)]));
  /** A field as on the other screens: its label (and hint) on the left, what it takes on the right. */
  const field = (label, path, input, hint, ...more) => {
    input.dataset.field ??= path;
    input.id = `f-${path}`;
    return el('div', { class: 'field two-col' },
      el('div', { class: 'field-label' }, el('label', { text: label, for: input.id }), hint ? el('div', { class: 'hint', text: hint }) : null),
      el('div', { class: 'field-input' }, input, ...more));
  };
  /** A field of several rows (the sources, the levels), as one. */
  const block = (label, path, ...rows) => el('div', { class: 'field two-col', 'data-field': path },
    el('div', { class: 'field-label' }, el('label', { text: label })), el('div', { class: 'field-input' }, ...rows));
  const text = (obj, key, path, placeholder = '', size = 30) =>
    el('input', { type: 'text', value: obj[key] ?? '', size, placeholder, 'data-field': path, on: { input: (e) => { obj[key] = e.target.value; changed(); } } });
  const number = (obj, key, path) =>
    el('input', { type: 'number', step: 'any', min: '0', value: obj[key] ?? '', 'data-field': path, class: 'narrow', on: { input: (e) => { obj[key] = e.target.value === '' ? undefined : Number(e.target.value); changed(); } } });
  /** A threshold on one line: the habits note's property (as wide as there's room), and the number used while it's missing there. */
  const threshold = (t, path, ...before) => el('div', { class: 'source-row fill', 'data-field': path }, ...before,
    text(t, 'property', `${path}.property`, tr`property in the habits note`, 22), 'default', number(t, 'default', `${path}.default`));

  /** The task a habit follows, among those of the lists; its words are enough, so one not there now can be typed. */
  const taskChoice = (h, s, path) => {
    const tasks = cat.tasks ?? [];
    if (!tasks.length) return text(s, 'title', path, tr`the task's title, as in Google Tasks`, 28);
    const gone = s.title && !tasks.some((t) => t.title === s.title) ? [s.title] : [];
    const group = (label, titles) => (titles.length ? el('optgroup', { label }, ...titles.map((t) => el('option', { value: t, text: t, selected: s.title === t }))) : null);
    return el('select', { 'data-field': path, 'aria-label': tr`Task`, on: { change: (e) => {
      s.title = e.target.value;
      // A habit with no name yet gets the task's, without the sign before it.
      const name = s.title.replace(/^[^\p{L}\p{N}]+/u, '').trim();
      if (!h.name && name) h.name = name;
      if (!h.property && name) h.property = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[_\d]+|_+$/g, '');
      redraw();
    } } }, el('option', { value: '', text: tr`Choose a task…`, selected: !s.title }), ...[group(tr`In use now`, gone), group(tr`Repeat`, tasks.filter((t) => t.repeats).map((t) => t.title)), group(tr`Only once`, tasks.filter((t) => !t.repeats).map((t) => t.title))].filter(Boolean));
  };

  const sourceRow = (h, s, i, j) => {
    const path = `habits[${i}].sources[${j}]`;
    const kind = choice(s, 'kind', SOURCE_KINDS, () => {
      for (const k of ['dataType', 'summary', 'filter', 'from', 'mediaType', 'title']) delete s[k];
      if (s.kind === 'phone') Object.assign(s, { dataType: 'steps', summary: 'total' });
      if (s.kind === 'vault') s.from = 'trainingLog';
      if (s.kind === 'media') s.mediaType = 'book';
      if (s.kind === 'task') s.title = '';
      redraw();
    }, `${path}.kind`);
    const parts = [kind];
    if (s.kind === 'media') parts.push(choice(s, 'mediaType', MEDIA_TYPE_NAMES, changed, `${path}.mediaType`));
    if (s.kind === 'task') parts.push(taskChoice(h, s, `${path}.title`));
    if (s.kind === 'phone') {
      const type = cat.phoneTypes[s.dataType];
      parts.push(choice(s, 'dataType', phoneNames, () => { s.summary = cat.phoneTypes[s.dataType].summaries[0]; delete s.filter; redraw(); }, `${path}.dataType`));
      parts.push(choice(s, 'summary', Object.fromEntries((type?.summaries ?? []).map((k) => [k, SUMMARY_NAMES[k] + (k !== 'exists' && type.unit ? ` (${type.unit})` : '')])), changed, `${path}.summary`));
      if (s.dataType === 'exercise') {
        s.filter ??= {};
        parts.push(text(s.filter, 'name', `${path}.filter`, tr`workout name contains`, 18), text(s.filter, 'app', `${path}.filter.app`, tr`app contains (e.g. Hevy)`, 18));
      }
    }
    parts.push(el('button', { type: 'button', class: 'small secondary', text: tr`Remove`, disabled: h.sources.length === 1, on: { click: () => { h.sources.splice(j, 1); redraw(); } } }));
    return el('div', { class: 'source-row' }, ...parts);
  };

  const levelRow = (h, l, i, k) => {
    const path = `habits[${i}].levels[${k}]`;
    const side = l.max && !l.min ? 'max' : 'min';
    const t = l[side] ?? (l[side] = { property: '', default: undefined });
    const which = el('select', { 'data-field': path, on: { change: (e) => { const v = l[side]; delete l[side]; l[e.target.value] = v; redraw(); } } },
      el('option', { value: 'min', text: tr`at or above`, selected: side === 'min' }), el('option', { value: 'max', text: tr`below`, selected: side === 'max' }));
    // Two lines: the level's name, which side, and Remove; then its threshold.
    return el('div', { class: 'level' },
      el('div', { class: 'source-row fill' }, text(l, 'name', `${path}.name`, tr`level name`, 12), which,
        el('button', { type: 'button', class: 'small secondary', text: tr`Remove`, on: { click: () => { h.levels.splice(k, 1); redraw(); } } })),
      threshold(t, `${path}.${side}`));
  };

  /** Who writes what, in a sentence. */
  const ownership = (h) => {
    const auto = h.sources.some((s) => s.kind !== 'manual');
    const typed = h.sources.some((s) => s.kind === 'manual');
    const p = h.property || '…';
    if (!auto) return tr`You fill in ${p}; NotesBook never changes it.`;
    const level = h.levels?.length && h.levelProperty ? tr` and ${h.levelProperty} (the level reached: 0 none, 1 ${h.levels[0].name || tr`the first`}…)` : '';
    return tr`NotesBook writes ${p}${level}.` + (typed ? tr` What you type goes in ${p}_manual, which it only reads.` : '') +
      tr` A value you type in ${p} itself is moved to ${p}_manual, never lost.`;
  };

  /** A closed habit's line: its type, where its value comes from and when it's done. */
  const sourceName = (s) => (s.kind === 'phone' ? phoneNames[s.dataType] ?? s.dataType : s.kind === 'vault' ? tr`training log` : s.kind === 'media' ? tr`${MEDIA_TYPE_NAMES[s.mediaType] ?? s.mediaType} in media` : s.kind === 'making' ? tr`a project in making` : s.kind === 'task' ? tr`the task ${s.title || '…'}` : tr`typed in the note`);
  const about = (h) => [TYPE_NAMES[h.type], h.sources.map(sourceName).join(' + '), tr`done: ${(DONE_NAMES[h.done.when] ?? h.done.when).toLowerCase()}`, h.perWeek ? GOAL_NAMES[h.perWeek] : '', h.restDays?.length ? tr`rest: ${WEEKDAYS.filter(([d]) => h.restDays.includes(d)).map(([, n]) => n).join(', ')}` : '']
    .filter(Boolean).join(' · ');

  /** The habit's own note, with a part for each day, and the day its first one is for. */
  const partsFields = (h, path) => {
    const missing = el('div', { class: 'hint' });
    const note = el('input', { type: 'text', value: h.parts?.note ?? '', size: 40, list: 'habit-notes', autocomplete: 'off', placeholder: tr`e.g. Notes/Thirty days.md`, on: { input: () => {
      const said = note.value.trim();
      if (said) h.parts = { note: said, since: h.parts?.since || since.value };
      else delete h.parts;
      show();
      changed();
    } } });
    const today = new Date();
    const since = el('input', { type: 'date', value: h.parts?.since ?? [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((n) => String(n).padStart(2, '0')).join('-'), on: { input: () => {
      if (h.parts) h.parts.since = since.value;
      changed();
    } } });
    const first = field(tr`Its first part is for`, `${path}.parts.since`, since, tr`From this day on, each day the habit is done moves on to the next part. Choose today to begin again.`);
    const show = () => {
      first.hidden = !h.parts;
      missing.textContent = h.parts && !(cat.notes ?? []).includes(withMd(h.parts.note)) ? tr`This note isn't in the vault.` : '';
    };
    show();
    return [field(tr`A note with a part for each day`, `${path}.parts.note`, note, tr`A course or thirty short readings: each ## heading is a part. Today shows the part to do; a day missed skips none, and after the last comes the first.`, missing), first];
  };

  const habitBox = (h, i) => {
    const path = `habits[${i}]`;
    const name = el('strong', { text: h.name || tr`Habit ${i + 1}` });
    const line = el('span', { class: 'group-summary muted', text: about(h) });
    const box = el('details', { class: 'group habit', 'data-field': path, open: open.has(h),
      on: {
        toggle: (e) => (e.target.open ? open.add(h) : open.delete(h)),
        // The closed line follows what's typed (name, property) without a redraw.
        input: () => { name.textContent = h.name || tr`Habit ${i + 1}`; line.textContent = about(h); },
      } },
    el('summary', {}, name, line));
    const isNumber = h.type === 'number';
    // What "done" can mean for this type: a checkbox ticked, a text filled in, a number filled in or against a target.
    const fits = h.type === 'checkbox' ? ['ticked', 'unticked'] : h.type === 'text' ? ['filled'] : ['filled', ...NEEDS_TARGET];
    if (!fits.includes(h.done.when)) h.done = { when: fits[0] };
    const doneChoices = Object.fromEntries(fits.map((k) => [k, DONE_NAMES[k]]));
    box.append(
      field(tr`Name`, `${path}.name`, text(h, 'name', `${path}.name`, tr`e.g. Sleep`, 20)),
      field(tr`Property`, `${path}.property`, text(h, 'property', `${path}.property`, tr`e.g. sleep`, 20), tr`In the daily note.`),
      field(tr`Type`, `${path}.type`, choice(h, 'type', TYPE_NAMES, () => { if (h.type !== 'number') { delete h.levels; delete h.levelProperty; } redraw(); }, `${path}.type`)),
      block(tr`Where the value comes from`, `${path}.sources`,
        ...h.sources.map((s, j) => sourceRow(h, s, i, j)),
        el('button', { type: 'button', class: 'small', text: tr`Add a source`, on: { click: () => { h.sources.push({ kind: 'manual' }); redraw(); } } })),
    );
    if (h.sources.length > 1) box.append(field(tr`With more than one value, use`, `${path}.combine`, choice(h, 'combine', COMBINE_NAMES, changed, `${path}.combine`)));
    const done = field(tr`Done when`, `${path}.done.when`, choice(h.done, 'when', doneChoices, () => {
      if (NEEDS_TARGET.includes(h.done.when)) h.done.target ??= { property: '', default: undefined };
      else delete h.done.target;
      redraw();
    }, `${path}.done.when`), h.done.target ? tr`The target is a property of the habits note; the number is used while it has none.` : undefined,
    ...(h.done.target ? [threshold(h.done.target, `${path}.done.target`, tr`Target`)] : []));
    box.append(done);
    // A weekly goal: done on so many days of the week (left out: every day).
    const goal = { perWeek: String(h.perWeek ?? '') };
    box.append(field(tr`Goal`, `${path}.perWeek`, choice(goal, 'perWeek', GOAL_NAMES, () => {
      if (goal.perWeek) h.perWeek = Number(goal.perWeek);
      else delete h.perWeek;
      redraw();
    }, `${path}.perWeek`), h.perWeek ? tr`The week (Monday to Sunday) is done when the habit is done on this many days; the reviews count weeks in a row instead of days.` : undefined));
    // Rest days of the week: not done, they don't break a streak.
    const restBox = (d, label) => el('label', { class: 'inline' }, el('input', { type: 'checkbox', checked: !!h.restDays?.includes(d), on: { change: (e) => {
      const set = new Set(h.restDays ?? []);
      if (e.target.checked) set.add(d); else set.delete(d);
      h.restDays = [...set].sort();
      if (!h.restDays.length) delete h.restDays;
      line.textContent = about(h);
      changed();
    } } }), ` ${label} `);
    box.append(field(tr`Rest days`, `${path}.restDays`, el('div', { class: 'source-row' }, ...WEEKDAYS.map(([d, label]) => restBox(d, label))),
      tr`Not done on one of these, a streak isn't broken. A daily note with rest: true is a rest day for every habit.`));
    if (h.type !== 'text') box.append(field(tr`Heatmap`, `${path}.heatmap`, el('input', { type: 'checkbox', checked: h.heatmap !== false, on: { change: (e) => {
      if (e.target.checked) delete h.heatmap; else h.heatmap = false;
      changed();
    } } }), tr`In the habits note, and in the phone app's history. Without it, the habit still counts everywhere else.`));
    const auto = h.type === 'number' || h.sources.some((s) => s.kind === 'phone' || s.kind === 'vault');
    box.append(field(tr`On the Health page`, `${path}.health`, el('input', { type: 'checkbox', checked: h.health ?? auto, on: { change: (e) => {
      if (e.target.checked === auto) delete h.health; else h.health = e.target.checked;
      changed();
    } } }), tr`With its last 7 days, and in the month's health note.`));
    box.append(...partsFields(h, path));
    if (isNumber) {
      const levels = block(tr`Levels (optional, e.g. for a heatmap)`, `${path}.levels`,
        ...(h.levels ?? []).map((l, k) => levelRow(h, l, i, k)),
        el('button', { type: 'button', class: 'small', text: tr`Add a level`, on: { click: () => { (h.levels ??= []).push({ name: '', min: { property: '', default: undefined } }); h.levelProperty ??= h.property ? `${h.property}_level` : ''; redraw(); } } }));
      box.append(levels);
      if (h.levels?.length) box.append(field(tr`Level property`, `${path}.levelProperty`, text(h, 'levelProperty', `${path}.levelProperty`, tr`e.g. sleep_level`, 20), tr`The level reached each day: 0 none, 1 the first level, 2 the second…`));
    }
    box.append(
      el('p', { class: 'hint', text: ownership(h) }),
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'small secondary', text: tr`Move up`, disabled: i === 0, on: { click: () => { habits.splice(i - 1, 0, ...habits.splice(i, 1)); redraw(); } } }),
        el('button', { type: 'button', class: 'small secondary', text: tr`Move down`, disabled: i === habits.length - 1, on: { click: () => { habits.splice(i + 1, 0, ...habits.splice(i, 1)); redraw(); } } }),
        el('button', { type: 'button', class: 'small secondary', text: tr`Remove this habit`, on: { click: async () => {
          if (!(await confirmDialog(tr`Remove this habit?`, tr`"${h.name || h.property}" is no longer filled in or counted. Its property stays in your notes as it is.`, tr`Remove`))) return;
          habits.splice(i, 1);
          redraw();
        } } }),
      ),
    );
    return box;
  };

  function draw() {
    const boxes = habits.map(habitBox);
    const setAll = (o) => boxes.forEach((b) => (b.open = o));
    form.replaceChildren(
      el('div', { class: 'group-tools' },
        el('button', { type: 'button', class: 'link', text: tr`Open all`, on: { click: () => setAll(true) } }),
        el('button', { type: 'button', class: 'link', text: tr`Fold all`, on: { click: () => setAll(false) } })),
      el('datalist', { id: 'habit-notes' }, ...(cat.notes ?? []).map((n) => el('option', { value: n }))),
      ...boxes,
      el('button', { type: 'button', text: tr`Add a habit`, on: { click: () => {
        const h = { name: '', property: '', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'highest', done: { when: 'ticked' } };
        habits.push(h);
        open.add(h);
        redraw();
      } } }),
    );
  }
  draw();
}

/** A note's path as the vault has it. */
const withMd = (note) => note.trim().normalize('NFC').replace(/\\/g, '/').replace(/(?:\.md)?$/i, '.md');

/** The Habits screen's list as the settings store it: empty extras left out, numbers as numbers. */
export function habitsToSave() {
  return state.habitsEdit.map((h) => {
    const out = { name: h.name.trim(), property: h.property.trim(), type: h.type, sources: h.sources.map((s) => {
      if (s.kind === 'media') return { kind: 'media', mediaType: s.mediaType };
      if (s.kind === 'making') return { kind: 'making' };
      if (s.kind === 'task') return { kind: 'task', title: (s.title ?? '').trim() };
      if (s.kind !== 'phone') return s.kind === 'vault' ? { kind: 'vault', from: 'trainingLog' } : { kind: 'manual' };
      const filter = Object.fromEntries(Object.entries(s.filter ?? {}).filter(([, v]) => v?.trim()).map(([k, v]) => [k, v.trim()]));
      return { kind: 'phone', dataType: s.dataType, summary: s.summary, ...(Object.keys(filter).length ? { filter } : {}) };
    }), combine: h.combine ?? 'highest', done: { when: h.done.when, ...(h.done.target ? { target: h.done.target } : {}) } };
    if (h.levels?.length) {
      out.levels = h.levels;
      out.levelProperty = h.levelProperty ?? '';
    }
    if (h.perWeek) out.perWeek = h.perWeek;
    if (h.restDays?.length) out.restDays = h.restDays;
    if (typeof h.health === 'boolean') out.health = h.health;
    if (h.parts) out.parts = { note: withMd(h.parts.note), since: h.parts.since };
    if (h.heatmap === false && h.type !== 'text') out.heatmap = false;
    return out;
  });
}
