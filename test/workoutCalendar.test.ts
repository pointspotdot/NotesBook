// SPDX-License-Identifier: GPL-3.0-or-later
// The workouts in their calendar, against a temporary vault and a made-up Google Calendar.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, validateConfig } from '../src/config.ts';
import { updateEventNotes } from '../src/eventNotes.ts';
import { type EventInfo, type When, whenDate, whenTime } from '../src/events.ts';
import { AuthError, GoogleError } from '../src/google/errors.ts';
import { googleApi } from '../src/google/api.ts';
import { SCOPES, WRITE_EVENTS, scopesFor } from '../src/google/oauth.ts';
import { readPlan } from '../src/healthPlan.ts';
import { texts } from '../src/i18n.ts';
import { type State, emptyState } from '../src/state.ts';
import type { RefreshContext } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';
import { parseTimedWorkouts } from '../src/vault/phoneLog.ts';
import { syncWorkouts, workoutEvents } from '../src/workoutCalendar.ts';

const H = 'Health';
/** A Wednesday. */
const TODAY = '2027-03-10';
let now: Date;
let vault: string;
let c: Config;
let state: State;
let cal: EventInfo[];
let asked: string[];
let fails: Error | null;
let warnings: string[];

const google: any = {
  async upcomingEvents() { return structuredClone(cal); },
  async getEvent(_a: string, _c: string, id: string) { return structuredClone(cal.find((e) => e.id === id) ?? null); },
  async insertEvent(_a: string, _c: string, e: any) {
    asked.push(`add ${e.title}`);
    if (fails instanceof GoogleError || fails instanceof AuthError) throw fails;
    if (!cal.some((x) => x.id === e.id)) cal.push({ ...e, cancelled: false, declined: false, description: '' });
    // The answer may be lost once the event is made.
    if (fails) throw fails;
  },
  async changeEvent(_a: string, _c: string, id: string, to: any) {
    asked.push(`change ${Object.keys(to).join(' ')}`);
    Object.assign(cal.find((e) => e.id === id)!, to);
  },
  async deleteEvent(_a: string, _c: string, id: string) {
    asked.push('delete');
    cal = cal.filter((e) => e.id !== id);
  },
};
const said = (w: When) => `${whenDate(w).slice(5)} ${whenTime(w, texts('en'))}`;
const events = () => cal.map((e) => `${said(e.when)} ${e.title}`).sort();
const write = async (rel: string, text: string) => {
  const f = path.join(vault, rel);
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, text);
};
const plan = (text: string) => write(`${H}/Training/Routines.md`, `# Routines\n\n## Current\n${text}`);
const log = (text: string) => write(`${H}/Training/2027-03 Training.md`, `# Training\n\n${text}`);
const phone = (text: string) => write(`${H}/Phone/2027-03 Log.md`, text);
async function run(dryRun = false) {
  warnings = [];
  asked = [];
  await syncWorkouts({ config: c, state, google, io: new VaultIO(dryRun, () => {}), log: { info() {}, warn() {} }, now } as unknown as RefreshContext, warnings);
}
async function settled() {
  const before = events();
  await run();
  assert.deepEqual([asked, events()], [[], before]);
}

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-workouts-'));
  const r = validateConfig({
    vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', oauth: { clientId: 'x.apps.googleusercontent.com', clientSecret: 'x' },
    accounts: [{ key: 'personal', calendars: [{ id: 'c1', name: 'Personal', notes: 'inbox', workouts: 'Gym:' }] }],
    vault: { trainingLog: { note: `${H}/Training/YYYY-MM Training.md`, template: '' }, phone: { folder: `${H}/Phone`, logFile: 'YYYY-MM Log.md', statusFile: 'S.md', dataFile: 'YYYY-MM {type} (phone).md' } },
  });
  assert.deepEqual(r.errors, []);
  c = r.config!;
  [state, cal, fails, now] = [emptyState(), [], null, new Date(2027, 2, 10, 9)];
  await log('');
  await phone('');
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('the plan goes for the next two weeks, at its hour or the whole day; days gone by do not', async () => {
  await plan('### Monday, Thursday 18:30 · Legs\n- Secret squats\n\n### Friday 7h-7h45 · Run\n\n### Sunday · Yoga\n\n### Whole body\n');
  await run(true);
  assert.deepEqual([asked, state.workoutEvents], [[], undefined], 'a dry run changes nothing');
  await run();
  assert.deepEqual(events(), [
    '03-11 18:30–19:30 Gym: Legs', '03-12 07:00–07:45 Gym: Run', '03-14 all day Gym: Yoga', '03-15 18:30–19:30 Gym: Legs', '03-18 18:30–19:30 Gym: Legs',
    '03-19 07:00–07:45 Gym: Run', '03-21 all day Gym: Yoga', '03-22 18:30–19:30 Gym: Legs',
  ]);
  assert.ok(!JSON.stringify(cal).includes('Secret'));
  await settled();
  // The plan changes: those to come follow, and a workout taken out goes.
  await plan('### Monday, Thursday 19:00 · Legs\n\n### Sunday · Yoga\n');
  await run();
  assert.deepEqual(events(), ['03-11 19:00–20:00 Gym: Legs', '03-14 all day Gym: Yoga', '03-15 19:00–20:00 Gym: Legs', '03-18 19:00–20:00 Gym: Legs', '03-21 all day Gym: Yoga', '03-22 19:00–20:00 Gym: Legs']);
  await settled();
});

