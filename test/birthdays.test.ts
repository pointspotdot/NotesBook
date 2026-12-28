// SPDX-License-Identifier: GPL-3.0-or-later
// The birthdays in the people's notes, as events of their day.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { CalendarEvent } from '../src/agenda.ts';
import { birthdayEvents } from '../src/birthdays.ts';
import type { Config } from '../src/config.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';

let vault: string;
let config: Config;
const log = { warn() {} };
const person = (name: string, birthday: string) => fs.writeFile(path.join(vault, 'People', `${name}.md`), `---\nbirthday: ${birthday}\n---\n# ${name}\n`);
const titles = async (dates: string[], events: CalendarEvent[] = []) => (await birthdayEvents({ config, log }, dates, events)).map((e) => e.title);
const allDay = (title: string): CalendarEvent => ({ title, calendar: 'Family', allDay: true, startDate: '2026-11-30', endDate: '2026-12-01' });

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-birthdays-'));
  await fs.mkdir(path.join(vault, 'People'));
  config = { vaultPath: vault, language: 'en', vault: { ...DEFAULT_ROLES, peopleFolder: 'People' } } as Config;
});
afterEach(() => fs.rm(vault, { recursive: true, force: true }));

test('on their day, linked to their note, with the age when the year is known', async () => {
  await person('Ana', '30/11/1992');
  await person('Rui', '30/11');
  await person('Eva', '01/12/1990');
  await person('Leo', '"when it snows"');
  const all = await birthdayEvents({ config, log }, ['2026-11-30'], []);
  assert.deepEqual(all.map(({ title, note, calendar, allDay, startDate, endDate }) => ({ title, note, calendar, allDay, startDate, endDate })), [
    { title: '🎂 Ana turns 34', note: 'People/Ana.md', calendar: 'Birthdays', allDay: true, startDate: '2026-11-30', endDate: '2026-12-01' },
    { title: "🎂 Rui's birthday", note: 'People/Rui.md', calendar: 'Birthdays', allDay: true, startDate: '2026-11-30', endDate: '2026-12-01' },
  ]);
  config.language = 'pt';
  assert.deepEqual(await titles(['2026-11-30', '2026-12-01']), ['🎂 Ana faz 34 anos', '🎂 Rui faz anos', '🎂 Eva faz 36 anos']);
});

test('born on 29 February: the 28th in the other years; the day of birth has no age', async () => {
  await person('Ana', '29/02/2024');
  assert.deepEqual(await titles(['2027-02-28', '2028-02-28', '2028-02-29']), ['🎂 Ana turns 3', '🎂 Ana turns 4']);
  await person('Ana', '30/11/2026');
  assert.deepEqual(await titles(['2026-11-30']), ["🎂 Ana's birthday"]);
});

test('one a calendar has already is left to it; other events of that day are not taken for it', async () => {
  await person('Ana', '30/11/1992');
  assert.deepEqual(await titles(['2026-11-30'], [allDay("Ana's birthday")]), []);
  assert.deepEqual(await titles(['2026-11-30'], [allDay('Aniversário da Ana Silva')]), []);
  assert.equal((await titles(['2026-11-30'], [allDay('Trip with Ana'), allDay("Mariana's birthday")])).length, 1);
});

test('without a people folder there are none', async () => {
  await person('Ana', '30/11/1992');
  config.vault.peopleFolder = '';
  assert.deepEqual(await titles(['2026-11-30']), []);
});
