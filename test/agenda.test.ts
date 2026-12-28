// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type CalendarEvent, dayTasks, eventTitle, eventsOnce, type GoogleTask, type NoteState, eventsForDay, inlineText, markProcessed, readTicks, renderAgenda, sectionKey, showTask, userChanges } from '../src/agenda.ts';
import { localDate, taskDueDate } from '../src/dates.ts';

const today = '2026-11-30';
const task = (over: Partial<GoogleTask>): GoogleTask => ({ id: 'g1', title: 'Tarefa', status: 'needsAction', ...over });

// --- Due dates are calendar dates -------------------------------------------------

test('a due date is the date part of the Tasks API timestamp', () => {
  assert.equal(taskDueDate('2026-11-30T00:00:00.000Z'), '2026-11-30');
});

test('due dates are not shifted by the local time zone', () => {
  const saved = process.env.TZ;
  process.env.TZ = 'America/New_York'; // midnight UTC is the previous evening here
  try {
    const due = '2026-11-30T00:00:00.000Z';
    assert.equal(localDate(new Date(due)), '2026-11-29'); // the trap
    assert.equal(showTask(task({ due }), '2026-11-29', false), false); // not due yet on the 29th
    assert.equal(showTask(task({ due }), '2026-11-30', false), true);
  } finally {
    if (saved === undefined) delete process.env.TZ;
    else process.env.TZ = saved;
  }
});

test('an event that is there twice is one: the same title, start and end, in two calendars or in one', () => {
  const at = (title: string, calendar: string, from = 18, to = 19, more: Partial<CalendarEvent> = {}): CalendarEvent => ({
    title, calendar, allDay: false, start: new Date(2026, 10, 30, from), end: new Date(2026, 10, 30, to), ...more,
  });
  const allDay = (title: string, calendar: string, endDate: string): CalendarEvent => ({ title, calendar, allDay: true, startDate: today, endDate });
  const said = (events: CalendarEvent[], first?: (e: CalendarEvent) => boolean) => eventsOnce(events, first).map((e) => `${e.id ?? ''} ${e.title} · ${e.calendar}${e.note ? ` · ${e.note}` : ''}`.trim());
  assert.deepEqual(said([at('Yoga', 'personal'), at('Lunch', 'personal', 13, 14), at(' yoga ', 'personal'), at('Yoga', 'Book Club')]), ['Yoga · personal, Book Club', 'Lunch · personal']);
  // Another hour, another end, or an all-day one: another event.
  assert.equal(eventsOnce([at('Yoga', 'personal'), at('Yoga', 'personal', 20, 21), at('Yoga', 'personal', 18, 20), allDay('Yoga', 'personal', '2026-12-01'), allDay('Yoga', 'personal', '2026-12-02')]).length, 5);
  // Without a title nothing says they are the same.
  assert.equal(eventsOnce([at('', 'personal'), at(' ', 'work')]).length, 2);
  // The note of any of them; and the one asked for first, whose people are known.
  const two = [at('Yoga', 'personal', 18, 19, { id: 'a' }), at('Yoga', 'work', 18, 19, { id: 'b', note: 'Inbox/Yoga.md' })];
  assert.deepEqual(said(two), ['a Yoga · personal, work · Inbox/Yoga.md']);
  assert.deepEqual(said(two, (e) => e.id === 'b'), ['b Yoga · personal, work · Inbox/Yoga.md']);
});

test('shows open tasks due today or earlier, not later or undated', () => {
  assert.equal(showTask(task({ due: '2026-11-30T00:00:00.000Z' }), today, false), true);
  assert.equal(showTask(task({ due: '2026-11-02T00:00:00.000Z' }), today, false), true);
  assert.equal(showTask(task({ due: '2026-12-01T00:00:00.000Z' }), today, false), false);
  assert.equal(showTask(task({}), today, false), false);
  assert.equal(showTask(task({ due: '2026-11-30T00:00:00.000Z', deleted: true }), today, false), false);
});

