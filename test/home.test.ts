// SPDX-License-Identifier: GPL-3.0-or-later
// The Home note role: what the Fix creates, and its link to today's note kept current.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { calendarDates, calendarLines, habitCircle, homeNoteText, updateHome, updateHomeCalendar } from '../src/home.ts';
import { TEXTS } from '../src/i18n.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES } from '../src/vault/roles.ts';
import { PT_LAYOUT } from './helpers.ts';

let vault: string;
let logged: string[];
const log = { info: (m: string) => logged.push(m), warn: (m: string) => logged.push(m) };
beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-home-'));
  logged = [];
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});
const home = (rel = 'Home.md') => path.join(vault, rel);

test("the Home the Fix creates: today's note, the inbox (an Obsidian search: folders can't be linked), the habits note, the review, media, on this day", () => {
  const text = homeNoteText({ vaultPath: 'C:/x/My Vault', vault: DEFAULT_ROLES, language: 'en' });
  assert.equal(
    text,
    [
      '# Home',
      '',
      '%% vault-sync:start home %%',
      "- [Today's note](obsidian://daily?vault=My%20Vault)",
      '%% vault-sync:end home %%',
      '- [Inbox](obsidian://search?vault=My%20Vault&query=path%3A%22Inbox%22)',
      '- [[Habits|Habits]]',
      '- [Reviews](obsidian://search?vault=My%20Vault&query=path%3A%22Reviews%22)',
      '- [[Media/Media|Media]]',
      '',
      '%% vault-sync:start calendar %%',
      '%% vault-sync:end calendar %%',
      '',
      '![[Media#▶️ Now]]',
      '',
      '## My accounts',
      '![[Media#My accounts]]',
      '',
      '## On this day',
      '```dataview',
      'LIST FROM "Daily"',
      'WHERE file.day AND file.day.month = date(today).month AND file.day.day = date(today).day AND file.day.year < date(today).year',
      'SORT file.day DESC',
      '```',
      '',
    ].join('\n'),
  );
  // Without the review and media (off in the example layout): neither is linked. In Portuguese.
  // A vault name with parentheses is encoded, so the Markdown link doesn't end early.
  const mine = homeNoteText({ vaultPath: 'C:/x/Notes (mine)', vault: PT_LAYOUT, language: 'pt' });
  assert.match(mine, /^# 🏠 Home\n/);
  assert.match(mine, /\n- \[Nota de hoje\]\(obsidian:\/\/daily\?vault=Notes%20%28mine%29\)\n/);
  assert.match(mine, /\n- \[\[50 📔 Diário\/📉 Hábitos\|📉 Hábitos\]\]\n\n%% vault-sync:start calendar %%\n%% vault-sync:end calendar %%\n\n## Neste dia\n```dataview\nLIST FROM "50 📔 Diário"\n/);
});

test("an older Home's link to the day's note becomes Obsidian's daily action (made from the template on the phone too); the rest is left as written", async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: DEFAULT_ROLES };
  const older = "# Home\n\n%% vault-sync:start home %%\n- [[Daily/2026-12-01|Today's note]]\n%% vault-sync:end home %%\nescrito por mim\n";
  await fs.writeFile(home(), older);
  await updateHome({ config: c as any, io, log }, '2026-12-02');
  const text = await fs.readFile(home(), 'utf8');
  const name = encodeURIComponent(path.basename(vault));
  assert.equal(text, `# Home\n\n%% vault-sync:start home %%\n- [Today's note](obsidian://daily?vault=${name})\n%% vault-sync:end home %%\nescrito por mim\n`);
  const { mtimeMs } = await fs.stat(home());
  await updateHome({ config: c as any, io, log }, '2026-12-02');
  assert.equal((await fs.stat(home())).mtimeMs, mtimeMs, 'unchanged: not written');
  assert.equal(logged.length, 1);
});

test('a Home without the markers, or no Home, is never written', async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: PT_LAYOUT };
  await updateHome({ config: c as any, io, log }, '2026-12-02');
  await assert.rejects(fs.stat(home('🏠 Home.md')), 'not created');
  await fs.writeFile(home('🏠 Home.md'), '# 🏠 Home\n\n[[50 📔 Diário/2026/12/2026-12-01]]\n');
  await updateHome({ config: c as any, io, log }, '2026-12-02');
  assert.equal(await fs.readFile(home('🏠 Home.md'), 'utf8'), '# 🏠 Home\n\n[[50 📔 Diário/2026/12/2026-12-01]]\n');
  assert.deepEqual(logged, []);
});

