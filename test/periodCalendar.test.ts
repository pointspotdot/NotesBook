// SPDX-License-Identifier: GPL-3.0-or-later
// The period and its calendar, against a temporary vault and a made-up Google Calendar.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, validateConfig } from '../src/config.ts';
import { addDays } from '../src/dates.ts';
import { updateEventNotes } from '../src/eventNotes.ts';
import { type EventInfo } from '../src/events.ts';
import { AuthError, GoogleError } from '../src/google/errors.ts';
import { googleApi } from '../src/google/api.ts';
import { SCOPES, WRITE_EVENTS, scopesFor } from '../src/google/oauth.ts';
import { eventChanges, spanOf, syncPeriod } from '../src/periodCalendar.ts';
import { type State, emptyState } from '../src/state.ts';
import type { RefreshContext } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';

const TITLE = 'Moon days';
let now: Date;
let vault: string;
let c: Config;
let state: State;
let cal: EventInfo[];
let asked: string[];
let fails: Error | null;
let warnings: string[];

/** An all-day event, by its first and last day. */
const ev = (id: string, start: string, end: string, extra: Partial<EventInfo> = {}): EventInfo =>
  ({ id, cancelled: false, declined: false, title: TITLE, description: '', location: '', when: { allDay: true, date: start, endDate: addDays(end, 1) }, ...extra });
const google: any = {
  async upcomingEvents(_a: string, _c: string, from: Date) {
    if (fails instanceof AuthError) throw fails;
    return structuredClone(cal.filter((e) => new Date(`${spanOf(e).end}T23:59`) >= from));
  },
  async getEvent(_a: string, _c: string, id: string) { return structuredClone(cal.find((e) => e.id === id) ?? null); },
  async insertEvent(_a: string, _c: string, e: any) {
    asked.push(`add ${e.id}`);
    if (fails instanceof GoogleError) throw fails;
    if (!cal.some((x) => x.id === e.id)) cal.push(ev(e.id, '2027-01-01', '2027-01-01', { title: e.title, when: e.when }));
    // The answer may be lost once the event is made.
    if (fails) throw fails;
  },
  async moveEvent(_a: string, _c: string, id: string, days: any) {
    asked.push(`move ${id}`);
    if (fails) throw fails;
    cal.find((e) => e.id === id)!.when = { allDay: true, ...days };
  },
  async deleteEvent(_a: string, _c: string, id: string) {
    asked.push(`delete ${id}`);
    cal = cal.filter((e) => e.id !== id);
  },
};

const file = (rel: string) => path.join(vault, rel);
const day = (d: string) => file(`Daily/${d}.md`);
const mark = async (value: string, ...dates: string[]) => { for (const d of dates) await fs.writeFile(day(d), `---\nperiod: ${value}\n---\nMine.\n`); };
const read = (d: string) => fs.readFile(day(d), 'utf8').catch(() => null);
const events = () => cal.map((e) => [spanOf(e).start, spanOf(e).end]).sort();
/** The days whose notes have the period. */
const written = async () => {
  const out: string[] = [];
  for (const f of (await fs.readdir(file('Daily'))).sort()) if (/^period: (?!false)\S/m.test(await fs.readFile(file(`Daily/${f}`), 'utf8'))) out.push(f.slice(5, 10));
  return out;
};
async function run(dryRun = false) {
  warnings = [];
  asked = [];
  await syncPeriod({ config: c, state, google, io: new VaultIO(dryRun, () => {}), log: { info() {}, warn() {} }, now } as unknown as RefreshContext, warnings);
}
/** Nothing is left to do: another run asks for nothing and changes nothing. */
async function settled() {
  const before = [events(), await written()];
  await run();
  assert.deepEqual([asked, events(), await written()], [[], ...before]);
}

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-period-'));
  const r = validateConfig({
    vaultPath: vault, stateDir: file('.state'), language: 'en', oauth: { clientId: 'x.apps.googleusercontent.com', clientSecret: 'x' },
    accounts: [{ key: 'personal', calendars: [{ id: 'c1', name: 'Personal', notes: 'inbox', period: TITLE }] }],
    vault: { dailyFolder: 'Daily', dailyFormat: 'YYYY-MM-DD', dailyTemplate: 'Templates/Day.md', cycle: { property: 'period' }, phone: { folder: 'Phone', logFile: 'YYYY-MM Log.md', statusFile: 'S.md', dataFile: 'YYYY-MM {type} (phone).md' } },
  });
  assert.deepEqual(r.errors, []);
  c = r.config!;
  for (const d of ['Daily', 'Templates', 'Phone']) await fs.mkdir(file(d));
  await fs.writeFile(file('Templates/Day.md'), '---\nperiod:\n---\n');
  [state, cal, fails, now] = [emptyState(), [], null, new Date(2027, 2, 10, 9)];
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('to start, each side gets what only the other has, and nothing is taken out', async () => {
  await mark('heavy', '2027-02-08', '2027-02-09', '2027-02-11', '2027-03-06');
  cal = [ev('a', '2027-01-10', '2027-01-12'), ev('b', '2027-03-07', '2027-03-08'), ev('x', '2027-02-20', '2027-02-21', { title: `${TITLE} party` }), ev('r', '2027-02-25', '2027-02-26', { seriesId: 's' })];
  await run(true);
  assert.deepEqual([asked, state.periodEvents], [[], undefined], 'a dry run changes nothing');
  await run();
  assert.deepEqual(await written(), ['01-10', '01-11', '01-12', '02-08', '02-09', '02-11', '03-06', '03-07', '03-08'], 'the hole in the middle stays');
  assert.deepEqual(events(), [['2027-01-10', '2027-01-12'], ['2027-02-08', '2027-02-11'], ['2027-02-20', '2027-02-21'], ['2027-02-25', '2027-02-26'], ['2027-03-06', '2027-03-08']]);
  assert.match((await read('2027-02-08'))!, /period: heavy\n---\nMine\./);
  await settled();
});

