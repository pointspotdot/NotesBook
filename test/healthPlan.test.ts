// SPDX-License-Identifier: GPL-3.0-or-later
// The training plan, kept in the routines' note: read as anyone writes it, and changed without touching the rest.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { test } from 'node:test';
import { cycleOf } from '../src/cycle.ts';
import { taskTickedIn } from '../src/habitTasks.ts';
import { compared, courseAt, periodChange, periodSet, planLogged } from '../src/notebookHealth.ts';
import { currentBlock, nextBlock, planNext, planSet, planWeek, readPlan, weekOf, workoutOf } from '../src/healthPlan.ts';

const NOTE = '# Routines\n\n## Current\nSince: March\n\n### Mon, thursday · Legs\nSlowly.\n- Squats · 3 × 10 · 20 kg\n1. Lunges\n\n### Whole body\n- Plank\n\n## Before\n### Friday · Old\n- Rows\n';

const LINKED = '## Current\n### Monday · Legs\n[[Course.pdf#page=20|exercises]] · [full video](https://example.com/v)\nSlowly.\n  https://example.com/more\n- Squats · [how](https://example.com/s)\n### Rest\nNothing.\n';

test("a workout's lines with a link are read, and stay when it is changed", () => {
  const [legs, rest] = readPlan(LINKED);
  assert.deepEqual(legs, { days: [1], name: 'Legs', exercises: ['Squats · [how](https://example.com/s)'], links: ['[[Course.pdf#page=20|exercises]] · [full video](https://example.com/v)', 'https://example.com/more'] });
  assert.equal(rest.links, undefined, 'a line without a link');
  const changed = planSet(LINKED, { at: 0, was: 'Legs', name: 'Legs', days: [2], exercises: 'Lunges' }, 'en');
  assert.deepEqual(readPlan(changed)[0], { ...legs, days: [2], exercises: ['Lunges'] });
  assert.ok(changed.includes('\nSlowly.\n'));
});

test('the workouts under Current, with their days', () => {
  assert.deepEqual(readPlan(NOTE), [{ days: [1, 4], name: 'Legs', exercises: ['Squats · 3 × 10 · 20 kg', 'Lunges'] }, { days: [], name: 'Whole body', exercises: ['Plank'] }]);
  assert.deepEqual(readPlan('## Atual\n### Terça-feira e sábado · Costas\n- Remada\n'), [{ days: [2, 6], name: 'Costas', exercises: ['Remada'] }]);
  assert.deepEqual(readPlan('## Atual\n### Segunda\n'), [{ days: [1], name: 'Segunda', exercises: [] }]);
  assert.deepEqual(readPlan('# Routines\nNothing.'), []);
});

