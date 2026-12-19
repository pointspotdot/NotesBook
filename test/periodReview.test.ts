// SPDX-License-Identifier: GPL-3.0-or-later
// The monthly and yearly reviews: when they're due, their notes' names, what their section says, their settings.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateConfig } from '../src/config.ts';

import {
  bestStreak, busiest, duePeriods, monthPeriod, periodHabits, periodNote, periodTasks, renderPeriodReview, yearPeriod, yearStrip,
} from '../src/periodReview.ts';
import { noteRequirements, periodReviewTemplate } from '../src/settings/vaultRequirements.ts';
import { ptHabits } from './helpers.ts';

test("in the first 7 days of a month, the month before is due; in January, the year before too", () => {
  assert.deepEqual(duePeriods(new Date(2026, 11, 1, 0, 5)).map((p) => p.key), ['2026-11']);
  assert.deepEqual(duePeriods(new Date(2026, 11, 7, 23, 0)).map((p) => p.key), ['2026-11']);
  assert.deepEqual(duePeriods(new Date(2026, 11, 8, 9, 0)), [], 'past the first week');
  assert.deepEqual(duePeriods(new Date(2027, 0, 3, 9, 0)).map((p) => `${p.kind} ${p.key}`), ['month 2026-12', 'year 2026']);
});

test("a period's days, and its review's note", () => {
  assert.equal(monthPeriod('2026-02').dates.length, 28);
  assert.deepEqual([monthPeriod('2028-02').dates.at(-1), monthPeriod('2026-11').dates[0]], ['2028-02-29', '2026-11-01']);
  assert.deepEqual([yearPeriod('2026').dates.length, yearPeriod('2028').dates.length], [365, 366]);
  assert.equal(periodNote('Diário/Revisões', monthPeriod('2026-11')), 'Diário/Revisões/2026-11 Revisão.md');
  assert.equal(periodNote('Reviews', yearPeriod('2026'), 'en'), 'Reviews/2026 Review.md');
});

test('the longest streak, anywhere in the period', () => {
  const d = (s: string) => [...s].map((c) => ({ done: c === 'x' }));
  assert.equal(bestStreak(d('xx.xxxx.x')), 4);
  assert.equal(bestStreak(d('....')), 0);
});

test("a year's strip: a bar a month by its share of days done; · for a month with no notes", () => {
  const year = yearPeriod('2026');
  const notes = year.dates.map((d) => (d.startsWith('2026-02') ? null : '---\nler: true\n---\n'));
  const days = year.dates.map((d) => ({ done: d.startsWith('2026-01') || (d.startsWith('2026-03') && Number(d.slice(8)) <= 15) }));
  assert.equal(yearStrip(year.dates, days, notes), '█·▄▁▁▁▁▁▁▁▁▁');
});

test('the busiest days (or months), with 2 events or more, at most 3', () => {
  const nov = monthPeriod('2026-11');
  const starts = ['2026-11-03', '2026-11-03', '2026-11-03', '2026-11-10', '2026-11-12', '2026-11-12', '2026-10-31', '2026-11-20', '2026-11-20', '2026-11-25', '2026-11-25'];
  assert.deepEqual(busiest(nov, starts), [{ date: '2026-11-03', count: 3 }, { date: '2026-11-12', count: 2 }, { date: '2026-11-20', count: 2 }]);
  assert.deepEqual(busiest(yearPeriod('2026'), starts).map((b) => b.date), ['2026-11']);
});

test("the monthly review's section: habits, projects, media by type, calendar", () => {
  const nov = monthPeriod('2026-11');
  const notes = nov.dates.map((d) => {
    const day = Number(d.slice(8));
    return day > 10 ? null : `---\nler: ${day % 4 !== 0}\nagua: ${day <= 5 ? 2 : 1}\n---\n`;
  });
  const habits = periodHabits(nov, ptHabits().filter((h) => ['Ler', 'Água'].includes(h.name)), notes, new Map());
  const lines = renderPeriodReview(nov, {
    habits,
    tasks: null,
    projects: { started: [{ note: 'Projects/Hat', name: 'Hat' }], finished: [], inProgress: 2 },
    media: [{ type: 'livro', items: [{ note: 'Media/Dune', name: 'Dune' }, { note: 'Media/Emma', name: 'Emma' }] }, { type: 'filme', items: [{ note: 'Media/Arrival', name: 'Arrival' }] }],
    events: { count: 14, busiest: [{ date: '2026-11-03', count: 3 }] },
  });
  assert.deepEqual(lines, [
    '### 🎯 Hábitos',
    '- Ler `✓✓✓·✓✓✓·✓✓····················` 8/30 · no máximo 3 dias seguidos',
    '- Água `█████▄▄▄▄▄····················` 10/30 · média 1.5 · no máximo 10 dias seguidos',
    '',
    '### 🧶 Projetos',
    '- Começados · [[Projects/Hat|Hat]]',
    '- Acabados · —',
    '- Em curso agora · 2',
    '',
    '### 🎬 Media acabados · 3',
    '- **livro** · [[Media/Dune|Dune]], [[Media/Emma|Emma]]',
    '- **filme** · [[Media/Arrival|Arrival]]',
    '',
    '### 📅 Calendário · 14 eventos',
    '- Dias mais cheios · ter 03/11 (3)',
  ]);
});

