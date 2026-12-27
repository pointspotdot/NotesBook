// SPDX-License-Identifier: GPL-3.0-or-later
// The weekly review: its note's name, when it's made, its section, and the roles and fix it needs.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateConfig } from '../src/config.ts';

import { issuesIn, journalWritten, renderReview, reviewNote, reviewSunday, weekFromNotes } from '../src/review.ts';
import { addUpdate, lastUpdate, projectActions, projectAfter, staleProjects } from '../src/projects.ts';
import { plannedInsertions, REVIEW_TEMPLATE } from '../src/settings/vaultRequirements.ts';
import { readListProperty } from '../src/vault/frontmatter.ts';
import { DEFAULT_ROLES, type VaultRoles } from '../src/vault/roles.ts';
import { ptHabits } from './helpers.ts';

test("the review's note is named after the ISO week of the Sunday", () => {
  assert.equal(reviewNote('50 📔 Diário/Revisões', '2026-12-06'), '50 📔 Diário/Revisões/2026-W49 Revisão.md');
  assert.equal(reviewNote('Reviews', '2027-01-03'), 'Reviews/2026-W53 Revisão.md', 'the ISO week-year, not the calendar year');
});

test('it is made on Sunday from 06:00, and never on other days', () => {
  const at = (day: number, hour: number, choice?: Partial<VaultRoles['review']>) => reviewSunday(new Date(2026, 11, day, hour, 59), choice && { ...DEFAULT_ROLES.review, ...choice });
  assert.equal(at(6, 5), undefined);
  assert.equal(at(6, 6), '2026-12-06');
  assert.equal(at(6, 23), '2026-12-06');
  assert.equal(at(7, 0), undefined, 'Monday: the week is past');
  assert.equal(at(5, 12), undefined);
  // From another day: until that week ends; on Monday, for the week before.
  const friday = { day: 'friday', hour: 18 } as const;
  assert.deepEqual([at(4, 17, friday), at(4, 18, friday), at(5, 0, friday), at(6, 23, friday), at(7, 20, friday)], [undefined, '2026-12-06', '2026-12-06', '2026-12-06', undefined]);
  assert.deepEqual([at(7, 5, { day: 'monday' }), at(7, 6, { day: 'monday' }), at(8, 9, { day: 'monday' }), at(6, 9, { day: 'monday' })], [undefined, '2026-12-06', undefined, undefined]);
  assert.equal(at(6, 9, { day: 'never' }), undefined);
});

test('the section: what to clear, next week a line a day, habits, the week as cards', () => {
  const lines = renderReview({
    inboxes: [
      { label: '00 📥 Inbox', search: 'obsidian://search?q=1', count: 12 },
      { label: '📥 Inbox · Book Club', search: 'obsidian://search?q=2', count: 1 },
    ],
    overdue: [{ title: 'Renovar *domínio*', list: 'Casa', due: '2026-12-01' }],
    nextWeek: [
      { date: '2026-12-07', events: [{ title: 'Assembleia', calendar: 'Book Club', allDay: false, start: new Date(2026, 11, 7, 18), end: new Date(2026, 11, 7, 19), note: 'Club/2026-12-07 Assembleia.md' }] },
      { date: '2026-12-08', events: [{ title: 'Feriado', calendar: 'Personal', allDay: true, startDate: '2026-12-08', endDate: '2026-12-09' }] },
      { date: '2026-12-13', events: [] },
    ],
    habits: [{ name: 'Ler', done: 5, days: 7 }, { name: 'Água', done: 0, days: 7 }],
    media: ['[[Dune]]', 'Severance #2'],
    mediaDays: [3, 1],
  });
  assert.deepEqual(lines, [
    '> [!todo|clear] 🧹 Para arrumar · 14',
    '> - [00 📥 Inbox](obsidian://search?q=1) · 12 notas',
    '> - [📥 Inbox · Book Club](obsidian://search?q=2) · 1 nota',
    '> - ⏰ Renovar \\*domínio\\* · *Casa* · 01/12',
    '',
    '> [!calendar|next] 📅 Próxima semana (07/12–13/12) · 2 eventos',
    '> - **seg 07/12** · 18:00–19:00 [[Club/2026-12-07 Assembleia|Assembleia]]',
    '> - **ter 08/12** · Feriado',
    '',
    '> [!tip|habits] 🎯 Hábitos',
    '> - Ler 5/7',
    '> - Água 0/7',
    '',
    '> [!quote|progress] 🎬 Esta semana · 2',
    '> |  |  |',
    '> |:-:|:-:|',
    '> | **[[Dune]]**<br>3 dias | **Severance \\#2**<br>1 dia |',
  ]);
});