test('completed tasks show when completed today or already listed', () => {
  const done = task({ due: '2026-11-20T00:00:00.000Z', status: 'completed', completed: '2026-11-25T10:00:00.000Z' });
  assert.equal(showTask(done, today, false), false);
  assert.equal(showTask(done, today, true), true);
  const doneToday = { ...done, completed: new Date(2026, 10, 30, 9).toISOString() };
  assert.equal(showTask(doneToday, today, false), true);
});

// --- Rendering -----------------------------------------------------------------------

const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m);
const morning = at(8);

test('in each group, the tasks done come last', () => {
  const task = (id: string, due: string, checked: boolean) => ({ id, title: id, list: 'Home', due, checked });
  const { overdue, dueToday } = dayTasks([task('a', '2026-11-27', true), task('b', '2026-11-28', false), task('c', today, true), task('d', today, false)], today);
  assert.deepEqual([overdue, dueToday].map((g) => g.map((t) => t.id)), [['b', 'a'], ['d', 'c']]);
});

test('one callout: events, then tasks with overdue ones first, each group under its heading', () => {
  const lines = renderAgenda({ language: 'pt', 
    today,
    now: morning,
    events: [
      { title: 'Reunião', calendar: 'Book Club', allDay: false, start: at(18), end: at(19, 30) },
      { title: 'Aniversário', calendar: 'Personal', allDay: true, startDate: today, endDate: '2026-12-01' },
    ],
    tasks: [
      { id: 't1', title: 'Hoje', list: 'Personal', due: today, checked: false },
      { id: 't3', title: 'Regar', list: 'Casa', due: today, checked: false, recurring: true },
      { id: 't2', title: 'Atrasada', list: 'Tech', due: '2026-11-28', checked: false },
    ],
    kept: [],
    warnings: [],
  });
  assert.deepEqual(lines, [
    '> [!calendar|day] 📅 Agenda · 2 eventos · 1 atrasada · 2 tarefas',
    '> **📅 Eventos**',
    '> - **dia todo** · Aniversário · *Personal*',
    '> - ▶ **18:00–19:30** · Reunião · *Book Club*',
    '>',
    '> <b class="nb-col">Atrasadas</b>',
    '> - [ ] Atrasada · *Tech* · 28/11 %%t2%%',
    '>',
    '> **✅ Tarefas**',
    '> - [ ] Regar · *Casa* 🔁 %%t3%%',
    '> - [ ] Hoje · *Personal* %%t1%%',
  ]);
  assert.deepEqual([...readTicks(lines)], [['t2', false], ['t3', false], ['t1', false]]);
});

test('events that are over are struck through and the next one has ▶; no line for the time now', () => {
  const events = [
    { title: 'Café', calendar: 'P', allDay: false, start: at(9), end: at(10) },
    { title: 'Almoço', calendar: 'P', allDay: false, start: at(13), end: at(14) },
    { title: 'Jantar', calendar: 'P', allDay: false, start: at(20), end: at(21) },
  ];
  const render = (now: Date) => renderAgenda({ language: 'pt',  today, now, events, tasks: [], kept: [], warnings: [] }).slice(2, 5);
  assert.deepEqual(render(at(8)), ['> - ▶ **09:00–10:00** · Café · *P*', '> - **13:00–14:00** · Almoço · *P*', '> - **20:00–21:00** · Jantar · *P*']);
  assert.deepEqual(render(at(13, 30)), [
    '> - ~~**09:00–10:00** · Café · *P*~~',
    '> - ▶ **13:00–14:00** · Almoço · *P*',
    '> - **20:00–21:00** · Jantar · *P*',
  ]);
  // The same until the next start or end: the note isn't rewritten every refresh.
  assert.deepEqual(render(at(13, 59)), render(at(13, 1)));
  assert.notDeepEqual(render(at(14)), render(at(13, 59)));
  // All over: all struck through, and no line for the time now (the note isn't a clock).
  assert.deepEqual(render(at(22)).slice(2), ['> - ~~**20:00–21:00** · Jantar · *P*~~']);
  assert.ok(!render(at(13)).some((l) => l.includes('agora')));
});