test('an hour after the days, or when it begins and ends', () => {
  const times = (title: string) => readPlan(`## Current\n### ${title}\n`).map((w) => [w.days, w.time, w.name])[0];
  assert.deepEqual(times('Monday, Thursday 18:30 · Legs'), [[1, 4], '18:30', 'Legs']);
  assert.deepEqual(times('Segunda e quinta 7h-8h15 · Pernas'), [[1, 4], '07:00–08:15', 'Pernas']);
  assert.deepEqual(times('Monday 25:00 · Legs'), [[], undefined, 'Monday 25:00 · Legs'], 'not an hour');
  assert.deepEqual(times('Legs 18:30'), [[], undefined, 'Legs 18:30'], 'only after days');
  const note = '## Current\n### Monday 18:30 · Legs\n- Squats\n';
  const legs = { at: 0, was: 'Legs', name: 'Legs', days: [2], exercises: 'Squats' };
  assert.match(planSet(note, legs, 'en'), /### Tuesday 18:30 · Legs\n/, 'it stays when nothing is said of it');
  assert.match(planSet(note, { ...legs, time: '' }, 'en'), /### Tuesday · Legs\n/);
  assert.match(planSet(note, { ...legs, time: '9h-10h' }, 'pt'), /### Terça 09:00–10:00 · Legs\n/);
  assert.throws(() => planSet(note, { ...legs, time: 'later' }, 'en'), /hour/);
  assert.throws(() => planSet(note, { ...legs, days: [], time: '18:30' }, 'en'), /days/);
});

test('one is added, changed and taken out; the rest of the note stays', () => {
  const added = planSet(NOTE, { name: 'Back', days: [0, 2], exercises: '- Rows · 3 × 12\n\nPull-ups' }, 'en');
  assert.ok(added.includes('- Plank\n\n### Tuesday, Sunday · Back\n- Rows · 3 × 12\n- Pull-ups\n\n## Before\n### Friday · Old'), added);
  const changed = planSet(NOTE, { at: 0, was: 'Legs', name: 'Legs', days: [5], exercises: 'Squats · 3 × 12' }, 'pt');
  assert.ok(changed.includes('### Sexta · Legs\nSlowly.\n- Squats · 3 × 12\n\n### Whole body'), changed);
  const out = planSet(NOTE, { at: 1, was: 'Whole body', remove: true }, 'en');
  assert.deepEqual(readPlan(out).map((w) => w.name), ['Legs']);
  assert.ok(out.includes('## Before\n### Friday · Old'));
  assert.equal(planSet('# Rotinas\r\n', { name: 'A', days: [], exercises: '' }, 'pt'), '# Rotinas\r\n\r\n## Atual\r\n### A\r\n');
});

test('a plan changed meanwhile, or a workout with no name, is refused', () => {
  assert.throws(() => planSet(NOTE, { at: 0, was: 'Arms', name: 'x' }, 'en'), /changed/);
  assert.throws(() => planSet(NOTE, { name: ' ' }, 'en'), /name/);
});

const BLOCKS = '# Routines\n\n## Current\nSince: 2027-02-08\n\n**Block 1 · Start**\n\n### Monday · Legs\n- Squats · 3 × 8\n\n## Next blocks\nFour weeks each.\n\n### Block 2 · Stronger\nWeeks 5 to 8\n\n#### Monday · Legs\n[[Plan.pdf#page=20|The page]]\n- Squats · 4 × 8\n\n#### Friday · Back\n- Rows · 4 × 8\n\n### Block 3\n\n#### Tuesday · Run\n- 20 min\n\n## Before\n### Block 0\n#### Sunday · Walk\n';

const BLOCK_NOTES = [
  BLOCKS, BLOCKS.replaceAll('\n', '\r\n'), planNext(BLOCKS, 'Block 2 · Stronger', '2027-02-10'), NOTE,
  '# Rotinas\n\n## Blocos seguintes\n### Bloco 1\n#### Segunda · Pernas\n- Agachamento\n',
  '## 💪 Atual\nDesde: \n### Terça · Costas\n- Remada\n\n## Próximos blocos\n### Uma ideia\n### Bloco 2 ##\nSem pressa.\n\n#### Sexta · Pernas\n- Agachamento',
  '## Previous\n\n## Next block\n### Block 2\n#### Legs\n##### Warm up\n- Walk\n\n## Now\n%% **Not a name** %%\nMine.\n',
  '# Next blocks\n## Block 2\n### Legs\n- Squats\n\n# Current\n**Block 1**\n## Notes\n### Arms\n',
  '%%\n## Next blocks\n### Block 2\n#### Legs\n%%\n', '## Current\n### Next blocks\n#### Block 2\n##### Legs\n', '',
];

test('the next block of a plan goes under Current, and the one there under Before', () => {
  assert.deepEqual([currentBlock(BLOCKS), nextBlock(BLOCKS)], ['Block 1 · Start', 'Block 2 · Stronger']);
  const second = planNext(BLOCKS, 'Block 2 · Stronger', '2027-03-08');
  assert.equal(second, '# Routines\n\n## Current\nSince: 2027-03-08\n\n**Block 2 · Stronger**\n\nWeeks 5 to 8\n\n### Monday · Legs\n[[Plan.pdf#page=20|The page]]\n- Squats · 4 × 8\n\n### Friday · Back\n- Rows · 4 × 8\n\n## Next blocks\nFour weeks each.\n\n### Block 3\n\n#### Tuesday · Run\n- 20 min\n\n## Before\n### Block 1 · Start\nSince: 2027-02-08\n\n#### Monday · Legs\n- Squats · 3 × 8\n\n### Block 0\n#### Sunday · Walk\n');
  assert.deepEqual(readPlan(second), [{ days: [1], name: 'Legs', exercises: ['Squats · 4 × 8'], links: ['[[Plan.pdf#page=20|The page]]'] }, { days: [5], name: 'Back', exercises: ['Rows · 4 × 8'] }]);
  const third = planNext(second, 'Block 3', '2027-04-05');
  assert.deepEqual([currentBlock(third), nextBlock(third), readPlan(third).map((x) => x.name)], ['Block 3', null, ['Run']]);
  assert.throws(() => planNext(third, 'Block 3', '2027-04-05'), /changed/);
  assert.throws(() => planNext(second, 'Block 2 · Stronger', '2027-03-08'), /changed/, 'a second click starts no other');
  assert.equal(planNext(BLOCKS.replaceAll('\n', '\r\n'), 'Block 2 · Stronger', '2027-03-08'), second.replaceAll('\n', '\r\n'));
});

test('a plan in blocks with no Current or Before yet, in the language of the note', () => {
  const note = '# Rotinas\n\n## Blocos seguintes\n### Bloco 1\n#### Segunda · Pernas\n- Agachamento\n';
  const first = planNext(note, 'Bloco 1', '2027-03-08');
  assert.equal(first, '# Rotinas\n\n## Atual\nDesde: 2027-03-08\n\n**Bloco 1**\n\n### Segunda · Pernas\n- Agachamento\n\n## Blocos seguintes\n');
  const more = planNext('## Atual\nDesde: \n### Terça · Costas\n- Remada\n\n## Próximos blocos\n### Bloco 2\n#### Sexta · Pernas\n', 'Bloco 2', '2027-03-08');
  assert.ok(more.endsWith('## Próximos blocos\n\n## Anteriores\n### Até 2027-03-08\n#### Terça · Costas\n- Remada\n'), more);
  // Nothing to keep: no Before.
  assert.ok(!planNext(`## Atual\nDesde:\n\n${note}`, 'Bloco 1', '2027-03-08').includes('Anteriores'));
});

test('no block to start: none written, no workouts in it, or only in an aside', () => {
  for (const text of [NOTE, '## Next blocks\n', '## Next blocks\n### Block 2\n- Squats\n', '%%\n## Next blocks\n### Block 2\n#### Legs\n%%\n', '## Current\n### Next blocks\n#### Block 2\n##### Legs\n']) assert.equal(nextBlock(text), null, text);
  assert.equal(nextBlock('## Next blocks\n### An idea\nLater.\n### Block 2\n#### Legs\n'), 'Block 2');
});

test('what of the plan is done this week, Monday to Sunday', () => {
  assert.deepEqual([weekOf('2027-03-10')[0], weekOf('2027-03-07')[0]], ['2027-03-08', '2027-03-01']);
  const log = [{ date: '2027-03-07', routine: 'Legs' }, { date: '2027-03-09', routine: 'legs', energy: 4 }];
  assert.deepEqual(planWeek(readPlan(NOTE), [{ date: '2027-03-09', routine: 'Legs · Strength training 45 min' }, { date: '2027-03-09', routine: 'Legsize' }], '2027-03-10').map((w) => w.done), [{ date: '2027-03-09' }, undefined], 'joined to what the phone recorded');
  assert.equal(workoutOf([{ name: 'Legs' }, { name: 'Legs · Heavy' }], 'Legs · heavy · Run 5 min')?.name, 'Legs · Heavy');
  assert.deepEqual(planWeek(readPlan(NOTE), log, '2027-03-10').map((w) => w.done), [{ date: '2027-03-09', energy: 4 }, undefined]);
  assert.deepEqual(planWeek(readPlan(NOTE), log, '2027-03-15').map((w) => w.done), [undefined, undefined]);
});

test('the averages of the days with the period and of the others need three of each', () => {
  const cycle = cycleOf(['2027-03-01', '2027-03-02', '2027-03-03']);
  const day = (n: number, sleep?: number) => ({ date: `2027-03-0${n}`, sleep });
  const energy = (n: number, e?: number) => ({ date: `2027-03-0${n}`, energy: e });
  assert.deepEqual(compared(cycle, [{ date: '2027-02-20', sleep: 1 }, day(1, 7), day(2, 7.5), day(3, 8), day(4, 6), day(5)], [energy(1, 2), energy(4, 4), energy(5, 4), energy(6, 5), energy(7)], '2027-03-08'),
    { during: { sleep: 7.5 }, others: { energy: 4.3 } });
});

// The phone app reads and writes the same (HealthPlanTest.kt). After a change that is meant: UPDATE_FIXTURES=1 node --test test/healthPlan.test.ts
test('the plan, the cycle and the followed tasks, which the phone app has to do the same', async () => {
  const tried = (run: () => string) => { try { return run(); } catch { return null; } };
  const PLANS = [NOTE, NOTE.replaceAll('\n', '\r\n'), '## Atual\n### Terça-feira e sábado · Costas\n- [ ] Remada\n### Segundas/Qui - Braços\n### Segunda\n', '# Rotinas\n', '## Current\n### Monday, Thu 18:30 · Legs\n- Squats\n### Sexta 7h-8h15 · Corrida\n### Monday 25:00 · Odd\n', '## 💪 Agora\n%%\n### Friday · Hidden\n%%\n### Days off · Rest\n\n\n## End\nx', LINKED, ''];
  const LOGS = ['# T\n', '', '# T\r\n\r\n### 2027-03-09 · Run\r\nEnergy: 3/5\r\nFine.\r\n', '# T\n\n### 2027-03-10 · Legs\nMine.\n\n### 2027-03-01 · Run\n', '# T\n\n### 2027-03-10 · Run\n\n### 2027-03-01 · Legs\n'];
  const DAYS = ['- [x] A · *One* %%t1%%\n- [ ] A · *Two* %%t2%%', '> - [ ] Call \\*Mia\\* · *Home* · 3 Dec 🔁 %%t4%%\r\n', '- [x] Old · Home %%t5%%\n- [x] A\n', ''];
  const cycles = [[], ['2027-03-01', '2027-03-02', '2027-03-05'], ['2027-01-03', '2027-01-04', '2027-02-01', '2027-02-02', '2027-03-08', '2027-03-10'], ['2026-06-01', '2026-12-01', '2026-12-20', '2027-02-08'], ['2026-12-01']];
  const cases = [{ name: ' Back  %% ', days: [0, 2, 9], exercises: '- Rows · 3 × 12\n\n* Pull-ups\n# x' }, { name: 'A', days: [], exercises: '' }, { name: ' ', days: [1], exercises: 'x' }, { at: 0, was: 'Legs', name: 'Legs', days: [5], exercises: 'Squats' }, { name: 'Timed', days: [3], time: '18:30–19:30', exercises: '' }, { at: 0, was: 'Legs', name: 'Legs', days: [1, 4], time: '', exercises: 'Squats' }, { at: 0, was: 'Legs', name: 'Legs', days: [1], time: ' 9h-10h15', exercises: '' }, { name: 'Odd', days: [1], time: '25:00', exercises: '' }, { name: 'Odd', days: [1], time: 'at 18:30', exercises: '' }, { name: 'No days', days: [], time: '18:30', exercises: '' }, { at: 0, was: 'Costas', name: 'C', days: [6, 0, 1], exercises: '' }, { at: 1, was: 'Whole body', remove: true }, { at: 7, was: 'x', name: 'x', days: [], exercises: '' }];
  const was = { from: '2027-03-01', to: '2027-03-05' };
  const changes = [{ from: '2027-03-01', to: '2027-03-03' }, { from: '2027-03-01', to: '2027-03-03', off: true }, { from: '2027-02-27', to: '2027-03-05', was }, { from: '2027-03-03', to: '2027-03-04', was }, { from: '2027-03-01', to: '2027-03-05', was }, { from: '2027-03-07', to: '2027-03-08', was }, { from: '2027-03-01', to: '2027-03-11', was }, { from: '2027-03-05', to: '2027-03-01', was }, { from: '2027-02-20', to: '2027-03-10', was }];
  const got = JSON.parse(JSON.stringify({
    plans: PLANS.map((text) => ({ text, plan: readPlan(text) })),
    sets: PLANS.flatMap((text) => cases.flatMap((to) => (['en', 'pt'] as const).map((language) => ({ text, language, to, after: tried(() => planSet(text, to, language)) })))),
    weeks: ['2027-03-10', '2027-03-14', '2027-03-15'].map((today) => ({ today, text: NOTE, log: '### 2027-03-11 · Legs\n\n### 2027-03-10 · legs · Run 30 min\nEnergy: 4/5\n\n### 2027-03-07 · Whole body\n', done: planWeek(readPlan(NOTE), [{ date: '2027-03-11', routine: 'Legs' }, { date: '2027-03-10', routine: 'legs · Run 30 min', energy: 4 }, { date: '2027-03-07', routine: 'Whole body' }], today).map((w) => w.done ?? null) })),
    logged: LOGS.flatMap((text) => [{ name: 'Legs', exercises: ['Squats · 3 × 10', 'Lunges'] }, { name: 'Rest', exercises: [] }].flatMap((workout) => (['en', 'pt'] as const).map((language) => ({ text, language, workout, day: language === 'en' ? 12 : null, after: tried(() => planLogged(text, '2027-03-10', workout, language === 'en' ? 12 : undefined, language)) })))),
    blocks: BLOCK_NOTES.map((text) => {
      const next = nextBlock(text);
      return { text, today: '2027-03-08', block: currentBlock(text), next, after: tried(() => planNext(text, next ?? 'Block 2', '2027-03-08')) };
    }),
    cycles: cycles.map((days) => ({ days, today: '2027-03-10', course: courseAt(cycleOf(days), '2027-03-10') })),
    changes: changes.map((asked) => {
      const days = tried(() => JSON.stringify(periodChange(asked, '2027-03-10')));
      return { asked, today: '2027-03-10', days: days && JSON.parse(days) };
    }),
    marks: ['---\nperiod: heavy\n---\nx\n', '---\nperiod: false\n---\n', '---\nperiod:\n---\n', '---\nx: 1\n---\n', 'No properties.\n', '---\r\nperiod: true\r\n---\r\n'].flatMap((note) => [true, false].map((on) => ({ note, on, after: periodSet(note, 'period', on) }))),
    compared: [2, 3].map((n) => {
      const days = ['2027-03-01', '2027-03-02', '2027-03-03'].slice(0, n), slept = [6.5, 7, 7.75, 8, 8.5, 6, 7.25].map((sleep, i) => ({ date: `2027-02-2${i + 5}`, sleep })).map((d, i) => (i > 3 ? { ...d, date: `2027-03-0${i - 3}` } : d)).concat([4, 5, 6].map((i) => ({ date: `2027-03-0${i}`, sleep: 7 + i / 10 })));
      const energies = [1, 2, 3, 4, 5, 6].map((i) => ({ date: `2027-03-0${i}`, energy: (i % 5) + 1 }));
      return { days, slept, energies, today: '2027-03-10', got: compared(cycleOf(days), slept, energies, '2027-03-10') };
    }),
    ticks: DAYS.flatMap((note) => ['a', 'Call *Mia*', 'OLD', 'Mia', ''].map((title) => ({ note, title, ticked: taskTickedIn(note, title) ?? null }))),
  }));
  for (const all of [got.sets, got.logged]) assert.ok(all.some((x: any) => x.after === null) && all.some((x: any) => x.after !== null));
  const file = new URL('./fixtures/health-plan.json', import.meta.url);
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, `${JSON.stringify(got, null, 1)}\n`);
  assert.deepEqual(got, JSON.parse(await fs.readFile(file, 'utf8')));
});