test('a planned workout done is the same event, with a tick and the hours of the phone', async () => {
  await plan('### Wednesday 18:30 · Legs\n');
  await run();
  const id = cal.find((e) => whenDate(e.when) === TODAY)!.id;
  await log(`### ${TODAY} · Legs\nEnergy: /5\n`);
  await run();
  assert.deepEqual([asked, events()[0]], [['change title'], '03-10 18:30–19:30 Gym: Legs ✓']);
  // The phone's own is another event until the two are joined.
  await phone(`### ${TODAY}\n- Steps: 900\n- 17:05–17:55 · Strength training · Health · 50 min\n- 12:00–12:10 · Walking · Health · 10 min\n`);
  await run();
  assert.deepEqual(events().slice(0, 2), ['03-10 17:05–17:55 Gym: Strength training ✓', '03-10 18:30–19:30 Gym: Legs ✓']);
  await log(`### ${TODAY} · Legs · Strength training 50 min · Walking 10 min\nEnergy: /5\n`);
  await run();
  assert.deepEqual([asked, events()[0]], [['delete', 'change when'], '03-10 17:05–17:55 Gym: Legs ✓']);
  assert.equal(cal.filter((e) => whenDate(e.when) === TODAY)[0].id, id);
  await settled();
  // Taken out of the log again.
  await log('');
  await phone('');
  await run();
  assert.equal(events()[0], '03-10 18:30–19:30 Gym: Legs');
});

test('done on another day of the week, its event goes there; one not done stays as planned', async () => {
  await plan('### Monday, Thursday 18:30 · Legs\n');
  now = new Date(2027, 2, 8, 9);
  await run();
  now = new Date(2027, 2, 10, 9);
  await run();
  assert.equal(events()[0], '03-08 18:30–19:30 Gym: Legs', "Monday's, that was not done");
  await log('### 2027-03-09 · legs\n');
  await run();
  assert.deepEqual(events().slice(0, 2), ['03-09 all day Gym: Legs ✓', '03-11 18:30–19:30 Gym: Legs']);
  await settled();
});

test('what is not in the plan: the phone, from some minutes on and once, and the log on its other days', async () => {
  await phone('### 2027-03-09\n- 10:00–10:45 · Run · Health · 45 min\n- 10:02–10:44 · Running · Other · 42 min\n- 18:00–18:20 · Walking · Health · 20 min\n### 2027-03-01\n- 10:00–11:00 · Run · Health · 60 min\n');
  await log('### 2027-03-09 · Run 45 min\n\n### 2027-03-08 · Dance\n\n### 2027-03-02 · Old\n');
  await run();
  assert.deepEqual(events(), ['03-08 all day Gym: Dance ✓', '03-09 10:00–10:45 Gym: Run ✓']);
  c.accounts[0].calendars[0].workoutsFrom = 20;
  await run();
  assert.deepEqual(asked, ['add Gym: Walking ✓']);
  await settled();
  const night = parseTimedWorkouts('### 2027-03-09\n- 23:40–00:25 · Run · Health · 45 min\n').get('2027-03-09')![0];
  assert.deepEqual([new Date(night.from), new Date(night.to)], [new Date(2027, 2, 9, 23, 40), new Date(2027, 2, 10, 0, 25)]);
});