test("a hand-written Home's media section is filled from what you're on; nothing else changes; emptied when you're on nothing", async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, language: 'en' };
  const mine = '# My home\n\n> [!tip] Today\n\n%% vault-sync:start media %%\n%% vault-sync:end media %%\n\nwritten by me\n';
  await fs.writeFile(home(), mine);
  let asked = 0;
  const media = async () => (asked++, { total: 2, shown: [
    { note: 'Media/Dune', name: 'Dune', status: 'reading', cover: 'https://example.com/dune.jpg', start: '2026-11-25' },
    { note: 'Media/Hades', name: 'Hades', status: 'playing' },
  ] });
  await updateHome({ config: c as any, io, log }, '2026-12-02', media);
  assert.equal(await fs.readFile(home(), 'utf8'), [
    '# My home', '', '> [!tip] Today', '',
    '%% vault-sync:start media %%',
    '> [!quote] 🎬 Reading, watching, playing · 2',
    '> | ![\\|80](https://example.com/dune.jpg) |  |',
    '> |:-:|:-:|',
    '> | **[[Media/Dune\\|Dune]]**<br>*reading* · 7 days | **[[Media/Hades\\|Hades]]**<br>*playing* |',
    '%% vault-sync:end media %%', '', 'written by me', '',
  ].join('\n'));
  await updateHome({ config: c as any, io, log }, '2026-12-02', async () => ({ total: 0, shown: [] }));
  assert.equal(await fs.readFile(home(), 'utf8'), mine);
  // A Home without the media section isn't asked about media.
  await fs.writeFile(home(), '# Plain\n');
  await updateHome({ config: c as any, io, log }, '2026-12-02', media);
  assert.equal(asked, 1);
});

test('the calendar: five whole weeks, Monday first, two before this week and two after', () => {
  const monday = calendarDates('2026-12-21');
  assert.equal(monday.length, 35);
  assert.equal(monday[0], '2026-12-07');
  assert.equal(monday.at(-1), '2027-01-10');
  // A Sunday is the end of its week.
  assert.deepEqual(calendarDates('2026-12-27'), monday);
  assert.equal(calendarDates('2026-12-28')[0], '2026-12-14');
});

test('the habits done as a circle that fills up', () => {
  assert.deepEqual([0, 0.2, 0.5, 0.7, 1].map(habitCircle), ['○', '◔', '◑', '◕', '●']);
});

test("the calendar's table: links to the days' notes, today in bold, the day and month on every day, a line for each mark", () => {
  const days = calendarDates('2026-12-30').map((date) => ({ date }) as any);
  days[0] = { date: days[0].date, note: 'Daily/2026-12-14', habits: 1, making: true };
  days[16] = { date: '2026-12-30', note: 'Daily/2026-12-30', habits: 0, events: 2 };
  days[18] = { date: '2027-01-01', events: 1, tasks: 3 };
  const lines = calendarLines(days, '2026-12-30', TEXTS.en);
  assert.equal(lines[0], '> [!calendar] 📅 Calendar');
  assert.equal(lines[1], '> | Mon | Tue | Wed | Thu | Fri | Sat | Sun |');
  assert.equal(lines[2], '> |:-:|:-:|:-:|:-:|:-:|:-:|:-:|');
  assert.equal(lines[3], '> | [[Daily/2026-12-14\\|14 Dec]]<br>●<br>🔨 | 15 Dec | 16 Dec | 17 Dec | 18 Dec | 19 Dec | 20 Dec |');
  assert.equal(lines[5], '> | 28 Dec | 29 Dec | **[[Daily/2026-12-30\\|30 Dec]]**<br>○<br>📅2 | 31 Dec | 1 Jan<br>📅<br>✅3 | 2 Jan | 3 Jan |');
  assert.equal(lines.length, 3 + 5 + 2);
  assert.equal(lines.at(-1), '> *○◔◑◕● habits done · 🔨 projects · 📅 events · ✅ tasks (done that day, or to do)*');
});

