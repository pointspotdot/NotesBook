// SPDX-License-Identifier: GPL-3.0-or-later
// The phone app writes in the day's note too, by rules of its own that must be the notebook's. The examples in
// fixtures/phone-day.json are made here, by the notebook's functions, and the app is tested on the same file
// (DayNoteTest.kt). After a change to the rules: UPDATE_FIXTURES=1 node --test test/phoneDay.test.ts

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { type AgendaInput, renderAgenda } from '../src/agenda.ts';
import { safeName } from '../src/capture.ts';
import { addDayMedia } from '../src/dailyMedia.ts';
import { type HabitDef, isDone, type HabitValue } from '../src/habits.ts';
import { habitGiven, noteAgenda, taskTicked, withTyped } from '../src/notebookDay.ts';
import { whoIn, withoutSomeone, withSomeone } from '../src/notebookPeople.ts';
import { listAdded } from '../src/notebookTasks.ts';
import { readListProperty, readProperty } from '../src/vault/frontmatter.ts';
import { notesbookFileContent } from '../src/vault/notesbookFile.ts';
import { dailyNote, DEFAULT_ROLES } from '../src/vault/roles.ts';

const FILE = path.join(import.meta.dirname, 'fixtures', 'phone-day.json');
const TODAY = '2026-12-23';
const at = (h: number, d = 23) => new Date(2026, 11, d, h);

const manual = { kind: 'manual' } as const;
const phone = { kind: 'phone', dataType: 'steps', summary: 'total' } as const;
const HABITS = [
  { name: 'Read', property: 'read', type: 'checkbox', sources: [manual], combine: 'any', done: { when: 'ticked' } },
  { name: 'Water', property: 'water', type: 'number', sources: [manual], combine: 'highest', done: { when: 'atLeast', target: { property: 'water_goal', default: 2 } } },
  { name: 'Steps', property: 'steps', type: 'number', sources: [phone], combine: 'highest', done: { when: 'atLeast', target: { property: 'steps_goal', default: 6000 } } },
  { name: 'Workout', property: 'workout', type: 'checkbox', sources: [phone, manual], combine: 'any', done: { when: 'ticked' } },
  { name: 'Sleep', property: 'sleep', type: 'number', sources: [phone, manual], combine: 'highest', done: { when: 'filled' } },
  { name: 'Pages', property: 'pages', type: 'number', sources: [phone, manual], combine: 'sum', done: { when: 'filled' } },
  { name: 'Rune', property: 'rune', type: 'text', sources: [manual], combine: 'any', done: { when: 'filled' } },
  { name: 'Sugar', property: 'sugar', type: 'checkbox', sources: [manual], combine: 'any', done: { when: 'unticked' } },
  { name: 'Books', property: 'books', type: 'checkbox', sources: [manual, { kind: 'media', mediaType: 'book' }], combine: 'any', done: { when: 'ticked' } },
] as unknown as HabitDef[];

const AGENDA = (language: 'en' | 'pt') => renderAgenda({
  today: TODAY, now: at(10), language, warnings: [], kept: [],
  events: [
    { title: 'Holiday · *really*', calendar: 'Book_Club', allDay: true, startDate: TODAY, endDate: '2026-12-24' },
    { title: 'Trip', calendar: 'personal', allDay: false, start: at(9, 20), end: at(23, 26) },
    { title: 'Dentist', calendar: 'personal', allDay: false, start: at(8), end: at(9) },
    { title: 'Dinner', calendar: 'personal', allDay: false, start: at(20), end: at(22), note: 'Inbox/Dinner.md' },
  ],
  tasks: [
    { id: 't1', title: 'Renew [x] · *now*', list: 'Home', due: '2026-12-20', checked: false },
    { id: 't2', title: 'Water the plants', list: 'Home', due: TODAY, checked: true, recurring: true },
    { id: 't3', title: 'Water the plants', list: 'My · list', due: TODAY, checked: false },
    { id: 't4', title: 'ENG-12 Fix [the] page · now', list: 'Linear ENG', due: '2026-12-21', checked: false, url: 'https://linear.app/example/issue/ENG-12/fix' },
  ],
} as unknown as AgendaInput);