test("next week: an event on most days (same title and times) is listed once, after the days", () => {
  const call = (d: number) => ({ title: 'Call', calendar: 'Personal', allDay: false, start: new Date(2026, 11, d, 18), end: new Date(2026, 11, d, 18, 15) });
  const nextWeek = Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${String(7 + i).padStart(2, '0')}`, events: i < 6 ? [call(7 + i)] : [] }));
  nextWeek[1].events.push({ title: 'Dinner', calendar: 'Personal', allDay: false, start: new Date(2026, 11, 8, 19, 30), end: new Date(2026, 11, 8, 21, 30) });
  const lines = renderReview({ inboxes: [], overdue: [], nextWeek, habits: [], media: [] }, 'en');
  const at = lines.findIndex((l) => l.startsWith('> [!calendar|next]'));
  assert.deepEqual(lines.slice(at, at + 3), [
    '> [!calendar|next] 📅 Next week (7 Dec–13 Dec) · 7 events',
    '> - **Tue 8 Dec** · 19:30–21:30 Dinner',
    '> - 🔁 18:00–18:15 Call · on 6 days',
  ]);
  nextWeek[6].events.push(call(13));
  assert.ok(renderReview({ inboxes: [], overdue: [], nextWeek, habits: [], media: [] }, 'en').includes('> - 🔁 18:00–18:15 Call · every day'));
});

test('the week gone by as day cards, with its numbers; days written are those with text of their own', () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${String(14 + i).padStart(2, '0')}`, events: i === 2 ? 2 : 0, tasks: i === 0 ? 1 : 0 }));
  const lines = renderReview({ week: { days, today: '2026-12-20', tasksDone: 4, events: 2, written: 3 }, inboxes: [], overdue: [], nextWeek: [], habits: [], media: [] }, 'en');
  assert.deepEqual(lines.slice(0, 5), [
    '> [!calendar] 📊 The week (14 Dec–20 Dec)',
    '> ✅ 4 tasks done · 📅 2 events · ✍️ 3/7 days written',
    '>',
    '> | Mon | Tue | Wed | Thu | Fri | Sat | Sun |',
    '> |:-:|:-:|:-:|:-:|:-:|:-:|:-:|',
  ]);
  assert.equal(lines[5], '> | 14 Dec<br>✅ | 15 Dec | 16 Dec<br>📅2 | 17 Dec | 18 Dec | 19 Dec | **20 Dec** |');
  const offline = renderReview({ week: { days, today: '2026-12-20', written: 0 }, inboxes: [], overdue: [], nextWeek: [], habits: [], media: [] }, 'en');
  assert.equal(offline[1], '> ✍️ 0/7 days written', 'Google not read: no tasks or events counted');
  assert.equal(journalWritten('---\nread: true\n---\n%% vault-sync:start agenda %%\n> x\n%% vault-sync:end agenda %%\n\n## What I did\n\n## Who with\n-\n'), false);
  assert.equal(journalWritten('---\nread: true\n---\n## What I did\nWent to the gym\n'), true);
  assert.equal(journalWritten(null), false);
});
test('empty parts say so; tasks Google could not read are said to be unknown', () => {
  const lines = renderReview({ inboxes: [], overdue: undefined, nextWeek: [], habits: [], media: [] });
  assert.ok(lines.includes('> - ⏰ Não foi possível ler o Google Tasks.'));
  assert.ok(lines.includes('> Nada marcado'));
  assert.ok(lines.includes('> Nada registado'));
  assert.deepEqual(renderReview({ inboxes: [], overdue: [], nextWeek: [], habits: [], media: [] }).slice(0, 2), ['> [!todo|clear] 🧹 Para arrumar · 0', '']);
});
test("habits' days done and the week's media come from the daily notes; a missing note counts as not done", () => {
  const note = (props: string) => `---\n${props}\n---\n`;
  const notes = [
    note('ler: true\nagua: 0\nmedia:\n  - "[[Dune]]"\n  - "[[Severance]]"'),
    note('ler: false\nagua: 1.5\nmedia: ["[[Dune]]", "Podcast, episódio 3"]'),
    null,
    note('ler: true\nagua: \nhumor: "[[Calma]]"\nmedia: "[[Arrival]]"'),
  ];
  const { habits, media } = weekFromNotes(ptHabits(), notes, new Map());
  assert.deepEqual(Object.fromEntries(habits.map((h) => [h.name, `${h.done}/${h.days}`])), { Ler: '2/4', Água: '1/4', Treino: '0/4', Passos: '0/4', Humor: '1/4' });
  assert.deepEqual(media, ['[[Dune]]', '[[Severance]]', 'Podcast, episódio 3', '[[Arrival]]']);
});