test("the yearly review names the busiest months; calendars that couldn't be read are said to be unknown", () => {
  const y = yearPeriod('2026');
  const base = { habits: [], projects: { started: [], finished: [], inProgress: 0 }, media: [] };
  const lines = renderPeriodReview(y, { ...base, events: { count: 120, busiest: [{ date: '2026-03', count: 20 }, { date: '2026-11', count: 15 }] } }, 'en');
  assert.ok(lines.includes('### 📅 Calendar · 120 events'));
  assert.ok(lines.includes('- Busiest months · Mar (20), Nov (15)'));
  assert.ok(lines.includes('### 🎬 Media finished · 0'));
  const unread = renderPeriodReview(y, base, 'en');
  assert.deepEqual(unread.slice(-2), ['### 📅 Calendar', "The calendars couldn't be read."]);
});

test('settings: each review is on with a reviews folder and its template; left out or empty, off', () => {
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  const vault = (v: object) => validateConfig({ ...base, vault: { reviewsFolder: 'Reviews', reviewTemplate: 'T/Week.md', ...v } }).config!.vault;
  assert.deepEqual([vault({}).monthReviewTemplate, vault({}).yearReviewTemplate], ['', '']);
  const on = vault({ monthReviewTemplate: 'T/Month.md', yearReviewTemplate: '' });
  assert.deepEqual([on.monthReviewTemplate, on.yearReviewTemplate], ['T/Month.md', '']);
  const noFolder = validateConfig({ ...base, vault: { monthReviewTemplate: 'T/Month.md' } }).config!.vault;
  assert.equal(noFolder.monthReviewTemplate, '', 'no reviews folder, no review');
  assert.equal(validateConfig(base).config!.vault.monthReviewTemplate, 'Templates/Monthly review.md', 'a new setup has them');
});

test("the vault check asks for each review's template, and Fix creates it with the review markers", () => {
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  const config = validateConfig({ ...base, language: 'en', vault: { reviewsFolder: 'Reviews', reviewTemplate: 'T/Week.md', yearReviewTemplate: 'T/Year.md' } }).config!;
  const reqs = noteRequirements(config).filter((r) => r.id.endsWith('review-template'));
  assert.deepEqual(reqs.map((r) => `${r.id} ${r.path}`), ['review-template T/Week.md', 'year-review-template T/Year.md']);
  assert.ok(periodReviewTemplate('month', undefined).startsWith('# {{title}}\n\n%% vault-sync:start review %%\n%% vault-sync:end review %%\n\n## O que correu bem'));
  assert.ok(reqs[1].create!.includes('## For next year'));
});

test('tasks done: those completed in the period, by list, most first; for a year, the month with the most', () => {
  const done = [
    { list: 'Work', date: '2026-11-02' }, { list: 'Home', date: '2026-11-03' }, { list: 'Work', date: '2026-11-30' },
    { list: 'Home', date: '2026-10-31' }, { list: 'Books', date: '2026-11-15' }, { list: 'Home', date: '2026-03-04' }, { list: 'Home', date: '2026-03-09' },
  ];
  assert.deepEqual(periodTasks(monthPeriod('2026-11'), done), { lists: [{ name: 'Work', count: 2 }, { name: 'Books', count: 1 }, { name: 'Home', count: 1 }], busiestMonth: undefined });
  assert.deepEqual(periodTasks(yearPeriod('2026'), done).busiestMonth, { month: '2026-11', count: 4 });
});

test("the tasks section: after the habits; none, unreadable, or no task sync at all", () => {
  const base = { habits: [], projects: { started: [], finished: [], inProgress: 0 }, media: [], events: { count: 0, busiest: [] } };
  const year = renderPeriodReview(yearPeriod('2026'), { ...base, tasks: { lists: [{ name: 'Work', count: 30 }, { name: 'Home', count: 7 }], busiestMonth: { month: '2026-03', count: 9 } } }, 'en');
  const at = year.indexOf('### ✅ Tasks done · 37');
  assert.deepEqual(year.slice(at, at + 4), ['### ✅ Tasks done · 37', '- Work · 30', '- Home · 7', '- Most in · Mar (9)']);
  assert.ok(at > year.indexOf('### 🎯 Habits') && at < year.indexOf('### 🧶 Projects'));
  assert.deepEqual(renderPeriodReview(monthPeriod('2026-11'), { ...base, tasks: { lists: [] } }).filter((l) => l.includes('Tarefas') || l === 'Nenhuma'), ['### ✅ Tarefas feitas · 0', 'Nenhuma']);
  assert.ok(renderPeriodReview(monthPeriod('2026-11'), { ...base, tasks: undefined }).includes('Não foi possível ler o Google Tasks.'));
  assert.ok(!renderPeriodReview(monthPeriod('2026-11'), { ...base, tasks: null }).some((l) => l.includes('Tarefas')), 'no task sync: no section');
});
