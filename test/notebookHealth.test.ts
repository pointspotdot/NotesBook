// SPDX-License-Identifier: GPL-3.0-or-later
// The health page: what it shows of the phone's and the training log's days, and what it writes in the user's notes.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { healthInput, renderHealth } from '../src/healthMonth.ts';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, validateConfig } from '../src/config.ts';
import { dividerPages, search } from '../src/notebook.ts';
import { addAppointment, medicationChanged, monthNoteIn, monthNoteSet, periodChange, periodDays, periodSet, planChange, planDone, planJoin, planJoined, planStart, readEntries, readHealth, readHealthMonth, trainingChange, trainingSet } from '../src/notebookHealth.ts';
import { cycleDay, cycleOf } from '../src/cycle.ts';
import { NotebookApi } from '../src/settings/notebookApi.ts';
import { notesbookFileContent } from '../src/vault/notesbookFile.ts';
import { phoneFiles } from '../src/vault/roles.ts';

let vault: string;
let c: Config;
const NOW = new Date(2027, 2, 10, 12);
const H = '42 💪 Health';
const write = async (note: string, text = '') => {
  await fs.mkdir(path.dirname(path.join(vault, note)), { recursive: true });
  await fs.writeFile(path.join(vault, note), text);
};
const LOG = '# Training\n\n%%\n### 2027-03-01 · Example\nEnergy: 3/5\n%%\n\n### 2027-03-09 · Walking 18 min\nEnergy: /5 · Cycle: day \n\n### 2027-03-05 · Routine A\nEnergy: 4/5\nHeavy, but fine.\n';

const PLAN = [{ name: 'Legs', exercises: ['Squats · 3 × 10', 'Lunges'] }, { name: 'Rest', exercises: [] }];

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-health-'));
  c = validateConfig({
    vaultPath: vault, language: 'en', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'p', calendars: [] }],
    vault: {
      medicationNote: `${H}/Medicação.md`, trainingLog: { note: `${H}/Training/YYYY-MM Training.md`, template: 'Templates/T.md' },
      monthlyNotes: [{ note: `${H}/Monthly/YYYY-MM Health.md`, template: 'Templates/H.md' }],
      phone: { folder: `${H}/Phone`, logFile: 'YYYY-MM Phone log.md', statusFile: 'Status.md', dataFile: 'YYYY-MM {type} (phone).md' },
    },
  }).config!;
  c.stateDir = path.join(vault, '.state');
  await write(`${H}/Training/2027-03 Training.md`, LOG);
  await write(`${H}/Training/2027-02 Training.md`, '### 2027-02-03 · Routine A\n');
  await write(`${H}/Phone/2027-03 Phone log.md`, '### 2027-03-09\n- Steps: 9000\n- 09:00–09:18 · Walking · Health · 18 min\n- 18:00–18:31 · Walking · Health · 31 min\n### 2027-03-10\n- 08:00–08:20 · Walking · Health · 20 min\n');
  await write(`${H}/Phone/2027-03 Sleep (phone).md`, '- 2027-03-09 · duration 7.5 h\n- 2027-03-08 · no data\n');
  await write(`${H}/Phone/Status.md`);
  await write(`${H}/Medicação.md`, '# Medicação\n\n## Atual\n| Medicamento | Dose |\n|---|---|\n| **Vitamina D** | [[Doses\\|uma]] |\n|  |  |\n\n## Evolução\n%% Um exemplo:\n### 2027-01-01 · Começou X\n%%\n\n### 2027-02-01 · Começou Vitamina D\n');
  await write(`${H}/Training/Routines.md`, '## Current\nSince: \n- Squats\n1. Stretch\n\n## Before\n- Old\n');
  await write(`${H}/Training/Goals.md`, '| Goal | By |\n|---|---|\n|  |  |\n');
  await write(`${H}/Monthly/2027-03 Health.md`, '# March\n\n## Measurements\nWeight: 60 kg\nMeasurements: \n\n## How I felt\n%% a word a week %%\nFine.\n\n## Other\nx\n');
  await write(`${H}/💪 Health.md`);
  await write(`${H}/Appointments/2027-03-20 Dentist.md`, '---\ndate: 2027-03-20\nspecialty: Teeth\n---\n## Questions to ask\n- Does it hurt?\n- \n\n## Next steps\n');
  await write(`${H}/Appointments/2027-01-20 Eyes.md`, '## Next steps\n- [ ] New glasses\n');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('the divider with the training log is the health page', async () => {
  await write('Work/A.md');
  assert.deepEqual((await dividerPages(c)).filter((d) => d.kind === 'health').map((d) => d.folder), [H]);
});

test("the week: a day's walks are counted once, also when the log's entry was made after the first one", async () => {
  const p = await readHealth(c, H, '', NOW);
  assert.equal(p.week.length, 7);
  assert.deepEqual(p.week.at(-2), { date: '2027-03-09', workouts: ['Walking 18 min', 'Walking 31 min'], steps: 9000, sleep: 7.5 });
  assert.deepEqual(p.week[1].workouts, ['Routine A']);
  assert.equal(p.week[4].sleep, undefined, 'a night without data has none');
  assert.deepEqual(p.marks.steps.map((m) => m.at), [6100, 8400]);
  assert.ok(p.habits.includes('steps') && !p.habits.includes('read'));
});