test("a Home's calendar section is filled from the daily notes, the agenda's calendars and the tasks; left as it was when Google can't be read", async () => {
  const io = new VaultIO(false, () => {});
  const habits = [
    { name: 'Read', property: 'read', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' } },
    { name: 'Walk', property: 'walk', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' } },
  ];
  const c = {
    vaultPath: vault, vault: DEFAULT_ROLES, language: 'en', habits,
    accounts: [{ key: 'personal', taskSync: true, calendars: [{ id: 'abc123', name: 'personal', agenda: true }, { id: 'def456', name: 'work', agenda: false }] }],
  };
  const asked: string[] = [];
  let offline = false;
  const google = {
    events: async (_account: string, calendar: string, from: Date, to: Date) => {
      if (offline) throw new Error('offline');
      asked.push(`${calendar} ${from.toDateString()} ${to.toDateString()}`);
      return [
        { id: 'e1', title: 'Dentist', allDay: false, start: new Date(2026, 11, 23, 10), end: new Date(2026, 11, 23, 11) },
        { id: 'e2', title: 'Book Club', allDay: false, start: new Date(2026, 11, 23, 19), end: new Date(2026, 11, 23, 21) },
        { id: 'e3', title: 'Holiday', allDay: true, startDate: '2026-12-25', endDate: '2026-12-26' },
        { id: 'e4', title: 'Lunch', allDay: false, start: new Date(2026, 11, 21, 13), end: new Date(2026, 11, 21, 14) },
      ];
    },
    taskLists: async () => [{ id: 'list1', title: 'Home' }],
    tasks: async (_account: string, _list: string, since: Date) => {
      asked.push(`tasks since ${since.toDateString()}`);
      return [
        { id: 't1', title: 'Water the plants', status: 'completed', completed: new Date(2026, 11, 22, 10).toISOString(), due: '2026-12-22T00:00:00.000Z' },
        { id: 't2', title: 'Call the bank', status: 'completed', completed: new Date(2026, 11, 22, 18).toISOString() },
        { id: 't3', title: 'Renew the domain', status: 'needsAction', due: '2026-12-24T00:00:00.000Z' },
        // Overdue: counted on no day gone by (it wasn't done there).
        { id: 't4', title: 'Late', status: 'needsAction', due: '2026-12-20T00:00:00.000Z' },
        { id: 't5', title: 'Deleted', status: 'needsAction', due: '2026-12-24T00:00:00.000Z', deleted: true },
      ];
    },
  };
  await fs.mkdir(path.join(vault, 'Daily'));
  await fs.writeFile(path.join(vault, 'Daily', '2026-12-22.md'), '---\nread: true\nwalk: false\nmaking:\n  - "[[Scarf]]"\n---\n');
  await fs.writeFile(path.join(vault, 'Daily', '2026-12-23.md'), '---\nread: false\n---\n');
  const mine = '# My home\n\n%% vault-sync:start calendar %%\n%% vault-sync:end calendar %%\n\nwritten by me\n';
  await fs.writeFile(home(), mine);

  await updateHomeCalendar({ config: c as any, io, log, google: google as any }, '2026-12-23', new Set());
  // Only the agenda's calendars, over the five weeks shown; the tasks done since their first day.
  const first = new Date(2026, 11, 7).toDateString();
  assert.deepEqual(asked, [`abc123 ${first} ${new Date(2027, 0, 11).toDateString()}`, `tasks since ${first}`]);
  const text = await fs.readFile(home(), 'utf8');
  assert.match(text, /\n> \| 21 Dec<br>📅 \| \[\[Daily\/2026-12-22\\\|22 Dec\]\]<br>◑<br>🔨<br>✅2 \| \*\*\[\[Daily\/2026-12-23\\\|23 Dec\]\]\*\*<br>○<br>📅2 \| 24 Dec<br>✅ \| 25 Dec<br>📅 \| 26 Dec \| 27 Dec \|\n/);
  // Events are counted, never named: the Home may be shown to others.
  assert.doesNotMatch(text, /Dentist|Book Club|Holiday|Water|domain/);
  assert.match(text, /\n> \| 4 Jan \| 5 Jan \| 6 Jan \| 7 Jan \| 8 Jan \| 9 Jan \| 10 Jan \|\n>\n> \*○/);
  assert.match(text, /\n%% vault-sync:end calendar %%\n\nwritten by me\n$/);

  // Offline: nothing changes, and it says why.
  offline = true;
  logged = [];
  await updateHomeCalendar({ config: c as any, io, log, google: google as any }, '2026-12-24', new Set());
  assert.equal(await fs.readFile(home(), 'utf8'), text);
  assert.match(logged.join('\n'), /calendar not refreshed: offline/);

  // An account that must sign in again is left out; a Home without the section isn't asked about.
  offline = false;
  asked.length = 0;
  await updateHomeCalendar({ config: c as any, io, log, google: google as any }, '2026-12-23', new Set(['personal']));
  assert.deepEqual(asked, []);
  await fs.writeFile(home(), '# Plain\n');
  await updateHomeCalendar({ config: c as any, io, log, google: google as any }, '2026-12-23', new Set());
  assert.deepEqual(asked, []);
  assert.equal(await fs.readFile(home(), 'utf8'), '# Plain\n');
});

test("a Home's projects section is filled with the projects in progress; emptied when none is", async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, language: 'en' };
  const mine = '# My home\n\n%% vault-sync:start projects %%\n%% vault-sync:end projects %%\n';
  await fs.writeFile(home(), mine);
  const projects = async () => [
    { note: 'Crafts/Scarf', name: 'Scarf', leftOff: ['Row 12'], changed: new Date(), lastUpdate: { date: '2026-12-17', text: 'Started' } },
  ];
  await updateHome({ config: c as any, io, log }, '2026-12-19', undefined, projects as any);
  const text = await fs.readFile(home(), 'utf8');
  assert.match(text, /%% vault-sync:start projects %%\n> \[!\w+\][^\n]*Projects in progress · 1\n> - \[\[Crafts\/Scarf\|Scarf\]\]\n>   - \*Last update:\* 17 Dec · Started\n>   - Row 12\n%% vault-sync:end projects %%\n$/);
  await updateHome({ config: c as any, io, log }, '2026-12-19', undefined, async () => []);
  assert.equal(await fs.readFile(home(), 'utf8'), mine);
});
