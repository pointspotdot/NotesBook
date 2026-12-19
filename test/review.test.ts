// SPDX-License-Identifier: GPL-3.0-or-later
// The weekly review: its note's name, when it's made, its section, and the roles and fix it needs.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateConfig } from '../src/config.ts';

import { isReviewTime, renderReview, reviewNote, weekFromNotes } from '../src/review.ts';
import { addUpdate, lastUpdate, projectActions, projectAfter, staleProjects } from '../src/projects.ts';
import { plannedInsertions, REVIEW_TEMPLATE } from '../src/settings/vaultRequirements.ts';
import { readListProperty } from '../src/vault/frontmatter.ts';
import { ptHabits } from './helpers.ts';

test("the review's note is named after the ISO week of the Sunday", () => {
  assert.equal(reviewNote('50 📔 Diário/Revisões', '2026-12-06'), '50 📔 Diário/Revisões/2026-W49 Revisão.md');
  assert.equal(reviewNote('Reviews', '2027-01-03'), 'Reviews/2026-W53 Revisão.md', 'the ISO week-year, not the calendar year');
});

test('it is made on Sunday from 06:00, and never on other days', () => {
  assert.equal(isReviewTime(new Date(2026, 11, 6, 5, 59)), false);
  assert.equal(isReviewTime(new Date(2026, 11, 6, 6, 0)), true);
  assert.equal(isReviewTime(new Date(2026, 11, 6, 23, 59)), true);
  assert.equal(isReviewTime(new Date(2026, 11, 7, 0, 0)), false, 'Monday: the week is past');
  assert.equal(isReviewTime(new Date(2026, 11, 5, 12, 0)), false);
});

test('the section: inboxes, overdue tasks, next week by day, habits, media', () => {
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
  });
  assert.deepEqual(lines, [
    '### 📥 Caixas de entrada · 13 notas',
    '- [00 📥 Inbox](obsidian://search?q=1) · 12 notas',
    '- [📥 Inbox · Book Club](obsidian://search?q=2) · 1 nota',
    '',
    '### ⏰ Tarefas atrasadas · 1',
    '- Renovar \\*domínio\\* · *Casa* · 01/12',
    '',
    '### 📅 Próxima semana (07/12–13/12) · 2 eventos',
    '- **seg 07/12** · 18:00–19:00 · [[Club/2026-12-07 Assembleia|Assembleia]] · *Book Club*',
    '- **ter 08/12** · dia todo · Feriado · *Personal*',
    '',
    '### 🎯 Hábitos',
    '- Ler 5/7',
    '- Água 0/7',
    '',
    '### 🎬 Media da semana',
    '- [[Dune]]',
    '- Severance \\#2',
  ]);
});

test('empty parts say so; tasks Google could not read are said to be unknown', () => {
  const lines = renderReview({ inboxes: [], overdue: undefined, nextWeek: [], habits: [], media: [] });
  assert.ok(lines.includes('Não foi possível ler o Google Tasks.'));
  assert.ok(lines.includes('Nada marcado'));
  assert.ok(lines.includes('Nada registado'));
  assert.deepEqual(renderReview({ inboxes: [], overdue: [], nextWeek: [], habits: [], media: [] }).slice(2, 4), ['### ⏰ Tarefas atrasadas · 0', 'Nenhuma']);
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
  assert.ok(at < lines.indexOf('### 🎯 Habits'));
  assert.ok(!renderReview({ ...base, stalled: [] }, 'en').some((l) => l.includes('Stalled')));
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

test("the week's media finished and started, with covers; neither, no part", () => {
  const base = { inboxes: [], overdue: [], nextWeek: [], habits: [], media: [] };
  const lines = renderReview({
    ...base,
    finished: [{ type: 'book', items: [{ note: 'Media/Dune', name: 'Dune', cover: 'https://c.example.org/d.jpg' }] }, { type: 'film', items: [{ note: 'Media/Arrival', name: 'Arrival' }] }],
    started: [{ type: 'game', items: [{ note: 'Media/Hades', name: 'Hades' }] }],
  }, 'en');
  const at = lines.indexOf('### 🏁 Finished this week · 1 book · 1 film');
  assert.ok(at > lines.indexOf("### 🎬 This week's media"), lines.join('\n'));
  assert.deepEqual(lines.slice(at + 1, at + 3), ['- **book** · [![Dune|50](https://c.example.org/d.jpg)](<Media/Dune.md>)', '- **film** · [[Media/Arrival|Arrival]]']);
  assert.deepEqual(lines.slice(-3), ['', '### ▶️ Started this week · 1 game', '- **game** · [[Media/Hades|Hades]]']);
  assert.ok(!renderReview({ ...base, finished: [], started: [] }, 'en').some((l) => /this week ·/.test(l)));
  assert.ok(renderReview({ ...base, started: [{ type: 'livro', items: [{ note: 'L', name: 'L' }] }] }, 'pt').includes('### ▶️ Começados esta semana · 1 livro'));
});