test('each column says "Nada para hoje" when empty; done tasks don\'t count; kept lines go with the tasks', () => {
  const base = { today, now: morning, kept: [], warnings: [] };
  assert.deepEqual(renderAgenda({ language: 'pt',  ...base, events: [], tasks: [] }), ['> [!calendar|day] 📅 Agenda', '> **📅 Eventos**', '> - *Nada para hoje*', '>', '> <b class="nb-col">✅ Tarefas</b>', '> - *Nada para hoje*']);
  const onlyTask = renderAgenda({ language: 'pt',  ...base, events: [], tasks: [{ id: 't1', title: 'Só isto', list: 'L', due: today, checked: true }] });
  assert.deepEqual(onlyTask.slice(3), ['>', '> <b class="nb-col">✅ Tarefas</b>', '> - [x] Só isto · *L* %%t1%%']);
  // Lines kept as they are (unsent ticks) go in the tasks callout, from either layout.
  const kept = renderAgenda({ language: 'pt',  ...base, events: [], tasks: [], kept: ['- [x] Antiga · L %%t9%%', '> - [ ] Outra · *L* %%t8%%'] });
  assert.deepEqual(kept.slice(4), ['> <b class="nb-col">✅ Tarefas</b>', '> - [x] Antiga · L %%t9%%', '> - [ ] Outra · *L* %%t8%%']);
});

test('Markdown characters in titles and names are escaped, so they show as typed', () => {
  const lines = renderAgenda({ language: 'pt', 
    today,
    now: morning,
    events: [{ title: 'Café_com_a *Ana* [[nota]] #tag', calendar: 'Book_Club', allDay: true, startDate: today, endDate: '2026-12-01' }],
    tasks: [{ id: 't7', title: 'Rever `código` ==já== ~~x~~ $5 <b> a|b \\ ^ref', list: 'Tech_*', due: today, checked: true }],
    kept: [],
    warnings: [],
  });
  assert.deepEqual(lines.filter((l) => l.startsWith('> - ')), [
    '> - **dia todo** · Café\\_com\\_a \\*Ana\\* \\[\\[nota\\]\\] \\#tag · *Book\\_Club*',
    '> - [x] Rever \\`código\\` \\=\\=já\\=\\= \\~\\~x\\~\\~ \\$5 \\<b\\> a\\|b \\\\ \\^ref · *Tech\\_\\** %%t7%%',
  ]);
});

test('escaping never touches the short ID comment, and the tick is still read', () => {
  const lines = renderAgenda({ language: 'pt', 
    today,
    now: morning,
    events: [],
    tasks: [{ id: 't12', title: 'Desconto 50%%% em *fio* %%t99%%', list: 'Lista_%%', due: today, checked: true }],
    kept: [],
    warnings: [],
  });
  assert.equal(lines.at(-1), '> - [x] Desconto 50% em \\*fio\\* %t99% · *Lista\\_%* %%t12%%');
  assert.deepEqual([...readTicks(lines)], [['t12', true]]);
});

test('ticks are read in either layout, and a tick doesn\'t change the section key', () => {
  for (const prefix of ['', '> ', '>']) {
    const lines = [`${prefix}- [x] A · L %%t1%%`, `${prefix}- [ ] B · L %%t2%%`];
    assert.deepEqual([...readTicks(lines)], [['t1', true], ['t2', false]], JSON.stringify(prefix));
    assert.equal(sectionKey(lines), sectionKey(lines.map((l) => l.replace('[x]', '[ ]'))));
  }
});

test('plain text, accents and emojis are left alone', () => {
  assert.equal(inlineText('  Reunião   da Direção 🎉 (sala 2), às 18h!  '), 'Reunião da Direção 🎉 (sala 2), às 18h!');
});

