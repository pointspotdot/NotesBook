// SPDX-License-Identifier: GPL-3.0-or-later
// The Home note role: what the Fix creates, and its link to today's note kept current.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { validateConfig } from '../src/config.ts';
import { areaActivity, areaLines, calendarDates, calendarLines, habitCircle, homeNoteText, homeProgressLines, isoWeek, monthLinks, todayCounts, todayHabits, todayLines, updateHome, updateHomeDays } from '../src/home.ts';
import type { HabitDef } from '../src/habits.ts';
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

test("the Home the Fix creates: today, the habits note, the review, media, on this day", () => {
  const text = homeNoteText({ vaultPath: 'C:/x/My Vault', vault: DEFAULT_ROLES, language: 'en' });
  assert.equal(
    text,
    [
      '# Home',
      '',
      '%% vault-sync:start today %%',
      '%% vault-sync:end today %%',
      '',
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
  const mine = homeNoteText({ vaultPath: 'C:/x/Notes (mine)', vault: PT_LAYOUT, language: 'pt' });
  assert.match(mine, /^# 🏠 Home\n\n%% vault-sync:start today %%\n%% vault-sync:end today %%\n\n- \[\[/);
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
  const now = new Date(2026, 11, 23, 12);
  const noRecords = async () => [];
  const asked: string[] = [];
  let offline = false;
  const google = {
    events: async (_account: string, calendar: string, from: Date, to: Date) => {
      if (offline) throw new Error('offline');
      asked.push(`${calendar} ${from.toDateString()} ${to.toDateString()}`);
      return [
        { id: 'e1', title: 'Dentist', allDay: false, start: new Date(2026, 11, 23, 10), end: new Date(2026, 11, 23, 11) },
        { id: 'e2', title: 'Book Club', allDay: false, start: new Date(2026, 11, 23, 19), end: new Date(2026, 11, 23, 21) },
        { id: 'e5', title: 'Book Club', allDay: false, start: new Date(2026, 11, 23, 19), end: new Date(2026, 11, 23, 21) }, // twice: counted once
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

  await updateHomeDays({ config: c as any, io, log, google: google as any, now }, '2026-12-23', new Set(), noRecords);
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
  await updateHomeDays({ config: c as any, io, log, google: google as any, now }, '2026-12-24', new Set(), noRecords);
  assert.equal(await fs.readFile(home(), 'utf8'), text);
  assert.match(logged.join('\n'), /calendar not refreshed: offline/);

  // An account that must sign in again is left out; a Home without the section isn't asked about.
  offline = false;
  asked.length = 0;
  await updateHomeDays({ config: c as any, io, log, google: google as any, now }, '2026-12-23', new Set(['personal']), noRecords);
  assert.deepEqual(asked, []);
  await fs.writeFile(home(), '# Plain\n');
  await updateHomeDays({ config: c as any, io, log, google: google as any, now }, '2026-12-23', new Set(), noRecords);
  assert.deepEqual(asked, []);
  assert.equal(await fs.readFile(home(), 'utf8'), '# Plain\n');
});

test('the ISO week: Monday first, week 1 holds the first Thursday', () => {
  assert.equal(isoWeek('2026-12-21'), 52);
  assert.equal(isoWeek('2026-01-01'), 1);
  assert.equal(isoWeek('2025-12-29'), 1, "a Monday whose Thursday is in the new year");
  assert.equal(isoWeek('2027-01-03'), 53, '2026 has 53 weeks');
  assert.equal(isoWeek('2027-01-04'), 1);
});

test("today's counts: the day's events and the next to start, tasks done today and open ones due by today", () => {
  const events = [
    { title: 'a', calendar: 'x', allDay: false, start: new Date(2026, 11, 21, 9), end: new Date(2026, 11, 21, 10) },
    { title: 'b', calendar: 'x', allDay: false, start: new Date(2026, 11, 21, 18, 30), end: new Date(2026, 11, 21, 19) },
    { title: 'c', calendar: 'x', allDay: false, start: new Date(2026, 11, 21, 15), end: new Date(2026, 11, 21, 16) },
    { title: 'd', calendar: 'x', allDay: true, startDate: '2026-12-21', endDate: '2026-12-22' },
    { title: 'e', calendar: 'x', allDay: false, start: new Date(2026, 11, 22, 9), end: new Date(2026, 11, 22, 10) },
  ];
  const tasks = [
    { id: '1', title: 'done today', status: 'completed', completed: new Date(2026, 11, 21, 8).toISOString() },
    { id: '2', title: 'done before', status: 'completed', completed: new Date(2026, 11, 20, 8).toISOString() },
    { id: '3', title: 'due today', status: 'needsAction', due: '2026-12-21T00:00:00.000Z' },
    { id: '4', title: 'overdue', status: 'needsAction', due: '2026-12-19T00:00:00.000Z' },
    { id: '5', title: 'later', status: 'needsAction', due: '2026-12-23T00:00:00.000Z' },
    { id: '6', title: 'no date', status: 'needsAction' },
  ];
  const counts = todayCounts(events as any, tasks as any, '2026-12-21', new Date(2026, 11, 21, 12));
  assert.deepEqual(counts, { events: 4, next: new Date(2026, 11, 21, 15), done: 1, toDo: 2 });
  // None left to start.
  assert.equal(todayCounts(events as any, [], '2026-12-21', new Date(2026, 11, 21, 20)).next, undefined);
});

test('a day off in the note is one for every habit, and one done on it is still done', () => {
  const habit = (name: string, restDays?: number[]) => ({ name, property: name, type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' }, ...(restDays ? { restDays } : {}) }) as unknown as HabitDef;
  const rests = (note: string | null) => todayHabits([habit('a'), habit('b', [1])], note, '2026-12-21', new Map(), []).map((h) => [h.done, h.rest]);
  assert.deepEqual(rests('---\nrest: true\na: true\n---\n'), [[true, true], [false, true]]);
  assert.deepEqual(rests('---\nrest: false\n---\n'), [[false, false], [false, true]]);
  assert.deepEqual(rests(null), [[false, false], [false, true]]);
});

test("the today section: the date and week, today's note and the inbox, events and tasks counted, each habit with its streak", () => {
  const c = { vaultPath: 'C:/x/Notes (mine)', vault: DEFAULT_ROLES };
  const habits = [
    { name: 'Read', done: true, rest: false, streak: 12, weeks: false },
    { name: 'Gym', done: false, rest: false, streak: 3, weeks: true },
    { name: 'Walk', done: false, rest: true, streak: 0, weeks: false },
  ];
  const lines = todayLines({ google: { events: 3, next: new Date(2026, 11, 21, 14, 30), done: 2, toDo: 5 }, inbox: 4, habits }, '2026-12-21', c, TEXTS.en);
  assert.deepEqual(lines, [
    '> [!tip|today] ☀️ Today · Mon, 21 Dec · week 52',
    // A vault name with parentheses is encoded, so the Markdown link doesn't end early.
    "> - [📔 Today's note](obsidian://daily?vault=Notes%20%28mine%29) · [Inbox · 4](obsidian://search?vault=Notes%20%28mine%29&query=path%3A%22Inbox%22)",
    '> - <span class="nb-item">📅 3 events</span> · <span class="nb-item">next at 14:30</span> · <span class="nb-item">✅ 2 tasks done</span> · <span class="nb-item">5 to do</span>',
    // Each habit a chip (with the snippet); one done, in the accent colour.
    '> - <span class="nb-habit nb-done">✓ Read 🔥12</span> <span class="nb-habit">○ Gym 🔥3 wk</span> <span class="nb-habit">💤 Walk</span>',
  ]);
  // Nothing on; Google not read; no habits; in Portuguese.
  assert.equal(todayLines({ google: { events: 0, done: 0, toDo: 0 }, inbox: 0, habits: [] }, '2026-12-21', c, TEXTS.pt)[2], '> - Nada para hoje');
  const offline = todayLines({ inbox: 0, habits: [] }, '2026-12-21', c, TEXTS.pt);
  assert.equal(offline.length, 2);
  assert.equal(offline[0], '> [!tip|today] ☀️ Hoje · seg, 21/12 · semana 52');
  assert.match(offline[1], /\[Inbox\]\(/);
  // The number that sorts the inbox folder is left out of the link's name; the search still finds the folder.
  const numbered = todayLines({ inbox: 2, habits: [] }, '2026-12-21', { ...c, vault: PT_LAYOUT }, TEXTS.pt)[1];
  assert.match(numbered, / · \[📥 Inbox · 2\]\(obsidian:\/\/search\?vault=Notes%20%28mine%29&query=path%3A%2200%20/);
});

test("a Home's today section is filled from today's note, the habits' records and Google; without Google's counts when it can't be read", async () => {
  const io = new VaultIO(false, () => {});
  const habits = [
    { name: 'Read', property: 'read', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' } },
    { name: 'Walk', property: 'walk', type: 'checkbox', sources: [{ kind: 'manual' }], combine: 'any', done: { when: 'ticked' }, restDays: [1] },
  ];
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, language: 'en', habits, accounts: [{ key: 'personal', calendars: [{ id: 'abc123', name: 'personal', agenda: true }] }] };
  let offline = false;
  const google = {
    events: async () => {
      if (offline) throw new Error('offline');
      return [{ id: 'e1', title: 'Dentist', allDay: false, start: new Date(2026, 11, 21, 16), end: new Date(2026, 11, 21, 17) }];
    },
  };
  const records = async () => [{ name: 'Read', current: 5, best: 9, weeks: false }];
  await fs.mkdir(path.join(vault, 'Daily'));
  await fs.mkdir(path.join(vault, 'Inbox'));
  await fs.writeFile(path.join(vault, 'Inbox', 'idea.md'), '');
  await fs.writeFile(path.join(vault, 'Inbox', 'photo.jpg'), '');
  await fs.writeFile(path.join(vault, 'Daily', '2026-12-21.md'), '---\nread: true\n---\n');
  await fs.writeFile(home(), '# My home\n\n%% vault-sync:start today %%\n%% vault-sync:end today %%\n\nwritten by me\n');
  const ctx = { config: c as any, io, log, google: google as any, now: new Date(2026, 11, 21, 12) };

  await updateHomeDays(ctx, '2026-12-21', new Set(), records);
  const text = await fs.readFile(home(), 'utf8');
  assert.match(text, /\n> \[!tip\|today\] ☀️ Today · Mon, 21 Dec · week 52\n> - \[📔 Today's note\]\([^)]+\) · \[Inbox · 1\]\([^)]+\)\n> - <span class="nb-item">📅 1 event<\/span> · <span class="nb-item">next at 16:00<\/span>\n> - <span class="nb-habit nb-done">✓ Read 🔥5<\/span> <span class="nb-habit">💤 Walk<\/span>\n%% vault-sync:end today %%\n\nwritten by me\n$/);
  assert.doesNotMatch(text, /Dentist/);

  // Offline: written again without the events and tasks.
  offline = true;
  await updateHomeDays(ctx, '2026-12-21', new Set(), records);
  assert.match(await fs.readFile(home(), 'utf8'), /\[Inbox · 1\]\([^)]+\)\n> - <span class="nb-habit nb-done">✓ Read 🔥5<\/span> <span class="nb-habit">💤 Walk<\/span>\n%% vault-sync:end today %%/);
});

test('the progress section: media and projects side by side as cards in one callout; nothing when neither', () => {
  const media = { total: 3, shown: [
    { note: 'Media/Dune', name: 'Dune', status: 'reading', cover: 'https://example.com/dune.jpg', start: '2026-12-14' },
    { note: 'Media/Hades', name: 'Hades', status: 'playing' },
  ] };
  const projects = [
    { note: 'Crafts/Scarf', name: 'Scarf', leftOff: ['Row 12'], changed: new Date(), lastUpdate: { date: '2026-12-17', text: 'Started' } },
    { note: 'Crafts/Hat', name: 'Hat', leftOff: [], changed: new Date() },
  ];
  assert.deepEqual(homeProgressLines(media as any, projects as any, '2026-12-21', 'en'), [
    '> [!quote|progress] ⏳ In progress · 5',
    '> |  |  |  |  |',
    '> |:-:|:-:|:-:|:-:|',
    '> | ![\\|80](https://example.com/dune.jpg)<br>**[[Media/Dune\\|Dune]]**<br>*reading* · 7 days | **[[Media/Hades\\|Hades]]**<br>*playing* | 🧶<br>**[[Crafts/Scarf\\|Scarf]]**<br>*making* · 17 Dec | 🧶<br>**[[Crafts/Hat\\|Hat]]**<br>*making* |',
  ]);
  assert.equal(homeProgressLines(undefined, projects.slice(1) as any, '2026-12-21', 'pt')[3], '> | 🧶<br>**[[Crafts/Hat\\|Hat]]**<br>*a fazer* |');
  assert.deepEqual(homeProgressLines({ total: 0, shown: [] }, [], '2026-12-21'), []);
});

test('the progress section ends with the accounts on media apps, on one line; alone when nothing is in progress', () => {
  const apps = [
    { name: 'Trakt', type: 'series', url: 'https://trakt.example/u/me' },
    { name: 'StoryGraph', type: 'books', url: 'https://storygraph.example/me' },
  ];
  const projects = [{ note: 'Crafts/Hat', name: 'Hat', leftOff: [], changed: new Date() }];
  const lines = homeProgressLines(undefined, projects as any, '2026-12-21', 'en', apps as any);
  assert.deepEqual(lines.slice(-2), ['>', '> 📚 [StoryGraph](https://storygraph.example/me) · 📺 [Trakt](https://trakt.example/u/me)']);
  assert.deepEqual(homeProgressLines(undefined, [], '2026-12-21', 'pt', apps.slice(0, 1) as any), ['> [!quote|progress] ⏳ Em curso', '> 📺 [Trakt](https://trakt.example/u/me)']);
});

test("the areas: a card each, four in a row, with the notes changed in the area's folder this week or the day of the last", async () => {
  const lines = areaLines([
    { note: 'Club/Club', label: 'Club', changed: 3, last: '2026-12-21' },
    { note: 'RPG/RPG', label: '🎲 RPG', changed: 0, last: '2026-12-02' },
    { note: 'Crafts/Crafts', label: 'Crafts', changed: 1 },
    { note: 'Health/Health', label: 'Health', changed: 0 },
    { note: 'Misc', label: 'Misc', changed: 0 },
  ], TEXTS.en);
  assert.deepEqual(lines, [
    '> [!abstract|areas] 🧭 Areas',
    '> |  |  |  |  |',
    '> |:-:|:-:|:-:|:-:|',
    '> | **[[Club/Club\\|Club]]**<br>✏️ 3 this week | **[[RPG/RPG\\|🎲 RPG]]**<br>💤 2 Dec | **[[Crafts/Crafts\\|Crafts]]**<br>✏️ 1 this week | **[[Health/Health\\|Health]]**<br>— |',
    '> | **[[Misc\\|Misc]]**<br>— |  |  |  |',
  ]);
  assert.deepEqual(areaLines([], TEXTS.en), []);
  assert.equal(areaLines([{ note: 'A/A', label: 'A', changed: 2 }], TEXTS.pt)[3], '> | **[[A/A\\|A]]**<br>✏️ 2 esta semana |');
});

test("a Home's areas section is filled from the homeAreas setting and the notes changed in each area's folder", async () => {
  const io = new VaultIO(false, () => {});
  const now = new Date(2026, 11, 21, 12);
  const at = async (rel: string, date: Date) => {
    await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
    await fs.writeFile(path.join(vault, rel), '');
    await fs.utimes(path.join(vault, rel), date, date);
  };
  await at('Club/Club.md', new Date(2026, 11, 20));
  await at('Club/Events/Party.md', new Date(2026, 11, 19));
  await at('Club/.trash/Gone.md', new Date(2026, 11, 20));
  await at('Club/photo.jpg', new Date(2026, 11, 20));
  await at('RPG/RPG.md', new Date(2026, 10, 2));
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, language: 'en', homeAreas: [{ note: 'Club/Club.md' }, { note: 'RPG/RPG.md', label: '🎲 RPG' }] };
  assert.deepEqual(await areaActivity(c, now), [
    { note: 'Club/Club', label: 'Club', changed: 2, last: '2026-12-20' },
    { note: 'RPG/RPG', label: '🎲 RPG', changed: 0, last: '2026-11-02' },
  ]);
  await fs.writeFile(home(), '# My home\n\n%% vault-sync:start areas %%\n%% vault-sync:end areas %%\n');
  await updateHome({ config: c as any, io, log, now }, '2026-12-21');
  assert.match(await fs.readFile(home(), 'utf8'), /\n> \| \*\*\[\[Club\/Club\\\|Club\]\]\*\*<br>✏️ 2 this week \| \*\*\[\[RPG\/RPG\\\|🎲 RPG\]\]\*\*<br>💤 2 Nov \|\n%% vault-sync:end areas %%\n$/);
});

test("a Home's progress section is filled from the media and the projects", async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, language: 'en' };
  await fs.writeFile(home(), '# My home\n\n%% vault-sync:start progress %%\n%% vault-sync:end progress %%\n');
  const projects = async () => [{ note: 'Crafts/Scarf', name: 'Scarf', leftOff: [], changed: new Date() }];
  await updateHome({ config: c as any, io, log }, '2026-12-21', async () => ({ total: 0, shown: [] }), projects as any);
  assert.match(await fs.readFile(home(), 'utf8'), /progress %%\n> \[!quote\|progress\] ⏳ In progress · 1\n> \|  \|\n> \|:-:\|\n> \| 🧶<br>\*\*\[\[Crafts\/Scarf\\\|Scarf\]\]\*\*<br>\*making\* \|\n%% vault-sync:end/);
});

test("the month's links: the monthly notes that exist, the homeLinks setting's (a * for any text), the latest review", async () => {
  const roles = {
    ...DEFAULT_ROLES,
    reviewsFolder: 'Reviews',
    trainingLog: { note: 'Health/Training/YYYY-MM Training.md', template: 'Templates/Training month.md' },
    monthlyNotes: [{ note: 'Health/YYYY-MM Health.md', template: 'Templates/Health month.md' }],
  };
  const homeLinks = [{ note: 'Club/Newsletter/YYYY-MM - *.md', label: '✍️ Newsletter' }, { note: 'Club/Minutes/YYYY-MM.md' }];
  const c = { vaultPath: vault, vault: roles, language: 'en' as const, homeLinks };
  for (const dir of ['Health/Training', 'Club/Newsletter', 'Club/Minutes', 'Reviews']) await fs.mkdir(path.join(vault, dir), { recursive: true });
  await fs.writeFile(path.join(vault, 'Health', '2026-12 Health.md'), '');
  await fs.writeFile(path.join(vault, 'Club', 'Newsletter', '2026-11 - Old.md'), '');
  await fs.writeFile(path.join(vault, 'Club', 'Newsletter', '2026-12 - Word.md'), '');
  await fs.writeFile(path.join(vault, 'Reviews', '2026-W51 Review.md'), '');
  // No training log this month, no minutes: not linked.
  assert.deepEqual(await monthLinks(c, '2026-12-21'), [
    { note: 'Health/2026-12 Health', label: 'Health' },
    { note: 'Club/Newsletter/2026-12 - Word', label: '✍️ Newsletter' },
    { note: 'Reviews/2026-W51 Review', label: '📝 2026-W51 Review' },
  ]);
  const lines = todayLines({ inbox: 0, habits: [], links: await monthLinks(c, '2026-12-21') }, '2026-12-21', c, TEXTS.en);
  assert.equal(lines[2], '> - 🗓️ [[Health/2026-12 Health|Health]] · [[Club/Newsletter/2026-12 - Word|✍️ Newsletter]] · [[Reviews/2026-W51 Review|📝 2026-W51 Review]]');
  // On Sunday, once this week's review is made, it's the one.
  await fs.writeFile(path.join(vault, 'Reviews', '2026-W52 Review.md'), '');
  assert.equal((await monthLinks(c, '2026-12-27')).at(-1)!.label, '📝 2026-W52 Review');
});

test('the homeLinks setting: a path in the vault each, .md added; anything else is an error', () => {
  const base = { vaultPath: vault, oauth: { clientId: 'x', clientSecret: 'GOCSPX-super-secret-value' }, accounts: [{ key: 'personal', calendars: [] }] };
  assert.deepEqual(validateConfig({ ...base, homeLinks: [{ note: 'Club\\YYYY-MM - *', label: ' ✍️ News ' }] }).config?.homeLinks, [{ note: 'Club/YYYY-MM - *.md', label: '✍️ News' }]);
  assert.deepEqual(validateConfig(base).config?.homeLinks, []);
  for (const bad of ['C:/elsewhere/x.md', '../out.md', '/abs.md', '']) {
    assert.match(validateConfig({ ...base, homeLinks: [{ note: bad }] }).errors.map((e) => e.field).join(), /homeLinks\[0\]\.note/);
  }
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
