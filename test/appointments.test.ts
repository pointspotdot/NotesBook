// SPDX-License-Identifier: GPL-3.0-or-later
// Appointments and their calendar, against a temporary vault and a made-up Google Calendar.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { accountState } from '../src/accounts.ts';
import { hoursSaid, syncAppointments, whenOf, withoutPrefix } from '../src/appointments.ts';
import { type Config, validateConfig } from '../src/config.ts';
import { updateEventNotes } from '../src/eventNotes.ts';
import { type EventInfo, whenStart } from '../src/events.ts';
import { AuthError, GoogleError } from '../src/google/errors.ts';
import { SCOPES, WRITE_EVENTS, scopesFor } from '../src/google/oauth.ts';
import { addAppointment, healthMakes, readHealth } from '../src/notebookHealth.ts';
import { type State, emptyState } from '../src/state.ts';
import type { RefreshContext } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';

const H = 'Health';
const DIR = `${H}/Appointments`;
const NOW = new Date(2027, 2, 10, 9, 0);
const at = (d: number, h: number, m = 0) => new Date(2027, 2, d, h, m);
let vault: string;
let c: Config;
let state: State;
let cal: EventInfo[];
let sent: string[];
let fails: Error | null;
let warnings: string[];

const ev = (id: string, title: string, d: number, h: number, extra: Partial<EventInfo> = {}): EventInfo =>
  ({ id, cancelled: false, declined: false, title, description: '', location: '', when: { allDay: false, start: at(d, h), end: at(d, h + 1) }, ...extra });
const google: any = {
  async upcomingEvents(_a: string, _c: string, from: Date, to: Date) {
    if (fails instanceof AuthError) throw fails;
    return structuredClone(cal.filter((e) => whenStart(e.when) >= from.getTime() - 86_400_000 && whenStart(e.when) < to.getTime()));
  },
  async getEvent(_a: string, _c: string, id: string) { return structuredClone(cal.find((e) => e.id === id) ?? null); },
  async insertEvent(_a: string, _c: string, e: any) {
    sent.push(e.id);
    const made = cal.find((x) => x.id === e.id) ?? ev(e.id, e.title, 1, 1, { when: e.when, location: e.location });
    if (!cal.includes(made)) cal.push(made);
    // The answer may be lost once the event is made.
    if (fails) throw fails;
    return structuredClone(made);
  },
};

const write = async (rel: string, text: string) => {
  const f = path.join(vault, rel);
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, text);
  await fs.utimes(f, at(1, 1), at(1, 1)); // long left alone
};
const read = (rel: string) => fs.readFile(path.join(vault, rel), 'utf8');
const list = async () => (await fs.readdir(path.join(vault, DIR)).catch(() => [])).sort();
async function run(dryRun = false) {
  warnings = [];
  const ctx = { config: c, state, google, io: new VaultIO(dryRun, () => {}), log: { info() {}, warn() {} }, now: NOW } as unknown as RefreshContext;
  await updateEventNotes(ctx, warnings);
  await syncAppointments(ctx, warnings);
}

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'nb-appointments-'));
  const raw = {
    vaultPath: vault, stateDir: path.join(vault, '.state'), language: 'en', oauth: { clientId: 'x.apps.googleusercontent.com', clientSecret: 'x' },
    accounts: [{ key: 'personal', calendars: [{ id: 'c1', name: 'Personal', notes: 'inbox', appointments: 'Appointment:' }] }],
  };
  const r = validateConfig(raw);
  assert.deepEqual(r.errors, []);
  c = r.config!;
  await fs.mkdir(c.stateDir);
  await fs.writeFile(path.join(c.stateDir, 'window.json'), '{}');
  await write(`${DIR}/2027-01-20 Eyes.md`, '---\ndate: 2027-01-20\n---\n');
  [state, cal, sent, fails] = [emptyState(), [], [], null];
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('the prefix, whatever its accents, capitals and spaces', () => {
  assert.equal(withoutPrefix('Consulta:', 'consulta:  Dentista'), 'Dentista');
  assert.equal(withoutPrefix('Médico', 'MEDICO Ana'), 'Ana');
  assert.equal(withoutPrefix('Doc', 'Docs to read'), null);
  assert.equal(withoutPrefix('Consulta:', 'Jantar'), null);
  assert.equal(withoutPrefix(undefined, 'Consulta: X'), null);
  assert.equal(withoutPrefix('Consulta:', 'Consulta:'), '');
});

test('the hour as a note says it', () => {
  assert.deepEqual(whenOf('2027-03-20', '10:30–11:15'), { allDay: false, start: at(20, 10, 30), end: at(20, 11, 15) });
  assert.deepEqual(whenOf('2027-03-20', '9h30'), { allDay: false, start: at(20, 9, 30), end: at(20, 10, 30) });
  assert.deepEqual(whenOf('2027-03-20', '23:30 - 00:30'), { allDay: false, start: at(20, 23, 30), end: at(21, 0, 30) });
  for (const all of ['', 'all day', 'dia todo']) assert.deepEqual(whenOf('2027-03-20', all), { allDay: true, date: '2027-03-20', endDate: '2027-03-21' });
  for (const bad of ['after lunch', '25:00', '10:75']) assert.equal(whenOf('2027-03-20', bad), null);
  assert.equal(hoursSaid('10:30', 90), '10:30–12:00');
  assert.equal(hoursSaid('', 60), '');
});