test('another first or last day, on either side, goes to the other', async () => {
  await mark('true', '2027-03-05', '2027-03-06', '2027-03-07');
  await run();
  await mark('true', '2027-03-04');
  await mark('false', '2027-03-07');
  await run();
  assert.deepEqual(events(), [['2027-03-04', '2027-03-06']]);
  assert.match(asked[0], /^move /);
  await settled();
  cal[0].when = { allDay: true, date: '2027-03-06', endDate: '2027-03-10' };
  await run();
  assert.deepEqual(await written(), ['03-06', '03-07', '03-08', '03-09']);
  assert.deepEqual(asked, [], 'the event is as it was changed');
  await settled();
});

test('one that goes past today is written as its days come, and keeps its last day', async () => {
  cal = [ev('a', '2027-03-09', '2027-03-13')];
  await run();
  assert.deepEqual(await written(), ['03-09', '03-10']);
  now = new Date(2027, 2, 11, 9);
  await run();
  assert.deepEqual([await written(), events()], [['03-09', '03-10', '03-11'], [['2027-03-09', '2027-03-13']]]);
  // Over sooner than the event said.
  await mark('false', '2027-03-11');
  await run();
  assert.deepEqual(events(), [['2027-03-09', '2027-03-10']]);
  await settled();
});

test('a period taken out of one side goes from the other', async () => {
  await mark('true', '2027-02-08', '2027-02-09', '2027-03-08');
  await run();
  cal = cal.filter((e) => spanOf(e).start !== '2027-03-08');
  await run();
  assert.deepEqual(await written(), ['02-08', '02-09']);
  assert.match((await read('2027-03-08'))!, /period: false\n---\nMine\./);
  await mark('false', '2027-02-08', '2027-02-09');
  await run();
  assert.deepEqual([events(), asked.length], [[], 1]);
  await settled();
});

test('a day whose note is gone says nothing: its event stays', async () => {
  await mark('true', '2027-03-05', '2027-03-06');
  await run();
  await fs.rename(file('Daily'), file('Elsewhere'));
  await fs.mkdir(file('Daily'));
  await run();
  assert.deepEqual([events(), asked], [[['2027-03-05', '2027-03-06']], []]);
});

test("the phone's days stay, and go to the calendar", async () => {
  c.vault.cycle.phone = true;
  await fs.writeFile(file('Phone/2027-03 Period (phone).md'), '- 2027-03-05 · period 1\n- 2027-03-06 · period 1\n');
  await run();
  assert.deepEqual(events(), [['2027-03-05', '2027-03-06']]);
  assert.deepEqual(await written(), [], 'they are where they were');
  cal = [];
  await run();
  assert.deepEqual(events(), [['2027-03-05', '2027-03-06']]);
});