const agenda = (language: 'en' | 'pt') => ['%% vault-sync:start agenda %%', ...AGENDA(language), '%% vault-sync:end agenda %%'];
const NOTES: Record<string, string> = {
  full: ['---', 'date: 2026-12-23', 'read: false', 'water: 1.5', 'steps: 4210', 'workout: true', 'workout_manual: true', 'sleep: 7.5', 'sleep_manual: 7.5',
    'pages: 12', 'pages_manual: 2', 'rune:', 'sugar: false', 'reading:', '  - "[[A Made-up Book]]"', 'watching: []', 'with: [Ana, "Rui, the tall one"]', '---', '',
    ...agenda('en'), '', '## 📝 Notes', 'A **good** day with [[Ana]].', '- [ ] one thing', '', '## Who with', '- [[People/Rita|Rita]]', '', '## Later', 'Nothing.', ''].join('\n'),
  windows: ['---', 'read: true', 'water:', 'sugar: true', 'sleep: 8', 'sleep_manual:', 'watching: "[[One Film]]"', '---',
    // Someone to give the issue to, typed in Obsidian: the line is still a task.
    ...agenda('pt').map((l) => l.replace(/%%t4%%$/, '%%t4%% @Ana Silva')), '%% a comment: ## Who with %%', 'Um dia.', ''].join('\r\n'),
  bare: ['---', 'title: x', '---', 'Only words.'].join('\n'),
  plain: 'No properties here.\n',
  people: '---\nwith:\n  - "[[Ana]]"\n  - Rita\nread: true\n---\n## Com quem\n- Zé\n- [[Ana]] and [[Rita]], for lunch\n\n## Later\n- Zé\n',
  peopleWindows: '---\r\nwith: "[[Ana]]"\r\n---\r\n## Who with\r\n* [[Ana]]\r\n- Rita\r\n',
};
const LIST = ['# Home', '%% vault-sync:start tarefas %%', '- [ ] Old one %%g:abc123%%', '%% vault-sync:end tarefas %%', 'after', ''];

type Change = { note: string; do: string; args: string[] };
const each = (d: string, ...args: string[][]) => (note: string): Change[] => args.map((a) => ({ note, do: d, args: a }));
const habits = each('habit', ['read', 'true'], ['read', 'false'], ['water', '2'], ['water', ' 2,25 '], ['water', ''], ['water', 'much'], ['water', '-1'], ['steps', '9000'],
  ['workout', 'false'], ['workout', 'true'], ['sleep', '6'], ['sleep', '9'], ['sleep', ''], ['pages', '5'], ['rune', 'algiz'], ['rune', 'Isa'], ['rune', 'Algiz, reversed'],
  ['rune', 'a: b # c'], ['rune', 'true'], ['rune', 'say "so"'], ['rune', '1 [x]'], ['rune', ''], ['sugar', 'true'], ['sugar', 'false']);
const tasks = each('task', ['t1', 'Renew [x] · *now*', 'true'], ['t2', 'Water the plants', 'false'], ['t2', 'Water the plants', 'true'], ['t1', 'Water the plants', 'true'], ['t9', 'Water the plants', 'true'], ['t4', 'ENG-12 Fix [the] page · now', 'true']);
const items = each('item', ['reading', '[[A Made-up Book]]'], ['reading', 'a made-up book'], ['reading', '[[Another "Book"]]'], ['watching', '[[A Film, Part 2]]'], ['making', '[[A Scarf]]'], ['cooking', '[[A Soup]]']);
const people = each('with', ['Ana'], ['rita'], ['[[Marta]]'], ['Zé']);
const gone = each('without', ['ana'], ['Rui, the tall one'], ['Rita'], ['Zé'], ['Nobody']);
const CHANGES: Change[] = ['full', 'windows', 'bare', 'plain', 'people', 'peopleWindows'].flatMap((n) => [habits, tasks, items, people, gone].flatMap((f) => f(n)));