test('an event moved or renamed in the calendar stays; one deleted is made again only if it was done after all', async () => {
  await plan('### Wednesday 18:30 · Legs\n\n### Thursday · Yoga\n');
  await run();
  const find = (date: string) => cal.find((e) => whenDate(e.when) === date)!;
  find('2027-03-11').when = { allDay: true, date: '2027-03-12', endDate: '2027-03-13' };
  cal = cal.filter((e) => whenDate(e.when) !== TODAY);
  await settled();
  await plan('### Wednesday 19:30 · Legs\n\n### Thursday · Yoga\n');
  await run();
  assert.ok(!events().some((e) => e.startsWith('03-10')), 'deleted: not made again for another hour');
  assert.ok(events().includes('03-12 all day Gym: Yoga'));
  await log(`### ${TODAY} · Legs\n`);
  await run();
  assert.equal(events()[0], '03-10 19:30–20:30 Gym: Legs ✓');
  cal = cal.filter((e) => whenDate(e.when) !== TODAY);
  await log(`### ${TODAY} · Legs · more\n`);
  await settled();
});

test('a file that is not there takes nothing away', async () => {
  await plan('### Wednesday, Friday · Legs\n');
  await log(`### ${TODAY} · Legs\n\n### 2027-03-08 · Dance\n`);
  await phone('### 2027-03-09\n- 10:00–10:45 · Run · Health · 45 min\n');
  await run();
  const before = events();
  assert.equal(before.length, 7);
  for (const f of ['Training/Routines.md', 'Training/2027-03 Training.md', 'Phone/2027-03 Log.md']) {
    await fs.rename(path.join(vault, H, f), path.join(vault, 'away'));
    await run();
    // Without the plan, the log's entry would be a workout of its own: the one there is still says it.
    assert.deepEqual(events().filter((e) => before.includes(e)), before, f);
    await fs.rename(path.join(vault, 'away'), path.join(vault, H, f));
    await run();
    assert.deepEqual(events(), before, f);
  }
});

test('an event is never made twice; without the permission it says so; another calendar starts anew', async () => {
  await plan('### Thursday · Yoga\n');
  fails = new Error('no answer');
  await run();
  assert.equal(cal.length, 1);
  fails = null;
  await run();
  assert.equal(new Set(cal.map((e) => said(e.when))).size, cal.length);
  assert.equal(cal.length, 2);
  await settled();
  c.accounts[0].calendars[0].id = 'c2';
  cal = [];
  fails = new GoogleError(403, 'no');
  await run();
  assert.match(warnings[0], /grant the permission/);
  assert.equal(asked.length, 1);
  fails = null;
  await run();
  assert.equal(cal.length, 2);
  // They came from the notes: none is made for them.
  await updateEventNotes({ config: c, state, google, io: new VaultIO(false, () => {}), log: { info() {}, warn() {} }, now } as unknown as RefreshContext, []);
  assert.deepEqual(state.eventNotes, {});
});

test('two workouts on one day, and the same one twice in a week', () => {
  const its = readPlan('## Current\n### Monday, Wednesday · Legs\n### Wednesday · Arms\n');
  const got = workoutEvents(its, [{ date: '2027-03-09', routine: 'Legs' }, { date: '2027-03-10', routine: 'Legs' }, { date: '2027-03-10', routine: 'Arms' }], new Map(), TODAY);
  assert.deepEqual([...got].filter(([, e]) => e.done).map(([key, e]) => [key, whenDate(e.when)]), [['plan 2027-03-08 legs', '2027-03-09'], ['plan 2027-03-10 legs', '2027-03-10'], ['plan 2027-03-10 arms', '2027-03-10']]);
});

test('the settings: one calendar, some minutes, and the permission to write', () => {
  const fields = (...all: object[]) => validateConfig({ vaultPath: vault, oauth: c.oauth, accounts: [{ key: 'a', calendars: all.map((x, i) => ({ id: `c${i}`, name: 'C', notes: 'ignore', ...x })) }] }).errors.map((e) => e.field);
  assert.deepEqual(fields({ workouts: 'A', period: 'B', workoutsFrom: 0 }), [], 'the same calendar as the period');
  assert.deepEqual(fields({ workouts: 'A' }, { workouts: 'B' }), ['accounts[0].calendars[1].workouts']);
  assert.deepEqual(fields({ workouts: ' ' }), ['accounts[0].calendars[0].workouts']);
  for (const bad of [-1, 1.5, '20', 601]) assert.deepEqual(fields({ workouts: 'A', workoutsFrom: bad }), ['accounts[0].calendars[0].workoutsFrom']);
  assert.deepEqual(scopesFor(c.accounts[0]), [...SCOPES, WRITE_EVENTS]);
  assert.equal(typeof googleApi(c.oauth).changeEvent, 'function');
});