test('the page puts each note in its place', async () => {
  const p = await readHealth(c, H, '', NOW);
  assert.deepEqual(p.medication, { note: `${H}/Medicação.md`, now: { head: ['Medicamento', 'Dose'], rows: [['Vitamina D', 'uma']] }, changes: [{ date: '2027-02-01', text: 'Começou Vitamina D' }] });
  assert.deepEqual([p.routine?.words, p.goals?.table], [['Squats', 'Stretch'], null]);
  assert.deepEqual(p.appointments.coming.map((a) => [a.name, a.date, a.specialty, a.questions]), [['Dentist', '2027-03-20', 'Teeth', ['Does it hurt?']]]);
  assert.deepEqual(p.appointments.past.map((a) => [a.name, a.date, a.next]), [['Eyes', '2027-01-20', ['New glasses']]]);
  assert.deepEqual([p.notes.length, p.others.length, p.months.length, p.phone.length], [1, 0, 3, 3]);
});

test("the phone's own files don't open: they are told apart, and aren't found", async () => {
  const closed = (n: string) => phoneFiles(c.vault).some((p) => p.test(n));
  for (const n of (await readHealth(c, H, '', NOW)).phone) assert.ok(closed(n.note), n.note);
  for (const n of ['Training/2027-03 Training.md', 'Phone/My notes.md', 'Medicação.md']) assert.ok(!closed(`${H}/${n}`), n);
  assert.deepEqual((await search(c, 'walking')).map((n) => n.name), ['2027-03 Training']);
});

test('the month: its workouts with what the log says of them, and the month before', async () => {
  const m = await readHealthMonth(c, '', NOW);
  assert.deepEqual([m.sessions, m.minutes, m.before], [4, 69, { month: '2027-02', sessions: 1, minutes: 0 }]);
  assert.deepEqual(m.workouts, [
    { date: '2027-03-10', title: 'Walking 20 min', minutes: 20, words: '', record: 'Walking 20 min' },
    { date: '2027-03-09', title: 'Walking 18 min · Walking 31 min', minutes: 49, n: 0, words: '', record: 'Walking 18 min · Walking 31 min' },
    { date: '2027-03-05', title: 'Routine A', n: 0, energy: 4, words: 'Heavy, but fine.' },
  ]);
  assert.deepEqual(m.own?.fields, [{ name: 'Weight', value: '60 kg' }, { name: 'Measurements', value: '' }]);
  const old = await readHealthMonth(c, '2027-01', NOW);
  assert.deepEqual([old.month, old.days.length, old.sessions, old.log, old.own], ['2027-01', 31, 0, null, null]);
  assert.equal((await readHealthMonth(c, '2028-01', NOW)).month, '2027-03', 'none after this one');
});