test('a note from today on becomes an event with the prefix, once', async () => {
  await write(`${DIR}/2027-03-20 Dentist.md`, '---\ndate: 2027-03-20\ntime: 10:30\nlocation: Square Clinic\nspecialty: Teeth\n---\n## Questions to ask\n- Secret?\n');
  await run();
  assert.deepEqual(cal.map((e) => [e.title, e.location, e.when]), [['Appointment: Dentist', 'Square Clinic', { allDay: false, start: at(20, 10, 30), end: at(20, 11, 30) }]]);
  assert.match(cal[0].id, /^[0-9a-v]{5,}$/);
  const text = await read(`${DIR}/2027-03-20 Dentist.md`);
  assert.match(text, new RegExp(`time: "10:30–11:30"\\n[^]*event_id: "?${cal[0].id}"?\\nevent_status: scheduled`));
  assert.match(text, /- Secret\?/);
  await run();
  await run();
  assert.equal(sent.length, 1);
  assert.equal((await list()).length, 2);
  assert.equal(await read(`${DIR}/2027-03-20 Dentist.md`), text, 'nothing to write again');
});

test("one still being written, one that says no, and an hour that can't be read wait", async () => {
  await fs.writeFile(path.join(vault, DIR, '2027-03-21 New.md'), '---\ndate: 2027-03-21\n---\n');
  await fs.utimes(path.join(vault, DIR, '2027-03-21 New.md'), NOW, NOW);
  await write(`${DIR}/2027-03-22 Private.md`, '---\ndate: 2027-03-22\ncalendar: no\n---\n');
  await write(`${DIR}/2027-03-23 Odd.md`, '---\ndate: 2027-03-23\ntime: after lunch\n---\n');
  await run();
  assert.deepEqual(cal, []);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /2027-03-23 Odd/);
});

test('an answer that never came asks for the same event again', async () => {
  await write(`${DIR}/2027-03-20 Dentist.md`, '---\ndate: 2027-03-20\n---\n');
  fails = new Error('fetch failed');
  await run();
  assert.equal(cal.length, 1);
  assert.doesNotMatch(await read(`${DIR}/2027-03-20 Dentist.md`), /event_id/);
  fails = null;
  await run();
  assert.deepEqual([cal.length, sent.length, new Set(sent).size, (await list()).length], [1, 2, 1, 2]);
  assert.match(await read(`${DIR}/2027-03-20 Dentist.md`), /event_id/);
  // Written over by a copy without its ID, as from the phone: it gets it back, with no second event.
  await write(`${DIR}/2027-03-20 Dentist.md`, '---\ndate: 2027-03-20\n---\nMine\n');
  await run();
  assert.equal(cal.length, 1);
  assert.match(await read(`${DIR}/2027-03-20 Dentist.md`), /event_id[^]*Mine/);
});

test('without the permission, it says so', async () => {
  await write(`${DIR}/2027-03-20 Dentist.md`, '---\ndate: 2027-03-20\n---\n');
  fails = new GoogleError(403, 'insufficient');
  await run();
  assert.match(warnings.join(), /grant the permission in Accounts/);
  const [account] = c.accounts;
  assert.deepEqual(scopesFor(account), [...SCOPES, WRITE_EVENTS]);
  assert.deepEqual(scopesFor({ calendars: [{}] }), SCOPES);
  const info = { signedIn: true, scopes: SCOPES };
  assert.equal(accountState('p', info, false).state, 'connected');
  assert.deepEqual(accountState('p', info, false, Date.now(), scopesFor(account)).missing, [WRITE_EVENTS]);
});