test('a status line appears only when there is something to report', () => {
  const base = { today, now: morning, events: [], tasks: [], kept: [] };
  assert.equal(renderAgenda({ language: 'pt',  ...base, warnings: [] })[0], '> [!calendar|day] 📅 Agenda');
  const withWarnings = renderAgenda({ language: 'pt',  ...base, warnings: ['a', 'b'] });
  assert.match(withWarnings[0], /^⚠️ NotesBook: a · b$/, 'at the very top, above both callouts');
  assert.equal(withWarnings[1], '> [!calendar|day] 📅 Agenda');
});

test('only events on the day are kept', () => {
  const events = eventsForDay(
    [
      { title: 'ontem', calendar: 'c', allDay: true, startDate: '2026-11-29', endDate: '2026-11-30' },
      { title: 'fim de semana', calendar: 'c', allDay: true, startDate: '2026-11-29', endDate: '2026-12-01' },
      { title: 'noite', calendar: 'c', allDay: false, start: new Date(2026, 10, 29, 22), end: new Date(2026, 10, 30, 1) },
      { title: 'amanhã', calendar: 'c', allDay: false, start: new Date(2026, 11, 1, 0), end: new Date(2026, 11, 1, 1) },
    ],
    today,
  );
  assert.deepEqual(events.map((e) => e.title), ['fim de semana', 'noite']);
});

// --- Ticks -------------------------------------------------------------------------------

const lines = (t7: boolean, t8: boolean) => [
  '- 09:00–10:00 · Reunião · Personal',
  `- [${t7 ? 'x' : ' '}] Comprar fio · Personal %%t7%%`,
  `- [${t8 ? 'x' : ' '}] Renovar domínio · Tech %%t8%%`,
];
const render = (t7: boolean, t8: boolean) => ({ key: sectionKey(lines(t7, t8)), ticks: { t7, t8 } });

test('a tick that differs from what the service wrote is a user change', () => {
  const ns: NoteState = { renders: [render(false, false)] };
  assert.deepEqual(userChanges(ns, lines(true, false)), [{ id: 't7', checked: true }]);
  assert.deepEqual(userChanges(ns, lines(false, false)), []);
});

test('without anything written before, there are no user changes', () => {
  assert.deepEqual(userChanges(undefined, lines(true, true)), []);
});

test('an older copy brought back by the vault sync is not mistaken for unticks', () => {
  // The service wrote t7 unticked, then t7 ticked (completed in Google).
  const ns: NoteState = { renders: [render(false, false), render(true, false)] };
  // The phone's older copy (t7 unticked) comes back: nothing to send.
  assert.deepEqual(userChanges(ns, lines(false, false)), []);
  // The older copy with a new tick on t8: only t8 is sent.
  assert.deepEqual(userChanges(ns, lines(false, true)), [{ id: 't8', checked: true }]);
});

test('once processed, a tick is no longer a change', () => {
  const ns: NoteState = { renders: [render(false, false)] };
  const note = lines(true, false);
  markProcessed(ns, note, { id: 't7', checked: true });
  assert.deepEqual(userChanges(ns, note), []);
});

test('an event title links to its note, or is escaped text without one', () => {
  assert.equal(eventTitle({ title: 'Jantar', note: '00 📥 Inbox/2026-12-01 Jantar.md' }), '[[00 📥 Inbox/2026-12-01 Jantar|Jantar]]');
  assert.equal(eventTitle({ title: 'a | b ]] c [[ #d' }), 'a \\| b \\]\\] c \\[\\[ \\#d');
  assert.equal(eventTitle({ title: 'a | b ]] c [[ #d', note: 'X/n.md' }), '[[X/n|a ｜ b ］］ c ［［ ＃d]]');
  assert.equal(eventTitle({ title: '  50%%  off\n hoje ', note: 'X/n.md' }), '[[X/n|50% off hoje]]');
  // A path that can't be linked as it is: plain text, as before.
  assert.equal(eventTitle({ title: 'Jantar', note: 'X/a#b.md' }), 'Jantar');
  assert.equal(eventTitle({ title: ' ', note: 'X/n.md' }), '[[X/n|(sem título)]]');
});