test("the energy and the words go in the day's own entry, and nothing else changes", () => {
  assert.equal(trainingSet(LOG, { date: '2027-03-09', energy: 4 }, undefined, 'en'), LOG.replace('Energy: /5 · Cycle', 'Energy: 4/5 · Cycle'));
  assert.equal(trainingSet(LOG, { date: '2027-03-05', energy: 0 }, undefined, 'en'), LOG.replace('Energy: 4/5', 'Energy: /5'));
  assert.equal(trainingSet(LOG.replaceAll('\n', '\r\n'), { date: '2027-03-05', words: 'Light.\n# Not a title %%', was: 'Heavy, but fine.' }, undefined, 'en'),
    LOG.replace('Heavy, but fine.', 'Light.\n\\# Not a title %').replaceAll('\n', '\r\n'));
  const said = trainingSet(LOG, { date: '2027-03-09', words: 'Sun.', was: '' }, undefined, 'en');
  assert.match(said, /Cycle: day \nSun\.\n\n### 2027-03-05/);
  assert.equal(readEntries(said)[0].words, 'Sun.');
  assert.throws(() => trainingSet(LOG, { date: '2027-03-05', words: 'x', was: 'Other' }, undefined, 'en'), /changed in the meantime/);
  assert.throws(() => trainingSet(LOG, { date: '2027-03-01', energy: 2 }, undefined, 'en'), /changed/, 'the example in the comment is no entry');
  assert.throws(() => trainingSet(LOG, { date: '2027-03-05', energy: 6 }, undefined, 'en'), /1 to 5/);
  assert.equal(trainingSet('### 2027-03-05 · A\nFine\n', { date: '2027-03-05', energy: 2 }, undefined, 'pt'), '### 2027-03-05 · A\nEnergia: 2/5\nFine\n');
});

test("a day the phone recorded and the log hasn't gets its entry first", async () => {
  const { note, change } = await trainingChange(c, { date: '2027-03-10', energy: 5 }, NOW);
  assert.equal(note, `${H}/Training/2027-03 Training.md`);
  assert.equal(change(LOG), LOG.replace('### 2027-03-09', '### 2027-03-10 · Walking 20 min\nEnergy: 5/5\n\n### 2027-03-09'));
  const none = await trainingChange(c, { date: '2027-03-07', energy: 5 }, NOW);
  assert.throws(() => none.change(LOG), /changed/);
  await assert.rejects(trainingChange(c, { date: '2027-03-11' }, NOW), /up to today/);
});

test('a change in medication is dated, the newest first, and the current table stays as it is', () => {
  const pt = '# M\n\n## Atual\n| A | B |\n|---|---|\n| x | 1 |\n\n## Evolução\n%% ### 2027-01-01 · Começou X %%\n\n### 2027-02-01 · Começou X\n';
  const add = (text: string, body: object) => medicationChanged(text, { what: 'started', name: 'Y', ...body }, '2027-03-10');
  assert.equal(add(pt, { more: '5 mg' }), pt.replace('### 2027-02-01 · Começou X\n', '### 2027-03-10 · Começou Y: 5 mg\n\n### 2027-02-01 · Começou X\n'));
  assert.equal(add(pt, { what: 'stopped', date: '2027-01-15' }), `${pt.trimEnd()}\n\n### 2027-01-15 · Parou Y\n`);
  assert.equal(add('# M\n', { what: 'dose' }), '# M\n\n## Changes\n### 2027-03-10 · Changed the dose of Y\n');
  assert.equal(add('## Changes\n\n## Notes\nx\n', {}), '## Changes\n### 2027-03-10 · Started Y\n\n## Notes\nx\n');
  assert.throws(() => add(pt, { name: ' ' }), /name of the medication/);
  assert.throws(() => add(pt, { date: '2027-03-11' }), /up to today/);
  assert.throws(() => add(pt, { what: 'constructor' }), /changed/);
});

test("the month's note: a measurement, and how it felt", () => {
  const note = '## Measurements\nWeight: \nBody: a\n\n## How I felt\n\n## End\n';
  assert.equal(monthNoteSet(note, { field: 'Weight', value: '60 kg', was: '' }), note.replace('Weight: ', 'Weight: 60 kg'));
  assert.equal(monthNoteSet(note, { field: 'Body', value: '', was: 'a' }), note.replace('Body: a', 'Body: '));
  assert.equal(monthNoteSet(note, { value: 'Calm.\n\nRested.', was: '' }), note.replace('felt\n\n', 'felt\nCalm.\n\nRested.\n\n'));
  assert.equal(monthNoteIn('a.md', monthNoteSet(note, { value: 'Calm.', was: '' })).felt, 'Calm.');
  const hint = '## How I felt\n%% a word\na week %%\n\n## End\n';
  assert.equal(monthNoteSet(hint, { value: 'Calm.', was: '' }), hint.replace('week %%\n', 'week %%\nCalm.\n'));
  assert.throws(() => monthNoteSet(note, { field: 'Weight', value: '1', was: '2' }), /changed/);
  assert.throws(() => monthNoteSet('# Nothing\n', { value: '1', was: '' }), /changed/);
});

test('an appointment comes from its template, its day first, in the folder there is or a new one', async () => {
  const body = { divider: H, title: 'Physio', date: '2027-04-02', specialty: 'Back: lower' };
  const note = await addAppointment(c, body, NOW);
  assert.equal(note, `${H}/Appointments/2027-04-02 Physio.md`);
  assert.match(await fs.readFile(path.join(vault, note), 'utf8'), /^---\ndate: 2027-04-02\ntime: \nlocation: \nspecialty: "Back: lower"\n---\n# 2027-04-02 Physio\n\n## Questions to ask/);
  await fs.rm(path.join(vault, H, 'Appointments'), { recursive: true });
  await write('Templates/Appointment.md', '---\ndate: \nspecialty: \n---\n# {{title}}\nMine\n');
  assert.match(await fs.readFile(path.join(vault, await addAppointment(c, body, NOW)), 'utf8'), /\nMine\n$/);
  await assert.rejects(addAppointment(c, { ...body, date: 'x' }, NOW), /Choose a day/);
  await assert.rejects(addAppointment(c, { ...body, title: '' }, NOW), /a name/);
});

// The phone app makes the same page of the same files, and writes the same in the log (HealthTest.kt).
// After a change that is meant: UPDATE_FIXTURES=1 node --test test/notebookHealth.test.ts
test('the page the phone app has to make too', async () => {
  const at = (m: string) => ({ training: `${H}/Training/${m} Training.md`, log: `${H}/Phone/${m} Phone log.md`, sleep: `${H}/Phone/${m} Sleep (phone).md`, period: `${H}/Phone/${m} Period (phone).md` });
  const files: Record<string, string> = {
    [at('2027-03').training]: `${LOG}\n### 2027-03-05 - Second\n- Fine\n\n### 2027-03-02\nEnergia : 7 / 5\n\n## Notes\nx\n`,
    [at('2027-02').training]: '### 2027-02-03 · Routine A\r\nEnergy: 2/5\r\n### 2027-02-28 · Swim · Extra\r\n### 2027-02-20 · Legs · Heavy · Run 30 min\r\n### 2027-02-19 · Legs\r\n### 2027-02-19 · Run 9 min\r\n',
    [at('2027-03').log]: '# Log\n\n### 2027-03-09\n- Steps: 9000\n- 09:00–09:18 · Walking · Health · 18 min\n- 18:00–18:31 · Walking · Health · 31 min\n\n### 2027-03-10\n- 08:00–08:20 · Walking · Fast · Health · 20 min\n- Steps: many\n### 2027-03-08\n- something else\n- Passos: 120\n## End\n- 08:00–08:20 · Walking · Health · 20 min\n',
    [at('2027-02').log]: '### 2027-02-28\n- 07:00–07:40 · Swim · Health · 40 min\n- Steps: 5000\n### 2027-02-20\n- 07:00–07:30 · Run · Health · 30 min\n- 09:00–09:10 · Walking · Health · 10 min\n### 2027-02-19\n- 07:00–07:09 · Run · Health · 9 min\n',
    [at('2027-03').period]: '- 2027-03-02 · period 1 · flow 2\n- 2027-03-03 · no data\n- 2027-03-05 · period 1\n',
    [at('2027-03').sleep]: '- 2027-03-09 · duration 7.5 h\n- 2027-03-08 · no data\n- 2027-03-07 · last 3 · duration 6.25 h\n',
  };
  for (const dir of ['Training', 'Phone']) await fs.rm(path.join(vault, H, dir), { recursive: true });
  for (const [n, text] of Object.entries(files)) await write(n, text);
  const goals = '---\nsteps_active: 5000\nsteps_power: 4000\n---\n';
  await write(c.vault.habitsNote, goals);
  const months = await Promise.all(['2027-03', '2027-02', '2027-01'].map((m) => readHealthMonth({ ...c, vault: { ...c.vault, cycle: { property: 'period', phone: true } } }, m, NOW)));
  const page = await readHealth(c, H, '', NOW);
  const LOGS = [LOG, LOG.replaceAll('\n', '\r\n'), '# T\n', ''];
  const sets = LOGS.flatMap((text) => [
    { date: '2027-03-09', n: 0, energy: 4 }, { date: '2027-03-05', n: 0, energy: 0 }, { date: '2027-03-05', n: 1, energy: 3 }, { date: '2027-03-01', n: 0, energy: 2 },
    { date: '2027-03-05', n: 0, words: ' Light.\n# Not a title %% \n\nEnd ', was: 'Heavy, but fine.' }, { date: '2027-03-05', n: 0, words: 'x', was: 'Other' }, { date: '2027-03-05', n: 0, words: ' ', was: 'Heavy, but fine.' },
    { date: '2027-03-07', n: 0, energy: 5, title: 'Walking 20 min' }, { date: '2027-03-10', n: 0, words: 'Sun', was: '', title: 'Run', cycle: 12 }, { date: '2027-03-10', n: 0, energy: 2, title: 'Run', cycle: '' }, { date: '2027-02-01', n: 0, energy: 1, title: 'Run' },
  ].flatMap((to: any) => (['en', 'pt'] as const).map((language) => {
    let after: string | null = null;
    try { after = trainingSet(text, to, to.title, language, to.cycle); } catch { /* refused */ }
    return { text, language, ...to, after };
  })));
  const day = '2027-03-09';
  const alone = '### 2027-03-09 · Walking 18 min\nEnergy: /5 · Cycle: day \nSunny.\n';
  const joins = [
    LOG, LOG.replaceAll('\n', '\r\n'), '# T\n', `${alone}\n### 2027-03-09 · legs\nEnergy: 2/5\n- Squats · 50 kg\n\n### 2027-03-01 · Run\n`,
    `### 2027-03-09 · Legs\nMine.\n\n${alone.replace('/5', '4/5')}`, '### 2027-03-09 · Legs · Walking 18 min\n- Squats · 3 × 10\n- Lunges\nSunny.\n## End\n', '### 2027-03-09 · Old · Walking 18 min\nEnergia: 3/5\n- Rows\n',
  ].flatMap((text) => ['Legs', 'Rest', '', 'Gone'].flatMap((name) => [0, 1].flatMap((n) => (['en', 'pt'] as const).map((language) => {
    const to = { date: day, n, name, was: readEntries(text).filter((e) => e.date === day)[n]?.words ?? '' };
    const sessions = language === 'en' ? ['Walking 18 min'] : ['Walking 18 min', 'Run 5 min'];
    let after: string | null = null;
    try { after = planJoined(text, to, PLAN, sessions, language === 'pt' ? 12 : '', language); } catch { /* refused */ }
    return { text, language, ...to, sessions, cycle: language === 'pt' ? 12 : '', after };
  }))));
  const period = ['2027-01-03', '2027-01-04', '2027-01-07', '2027-02-01', '2027-02-04', '2027-02-08'];
  const got = JSON.parse(JSON.stringify({
    today: '2027-03-10', files, goals,
    health: JSON.parse(notesbookFileContent({ ...c, vault: { ...c.vault, cycle: { property: 'period', phone: true } } }, undefined, undefined, {}, undefined, [{ folder: H, name: 'Health', icon: '', kind: 'health' }])).health,
    week: page.week.map((d) => ({ date: d.date, workouts: d.workouts, steps: d.steps ?? null, sleep: d.sleep ?? null })), marks: page.marks,
    months: months.map((m) => ({
      month: m.month, sessions: m.sessions, minutes: m.minutes, before: m.before.sessions, minutesBefore: m.before.minutes, log: m.log !== null,
      days: m.days.map((d) => ({ date: d.date, workouts: d.workouts, steps: d.steps ?? null, sleep: d.sleep ?? null, period: d.period ?? false })),
      workouts: m.workouts.map((w) => ({ date: w.date, title: w.title, minutes: w.minutes ?? null, n: w.n ?? null, energy: w.energy ?? null, words: w.words, record: w.record ?? null, plan: w.plan ?? null, beside: w.beside ?? null })),
    })),
    sets, plan: PLAN, joins, period, cycle: Object.fromEntries(['2027-01-01', '2027-01-03', '2027-01-31', '2027-02-05', '2027-02-09', '2027-04-08', '2027-04-09'].map((d) => [d, cycleDay(cycleOf(period), d).day ?? null])),
  }));
  assert.ok(got.sets.some((x: any) => x.after === null) && got.months[0].workouts.length > 4);
  const file = new URL('./fixtures/health-page.json', import.meta.url);
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, `${JSON.stringify(got, null, 1)}\n`);
  assert.deepEqual(got, JSON.parse(await fs.readFile(file, 'utf8')));
});

test("the user's own notes, which the phone app has to read and write the same", async () => {
  await write(`${H}/Consultas/Physio.md`, '---\ndate: 2027-03-10\nspecialty: "Back: lower"\n---\n## 🙋 Perguntas a fazer\n1. One\n- [ ] Two\n\n### More\n- Three\n## Próximos passos\n%% - hidden %%\n* Rest\n');
  await write(`${H}/Appointments/No day.md`, 'x');
  await write(`${H}/Monthly/2027-02 Health.md`, '## Como me senti\r\n%% a word\r\na week %%\r\n\r\n');
  await write(`${H}/Training/Goals.md`, '%% | A | B |\n|---|---|\n| no | no | %%\n| Goal | By |\n|---|---|\n| **Swim** a mile | June |\n|  |  |\n| Rest | |\n');
  const page = await readHealth(c, H, '', NOW);
  const months = await Promise.all(['2027-03', '2027-02', '2027-01'].map(async (m) => ({ month: m, own: (await readHealthMonth(c, m, NOW)).own })));
  const paths = [page.medication!.note, ...[...page.appointments.coming, ...page.appointments.past].map((a) => a.note), ...months.flatMap((m) => m.own?.note ?? []), page.routine!.note, page.goals!.note];
  const files = Object.fromEntries(await Promise.all(paths.map(async (n) => [n, await fs.readFile(path.join(vault, n), 'utf8')] as const)));
  const tried = (run: () => string) => { try { return run(); } catch { return null; } };
  const WHAT = ['started', 'stopped', 'dose'];
  const MED = [files[page.medication!.note], '# Medication\n\n## Changes\n### 2027-02-01 · Started X\n\n## Notes\nx\n', '## Changes\n\n## Notes\nx\n', '# M\n\n## Evolução\n%% ### 2027-01-01 · Começou X %%', '# Medicação\n', '# M\n'];
  const changes = [...MED, ...MED.map((t) => t.replaceAll('\n', '\r\n'))].flatMap((text) => [
    { what: 0, name: ' Y ', more: '5  mg %% a', date: '2027-03-10' }, { what: 1, name: 'Y', more: '', date: '2027-01-15' }, { what: 2, name: 'Y', more: '', date: '2027-02-01' }, { what: 0, name: ' ', more: '', date: '2027-03-10' },
  ].map((x) => ({ text, ...x, after: tried(() => medicationChanged(text, { ...x, what: WHAT[x.what] }, '2027-03-10')) })));
  const NOTE = '## Measurements\nWeight: \n- Body : a\n%% Hidden: 1 %%\n\n## 🌿 How I felt\n\n## End\n';
  const HINT = '## How I felt\n%% a word\na week %%\nFine.\n\n## End\n';
  const written = [NOTE, NOTE.replaceAll('\n', '\r\n'), HINT, HINT.replaceAll('\n', '\r\n'), '# Nothing\n'].flatMap((text) => [
    { field: 'Weight', value: ' 60  kg %% ', was: '' }, { field: 'Body', value: '', was: 'a' }, { field: 'Weight', value: '1', was: '2' }, { field: 'Other', value: '1', was: '' },
    { value: 'Calm.\n# Not a title\n\nRested.', was: '' }, { value: 'Calm.', was: 'Fine.' }, { value: ' ', was: 'Fine.' }, { value: ' ', was: '' },
  ].map((x) => ({ text, ...x, after: tried(() => monthNoteSet(text, x)) })));
  const settings = (medicationNote: string) => JSON.parse(notesbookFileContent({ ...c, vault: { ...c.vault, medicationNote } }, undefined, undefined, {}, undefined, [{ folder: H, name: 'Health', icon: '', kind: 'health' }])).health;
  const visit = (a: any) => ({ note: a.note, name: a.name, date: a.date || null, specialty: a.specialty, questions: a.questions, next: a.next });
  assert.equal(settings('').medication, undefined);
  const got = JSON.parse(JSON.stringify({
    today: '2027-03-10', files, health: settings(c.vault.medicationNote), medication: page.medication, routine: { note: page.routine!.note, words: page.routine!.words }, goals: page.goals, months, changes, written,
    coming: page.appointments.coming.map(visit), past: page.appointments.past.map(visit),
  }));
  assert.deepEqual([got.coming.length, got.past.length, got.months.map((m: any) => Boolean(m.own))], [2, 2, [true, true, false]]);
  for (const all of [got.changes, got.written]) assert.ok(all.some((x: any) => x.after === null) && all.some((x: any) => x.after !== null));
  const file = new URL('./fixtures/health-notes.json', import.meta.url);
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(file, `${JSON.stringify(got, null, 1)}\n`);
  assert.deepEqual(got, JSON.parse(await fs.readFile(file, 'utf8')));
});

test('the health habits by day: a tick in the day\'s tasks counts before the habit has it', async () => {
  c.habits.push({ name: 'Vitamins', property: 'vitamins', type: 'checkbox', sources: [{ kind: 'task', title: 'Vitamins' }], combine: 'any', done: { when: 'ticked' }, health: true });
  const day = (d: string, text: string) => write(`Daily/${d}.md`, text);
  c.vault.dailyFormat = 'YYYY-MM-DD';
  c.vault.dailyFolder = 'Daily';
  await day('2027-03-10', '---\nvitamins: true\n---\n');
  await day('2027-03-09', '- [x] Vitamins · *Health* %%t1%%\n');
  await day('2027-03-08', '---\nvitamins: false\n---\n- [ ] Vitamins · *Health* %%t1%%\n');
  await day('2027-03-02', '- [x] Vitamins · *Health* %%t1%%\n');
  const its = (await readHealth(c, H, '', NOW)).ticks.find((t) => t.property === 'vitamins');
  assert.deepEqual(its, { name: 'Vitamins', property: 'vitamins', days: [null, null, null, null, false, true, true], month: 3 });
});

test('a task followed without a habit: its days, and only its count in the note of the month', async () => {
  c.healthTasks = ['Vitamins'];
  c.vault.dailyFormat = 'YYYY-MM-DD';
  c.vault.dailyFolder = 'Daily';
  await write('Daily/2027-03-10.md', '- [ ] Vitamins · *Health* %%t1%%\n');
  await write('Daily/2027-03-09.md', '- [x] Vitamins · *Health* %%t1%%\n');
  await write('Daily/2027-03-02.md', '- [x] Vitamins · *Health* %%t1%%\n');
  const page = await readHealth(c, H, '', NOW);
  assert.deepEqual(page.ticks.at(-1), { name: 'Vitamins', property: '', task: true, days: [null, null, null, null, null, true, false], month: 2 });
  assert.ok(!page.habits.includes(''));
  const its = (await healthInput(c, { read: (f: string) => fs.readFile(f, 'utf8').catch(() => null) }, '2027-03', '2027-03-10')).habits.at(-1)!;
  assert.deepEqual(its, { name: 'Vitamins', done: 2, days: 3, strip: '', best: 0 });
  assert.ok(renderHealth('2027-03', { days: [], habits: [its] }, 'en').includes('> - Vitamins 2/3'));
  assert.deepEqual(JSON.parse(notesbookFileContent(c, undefined, undefined, {}, undefined, [{ folder: H, name: 'Health', icon: '', kind: 'health' }])).health.tasks, ['Vitamins']);
});

test('the cycle in full, from the days written by hand', async () => {
  c.vault.cycle = { property: 'period', phone: false };
  c.vault.dailyFormat = 'YYYY-MM-DD';
  c.vault.dailyFolder = 'Daily';
  assert.deepEqual((await readHealth(c, H, '', NOW)).course, { property: 'period', bleeding: 0, periods: [] });
  c.vault.cycle.phone = true;
  assert.equal((await readHealth(c, H, '', NOW)).course?.phoneHasNone, true, 'the phone is asked, and has none');
  for (const d of ['2027-02-01', '2027-02-02', '2027-03-01', '2027-03-02', '2027-03-03']) await write(`Daily/${d}.md`, '---\nperiod: true\n---\n');
  const { course } = await readHealth(c, H, '', NOW);
  assert.equal(course?.phoneHasNone, undefined, 'said no more once there is one, also by hand');
  assert.deepEqual([course?.day, course?.length, course?.next, course?.bleeding, course?.periods], [10, 28, '2027-03-29', 3, [{ start: '2027-03-01', end: '2027-03-03' }, { start: '2027-02-01', end: '2027-02-02' }]]);
  assert.deepEqual(periodDays({ from: '2027-02-27', to: '2027-03-01' }, '2027-03-10'), ['2027-02-27', '2027-02-28', '2027-03-01']);
  for (const [from, to] of [['2027-03-10', '2027-03-11'], ['2027-03-05', '2027-03-04'], ['2027-02-01', '2027-02-20'], ['', '']]) assert.throws(() => periodDays({ from, to }, '2027-03-10'));
});

test('a period there is gets another first or last day', async () => {
  const was = { from: '2027-03-01', to: '2027-03-05' };
  const today = '2027-03-10';
  assert.deepEqual(periodChange({ from: '2027-02-27', to: '2027-03-05', was }, today), { on: ['2027-02-27', '2027-02-28', '2027-03-05'], off: [] });
  assert.deepEqual(periodChange({ from: '2027-03-03', to: '2027-03-04', was }, today), { on: ['2027-03-03', '2027-03-04'], off: ['2027-03-01', '2027-03-02', '2027-03-05'] });
  assert.deepEqual(periodChange({ from: '2027-03-01', to: '2027-03-02', off: true }, today), { on: [], off: ['2027-03-01', '2027-03-02'] });
  for (const bad of [{ from: '', to: '' }, { from: '2027-03-05', to: '2027-03-01' }, {}]) assert.throws(() => periodChange({ ...was, was: bad }, today));
  assert.throws(() => periodChange({ from: '2027-03-01', to: '2027-03-11', was }, today));
  assert.equal(periodSet('---\nperiod: heavy\n---\n', 'period', true), '---\nperiod: heavy\n---\n', 'what the day says of it stays');
  assert.equal(periodSet('---\nperiod: heavy\n---\n', 'period', false), '---\nperiod: false\n---\n');
  assert.equal(periodSet('---\nx: 1\n---\n', 'period', false), '---\nx: 1\n---\n');

  c.vault.cycle = { property: 'period', phone: true };
  c.vault.dailyFormat = 'YYYY-MM-DD';
  c.vault.dailyFolder = 'Daily';
  for (const d of [1, 2, 4, 5]) await write(`Daily/2027-03-0${d}.md`, '---\nperiod: heavy\n---\n');
  await write('Daily/2027-02-28.md', '---\nperiod: false\n---\n');
  const api = new NotebookApi();
  const send = async (body: unknown) => {
    let code = 0;
    await api.handle('POST /api/notebook/period', new URL('http://x/'), body, c, NOW, (n) => { code = n; }, () => {});
    return code;
  };
  const periods = async () => (await readHealth(c, H, '', NOW)).course?.periods;
  assert.equal(await send({ from: '2027-02-28', to: '2027-03-04', was }), 200);
  assert.deepEqual(await periods(), [{ start: '2027-02-28', end: '2027-03-04' }]);
  assert.equal(await fs.readFile(path.join(vault, 'Daily/2027-03-01.md'), 'utf8'), '---\nperiod: heavy\n---\n');
  await assert.rejects(fs.access(path.join(vault, 'Daily/2027-03-03.md')), 'the day missing in the middle stays so');
  // The phone's days count whatever the notes say: refused before anything is written.
  await write(`${H}/Phone/2027-02 Period (phone).md`, '- 2027-02-28 · period 1\n');
  assert.equal(await send({ from: '2027-03-02', to: '2027-03-05', was: { from: '2027-02-28', to: '2027-03-04' } }), 422);
  assert.deepEqual(await periods(), [{ start: '2027-02-28', end: '2027-03-04' }]);
});

test('a workout of the plan goes in the training log with its exercises, once a day', async () => {
  const plan = await planChange(c, { divider: H, name: 'Legs', days: [3], exercises: 'Squats · 3 × 10' });
  assert.equal(plan.note, `${H}/Training/Routines.md`, 'the note there is');
  await write(plan.note, plan.change(await fs.readFile(path.join(vault, plan.note), 'utf8')));
  assert.deepEqual((await readHealth(c, H, '', NOW)).routine?.plan, [{ days: [3], name: 'Legs', exercises: ['Squats · 3 × 10'] }]);
  const done = await planDone(c, { divider: H, name: 'Legs', date: '2027-03-10' }, NOW);
  const log = done.change(LOG);
  assert.deepEqual(readEntries(log)[0], { date: '2027-03-10', routine: 'Legs', words: '- Squats · 3 × 10' });
  assert.equal(readEntries(log).length, 3);
  assert.throws(() => done.change(log), /already/);
  await assert.rejects(planDone(c, { divider: H, name: 'Arms', date: '2027-03-10' }, NOW));
});

test("a workout of the plan is joined to the phone's record, in one entry, and taken apart again", async () => {
  await write(`${H}/Training/Routines.md`, '## Current\n### Legs\n- Squats · 3 × 10\n- Lunges\n### Rest\n');
  const file = `${H}/Training/2027-03 Training.md`;
  const join = async (to: object) => {
    const { note, change } = await planJoin(c, { divider: H, ...to }, NOW);
    assert.equal(note, file);
    await write(file, change(await fs.readFile(path.join(vault, file), 'utf8')));
    return await readHealth(c, H, '', NOW);
  };
  // A day the log hasn't yet: its entry comes with the workout.
  let page = await join({ date: '2027-03-10', name: 'Legs', was: '' });
  assert.equal(await fs.readFile(path.join(vault, file), 'utf8'), LOG.replace('### 2027-03-09', '### 2027-03-10 · Legs · Walking 20 min\nEnergy: /5\n- Squats · 3 × 10\n- Lunges\n\n### 2027-03-09'));
  assert.deepEqual(page.month.workouts[0], { date: '2027-03-10', title: 'Legs · Walking 20 min', minutes: 20, n: 0, words: '- Squats · 3 × 10\n- Lunges', record: 'Walking 20 min', plan: 'Legs' });
  assert.deepEqual(page.routine?.plan.map((x) => x.done), [{ date: '2027-03-10' }, undefined], 'it counts as done');
  assert.deepEqual([page.week.at(-1)?.workouts, page.month.sessions], [['Legs · Walking 20 min'], 4], 'and is one workout');
  const done = await planDone(c, { divider: H, name: 'Legs', date: '2027-03-10' }, NOW);
  assert.throws(() => done.change(`### 2027-03-10 · Legs · Walking 20 min\n`), /already/);
  // Apart again, and as it was.
  page = await join({ date: '2027-03-10', name: '', was: '- Squats · 3 × 10\n- Lunges' });
  assert.deepEqual([page.month.workouts[0].title, page.month.workouts[0].words, page.routine?.plan[0].done], ['Walking 20 min', '', undefined]);
  // Written by itself with "I did this workout", it gets the record.
  await write(file, '### 2027-03-10 · Legs\nEnergy: 4/5\n- Squats · 50 kg\n');
  assert.equal((await readHealthMonth(c, '', NOW)).workouts[0].beside, 'Walking 20 min');
  await join({ date: '2027-03-10', name: 'Legs', was: '- Squats · 50 kg' });
  assert.equal(await fs.readFile(path.join(vault, file), 'utf8'), '### 2027-03-10 · Legs · Walking 20 min\nEnergy: 4/5\n- Squats · 50 kg\n');
  // Both already in the log: one entry, and nothing written is lost.
  const both = '### 2027-03-10 · Walking 20 min\nEnergy: 3/5\nSunny.\n\n### 2027-03-10 · Legs\nEnergy: 4/5\n- Squats · 50 kg\n\n### 2027-03-01 · Run\n';
  assert.equal(planJoined(both, { date: '2027-03-10', n: 0, name: 'Legs', was: 'Sunny.' }, PLAN, ['Walking 20 min'], undefined, 'en'), '### 2027-03-10 · Legs · Walking 20 min\nEnergy: 3/5\n- Squats · 50 kg\nEnergy: 4/5\nSunny.\n\n### 2027-03-01 · Run\n');
  // Not another entry, not a day without a record, not after a change somewhere else.
  assert.throws(() => planJoined(LOG, { date: '2027-03-05', name: 'Legs', was: 'Heavy, but fine.' }, PLAN, ['Run 5 min'], undefined, 'en'), /changed/);
  assert.throws(() => planJoined(LOG, { date: '2027-03-05', name: 'Legs', was: 'Heavy, but fine.' }, PLAN, [], undefined, 'en'), /changed/);
  assert.throws(() => planJoined(both, { date: '2027-03-10', name: 'Legs', was: 'Rain.' }, PLAN, ['Walking 20 min'], undefined, 'en'), /changed/);
});

test('the next block of the plan is started from the page', async () => {
  const note = `${H}/Training/Routines.md`;
  await write(note, '## Current\n### Monday · Legs\n\n## Next blocks\n### Block 2\n#### Friday · Back\n- Rows\n');
  assert.deepEqual([(await readHealth(c, H, '', NOW)).routine?.next, (await readHealth(c, H, '', NOW)).routine?.block], ['Block 2', undefined]);
  const start = await planStart(c, { divider: H, next: 'Block 2' }, NOW);
  assert.equal(start.note, note);
  await write(note, start.change(await fs.readFile(path.join(vault, note), 'utf8')));
  const { routine } = await readHealth(c, H, '', NOW);
  assert.deepEqual([routine?.block, routine?.next, routine?.plan], ['Block 2', undefined, [{ days: [5], name: 'Back', exercises: ['Rows'] }]]);
});