test('list properties: block, inline, a single value, empty', () => {
  assert.deepEqual(readListProperty('---\nmedia:\n  - a\n  - "b"\nnext: 1\n---\n', 'media'), ['a', 'b']);
  assert.deepEqual(readListProperty("---\nmedia: [a, '[[b, c]]']\n---\n", 'media'), ['a', '[[b, c]]']);
  assert.deepEqual(readListProperty('---\nmedia: "[[x]]"\n---\n', 'media'), ['[[x]]']);
  assert.deepEqual(readListProperty('---\nmedia:\nler: true\n---\n', 'media'), []);
  assert.deepEqual(readListProperty('---\nler: true\n---\nmedia: [a]\n', 'media'), [], 'only in the frontmatter');
});

test('stalled projects go before the habits, longest first, with where they left off and boxes to pause or finish; none, no heading', () => {
  const base = { inboxes: [], overdue: [], nextWeek: [], habits: [], media: [] };
  const stalled = [
    { note: 'Projects/Scarf', name: 'Scarf', days: 45, leftOff: ['Second ball of wool', 'Row 40'], lastUpdate: { date: '2026-11-04', text: 'Changed needles' } },
    { note: 'Projects/Hat', name: 'Hat', days: 31, leftOff: [] },
  ];
  const lines = renderReview({ ...base, stalled }, 'en');
  const at = lines.indexOf('### 🧶 Stalled projects · 2');
  assert.deepEqual(lines.slice(at, at + 12), [
    '### 🧶 Stalled projects · 2',
    '*Write after Update and NotesBook adds it to the project; or tick Pause or Finish.*',
    '- [[Projects/Scarf|Scarf]] · 45 days without changes',
    '  - *Last update:* 4 Nov · Changed needles',
    '  - *Where I left off:* Second ball of wool · Row 40',
    '  - Update: ',
    '  - [ ] Pause',
    '  - [ ] Finish',
    '- [[Projects/Hat|Hat]] · 31 days without changes',
    '  - Update: ',
    '  - [ ] Pause',
    '  - [ ] Finish',
  ]);
  assert.ok(at < lines.indexOf('> [!tip|habits] 🎯 Habits'));
  assert.ok(!renderReview({ ...base, stalled: [] }, 'en').some((l) => l.includes('Stalled')));
});

test('the Linear issues finished in the week come after its days; as the note had them when Linear can’t be read', () => {
  const base = { inboxes: [], overdue: [], nextWeek: [], habits: [], media: [] };
  const issues = [{ issue: 'ENG-1', title: 'Fix the *menu*', url: 'https://linear.app/example/issue/ENG-1/x', date: '2026-12-15' }];
  const lines = renderReview({ ...base, issues }, 'en');
  const part = ['> [!success|issues] ☑️ Finished in Linear · 1', '> - [ENG-1](https://linear.app/example/issue/ENG-1/x) Fix the \\*menu\\* · 15 Dec'];
  assert.deepEqual(lines.slice(0, 4), [...part, '', '> [!todo|clear] 🧹 To clear · 0']);
  assert.deepEqual(issuesIn(lines), part);
  assert.deepEqual(issuesIn(part), part);
  assert.deepEqual(renderReview({ ...base, issuesBefore: part }, 'en'), lines);
  for (const none of [{ issues: [], issuesBefore: part }, {}]) assert.deepEqual(issuesIn(renderReview({ ...base, ...none }, 'en')), []);
  assert.deepEqual(issuesIn(renderReview({ ...base, issues }, 'en', ['issues'])), []);
});

