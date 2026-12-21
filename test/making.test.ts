// SPDX-License-Identifier: GPL-3.0-or-later
// The daily notes' making list: the projects worked on each day.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayMaking, lastMade, madeIn, namesProject, projectDaysBlock } from '../src/making.ts';
import { staleProjects } from '../src/projects.ts';
import { renderReview, weekFromNotes } from '../src/review.ts';
import { monthPeriod, renderPeriodReview } from '../src/periodReview.ts';
import { validateHabits } from '../src/habits.ts';
import { TEXTS } from '../src/i18n.ts';
import { applyInsertions, projectDaysEdits, projectTemplate } from '../src/settings/vaultRequirements.ts';

const day = (making: string) => `---\nler: false\nmaking: ${making}\n---\n# Dia\n`;

test("the day's projects: links or text, without repeats; none when the list is empty or missing", () => {
  assert.deepEqual(dayMaking(day('["[[Scarf]]", "[[Projects/Course|Course]]", "[[Scarf]]", "fixing the chair"]')), ['[[Scarf]]', '[[Projects/Course|Course]]', 'fixing the chair']);
  assert.deepEqual(dayMaking(day('[]')), []);
  assert.deepEqual(dayMaking('---\nler: true\n---\n'), []);
});

test('the projects of a period: in the order first seen, with their days and the latest; a link by path is the same project', () => {
  const dates = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
  const notes = [day('["[[Scarf]]"]'), null, day('["[[Projects/Scarf|the scarf]]", "[[Course]]"]'), day('["fixing the chair"]')];
  assert.deepEqual(madeIn(dates, notes), [
    { item: '[[Scarf]]', days: 2, last: '2026-12-16' },
    { item: '[[Course]]', days: 1, last: '2026-12-16' },
    { item: 'fixing the chair', days: 1, last: '2026-12-17' },
  ]);
});

test("a day's item names a project by its name or its path; the latest day that names it", () => {
  const scarf = { note: 'Projects/Scarf', name: 'Scarf' };
  assert.ok(namesProject('[[Scarf]]', scarf));
  assert.ok(namesProject('[[Projects/Scarf|the scarf]]', scarf));
  assert.ok(namesProject('[[projects/scarf.md]]', scarf));
  assert.ok(!namesProject('[[Scarf pattern]]', scarf));
  const made = madeIn(['2026-12-01', '2026-12-10'], [day('["[[Scarf]]"]'), day('["[[Projects/Scarf]]"]')]);
  assert.equal(lastMade(scarf, made), '2026-12-10');
  assert.equal(lastMade({ note: 'Course', name: 'Course' }, made), undefined);
});

test("a day that links a project moves it: it isn't stalled, unless that day is long gone too", () => {
  const now = new Date(2026, 11, 20, 12);
  const old = { note: 'Scarf', name: 'Scarf', leftOff: [], changed: new Date(2026, 9, 1), lastUpdate: { date: '2026-10-01', text: 'Row 40' } };
  assert.deepEqual(staleProjects([old], now, 30).map((p) => p.days), [80]);
  assert.deepEqual(staleProjects([{ ...old, lastMade: '2026-12-18' }], now, 30), []);
  assert.deepEqual(staleProjects([{ ...old, lastMade: '2026-11-01' }], now, 30).map((p) => p.days), [49]);
  // An older day doesn't undo a later update.
  assert.deepEqual(staleProjects([{ ...old, lastMade: '2026-09-01' }], now, 30).map((p) => p.days), [80]);
});

test("the weekly review lists the week's projects with their days, after the habits; none, no part", () => {
  const dates = ['2026-12-14', '2026-12-15', '2026-12-16'];
  const week = weekFromNotes([], [day('["[[Scarf]]"]'), day('["[[Scarf]]", "a *bold* repair"]'), null], new Map(), dates);
  const lines = renderReview({ inboxes: [], overdue: [], nextWeek: [], ...week }, 'en');
  // Cards with the week's media, after the habits.
  assert.ok(lines.indexOf('> [!quote|progress] 🎬 This week · 2') > lines.indexOf(`> [!tip|habits] ${TEXTS.en.habitsHeading}`));
  assert.equal(lines.at(-1), '> | 🧶<br>**[[Scarf]]**<br>2 days | 🧶<br>**a \\*bold\\* repair**<br>1 day |');
  assert.ok(!renderReview({ inboxes: [], overdue: [], nextWeek: [], habits: [], media: [], making: [] }, 'en').some((l) => l.includes('🧶')));
});

test('the monthly review counts the days on each project, most first', () => {
  const lines = renderPeriodReview(monthPeriod('2026-11'), {
    habits: [], media: [], events: { count: 0, busiest: [] }, projects: { started: [], finished: [], inProgress: 2 },
    making: [{ item: '[[Course]]', days: 2, last: '2026-11-20' }, { item: '[[Scarf]]', days: 5, last: '2026-11-28' }],
  }, 'pt');
  const at = lines.indexOf('> **🧶 Dias em projetos · 2 projetos**');
  assert.ok(at > 0);
  assert.deepEqual(lines.slice(at + 1, at + 3), ['> - [[Scarf]] · 5 dias', '> - [[Course]] · 2 dias']);
});

test('a habit can follow the making list', () => {
  const errs: string[] = [];
  const habits = validateHabits([{ name: 'Craft', property: 'craft', type: 'checkbox', sources: [{ kind: 'making' }], combine: 'any', done: { when: 'ticked' } }], (f, m) => errs.push(`${f}: ${m}`));
  assert.deepEqual(errs, []);
  assert.deepEqual(habits[0].sources, [{ kind: 'making' }]);
});

test("a project's days: the Project template ends with them, and the Fix adds them at the end of a project without", () => {
  const t = TEXTS.en;
  const block = projectDaysBlock('Journal\\', t);
  assert.deepEqual(block, ['', '## 📅 Days', '```dataview', 'TABLE WITHOUT ID file.link AS "Day"', 'FROM "Journal"', 'WHERE contains(making, this.file.link)', 'SORT file.day ASC', '```']);
  assert.ok(projectTemplate(t, 'Journal').endsWith(block.slice(1).join('\n') + '\n'));
  assert.ok(!projectTemplate(t).includes('making'), 'without a daily folder, as before');

  const note = '---\nstatus: in progress\n---\n# Scarf\n\n## Notes\nwool\n\n';
  const out = applyInsertions(note, projectDaysEdits(note, 'Journal', t));
  assert.equal(out, '---\nstatus: in progress\n---\n# Scarf\n\n## Notes\nwool\n' + block.join('\n') + '\n');
  assert.deepEqual(projectDaysEdits(out, 'Journal', t), [], 'once');
  // In the other language, it's there already; Windows line endings kept.
  assert.deepEqual(projectDaysEdits('# Cachecol\r\n\r\n## 📅 Dias\r\n', 'Journal', t), []);
  const crlf = '# Scarf\r\nwool';
  assert.ok(!/[^\r]\n/.test(applyInsertions(crlf, projectDaysEdits(crlf, 'Journal', t))));
});