const CHOICES = { rune: ['[[Algiz]]', '[[Runes/Isa|Isa]]'] };
const linkOf = (property: string, v: string) => (property !== 'rune' ? v : CHOICES.rune.find((l) => l.replace(/^\[\[(?:[^\]|]*\/)?|(\|.*)?\]\]$/g, '').toLowerCase() === v.trim().toLowerCase()) ?? v);

const no = () => { throw new Error('no properties'); };
function change(text: string, c: Change): string | null {
  try {
    if (c.do === 'habit') return habitGiven(text, HABITS, c.args[0], linkOf(c.args[0], c.args[1]));
    if (c.do === 'task') return taskTicked(text, c.args[0], c.args[1], c.args[2] === 'true');
    if (c.do === 'item') return addDayMedia(text, c.args[0] as any, c.args[1]) ?? no();
    if (c.do === 'without') return withoutSomeone(text, c.args[0]);
    return withSomeone(text, c.args[0]);
  } catch {
    return null;
  }
}

const TARGETS = new Map([['water_goal', 2], ['steps_goal', 4000]]);
function reads(text: string) {
  const shown = withTyped(HABITS, text);
  const a = noteAgenda(text, TODAY, '12:00');
  return {
    habits: HABITS.map((h) => {
      const raw = readProperty(shown, h.property)?.trim() ?? '';
      const value: HabitValue | undefined = raw === '' ? undefined : h.type === 'checkbox' ? raw === 'true' : h.type === 'number' ? Number(raw) : raw;
      return { value: raw, done: isDone(h, value, TARGETS) };
    }),
    events: a && a.events.map((e) => ({ title: e.title, calendar: e.calendar, over: e.state === 'over' })),
    tasks: a && a.tasks.map((t) => ({ id: t.id, title: t.title, list: t.list, checked: t.checked, url: t.url ?? null })),
    reading: readListProperty(text, 'reading'), watching: readListProperty(text, 'watching'),
    with: whoIn(text).map((w) => w.name),
  };
}

const layout = { ...DEFAULT_ROLES, dailyFolder: 'Journal', dailyFormat: 'YYYY/MM/YYYY-MM-DD dddd [Week] WW' };
const settings = JSON.parse(notesbookFileContent({ vault: layout, habits: HABITS, language: 'en', taskLists: [{ key: 'home', note: 'Home' }] as any, apps: [{ name: 'StoryGraph', type: 'books', url: 'https://app.example/me' }] }, undefined, undefined, CHOICES));
const made = {
  settings,
  days: ['2026-12-23', '2027-01-01', '2026-02-05'].map((d) => ({ date: d, note: dailyNote(layout, d) })),
  notes: Object.entries(NOTES).map(([name, text]) => ({ name, text, reads: reads(text) })),
  // `after`: null when it's refused.
  changes: CHANGES.map((c) => ({ ...c, after: change(NOTES[c.note], c) })),
  names: ['A Film: Part 2', ' [x] / y #z ', '..hidden. ', 'long '.repeat(20), 'x'.repeat(90), 'Olá, você?'].map((title) => ({ title, name: safeName(title) })),
  tasks: ['\n', '\r\n'].flatMap((eol) => ['Buy  milk', '100%% sure', ' ', 'Pay 📅 2026-12-24'].map((title) => {
    let after: string | null = null;
    try {
      after = listAdded(LIST.join(eol), title, undefined);
    } catch {}
    return { text: LIST.join(eol), title, after };
  })),
};

test("the phone app's examples are what the notebook does", async () => {
  const text = `${JSON.stringify(made, null, 1)}\n`;
  if (process.env.UPDATE_FIXTURES) await fs.writeFile(FILE, text);
  assert.equal((await fs.readFile(FILE, 'utf8')).replace(/\r\n/g, '\n'), text);
});