test('an event is never made twice, and what failed is tried again', async () => {
  await mark('true', '2027-03-05', '2027-03-06');
  fails = new Error('no answer');
  await run();
  assert.equal(cal.length, 1);
  fails = null;
  const hidden = cal;
  cal = [];
  await run();
  assert.equal(asked[0], `add ${hidden[0].id}`, 'the same one is asked for');
  // Made, and still not in the list: it isn't taken for deleted.
  const list = google.upcomingEvents;
  google.upcomingEvents = async () => [];
  await run();
  google.upcomingEvents = list;
  assert.deepEqual([asked, await written()], [[], ['03-05', '03-06']]);
  await settled();

  await mark('true', '2027-03-04');
  fails = new GoogleError(403, 'no');
  await run();
  assert.match(warnings[0], /grant the permission/);
  fails = null;
  await run();
  assert.deepEqual(events(), [['2027-03-04', '2027-03-06']]);
  fails = new AuthError('personal', 'x');
  await mark('false', '2027-03-04');
  await run();
  assert.deepEqual([asked, warnings], [[], []]);
});

test('an older period is read once an hour, or with something to send; another calendar starts anew', async () => {
  await mark('true', '2026-12-01', '2026-12-02', '2027-03-05');
  await run();
  const old = cal.find((e) => spanOf(e).start === '2026-12-01')!;
  old.when = { allDay: true, date: '2026-12-01', endDate: '2026-12-04' };
  await run();
  assert.deepEqual(await written(), ['12-01', '12-02', '03-05']);
  now = new Date(2027, 2, 10, 10, 30);
  await run();
  assert.deepEqual(await written(), ['12-01', '12-02', '12-03', '03-05']);
  c.accounts[0].calendars[0].id = 'c2';
  cal = [];
  await run();
  assert.deepEqual([events().length, (await written()).length], [2, 4], 'an empty one takes nothing out');
});

test('without a property it says so; hidden, nothing happens; its events get no notes', async () => {
  c.vault.cycle = { property: '', phone: true };
  await run();
  assert.match(warnings[0], /choose it in Folders and notes/);
  c.vault.cycle = { property: 'period', phone: false, hidden: true };
  await mark('true', '2027-03-05');
  await run();
  assert.deepEqual([asked, warnings], [[], []]);
  cal = [ev('a', '2027-03-11', '2027-03-12')];
  await updateEventNotes({ config: c, state, google, io: new VaultIO(false, () => {}), log: { info() {}, warn() {} }, now } as unknown as RefreshContext, warnings);
  assert.deepEqual(state.eventNotes, {});
});

test('several events in one period, and one with hours', () => {
  const days = new Set(['2027-03-05', '2027-03-06', '2027-03-07']);
  const one = (d: string) => ({ id: d, span: { start: d, end: d } });
  assert.deepEqual(eventChanges(days, [...days].map(one), '2027-01-01', '2027-03-10'), [], 'one a day is as good');
  assert.deepEqual(eventChanges(days, [one('2027-03-06'), one('2027-03-09')], '2027-01-01', '2027-03-10'), [{ id: '2027-03-09', to: null }, { id: '2027-03-06', to: { start: '2027-03-05', end: '2027-03-07' } }]);
  assert.deepEqual(eventChanges(days, [], '2027-03-05', '2027-03-10'), [], 'not one that may have begun before');
  assert.deepEqual(spanOf({ when: { allDay: false, start: new Date(2027, 2, 5, 22), end: new Date(2027, 2, 7, 0) } }), { start: '2027-03-05', end: '2027-03-06' });
});

test('only one calendar has it, and it asks for the permission to write', () => {
  const calendars = (...all: object[]) => validateConfig({ vaultPath: vault, oauth: c.oauth, accounts: [{ key: 'a', calendars: all.map((x, i) => ({ id: `c${i}`, name: 'C', notes: 'ignore', ...x })) }] }).errors.map((e) => e.field);
  assert.deepEqual(calendars({ period: 'A' }, { appointments: 'B:' }), []);
  assert.deepEqual(calendars({ period: 'A' }, { period: 'B' }), ['accounts[0].calendars[1].period']);
  assert.deepEqual(calendars({ period: ' ' }), ['accounts[0].calendars[0].period']);
  assert.deepEqual(scopesFor(c.accounts[0]), [...SCOPES, WRITE_EVENTS]);
  assert.equal(typeof googleApi(c.oauth).moveEvent, 'function');
});