test('the parts left out are not in the note, and the choices are checked', () => {
  const r = { inboxes: [], overdue: [], nextWeek: [], habits: [], media: [], stalled: [{ note: 'Projects/Hat', name: 'Hat', days: 31 }] };
  const heads = (leaveOut: VaultRoles['review']['leaveOut']) => renderReview(r, 'en', leaveOut).filter((l) => /^(> \[!|###)/.test(l)).length;
  assert.deepEqual([heads([]), heads(['clear', 'projects']), heads(['next', 'habits', 'media', 'clear', 'projects'])], [5, 3, 0]);
  assert.equal(renderReview(r, 'en', ['clear'])[0].slice(0, 18), '> [!calendar|next]', 'no empty line first');

  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  const review = (x: unknown) => validateConfig({ ...base, vault: { review: x } });
  assert.deepEqual(validateConfig({ ...base, vault: {} }).config!.vault.review, { day: 'sunday', hour: 6, leaveOut: [] });
  assert.deepEqual(review({ day: 'friday', hour: 18, leaveOut: ['media', 'clear'] }).config!.vault.review, { day: 'friday', hour: 18, leaveOut: ['clear', 'media'] });
  assert.deepEqual(review({ day: 'tuesday', hour: 24, leaveOut: ['x'] }).errors.map((e) => e.field), ['vault.review.day', 'vault.review.hour', 'vault.review.leaveOut']);
  assert.deepEqual(review('no').errors.map((e) => e.field), ['vault.review']);
});

test('stale project days: 30 when left out, a whole number of at least 1', () => {
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  assert.equal(validateConfig({ ...base, vault: {} }).config!.vault.staleProjectDays, 30);
  assert.equal(validateConfig({ ...base, vault: { staleProjectDays: 14 } }).config!.vault.staleProjectDays, 14);
  for (const bad of [0, 1.5, '30', -3]) {
    assert.deepEqual(validateConfig({ ...base, vault: { staleProjectDays: bad } }).errors.map((e) => e.field), ['vault.staleProjectDays'], String(bad));
  }
});

test('the review roles: off when left out; a folder needs a template', () => {
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }] };
  assert.equal(validateConfig({ ...base, vault: {} }).config!.vault.reviewsFolder, '');
  const on = validateConfig({ ...base, vault: { reviewsFolder: 'Diário/Revisões', reviewTemplate: 'Templates/Revisão semanal.md' } }).config!.vault;
  assert.deepEqual([on.reviewsFolder, on.reviewTemplate], ['Diário/Revisões', 'Templates/Revisão semanal.md']);
  assert.deepEqual(validateConfig({ ...base, vault: { reviewsFolder: 'Revisões' } }).errors.map((e) => e.field), ['vault.reviewTemplate']);
  assert.deepEqual(validateConfig({ ...base, vault: { reviewsFolder: 'Revisões', reviewTemplate: 'Revisão' } }).errors.map((e) => e.field), ['vault.reviewTemplate']);
});

test("the fix adds the review markers under the template's title, and nothing else", () => {
  const req = { id: 'review-template', label: 'r', path: 'T/Revisão semanal.md', properties: [], sections: [{ name: 'review', place: 'afterTitle' as const }] };
  const apply = (text: string) => {
    let out = text;
    for (const x of [...plannedInsertions(req, text, { sections: ['review'] })!].sort((a, b) => b.at - a.at)) out = out.slice(0, x.at) + x.text + out.slice(x.at);
    return out;
  };
  assert.equal(apply('# Revisão {{title}}\n\n## Esvaziar\n- [ ] Inbox\n'), '# Revisão {{title}}\n\n%% vault-sync:start review %%\n%% vault-sync:end review %%\n\n## Esvaziar\n- [ ] Inbox\n');
  assert.equal(apply('---\ntipo: revisão\n---\n# R\r\n'), '---\ntipo: revisão\n---\n# R\r\n\r\n%% vault-sync:start review %%\r\n%% vault-sync:end review %%\r\n');
  assert.equal(apply('Sem título\n'), '%% vault-sync:start review %%\n%% vault-sync:end review %%\nSem título\n', 'no title: at the top');
  assert.ok(REVIEW_TEMPLATE.includes('# {{title}}\n\n%% vault-sync:start review %%\n%% vault-sync:end review %%\n'));
});

test("the review's ticked Pause and Finish boxes, each with the project above it, in either language", () => {
  const text = [
    '- [[Projects/Scarf|Scarf]] · 45 days without changes',
    '  - *Where I left off:* Row 40',
    '  - [x] Pause',
    '  - [ ] Finish',
    '- [[Projects/Hat|Hat]] · 31 dias sem mudanças',
    '  - [ ] Pausar',
    '  - [X] Terminar',
    '- [[Projects/Done|Done]] · 40 days without changes',
    '  - [x] Paused · 19/12',
    '  - Update: ',
    '  - *Updated · 19/12:* Row 50',
    '- [x] Pause',
    '- [[Projects/Mug|Mug]] · 33 dias sem mudanças',
    '  - Atualização:  Glazed it ',
  ].join('\n');
  assert.deepEqual(projectActions(text), [
    { line: 2, note: 'Projects/Scarf', action: 'pause' },
    { line: 6, note: 'Projects/Hat', action: 'finish' },
    { line: 13, note: 'Projects/Mug', action: 'update', text: 'Glazed it' },
  ]);
});