test('an event with the prefix gets its note in the section, and follows the calendar', async () => {
  cal = [ev('e1', 'appointment: Physio', 14, 15, { location: 'Gym' }), ev('e2', 'Dinner', 14, 20), ev('e3', 'Appointment: Gone', 15, 9, { cancelled: true }), ev('e4', 'Appointment: Not me', 15, 9, { declined: true })];
  await run();
  assert.deepEqual(await list(), ['2027-01-20 Eyes.md', '2027-03-14 Physio.md']);
  const note = `${DIR}/2027-03-14 Physio.md`;
  assert.match(await read(note), /^---\ndate: 2027-03-14\ntime: "15:00–16:00"\nlocation: Gym\n[^]*event_id: e1\n[^]*## Questions to ask/);
  await write(note, `${await read(note)}Mine\n`);
  cal[0].when = { allDay: false, start: at(16, 9), end: at(16, 10) };
  await run();
  assert.match(await read(note), /date: 2027-03-16\ntime: "09:00–10:00"[^]*Mine/);
  let page = (await readHealth(c, H, '', NOW)).appointments;
  assert.deepEqual([page.calendar, page.coming.map((a) => [a.name, a.date, a.time, a.place, a.cancelled])], ['Personal', [['Physio', '2027-03-16', '09:00–10:00', 'Gym', undefined]]]);
  cal[0].cancelled = true;
  await run();
  page = (await readHealth(c, H, '', NOW)).appointments;
  assert.equal(page.coming[0].cancelled, true);
  assert.match(await read(note), /Mine/);
  assert.deepEqual(sent, [], 'a cancelled one is never asked for again');
});

test('one months away gets its note too; one that repeats, as its days come', async () => {
  const far = (id: string, n: number, extra = {}) => ev(id, 'Appointment: Check-up', 1, 1, { when: { allDay: false, start: new Date(2027, 2 + n, 11, 9), end: new Date(2027, 2 + n, 11, 10) }, ...extra });
  cal = [far('e1', 7), far('s1', 0, { seriesId: 's' }), far('s2', 1, { seriesId: 's' })];
  await run();
  assert.deepEqual(await list(), ['2027-01-20 Eyes.md', '2027-03-11 Check-up.md', '2027-10-11 Check-up.md']);
  cal.push(far('e2', 6));
  await run();
  assert.equal((await list()).length, 3, 'read so far ahead once an hour');
  state.appointmentsRead!.at = new Date(2027, 2, 10, 7).toISOString();
  await run();
  assert.equal((await list()).length, 4);
});

test('a deleted note leaves the event alone and is not made again; a moved one is followed', async () => {
  cal = [ev('e1', 'Appointment: Physio', 14, 15), ev('e2', 'Appointment: Eyes', 15, 15)];
  await run();
  await fs.rm(path.join(vault, DIR, '2027-03-14 Physio.md'));
  await fs.mkdir(path.join(vault, 'Other'));
  await fs.rename(path.join(vault, DIR, '2027-03-15 Eyes.md'), path.join(vault, 'Other/Eyes.md'));
  cal[1].location = 'Upstairs';
  await run();
  await run();
  assert.deepEqual([await list(), cal.length], [['2027-01-20 Eyes.md'], 2]);
  assert.match(await read('Other/Eyes.md'), /location: Upstairs/);
  // Not even when what was remembered is lost: the moved one is found by its ID.
  state = emptyState();
  await run();
  assert.deepEqual(await list(), ['2027-01-20 Eyes.md', '2027-03-14 Physio.md']);
});

test('the same appointment written in both places is one', async () => {
  await write(`${DIR}/2027-03-20 Dentist.md`, '---\ndate: 2027-03-20\n---\n');
  await write(`${DIR}/2027-03-21 Eyes.md`, '---\ndate: 2027-03-21\n---\n');
  cal = [ev('e1', 'Appointment: dentist', 20, 11), ev('e2', 'Eyes', 21, 11)];
  await run();
  assert.deepEqual([sent, (await list()).length], [[], 3]);
  assert.match(await read(`${DIR}/2027-03-20 Dentist.md`), /event_id: e1/);
  assert.match(await read(`${DIR}/2027-03-21 Eyes.md`), /event_id: e2/);
});

test('trying it changes nothing, and signed out it waits', async () => {
  await write(`${DIR}/2027-03-20 Dentist.md`, '---\ndate: 2027-03-20\n---\n');
  await run(true);
  assert.deepEqual([sent, state.eventNotes], [[], {}]);
  fails = new AuthError('personal', 'sign in');
  await run();
  assert.deepEqual([sent, warnings], [[], []]);
});

test('the form: hour, how long, where, and whether it goes to the calendar', async () => {
  const body = { divider: H, title: 'Physio', date: '2027-04-02', time: '10:30', minutes: 45, place: ' Square  Clinic ', specialty: '' };
  assert.match(await read(await addAppointment(c, body, NOW)), /date: 2027-04-02\ntime: "10:30–11:15"\nlocation: Square Clinic\n/);
  assert.match(await read(await addAppointment(c, { ...body, title: 'Mine', calendar: false }, NOW)), /calendar: no\n/);
  assert.deepEqual((await healthMakes(c, H))[0].visit, { time: 'time', place: 'location', calendar: { name: 'Personal', key: 'calendar', no: 'no' } });
});

test('only one calendar has them, and its prefix is something', () => {
  const calendars = (...all: object[]) => validateConfig({ vaultPath: vault, oauth: c.oauth, accounts: [{ key: 'a', calendars: all.map((x, i) => ({ id: `c${i}`, name: 'C', notes: 'ignore', ...x })) }] }).errors.map((e) => e.field);
  assert.deepEqual(calendars({ appointments: 'A:' }, {}), []);
  assert.deepEqual(calendars({ appointments: 'A:' }, { appointments: 'B:' }), ['accounts[0].calendars[1].appointments']);
  assert.deepEqual(calendars({ appointments: ' ' }), ['accounts[0].calendars[0].appointments']);
});