test('pausing sets the status; finishing sets it and the day it finished; a project no longer in progress is left', () => {
  const note = '---\nstatus: in progress\nstarted: 2026-10-01\n---\n# Scarf\n';
  assert.equal(projectAfter(note, 'pause', '2026-12-19'), '---\nstatus: paused\nstarted: 2026-10-01\n---\n# Scarf\n');
  assert.equal(projectAfter(note, 'finish', '2026-12-19'), '---\nstatus: finished\nstarted: 2026-10-01\nfinished: 2026-12-19\n---\n# Scarf\n');
  assert.equal(projectAfter('---\nstatus: in progress\nfinished:\n---\n', 'finish', '2026-12-19'), '---\nstatus: finished\nfinished: 2026-12-19\n---\n');
  assert.equal(projectAfter('---\nstatus: paused\n---\n', 'finish', '2026-12-19'), null);
  assert.equal(projectAfter('---\nstatus: em curso\n---\n', 'pause', '2026-12-19', { paused: 'em pausa', finished: 'acabado' }), '---\nstatus: em pausa\n---\n');
});

test("a project's updates log: the newest entry, by date; a new one goes at the top, or in a new section", () => {
  const note = '---\nstatus: in progress\n---\n## Where I left off\nStep: 3\n\n## Updates\n%% hint %%\n- 2026-11-02 · Cast on\n- 2026-12-01 · Row 40\n- not dated\n\n## Notes\n- 2027-01-01 · not an update\n';
  assert.deepEqual(lastUpdate(note), { date: '2026-12-01', text: 'Row 40' });
  assert.equal(lastUpdate('## Atualizações\n- 2026-12-05: Comecei\n')?.text, 'Comecei');
  assert.equal(lastUpdate('# No log\n'), undefined);
  assert.equal(
    addUpdate(note, { date: '2026-12-19', text: 'Second ball' }, 'Updates'),
    note.replace('%% hint %%\n', '%% hint %%\n- 2026-12-19 · Second ball\n'),
  );
  assert.equal(addUpdate('---\nstatus: em curso\n---\r\n# Taça\r\n\r\n', { date: '2026-12-19', text: 'Vidrado' }, 'Atualizações'),
    '---\nstatus: em curso\n---\r\n# Taça\r\n\r\n## Atualizações\r\n- 2026-12-19 · Vidrado\r\n');
});

test('a project with an updates log is stalled from its last update, not from its file', () => {
  const now = new Date(2026, 11, 19, 10);
  const base = { note: 'P', name: 'P', leftOff: [], changed: now };
  assert.deepEqual(staleProjects([{ ...base, lastUpdate: { date: '2026-11-01', text: 'x' } }], now, 30).map((p) => p.days), [48]);
  assert.deepEqual(staleProjects([{ ...base }], now, 30), [], 'no log: the file just changed');
});

test("the week's media as cards, once each: listed in the daily notes, started or finished, with covers; then the projects", () => {
  const base = { inboxes: [], overdue: [], nextWeek: [], habits: [] };
  const lines = renderReview({
    ...base,
    media: ['[[Dune]]', 'A podcast'],
    mediaDays: [2, 1],
    finished: [{ type: 'book', items: [{ note: 'Media/Dune', name: 'Dune', cover: 'https://c.example.org/d.jpg' }] }, { type: 'film', items: [{ note: 'Media/Arrival', name: 'Arrival' }] }],
    started: [{ type: 'book', items: [{ note: 'Media/Dune', name: 'Dune' }] }],
    making: [{ item: '[[Scarf]]', days: 3, last: '2026-12-19' }],
  }, 'en');
  assert.deepEqual(lines.slice(-4), [
    '> [!quote|progress] 🎬 This week · 4',
    '> |  |  |  |  |',
    '> |:-:|:-:|:-:|:-:|',
    '> | ![\\|80](https://c.example.org/d.jpg)<br>**[[Dune]]**<br>🏁 finished · ▶️ started · 2 days | **A podcast**<br>1 day | **[[Media/Arrival\\|Arrival]]**<br>🏁 finished | 🧶<br>**[[Scarf]]**<br>3 days |',
  ]);
  assert.deepEqual(renderReview({ ...base, media: [] }, 'en').slice(-2), ['> [!quote|progress] 🎬 This week', '> Nothing recorded']);
});
