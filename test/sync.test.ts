// SPDX-License-Identifier: GPL-3.0-or-later
// End-to-end refreshes against a temporary vault and a fake Google.

import { PHONE_TYPES } from '../src/habits.ts';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type CalendarEvent, type GoogleTask, sectionKey } from '../src/agenda.ts';
import { type Config } from '../src/config.ts';

import { PT_LAYOUT, PT_SLEEP_HABIT, myRoles, ptHabits } from './helpers.ts';
import type { GoogleApi } from '../src/google/api.ts';
import { AuthError, GoogleError } from '../src/google/errors.ts';
import type { Log } from '../src/log.ts';
import { type State, emptyState } from '../src/state.ts';
import { refresh } from '../src/sync.ts';
import { type LinearApi, type LinearIssue, LinearAuthError, type LinearComment, LinearError, type NewIssue } from '../src/linear.ts';
import type { DaySummary } from '../src/morning.ts';
import { noteAgenda } from '../src/notebookDay.ts';
import { VaultIO } from '../src/vault/io.ts';
import { dailyNotePath, dailyTemplatePath, habitsNotePath, phoneDataPath, phoneLogPath, trainingLogPath } from '../src/vault/layout.ts';
import { addDays } from '../src/dates.ts';

const TEMPLATE = `---
ler: false
agua: 0
treino: false
passos: 0
nivel_atividade: 0
humor: ${''}
---
%% vault-sync:start agenda %%
%% vault-sync:end agenda %%

## Humor do dia

## O que fiz
## Com quem
## Como me senti
`;

class FakeGoogle implements GoogleApi {
  events_: Omit<CalendarEvent, 'calendar'>[] = [];
  tasks_: GoogleTask[] = [];
  signedOut = false;
  failWrites = false;
  sent: string[] = [];

  private check(account: string) {
    if (this.signedOut) throw new AuthError(account, 'signed out');
  }
  async events(account: string) {
    this.check(account);
    return this.events_;
  }
  async taskLists(account: string) {
    this.check(account);
    return [{ id: 'L1', title: 'Personal' }];
  }
  async tasks(account: string) {
    this.check(account);
    return structuredClone(this.tasks_);
  }
  async setTaskDone(account: string, _list: string, taskId: string, done: boolean) {
    this.check(account);
    if (this.failWrites) throw new GoogleError(503, 'unavailable');
    this.sent.push(`${taskId}:${done}`);
    const t = this.tasks_.find((x) => x.id === taskId)!;
    t.status = done ? 'completed' : 'needsAction';
    t.completed = done ? new Date(2026, 10, 30, 9).toISOString() : undefined;
  }
  // Feature 2 is tested in eventNotes.test.ts; here the calendar is set to "ignore".
  async upcomingEvents() {
    return [];
  }
  async insertEvent(): Promise<never> {
    throw new Error('not used');
  }
  async changeEvent(): Promise<never> {
    throw new Error('not used');
  }
  async deleteEvent(): Promise<never> {
    throw new Error('not used');
  }
  async getEvent() {
    return null;
  }
  async series() {
    return null;
  }
  // Feature 3 is tested in tasks.test.ts.
  async getTask() {
    return null;
  }
  async insertTask(): Promise<never> {
    throw new Error('not used');
  }
  async patchTask() {}
  async deleteTask() {}
}

class FakeLinear implements LinearApi {
  issues_: LinearIssue[] = [];
  refused = false;
  offline = false;
  sent: string[] = [];
  async viewer() {
    return { name: 'Pat', email: 'pat@example.test', organization: 'Example' };
  }
  async issues() {
    if (this.refused) throw new LinearAuthError('refused');
    if (this.offline) throw new LinearError("Linear can't be reached");
    return structuredClone(this.issues_);
  }
  async withOthers(): Promise<LinearIssue[]> {
    return [];
  }
  async byId(ids: string[] = []): Promise<LinearIssue[]> {
    return structuredClone(this.issues_.filter((i) => ids.includes(i.id)));
  }
  async states() {
    return [];
  }
  async setState() {}
  async texts() {
    return new Map();
  }
  async describe() {
    return '';
  }
  async comment(): Promise<LinearComment> {
    throw new Error('not here');
  }
  async change() {}
  teams = [{ id: 'team1', key: 'ENG', name: 'Engineering' }];
  async me() {
    if (this.offline) throw new LinearError("Linear can't be reached");
    return { id: 'me', teams: this.teams };
  }
  made: NewIssue[] = [];
  /** Its answer is lost, once. */
  loses = false;
  async create(n: NewIssue) {
    if (this.offline) throw new LinearError("Linear can't be reached");
    if (n.title === 'Bad') throw new LinearError('no', 400);
    let i = this.made.findIndex((x) => x.id === n.id);
    if (i < 0) {
      i = this.made.push(n) - 1;
      this.issues_.push(issue(n.id, `ENG-${50 + i}`, n.title, { dueDate: n.dueDate ?? null, assignee: n.assigneeId === 'me' ? 'Pat' : n.assigneeId }));
    }
    if (this.loses) {
      this.loses = false;
      throw new LinearError('lost');
    }
    return this.issues_.find((x) => x.id === n.id)!;
  }
  async people() {
    if (this.offline) throw new LinearError("Linear can't be reached");
    return [{ id: 'p1', name: 'Ana Silva', displayName: 'ana' }, { id: 'p2', name: 'Rui Costa', displayName: 'rui' }, { id: 'p3', name: 'Rui Pires', displayName: 'rpires' }];
  }
  async assign(id: string, person: string) {
    this.sent.push(`${id}>${person}`);
    this.issues_ = this.issues_.filter((i) => i.id !== id);
  }
  async projects() {
    return [];
  }
  async project() {
    return [];
  }
  async setDone(issueId: string, _team: string, done: boolean) {
    if (this.refused) throw new LinearAuthError('refused');
    this.sent.push(`${issueId}:${done}`);
    const i = this.issues_.find((x) => x.id === issueId)!;
    i.stateType = done ? 'completed' : 'unstarted';
    i.completedAt = done ? new Date(2026, 10, 30, 9).toISOString() : null;
  }
}

const issue = (id: string, identifier: string, title: string, over: Partial<LinearIssue> = {}): LinearIssue => ({
  id, identifier, title, url: `https://linear.app/example/issue/${identifier}/x`, dueDate: null, stateType: 'unstarted',
  stateName: 'Todo', assignee: 'Pat', teamId: 'team1', teamKey: 'ENG', completedAt: null, canceledAt: null, priority: 0, ...over,
});

/** How an issue's line begins. */
const linked = (id: string) => `[${id}](https://linear.app/example/issue/${id}/x)`;

/** The month's training note (the default path). */
const trainingLog = (month: string) => trainingLogPath(config, month);
/** Where things are before `config` is made (in beforeEach). */
const mine = () => ({ vaultPath: vault, vault: myRoles() });
const quietLog: Log = { info() {}, warn() {} };
const TODAY = '2026-11-30';

let vault: string;
let config: Config;
let google: FakeGoogle;
let linear: FakeLinear | null;
let state: State;
let now: Date;

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
  await fs.mkdir(path.dirname(dailyTemplatePath(mine())), { recursive: true });
  await fs.writeFile(dailyTemplatePath(mine()), TEMPLATE);
  await fs.mkdir(path.dirname(habitsNotePath(mine())), { recursive: true });
  await fs.writeFile(habitsNotePath(mine()), '---\nobjetivo_ativo: 6100\nobjetivo_power: 8400\n---\n# Hábitos\n');
  config = {
    vaultPath: vault,
    stateDir: path.join(vault, '.state'),
    oauth: { clientId: 'x', clientSecret: 'y' },
    accounts: [{ key: 'personal', taskSync: true, calendars: [{ id: 'primary', name: 'Personal', agenda: true, notes: { kind: 'ignore' } }] }],
    refreshMinutes: 5,
    tickLookbackDays: 14,
    treinoLookbackDays: 7,
    habits: ptHabits(),
    vault: myRoles(),
    eventWindowDays: 14,
    seriesListDays: 56,
    tray: false,
    phoneStaleHours: 12,
    phoneFilesStaleHours: 6,
    apkFolder: path.join(os.tmpdir(), 'notesbook-os-apk'),
    vaultSync: 'syncthing',
    syncCommand: '',
    notebook: false, notesIn: 'notesbook', openIn: 'window',
    theme: 'system',
    taskLists: [],
    apps: [],
    tmdbKey: '',
    igdbKey: '',
    notifications: { off: [], balloons: true },
    language: 'pt' as const,
  };
  google = new FakeGoogle();
  linear = null;
  google.tasks_ = [
    { id: 'a', title: 'Comprar fio', status: 'needsAction', due: '2026-11-30T00:00:00.000Z' },
    { id: 'b', title: 'Renovar domínio', status: 'needsAction', due: '2026-11-27T00:00:00.000Z' },
    { id: 'c', title: 'Para amanhã', status: 'needsAction', due: '2026-12-01T00:00:00.000Z' },
  ];
  google.events_ = [{ title: 'Reunião', allDay: false, start: new Date(2026, 10, 30, 18), end: new Date(2026, 10, 30, 19) }];
  state = emptyState();
  now = new Date(2026, 10, 30, 8, 0);
});

afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

async function run(dryRun = false): Promise<VaultIO> {
  const io = new VaultIO(dryRun, () => {});
  await refresh({ config, google, linear, state, io, log: quietLog, now });
  return io;
}

const notePath = (date = TODAY) => dailyNotePath(config, date);
const read = (date = TODAY) => fs.readFile(notePath(date), 'utf8');
async function tick(title: string, date = TODAY, on = true) {
  const text = await read(date);
  const from = on ? `- [ ] ${title}` : `- [x] ${title}`;
  assert.ok(text.includes(from), `line for ${title} not found`);
  await fs.writeFile(notePath(date), text.replace(from, on ? `- [x] ${title}` : `- [ ] ${title}`));
}

test("creates today's note from the template and fills the agenda", async () => {
  await run();
  const text = await read();
  assert.ok(text.startsWith('---\nler: false\nagua: 0\ntreino: false\npassos: 0\nnivel_atividade: 0\nhumor: \n---\n%% vault-sync:start agenda %%\n'));
  assert.ok(text.includes('> - ▶ **18:00–19:00** · Reunião · *Personal*\n'));
  assert.ok(text.includes('> - [ ] Renovar domínio · *Personal* · 27/11 %%t'));
  assert.ok(text.includes('> - [ ] Comprar fio · *Personal* %%t'));
  assert.ok(!text.includes('Para amanhã'));
  assert.ok(text.indexOf('Renovar domínio') < text.indexOf('Comprar fio'), 'overdue first');
  assert.ok(text.endsWith('%% vault-sync:end agenda %%\n\n## Humor do dia\n\n## O que fiz\n## Com quem\n## Como me senti\n'));
});

/** Adds a link to today's note's `making` list, as you'd write it. */
async function listMaking(name: string) {
  const text = await read();
  await fs.writeFile(notePath(), text.replace(/\n---\n/, `\nmaking:\n  - "[[${name}]]"\n---\n`));
}

test("today's agenda shows the projects the day lists, in progress, and follows their changes", async () => {
  const project = path.join(vault, 'Projects', 'Cachecol.md');
  await fs.mkdir(path.dirname(project), { recursive: true });
  await fs.writeFile(project, '---\nstatus: in progress\n---\n## Where I left off\nVolta: 12\n');
  await run();
  assert.ok(!(await read()).includes('Em curso'), 'in progress, but not in the day\'s lists: not shown');
  await listMaking('Cachecol');
  await run();
  assert.ok((await read()).includes('> [!quote|progress small] ⏳ Em curso · 1\n> |  |\n> |:-:|\n> | 🧶<br>**[[Projects/Cachecol\\|Cachecol]]**<br>*a fazer* |\n>\n> 🧶 **[[Projects/Cachecol|Cachecol]]**\n> - Volta: 12\n'));
  await fs.writeFile(project, '---\nstatus: finished\n---\n');
  await run();
  assert.ok(!(await read()).includes('Em curso'), 'a finished project leaves the agenda');
});

test('writes nothing when nothing changed', async () => {
  await run();
  const io = await run();
  assert.equal(io.writes, 0);
});

test('never creates notes for other days', async () => {
  await run();
  const dir = path.dirname(notePath());
  assert.deepEqual(await fs.readdir(dir), [`${TODAY}.md`]);
});

test('never changes anything outside the markers', async () => {
  await run();
  const mine = (await read()).replace('## O que fiz\n', '## O que fiz\nFui ao ginásio.\n').replace('ler: false', 'ler: true');
  await fs.writeFile(notePath(), mine);
  google.tasks_.push({ id: 'd', title: 'Nova', status: 'needsAction', due: '2026-11-30T00:00:00.000Z' });
  await run();
  const text = await read();
  assert.ok(text.includes('> - [ ] Nova · *Personal*'));
  assert.ok(text.includes('## O que fiz\nFui ao ginásio.\n'));
  assert.ok(text.includes('ler: true'));
});

test('a tick in the note is sent to Google and stays ticked', async () => {
  await run();
  await tick('Comprar fio');
  await run();
  assert.deepEqual(google.sent, ['a:true']);
  assert.ok((await read()).includes('- [x] Comprar fio'));
  await run();
  assert.deepEqual(google.sent, ['a:true'], 'sent once');
});

test('unticking reopens the task in Google', async () => {
  await run();
  await tick('Comprar fio');
  await run();
  await tick('Comprar fio', TODAY, false);
  await run();
  assert.deepEqual(google.sent, ['a:true', 'a:false']);
  assert.ok((await read()).includes('- [ ] Comprar fio'));
});

test('a tick that fails to send is never overwritten, and is reported until sent', async () => {
  await run();
  await tick('Comprar fio');
  google.failWrites = true;
  google.tasks_.push({ id: 'd', title: 'Nova', status: 'needsAction', due: '2026-11-30T00:00:00.000Z' });
  await run();
  let text = await read();
  assert.ok(text.includes('- [x] Comprar fio'), 'tick kept');
  assert.ok(text.includes('- [ ] Nova'), 'rest of the agenda refreshed');
  assert.match(text, /⚠️ NotesBook: 1 marcação por enviar ao Google/);

  await run(); // still failing: still kept
  assert.ok((await read()).includes('- [x] Comprar fio'));

  google.failWrites = false;
  await run();
  text = await read();
  assert.deepEqual(google.sent, ['a:true']);
  assert.ok(text.includes('- [x] Comprar fio'));
  assert.ok(!text.includes('⚠️'), 'status line gone');
});

test('a tick from the phone arriving after a refresh is still sent', async () => {
  await run();
  const phoneCopy = (await read()).replace('- [ ] Comprar fio', '- [x] Comprar fio');
  google.tasks_.push({ id: 'd', title: 'Nova', status: 'needsAction', due: '2026-11-30T00:00:00.000Z' });
  await run(); // the PC refreshes first (adds "Nova")
  await fs.writeFile(notePath(), phoneCopy); // then the vault's sync brings the phone's older copy, with the tick
  await run();
  assert.deepEqual(google.sent, ['a:true']);
  const text = await read();
  assert.ok(text.includes('- [x] Comprar fio'));
  assert.ok(text.includes('- [ ] Nova'));
});

test('an older copy from the vault sync does not reopen a task completed in Google', async () => {
  await run();
  const old = await read();
  google.tasks_[0].status = 'completed';
  google.tasks_[0].completed = new Date(2026, 10, 30, 9).toISOString();
  await run();
  assert.ok((await read()).includes('- [x] Comprar fio'));
  await fs.writeFile(notePath(), old); // stale copy: "Comprar fio" unticked
  await run();
  assert.deepEqual(google.sent, []);
  assert.ok((await read()).includes('- [x] Comprar fio'));
});

test('a task completed in Google shows as ticked', async () => {
  await run();
  google.tasks_[1].status = 'completed';
  google.tasks_[1].completed = '2026-11-30T09:00:00.000Z';
  await run();
  assert.ok((await read()).includes('- [x] Renovar domínio'));
  assert.deepEqual(google.sent, []);
});

test("ticks in a past day's note are sent, but that note's agenda is not refreshed", async () => {
  now = new Date(2026, 10, 29, 8, 0);
  await run();
  const yesterday = '2026-11-29';
  now = new Date(2026, 10, 30, 8, 0);
  await run();
  await tick('Renovar domínio', yesterday);
  const before = await read(yesterday);
  google.tasks_.push({ id: 'd', title: 'Nova', status: 'needsAction', due: '2026-11-29T00:00:00.000Z' });
  await run();
  assert.deepEqual(google.sent, ['b:true']);
  assert.equal(await read(yesterday), before, 'past note untouched');
  assert.ok((await read()).includes('- [x] Renovar domínio'), "today's note shows it ticked");
  await run();
  assert.deepEqual(google.sent, ['b:true'], 'sent once');
});

test('a filled-in humor (a manual habit) and the "Humor do dia" section are never touched', async () => {
  await run();
  const mine = (await read())
    .replace('humor: \n', 'humor: "[[Calma]]"\n')
    .replace('## Humor do dia\n', '## Humor do dia\nUm dia calmo.\n');
  await fs.writeFile(notePath(), mine);

  // Give the service something to write in the same note: treino and the agenda.
  const logFile = trainingLog('2026-11');
  await fs.mkdir(path.dirname(logFile), { recursive: true });
  await fs.writeFile(logFile, '### 2026-11-30 · Rotina A\n');
  google.tasks_.push({ id: 'd', title: 'Nova', status: 'needsAction', due: '2026-11-30T00:00:00.000Z' });
  await run();

  const text = await read();
  assert.match(text, /^treino: true$/m);
  assert.ok(text.includes('> - [ ] Nova · *Personal*'));
  assert.match(text, /^humor: "\[\[Calma\]\]"$/m);
  // Apart from the treino line and the agenda section, the note is byte for byte what I wrote.
  const mineOnly = (t: string) =>
    t.replace(/^treino: .*$/m, '').replace(/%% vault-sync:start agenda %%[\s\S]*%% vault-sync:end agenda %%/, '');
  assert.equal(mineOnly(text), mineOnly(mine));
});

// --- Derived habits from the phone file -------------------------------------------------------

async function writeFileIn(file: string, content: string) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content);
}
const phoneFile = () => phoneLogPath(config, '2026-11');
const habitsFile = () => habitsNotePath(config);
const prop = (text: string, key: string) => new RegExp(`^${key}: (.*)$`, 'm').exec(text)?.[1];

test('passos and nivel_atividade come from the phone file; treino from its workouts', async () => {
  await run();
  await writeFileIn(phoneFile(), '### 2026-11-30\n- Passos: 8400\n');
  await run();
  let text = await read();
  assert.equal(prop(text, 'passos'), '8400');
  assert.equal(prop(text, 'nivel_atividade'), '2');
  assert.equal(prop(text, 'treino'), 'false', 'steps alone are not a workout');

  await writeFileIn(phoneFile(), '### 2026-11-30\n- Passos: 2300\n- 18:00–19:00 · Treino de força · Hevy · 60 min\n');
  await run();
  text = await read();
  assert.equal(prop(text, 'treino'), 'true', 'a workout with low steps');
  assert.equal(prop(text, 'passos'), '2300');
  assert.equal(prop(text, 'nivel_atividade'), '0');
});

test('the goals in Hábitos.md override the settings', async () => {
  await run();
  await writeFileIn(habitsFile(), '---\nobjetivo_ativo: 2000\nobjetivo_power: 3000\n---\n# Hábitos\n');
  await writeFileIn(phoneFile(), '### 2026-11-30\n- Passos: 2500\n');
  await run();
  const text = await read();
  assert.equal(prop(text, 'nivel_atividade'), '1');
  assert.ok(!text.includes('⚠️'), 'no warning with valid goals');
});

test('the habits note is wherever the habitsNote setting says, and is named in warnings', async () => {
  config.vault.habitsNote = '60 Outros/Os meus hábitos.md';
  await run();
  await writeFileIn(habitsNotePath(config), '---\nobjetivo_ativo: 2000\nobjetivo_power: 3000\n---\n# Hábitos\n');
  await writeFileIn(phoneFile(), '### 2026-11-30\n- Passos: 3500\n');
  await run();
  let text = await read();
  assert.equal(prop(text, 'nivel_atividade'), '2', 'goals read from the configured note, not the default one');
  assert.ok(!text.includes('⚠️'));

  await fs.rm(habitsNotePath(config));
  await run();
  text = await read();
  assert.match(text, /⚠️ NotesBook: Os meus hábitos\.md não encontrado/);
  assert.equal(prop(text, 'nivel_atividade'), '0', 'settings goals 6100/8400');
});

test('without valid goals in Hábitos.md, the settings are used and the status line says so', async () => {
  await run();
  await writeFileIn(habitsFile(), '---\nobjetivo_ativo: muitos\nobjetivo_power: 8400\n---\n# Hábitos\n');
  await writeFileIn(phoneFile(), '### 2026-11-30\n- Passos: 6100\n');
  await run();
  let text = await read();
  assert.equal(prop(text, 'nivel_atividade'), '1', 'settings goal 6100');
  assert.match(text, /⚠️ NotesBook: objetivo_ativo inválido \("muitos"\) em 📉 Hábitos\.md; a usar 6100/);

  await fs.rm(habitsFile());
  await run();
  text = await read();
  assert.match(text, /⚠️ NotesBook: 📉 Hábitos\.md não encontrado/);
});

test('steps arriving late update the past days, within 7 days', async () => {
  for (const day of [22, 23, 29, 30]) {
    now = new Date(2026, 10, day, 8, 0);
    await run();
  }
  await writeFileIn(phoneFile(), '### 2026-11-29\n- Passos: 7000\n### 2026-11-23\n- Passos: 9000\n### 2026-11-22\n- Passos: 9000\n');
  await run();
  assert.equal(prop(await read('2026-11-29'), 'passos'), '7000');
  assert.equal(prop(await read('2026-11-23'), 'passos'), '9000', '7 days back');
  assert.equal(prop(await read('2026-11-22'), 'passos'), '0', '8 days back: left alone');
});

test('derived lines missing from a note are never added', async () => {
  await run();
  const mine = (await read()).replace('treino: false\npassos: 0\nnivel_atividade: 0\n', '');
  await fs.writeFile(notePath(), mine);
  await writeFileIn(phoneFile(), '### 2026-11-30\n- Passos: 9000\n- 18:00–19:00 · Corrida · Samsung Health · 60 min\n');
  await run();
  const text = await read();
  assert.equal(prop(text, 'treino'), undefined);
  assert.equal(prop(text, 'passos'), undefined);
  assert.equal(prop(text, 'nivel_atividade'), undefined);
  assert.equal(text.slice(0, text.indexOf('%% vault-sync:start')), mine.slice(0, mine.indexOf('%% vault-sync:start')));
});

test('sono comes from its own monthly phone file; a typed-over value moves to sono_manual', async () => {
  config.habits = [...ptHabits(), PT_SLEEP_HABIT];
  await run();
  await fs.writeFile(notePath(), (await read()).replace('humor: \n', 'humor: \nsono: \nsono_manual: \nsono_nivel: \n'));
  const sleepFile = phoneDataPath(config, PHONE_TYPES.sleep.label, '2026-11');
  await writeFileIn(sleepFile, '- 2026-11-30 · duration 6.5 h\n- 2026-11-29 · no data\n');
  await run();
  let text = await read();
  assert.equal(prop(text, 'sono'), '6.5');
  assert.equal(prop(text, 'sono_nivel'), '0', 'between pouco and bom');
  assert.match(text, /⚠️ NotesBook: sono_pouco em falta/, 'thresholds missing from the habits note: defaults, with a warning');

  // Typed over the service's value: kept, as the manual value, and the highest wins.
  await fs.writeFile(notePath(), text.replace('sono: 6.5', 'sono: 8'));
  await run();
  text = await read();
  assert.equal(prop(text, 'sono_manual'), '8');
  assert.equal(prop(text, 'sono'), '8');
  assert.equal(prop(text, 'sono_nivel'), '2');
  assert.match(text, /sono escrito à mão em 2026-11-30: movido para sono_manual/);
});

test("a habit value the note had no property for isn't remembered: when the property comes later, its value isn't taken as typed by hand", async () => {
  await writeFileIn(phoneFile(), '### 2026-11-30\n- Passos: 9000\n- 18:00–19:00 · Corrida · Samsung Health · 60 min\n');
  // The note is there, without the habits' properties (as an empty note, before it's filled from the template).
  await writeFileIn(notePath(), '---\nhumor: \n---\n');
  await run();
  assert.equal(prop(await read(), 'passos'), undefined);

  // Then the properties come, with the template's starting values.
  await fs.writeFile(notePath(), '---\ntreino: false\npassos: 0\nnivel_atividade: 0\nhumor: \n---\n');
  await run();
  const text = await read();
  assert.equal(prop(text, 'passos'), '9000');
  assert.equal(prop(text, 'treino'), 'true');
  assert.equal(prop(text, 'passos_manual'), undefined);
  assert.equal(prop(text, 'treino_manual'), undefined);
  assert.deepEqual(state.lastWarnings.filter((w) => w.includes('escrito à mão')), []);
});

test('the phone file and my training log are only read, never written', async () => {
  const phone = '### 2026-11-30\n- Passos: 9000\n';
  const training = '### 2026-11-30 · Rotina A\n';
  await writeFileIn(phoneFile(), phone);
  await writeFileIn(trainingLog('2026-11'), training);
  const before = [(await fs.stat(phoneFile())).mtimeMs, (await fs.stat(trainingLog('2026-11'))).mtimeMs];
  await run();
  await run();
  assert.equal(await fs.readFile(phoneFile(), 'utf8'), phone);
  assert.equal(await fs.readFile(trainingLog('2026-11'), 'utf8'), training);
  assert.deepEqual([(await fs.stat(phoneFile())).mtimeMs, (await fs.stat(trainingLog('2026-11'))).mtimeMs], before);
});

test('a garbled phone file does not stop the refresh', async () => {
  await writeFileIn(phoneFile(), '\u0000\u0001### 2026-11-30\n- Passos: lots\n###\n- \n');
  await run();
  const text = await read();
  assert.ok(text.includes('- [ ] Comprar fio'), 'agenda still filled');
  assert.equal(prop(text, 'passos'), '0');
});

test('treino follows the training log, for today and the past few days', async () => {
  now = new Date(2026, 10, 29, 8, 0);
  await run();
  now = new Date(2026, 10, 30, 8, 0);
  await run();
  const logFile = trainingLog('2026-11');
  await fs.mkdir(path.dirname(logFile), { recursive: true });
  await fs.writeFile(logFile, '# Treinos\n\n### 2026-11-29 · Rotina A\nBom.\n');
  await run();
  assert.match(await read('2026-11-29'), /^treino: true$/m);
  assert.match(await read(), /^treino: false$/m);

  await fs.writeFile(logFile, '# Treinos\n');
  await run();
  assert.match(await read('2026-11-29'), /^treino: false$/m);
});

test('an account that must sign in again is reported, and its task lines are kept', async () => {
  await run();
  google.signedOut = true;
  await run();
  const text = await read();
  assert.match(text, /⚠️ NotesBook: conta "personal" precisa de iniciar sessão \(npm run auth -- personal\)/);
  assert.ok(text.includes('- [ ] Comprar fio'));
  assert.ok(text.includes('- [ ] Renovar domínio'));
});

test("if Google cannot be reached, the agenda keeps its events and tasks and says since when", async () => {
  await run();
  const before = await read();
  const offline = async () => {
    throw new TypeError('fetch failed');
  };
  const events = google.events;
  google.events = offline;
  google.failWrites = true;
  await tick('Comprar fio');
  now = new Date(2026, 10, 30, 11, 1);
  const report = { warnings: [] as string[], needsSignIn: [] as string[], offline: false };
  await refresh({ config, google, state, io: new VaultIO(false, () => {}), log: quietLog, now, report });
  assert.equal(report.offline, true, 'the service is told to try again sooner');
  const offlineText = await read();
  assert.match(offlineText, /⚠️ NotesBook: .*sem ligação ao Google desde 11:01: eventos e tarefas podem estar desatualizados/);
  assert.ok(offlineText.includes('> - ▶ **18:00–19:00** · Reunião · *Personal*'), 'events kept');
  assert.ok(offlineText.includes('> - [x] Comprar fio'), 'the tick made meanwhile kept');
  assert.equal(offlineText.replace(/^⚠️ NotesBook: .*\n/m, '').replace('- [x] Comprar fio', '- [ ] Comprar fio'), before);

  // Still offline a minute later: the same "since", so the note doesn't change.
  now = new Date(2026, 10, 30, 11, 2);
  const io = await run();
  assert.equal(io.writes, 0);

  // Back online: the tick is sent, and the line goes.
  google.events = events;
  google.failWrites = false;
  now = new Date(2026, 10, 30, 11, 7);
  await run();
  assert.ok(google.sent.some((s) => s.endsWith(':true')), 'the tick reached Google');
  const after = await read();
  assert.ok(!after.includes('sem ligação'));
  assert.ok(after.includes('> - [x] Comprar fio'));
  assert.equal(state.googleOfflineSince, undefined);
});

test('without Google, the projects in progress are still brought up to date', async () => {
  await run();
  google.events = async () => {
    throw new TypeError('fetch failed');
  };
  const project = path.join(vault, 'Projects', 'Cachecol.md');
  await fs.mkdir(path.dirname(project), { recursive: true });
  await fs.writeFile(project, '---\nstatus: in progress\n---\n');
  await listMaking('Cachecol');
  await run();
  assert.ok((await read()).includes('> [!quote|progress small] ⏳ Em curso · 1\n> |  |\n> |:-:|\n> | 🧶<br>'));
  await fs.writeFile(project, '---\nstatus: finished\n---\n');
  await run();
  assert.ok(!(await read()).includes('Em curso'));
});

test('conflict copies are reported and left alone', async () => {
  await run();
  const copy = path.join(path.dirname(notePath()), `${TODAY}-DESKTOP-PC.md`);
  await fs.writeFile(copy, 'cópia');
  await run();
  assert.match(await read(), /⚠️ NotesBook: cópia de conflito: 2026-11-30-DESKTOP-PC\.md/);
  assert.equal(await fs.readFile(copy, 'utf8'), 'cópia');
});

test("Syncthing's conflict copies are reported too; other notes named after the day aren't", async () => {
  await run();
  const dir = path.dirname(notePath());
  await fs.writeFile(path.join(dir, `${TODAY}.sync-conflict-20261130-142501-ABCDEFG.md`), 'cópia');
  await fs.writeFile(path.join(dir, `${TODAY} Dentista.md`), 'nota');
  await fs.writeFile(path.join(dir, `${TODAY}.sync-conflict-ontem.md`), 'nota');
  await run();
  const text = await read();
  assert.match(text, /⚠️ NotesBook: cópia de conflito: 2026-11-30\.sync-conflict-20261130-142501-ABCDEFG\.md/);
  assert.ok(!text.includes('Dentista') && !text.includes('ontem'));
});

test('with Git, a daily note left with conflict markers is reported (and not with another vault sync)', async () => {
  const yesterday = '2026-11-29';
  await fs.mkdir(path.dirname(notePath(yesterday)), { recursive: true });
  await fs.writeFile(notePath(yesterday), '---\nler: false\n---\n<<<<<<< HEAD\nno PC\n=======\nno telemóvel\n>>>>>>> origin/main\n');
  await run();
  assert.ok(!(await read()).includes('conflito do Git'), 'Syncthing: not looked for');
  config.vaultSync = 'git';
  await run();
  assert.match(await read(), /⚠️ NotesBook: conflito do Git por resolver em 2026-11-29\.md/);
  await fs.writeFile(notePath(yesterday), '---\nler: false\n---\nno PC e no telemóvel\n');
  await run();
  assert.ok(!(await read()).includes('conflito do Git'), 'resolved: the warning goes');
});

for (const phoneKept of [true, false]) {
  test(`a conflict copy of the day's note is joined with it, the sync having kept the ${phoneKept ? "phone's" : "PC's"}: nothing lost, nothing taken as typed`, async () => {
    const walked = (n: number) => writeFileIn(phoneFile(), `### 2026-11-30\n- Passos: ${n}\n`);
    const copyName = `${TODAY}.sync-conflict-20261130-142501-ABCDEFG.md`;
    const copy = path.join(path.dirname(notePath()), copyName);
    await run();
    await walked(190);
    await run();
    const before = await read();
    assert.equal(prop(before, 'passos'), '190');
    const onPhone = before.replace(/^agua: 0$/m, 'agua: 2').replace('- [ ] ', '- [x] ').replace('## O que fiz\n', '## O que fiz\nUma linha do telemóvel\n');
    await walked(1948);
    await run();
    const onPc = await read();
    await fs.writeFile(notePath(), phoneKept ? onPhone : onPc);
    await fs.writeFile(copy, phoneKept ? onPc : onPhone);
    await run();
    const text = await read();
    assert.equal(prop(text, 'agua'), '2');
    assert.equal(prop(text, 'passos'), '1948');
    assert.ok(!text.includes('passos_manual'), text);
    assert.equal(text.split('Uma linha do telemóvel').length, 2);
    assert.equal(google.sent.length, 1, 'the tick reaches Google');
    assert.ok(!text.includes('⚠️ NotesBook'), text);
    assert.deepEqual((await fs.readdir(path.dirname(copy))).filter((n) => n.includes('conflict')), [], 'the copy left the vault');
    assert.ok((await fs.readdir(path.join(config.stateDir, 'conflict-copies'))).includes(copyName));
  });
}

for (const phoneKept of [true, false]) {
  test(`the phone and the PC each made today's note, the sync having kept the ${phoneKept ? "phone's" : "PC's"}: one note, with what was written on both`, async () => {
    const copy = path.join(path.dirname(notePath()), `${TODAY}.sync-conflict-20261130-142501-ABCDEFG.md`);
    await run();
    const made = JSON.parse(JSON.stringify(state.dayMade))[TODAY][0] as string;
    const write = (text: string, line: string) => text.replace('## O que fiz\n', `## O que fiz\n${line}\n`);
    await fs.writeFile(notePath(), write(await read(), 'Uma linha do PC'));
    await run();
    const onPc = await read();
    const onPhone = write(made, 'Uma linha do telemóvel').replace(/^agua: 0$/m, 'agua: 2');
    await fs.writeFile(notePath(), phoneKept ? onPhone : onPc);
    await fs.writeFile(copy, phoneKept ? onPc : onPhone);
    await run();
    const text = await read();
    for (const line of ['Uma linha do PC', 'Uma linha do telemóvel']) assert.equal(text.split(line).length, 2, text);
    assert.equal(prop(text, 'agua'), '2');
    assert.ok(!text.includes('⚠️ NotesBook'), text);
    await assert.rejects(fs.access(copy));
    const settled = await read();
    await run();
    assert.equal(await read(), settled);
  });
}

test("today's note is not created while a conflict copy of it exists", async () => {
  const copy = path.join(path.dirname(notePath()), `${TODAY}-DESKTOP-PC.md`);
  await fs.mkdir(path.dirname(copy), { recursive: true });
  await fs.writeFile(copy, 'feita no telemóvel');
  await run();
  await assert.rejects(read());
  assert.equal(await fs.readFile(copy, 'utf8'), 'feita no telemóvel');
});

test("a note named after the day isn't a conflict copy: today's note is still created, with no warning", async () => {
  const other = path.join(path.dirname(notePath()), `${TODAY} 🦷 Dentista.md`);
  await fs.mkdir(path.dirname(other), { recursive: true });
  await fs.writeFile(other, 'consulta');
  await run();
  const text = await read();
  assert.ok(text.includes('%% vault-sync:start agenda %%'));
  assert.ok(!text.includes('cópia de conflito'));
  assert.equal(await fs.readFile(other, 'utf8'), 'consulta');
});

test("an empty today's note is filled from the template; one with anything in it is left alone", async () => {
  await fs.mkdir(path.dirname(notePath()), { recursive: true });
  await fs.writeFile(notePath(), '');
  await run();
  const text = await read();
  assert.ok(text.startsWith('---\nler: false\n'));
  assert.ok(text.includes('> - ▶ **18:00–19:00** · Reunião · *Personal*\n'));

  await fs.writeFile(notePath(), 'Escrito à mão.\n');
  await run();
  assert.equal(await read(), 'Escrito à mão.\n');
});

test('dry run writes nothing and sends nothing', async () => {
  const io1 = await run(true);
  assert.ok(io1.writes > 0);
  await assert.rejects(read(), 'note not created');

  await run();
  await tick('Comprar fio');
  const before = await read();
  const stateBefore = JSON.stringify(state);
  await run(true);
  assert.deepEqual(google.sent, []);
  assert.equal(await read(), before);
  assert.equal(JSON.stringify(state), stateBefore);
});

// --- The agenda's layout: events and tasks in two callouts ------------------------------------

const agendaOf = (text: string) => text.split('%% vault-sync:start agenda %%\n')[1].split('%% vault-sync:end agenda %%')[0];

test("today's agenda: events in the 📅 Agenda callout, tasks in ✅ Tarefas, the status line above both", async () => {
  await run();
  await tick('Comprar fio');
  google.failWrites = true;
  await run(); // the tick can't be sent: a status line
  const lines = agendaOf(await read()).split('\n');
  assert.deepEqual(lines.map((l) => l.replace(/%%t\d+%%/, '%%tN%%')), [
    '⚠️ NotesBook: 1 marcação por enviar ao Google',
    '> [!calendar|day] 📅 Agenda · 1 evento · 1 atrasada',
    '> **📅 Eventos**',
    '> - ▶ **18:00–19:00** · Reunião · *Personal*',
    '>',
    '> <b class="nb-col">Atrasadas</b>',
    '> - [ ] Renovar domínio · *Personal* · 27/11 %%tN%%',
    '>',
    '> **✅ Tarefas**',
    '> - [x] Comprar fio · *Personal* %%tN%%',
    '',
  ]);
});

test('a calendar not shown in the agenda: its events are left out', async () => {
  config.accounts[0].calendars[0].agenda = false;
  await run();
  const agenda = agendaOf(await read());
  assert.ok(!agenda.includes('Reunião'), agenda);
  assert.ok(agenda.startsWith('> [!calendar|day] 📅 Agenda · 1 atrasada · 1 tarefa\n> **📅 Eventos**\n> - *Nada para hoje*'), agenda);
});

test('a day with no events and no tasks: each column says "Nada para hoje"', async () => {
  google.events_ = [];
  google.tasks_ = [];
  await run();
  assert.deepEqual(agendaOf(await read()).split('\n'), ['> [!calendar|day] 📅 Agenda', '> **📅 Eventos**', '> - *Nada para hoje*', '>', '> <b class="nb-col">✅ Tarefas</b>', '> - *Nada para hoje*', '']);
});

/** A note from before the headings and callouts (one list: events, then tasks), and what the service remembers of it. */
async function oldFormatNote(date: string) {
  const lines = ['- 09:00–10:00 · Reunião · Personal', '- [ ] Comprar fio · Personal %%t1%%', '- [ ] Renovar domínio · Personal %%t2%%'];
  await fs.mkdir(path.dirname(notePath(date)), { recursive: true });
  await fs.writeFile(notePath(date), TEMPLATE.replace('%% vault-sync:start agenda %%\n', `%% vault-sync:start agenda %%\n${lines.join('\n')}\n`));
  state.tasks.t1 = { account: 'personal', listId: 'L1', taskId: 'a' };
  state.tasks.t2 = { account: 'personal', listId: 'L1', taskId: 'b' };
  state.nextId = 3;
  state.notes[date] = { renders: [{ key: sectionKey(lines), ticks: { t1: false, t2: false } }] };
}

test("a tick in a previous day's note in the old format is still sent, and that note keeps its format", async () => {
  await oldFormatNote('2026-11-29');
  await tick('Comprar fio', '2026-11-29');
  const before = await read('2026-11-29');
  await run();
  assert.deepEqual(google.sent, ['a:true']);
  assert.equal(await read('2026-11-29'), before, 'not rewritten into the new format');
  const today = await read();
  assert.ok(today.includes('> [!calendar|day]'), "today's note uses the new format");
  assert.ok(today.includes('> - [x] Comprar fio · *Personal* %%t1%%'), 'and shows the task ticked, with the same ID');
});

test("today's note in the old format becomes the new format, keeping a tick that isn't sent yet", async () => {
  await oldFormatNote(TODAY);
  await tick('Renovar domínio');
  google.failWrites = true;
  await run();
  const text = await read();
  assert.ok(text.includes('> - ▶ **18:00–19:00** · Reunião · *Personal*\n>\n> <b class="nb-col">Atrasadas</b>'), text);
  assert.ok(text.includes('> - [x] Renovar domínio · *Personal* · 27/11 %%t2%%'), 'the unsent tick is kept');
  google.failWrites = false;
  await run();
  assert.deepEqual(google.sent, ['b:true']);
});

test("Tasks off for an account: its lists leave the agenda, and nothing is sent to Google", async () => {
  await run();
  await tick('Comprar fio');
  config.accounts[0].taskSync = false;
  const listsAsked = google.taskLists.bind(google);
  let asked = 0;
  google.taskLists = async (a: string) => (asked++, listsAsked(a));
  await run();
  assert.equal(asked, 0, 'its lists are not read');
  assert.deepEqual(google.sent, [], 'the tick is not sent');
  const text = await read();
  assert.ok(!text.includes('Renovar domínio'), 'its tasks left the agenda');
  assert.ok(text.includes('- [x] Comprar fio'), 'a tick not sent stays in the note');
  assert.ok(text.includes('Reunião'), 'its calendar is unaffected');
  // On again: the tick is sent, and the lists are back.
  config.accounts[0].taskSync = true;
  await run();
  assert.deepEqual(google.sent, ['a:true']);
  assert.ok((await read()).includes('Renovar domínio'));
});

// --- The weekly review ----------------------------------------------------------------------------------

const REVIEWS = '50 📔 Diário/Revisões';
const REVIEW_TEMPLATE_PATH = '80 🧩 Templates/Revisão semanal.md';
const reviewFile = (week: string) => path.join(vault, REVIEWS, `${week} Revisão.md`);
async function withReview(template = '# Revisão {{title}}\n\n%% vault-sync:start review %%\n%% vault-sync:end review %%\n\n## Esvaziar\n') {
  config.vault.reviewsFolder = REVIEWS;
  config.vault.reviewTemplate = REVIEW_TEMPLATE_PATH;
  await fs.mkdir(path.join(vault, '80 🧩 Templates'), { recursive: true });
  await fs.writeFile(path.join(vault, REVIEW_TEMPLATE_PATH), template);
}
const exists = (f: string) => fs.access(f).then(() => true, () => false);

test('the weekly review is off unless its folder is set', async () => {
  now = new Date(2026, 10, 29, 10, 0); // Sunday
  await run();
  assert.equal(await exists(path.join(vault, REVIEWS)), false);
});

test('on Sunday from 06:00 the review is made from its template and summarises the week', async () => {
  await withReview();
  await fs.mkdir(path.join(vault, '00 📥 Inbox'), { recursive: true });
  await fs.writeFile(path.join(vault, '00 📥 Inbox', 'Ideia.md'), '');
  await fs.writeFile(path.join(vault, '00 📥 Inbox', 'Outra.md'), '');
  await fs.mkdir(path.dirname(notePath('2026-11-24')), { recursive: true });
  await fs.writeFile(notePath('2026-11-24'), '---\nler: true\nagua: 1.5\nmedia:\n  - "[[Dune]]"\n---\n');

  now = new Date(2026, 10, 29, 5, 59);
  await run();
  assert.equal(await exists(reviewFile('2026-W48')), false, 'not before 06:00');

  now = new Date(2026, 10, 29, 6, 0);
  await run();
  const text = await fs.readFile(reviewFile('2026-W48'), 'utf8');
  assert.ok(text.startsWith('# Revisão 2026-W48 Revisão\n\n%% vault-sync:start review %%\n> [!calendar] 📊 A semana (23/11–29/11)\n> ✅ 0 tarefas feitas · 📅 0 eventos · ✍️ 0/7 dias escritos\n'), text);
  assert.ok(text.includes('> [!todo|clear] 🧹 Para arrumar · 3\n> - [00 📥 Inbox]('), text);
  assert.ok(text.includes(' · 2 notas\n> - ⏰ Renovar domínio · *Personal* · 27/11\n'), text);
  assert.ok(text.includes('> [!calendar|next] 📅 Próxima semana (30/11–06/12) · 1 evento\n> - **seg 30/11** · 18:00–19:00 Reunião\n'), text);
  assert.ok(text.includes('> - Ler `·✓·····` 1/7\n> - Água `·█····▁` 1/7 · média 1.5\n'), text);
  assert.ok(text.includes('> [!quote|progress] 🎬 Esta semana · 1\n> |  |\n> |:-:|\n> | **[[Dune]]**<br>1 dia |\n%% vault-sync:end review %%\n\n## Esvaziar\n'), text);
});

async function withPerson(name: string, birthday: string) {
  config.vault.peopleFolder = 'Pessoas';
  await fs.mkdir(path.join(vault, 'Pessoas'), { recursive: true });
  await fs.writeFile(path.join(vault, 'Pessoas', `${name}.md`), `---\naniversario: ${birthday}\n---\n# ${name}\n`);
}

test("a birthday is among the day's events, read back as one, and in the morning's report; who it's with stays", async () => {
  await withPerson('Ana', '30/11/1992');
  const report: { warnings: string[]; needsSignIn: string[]; today?: DaySummary } = { warnings: [], needsSignIn: [] };
  await refresh({ config, google, state, io: new VaultIO(false, () => {}), log: quietLog, now, report });
  const line = '> - **dia todo** · [[Pessoas/Ana|🎂 Ana faz 34 anos]] · *Aniversários*';
  assert.ok((await read()).includes(`${line}\n> - ▶ **18:00–19:00** · Reunião`), await read());
  assert.deepEqual([report.today?.events, report.today?.birthdays], [1, ['🎂 Ana faz 34 anos']]);
  const seen = noteAgenda(await read(), TODAY, '08:00')!.events[0];
  assert.deepEqual([seen.state, seen.title, seen.note], ['allDay', '🎂 Ana faz 34 anos', 'Pessoas/Ana.md']);

  await fs.writeFile(notePath(), (await read()).replace('anos]] · ', 'anos]] @[[Rui]] · '));
  await run();
  assert.ok((await read()).includes('anos]] @[[Rui]] · *Aniversários*'), await read());
});

test('an event twice in the calendar is in the day once, and keeps who it is with whichever comes first', async () => {
  const one = (id: string) => ({ id, title: 'Reunião', allDay: false, start: new Date(2026, 10, 30, 18), end: new Date(2026, 10, 30, 19) });
  google.events_ = [one('e1')];
  await run();
  await fs.writeFile(notePath(), (await read()).replace('Reunião · ', 'Reunião @[[Rui]] · '));
  google.events_ = [one('e0'), one('e1')];
  const report: { warnings: string[]; needsSignIn: string[]; today?: DaySummary } = { warnings: [], needsSignIn: [] };
  await refresh({ config, google, state, io: new VaultIO(false, () => {}), log: quietLog, now, report });
  assert.equal((await read()).split('Reunião').length, 2, await read());
  assert.ok((await read()).includes('Reunião @[[Rui]] · *Personal*'), await read());
  assert.equal(report.today?.events, 1);
});

test("next week's birthdays are in the weekly review, on their day", async () => {
  await withReview();
  await withPerson('Ana', '02/12');
  now = new Date(2026, 10, 29, 6, 0);
  await run();
  assert.ok((await fs.readFile(reviewFile('2026-W48'), 'utf8')).includes('> - **qua 02/12** · [[Pessoas/Ana|🎂 Ana faz anos]]\n'));
});

test('the review lists the Linear issues finished in its week, and keeps them when Linear can’t be reached', async () => {
  await withReview();
  const l = withLinear();
  const done = (id: string, title: string, at: Date, over = {}) => issue(id, `ENG-${id}`, title, { stateType: 'completed', completedAt: at.toISOString(), ...over });
  l.issues_ = [
    done('8', 'Second', new Date(2026, 10, 27, 9)), done('7', 'First', new Date(2026, 10, 23, 0, 5)), done('6', 'Last week', new Date(2026, 10, 22, 23, 50)),
    issue('5', 'ENG-5', 'Open'), done('4', 'Dropped', new Date(2026, 10, 25), { stateType: 'canceled', completedAt: null, canceledAt: new Date(2026, 10, 25).toISOString() }),
  ];
  now = new Date(2026, 10, 29, 8);
  await run();
  const part = async () => /> \[!success\|issues\][^]*?\n(?!>)/.exec(await fs.readFile(reviewFile('2026-W48'), 'utf8'))?.[0] ?? '';
  const was = await part();
  assert.match(was, /^> \[!success\|issues\] ☑️ Acabadas no Linear · 2\n> - \[ENG-7\]\(\S+\) First · 23\/11\n> - \[ENG-8\]\(\S+\) Second · 27\/11\n$/);
  l.offline = true;
  await run();
  assert.equal(await part(), was);
  l.offline = false;
  l.issues_ = [];
  await run();
  assert.equal(await part(), '');
});

test('the review lists the projects in progress whose note has not changed for more than 30 days', async () => {
  await withReview();
  await fs.mkdir(path.join(vault, 'Projects'), { recursive: true });
  const old = path.join(vault, 'Projects', 'Scarf.md');
  await fs.writeFile(old, '---\nstatus: in progress\n---\n');
  await fs.writeFile(path.join(vault, 'Projects', 'Hat.md'), '---\nstatus: in progress\n---\n');
  now = new Date(2026, 10, 29, 6, 0);
  const longAgo = new Date(now.getTime() - 45 * 86_400_000);
  await fs.utimes(old, longAgo, longAgo);
  // Hat changed just now, from the test's real clock: the review's now is earlier, so it's 0 days (not stalled).
  await fs.utimes(path.join(vault, 'Projects', 'Hat.md'), now, now);
  await run();
  const text = await fs.readFile(reviewFile('2026-W48'), 'utf8');
  assert.ok(text.includes('### 🧶 Projetos parados · 1\n*Escreve a seguir a Atualização'), text);
  assert.ok(text.includes('- [[Projects/Scarf|Scarf]] · 45 dias sem mudanças\n  - Atualização: \n  - [ ] Pausar\n  - [ ] Terminar\n'), text);
  assert.ok(!text.includes('Hat'), text);
});

test("ticking Pause or Finish in the review sets the project's status, once; on Sunday, before the section is redone", async () => {
  await withReview();
  await fs.mkdir(path.join(vault, 'Projects'), { recursive: true });
  const scarf = path.join(vault, 'Projects', 'Scarf.md');
  const hat = path.join(vault, 'Projects', 'Hat.md');
  await fs.writeFile(scarf, '---\nstatus: in progress\n---\n## Onde parei\n- Segundo novelo\n');
  await fs.writeFile(hat, '---\nstatus: in progress\nfinished:\n---\n');
  now = new Date(2026, 10, 29, 9, 0);
  const longAgo = new Date(now.getTime() - 45 * 86_400_000);
  await fs.utimes(scarf, longAgo, longAgo);
  await fs.utimes(hat, longAgo, longAgo);
  await run();
  const file = reviewFile('2026-W48');
  let text = await fs.readFile(file, 'utf8');
  assert.ok(text.includes('- [[Projects/Scarf|Scarf]] · 45 dias sem mudanças\n  - *Onde parei:* Segundo novelo\n  - Atualização: \n  - [ ] Pausar\n'), text);

  // Sunday: Scarf's Pause is ticked; the next refresh pauses it (as the Portuguese template says it), and the redone
  // section leaves it out.
  await fs.writeFile(file, text.replace('Segundo novelo\n  - Atualização: \n  - [ ] Pausar', 'Segundo novelo\n  - Atualização: \n  - [x] Pausar'));
  now = new Date(2026, 10, 29, 10, 0);
  await run();
  assert.match(await fs.readFile(scarf, 'utf8'), /^status: em pausa$/m);
  text = await fs.readFile(file, 'utf8');
  assert.ok(!text.includes('Scarf'), text);
  assert.ok(text.includes('### 🧶 Projetos parados · 1\n'), text);

  // Tuesday: Hat's Finish is ticked; it's finished today, and the box says so, so it isn't done again.
  await fs.writeFile(file, text.replace('  - [ ] Terminar', '  - [x] Terminar'));
  now = new Date(2026, 11, 1, 9, 0);
  await run();
  const hatText = await fs.readFile(hat, 'utf8');
  assert.match(hatText, /^status: acabado$/m);
  assert.match(hatText, /^finished: 2026-12-01$/m);
  assert.ok((await fs.readFile(file, 'utf8')).includes('  - [x] Terminado · 01/12\n'));
  // Taken up again by hand: the done box doesn't finish it again.
  await fs.writeFile(hat, '---\nstatus: in progress\nfinished: 2026-12-01\n---\n');
  now = new Date(2026, 11, 1, 10, 0);
  await run();
  assert.match(await fs.readFile(hat, 'utf8'), /^status: in progress$/m);
});

test("an update written in the review goes to the project's log, and takes it off the list", async () => {
  await withReview();
  await fs.mkdir(path.join(vault, 'Projects'), { recursive: true });
  const mug = path.join(vault, 'Projects', 'Mug.md');
  await fs.writeFile(mug, '---\nstatus: em curso\n---\n# Mug\n\n## Atualizações\n- 2026-10-01 · Moldada\n');
  now = new Date(2026, 10, 29, 9, 0);
  await run();
  const file = reviewFile('2026-W48');
  const text = await fs.readFile(file, 'utf8');
  // Stalled from its last update (59 days), shown with it.
  assert.ok(text.includes('- [[Projects/Mug|Mug]] · 59 dias sem mudanças\n  - *Última atualização:* 01/10 · Moldada\n  - Atualização: \n'), text);

  await fs.writeFile(file, text.replace('  - Atualização: \n', '  - Atualização: Vidrada e cozida\n'));
  now = new Date(2026, 10, 29, 10, 0);
  await run();
  assert.ok((await fs.readFile(mug, 'utf8')).includes('## Atualizações\n- 2026-11-29 · Vidrada e cozida\n- 2026-10-01 · Moldada\n'));
  assert.ok(!(await fs.readFile(file, 'utf8')).includes('Mug'), 'moved today: no longer stalled');
});

test("the review is refreshed during Sunday, the user's text is kept, and it's never made for a past week", async () => {
  await withReview();
  now = new Date(2026, 10, 29, 9, 0);
  await run();
  const file = reviewFile('2026-W48');
  await fs.writeFile(file, (await fs.readFile(file, 'utf8')).replace('## Esvaziar\n', '## Esvaziar\n- [x] feito por mim\n'));
  google.tasks_.find((t) => t.id === 'b')!.status = 'completed';
  now = new Date(2026, 10, 29, 22, 0);
  await run();
  const text = await fs.readFile(file, 'utf8');
  assert.ok(text.includes('> [!todo|clear] 🧹 Para arrumar · '), text);
  assert.ok(!text.includes('> - ⏰'), text);
  assert.ok(text.includes('- [x] feito por mim\n'));

  // Monday: the past week's review stays as it was; a deleted one isn't made again.
  google.tasks_.find((t) => t.id === 'b')!.status = 'needsAction';
  now = new Date(2026, 10, 30, 8, 0);
  await run();
  assert.equal(await fs.readFile(file, 'utf8'), text);
  await fs.rm(file);
  await run();
  assert.equal(await exists(file), false);
  assert.equal(await exists(reviewFile('2026-W49')), false);
});

test('a review template without the markers: the note is made, and the status line says why the summary is missing', async () => {
  await withReview('# Revisão {{title}}\n');
  now = new Date(2026, 10, 29, 9, 0);
  await run();
  assert.equal(await fs.readFile(reviewFile('2026-W48'), 'utf8'), '# Revisão 2026-W48 Revisão\n');
  assert.match(await read('2026-11-29'), /⚠️ NotesBook: .*não tem os marcadores review/);
});

// --- Linear ---------------------------------------------------------------------------------------------------------

function withLinear(): FakeLinear {
  linear = new FakeLinear();
  linear.issues_ = [
    issue('u1', 'ENG-1', 'Fix the login page', { stateType: 'started' }),
    issue('u2', 'ENG-2', 'Write the release notes', { dueDate: '2026-11-28' }),
    issue('u3', 'ENG-3', 'Later', { dueDate: '2026-12-03' }),
    issue('u4', 'ENG-4', 'Someday'),
  ];
  return linear;
}

test('Linear: issues in progress or due by today join the agenda, with a link; later ones do not', async () => {
  withLinear();
  await run();
  const text = await read();
  assert.match(text, /- \[ \] \[ENG-1\]\(https:\/\/linear\.app\/example\/issue\/ENG-1\/x\) Fix the login page · \*Linear ENG\* %%t\d+%%/);
  assert.match(text, /- \[ \] \[ENG-2\]\(\S+\) Write the release notes · \*Linear ENG\* · 28\/11 %%t\d+%%/, 'overdue, with its date');
  // The notebook and the phone read these lines back.
  assert.deepEqual(noteAgenda(text, TODAY, '10:00')!.tasks.filter((t) => t.url).map(({ id: _, ...t }) => t), [
    { title: 'ENG-2 Write the release notes', url: 'https://linear.app/example/issue/ENG-2/x', list: 'Linear ENG', due: '2026-11-28', checked: false },
    { title: 'ENG-1 Fix the login page', url: 'https://linear.app/example/issue/ENG-1/x', list: 'Linear ENG', due: TODAY, checked: false },
  ]);
  assert.ok(!text.includes('ENG-3') && !text.includes('ENG-4'));
  assert.ok(text.includes('Comprar fio'), "Google's tasks are still there");
});

test('Linear: a tick completes the issue, an untick reopens it; nothing goes to Google', async () => {
  withLinear();
  await run();
  await tick(`${linked('ENG-1')} Fix the login page`);
  await run();
  assert.deepEqual(linear!.sent, ['u1:true']);
  assert.deepEqual(google.sent, []);
  assert.ok((await read()).includes('- [x] [ENG-1]('), 'completed today: stays, ticked');
  await tick(`${linked('ENG-1')} Fix the login page`, TODAY, false);
  await run();
  assert.deepEqual(linear!.sent, ['u1:true', 'u1:false']);
});

test('Linear: a refused key keeps its lines and ticks, says so, and sends the ticks once a key works', async () => {
  withLinear();
  await run();
  await tick(`${linked('ENG-2')} Write the release notes`);
  linear!.refused = true;
  await run();
  let text = await read();
  assert.ok(text.includes('- [x] [ENG-2]('), 'tick kept');
  assert.ok(text.includes('- [ ] [ENG-1]('), 'other issues kept');
  assert.match(text, /o Linear recusou a chave da API/);
  assert.match(text, /1 mudança por enviar ao Linear/);
  assert.deepEqual(linear!.sent, []);

  linear!.refused = false;
  await run();
  text = await read();
  assert.deepEqual(linear!.sent, ['u2:true']);
  assert.ok(!text.includes('⚠️'), 'status line gone');
});

test("Linear: offline leaves its lines as they were; without a key, Linear's lines go", async () => {
  withLinear();
  await run();
  linear!.offline = true;
  google.tasks_.push({ id: 'd', title: 'Nova', status: 'needsAction', due: '2026-11-30T00:00:00.000Z' });
  await run();
  let text = await read();
  assert.ok(text.includes(') Fix the login page') && text.includes('Nova'), 'Google refreshed, Linear kept');
  linear = null;
  await run();
  text = await read();
  assert.ok(!text.includes('ENG-1'));
});

// --- The monthly and yearly reviews --------------------------------------------------------------------------

test('in the first week of a month, the month before gets its review, from the vault; not after, nor when it is off', async () => {
  await withReview();
  // Off: no template for the monthly review.
  now = new Date(2026, 11, 1, 9, 0);
  await run();
  assert.equal(await exists(path.join(vault, REVIEWS, '2026-11 Revisão.md')), false);

  config.vault.monthReviewTemplate = '80 🧩 Templates/Revisão mensal.md';
  await fs.writeFile(path.join(vault, config.vault.monthReviewTemplate), '# {{title}}\n\n%% vault-sync:start review %%\n%% vault-sync:end review %%\n\n## O que correu bem\n');
  await fs.mkdir(path.dirname(notePath('2026-11-24')), { recursive: true });
  await fs.writeFile(notePath('2026-11-24'), '---\nler: true\n---\n');
  await fs.writeFile(notePath('2026-11-25'), '---\nler: true\n---\n');
  await fs.mkdir(path.join(vault, 'Projects'), { recursive: true });
  await fs.writeFile(path.join(vault, 'Projects', 'Hat.md'), '---\nstatus: finished\nstarted: 2026-10-02\nfinished: 2026-11-20\n---\n');
  await fs.writeFile(path.join(vault, 'Projects', 'Scarf.md'), '---\nstatus: in progress\nstarted: 2026-11-03\nfinished: \n---\n');
  google.events_ = [
    { title: 'A', allDay: false, start: new Date(2026, 10, 3, 9), end: new Date(2026, 10, 3, 10) },
    { title: 'B', allDay: false, start: new Date(2026, 10, 3, 18), end: new Date(2026, 10, 3, 19) },
    { title: 'B', allDay: false, start: new Date(2026, 10, 3, 18), end: new Date(2026, 10, 3, 19) }, // twice: counted once
    { title: 'C', allDay: true, startDate: '2026-11-20', endDate: '2026-11-21' },
  ];
  google.tasks_.push(
    { id: 'd1', title: 'Feito em novembro', status: 'completed', completed: new Date(2026, 10, 12, 15).toISOString() },
    { id: 'd2', title: 'Feito em outubro', status: 'completed', completed: new Date(2026, 9, 30, 15).toISOString() },
  );
  await run();
  const file = path.join(vault, REVIEWS, '2026-11 Revisão.md');
  const text = await fs.readFile(file, 'utf8');
  assert.ok(text.startsWith('# 2026-11 Revisão\n\n%% vault-sync:start review %%\n> [!calendar] 📊 Novembro 2026\n> ✅ 1 tarefa feita · 📅 3 eventos · ✍️ 0/7 dias escritos desde 24/11\n> 🔥 Dias mais cheios · ter 03/11 (2)\n>\n> | seg |'), text);
  assert.ok(text.includes('> [!tip|strips] 🎯 Hábitos\n> - Ler `'), text);
  assert.ok(text.includes('` 2/7 · no máximo 2 dias seguidos\n'), text);
  assert.ok(text.includes('> [!todo|done] ✅ Tarefas feitas · 1\n> - Personal · 1\n'), text);
  assert.ok(text.includes('> - ▶️ Começados · [[Projects/Scarf|Scarf]]\n> - 🏁 Acabados · [[Projects/Hat|Hat]]\n> - ⏳ Em curso agora · 1\n'), text);
  assert.ok(text.includes('> Nada registado\n%% vault-sync:end review %%\n\n## O que correu bem\n'), text);
  assert.equal(await exists(path.join(vault, REVIEWS, '2026 Revisão.md')), false, 'the year only in January');

  // After the first week, a deleted review isn't made again.
  await fs.rm(file);
  now = new Date(2026, 11, 8, 9, 0);
  await run();
  assert.equal(await exists(file), false);
});

test('in January the year before gets its review too', async () => {
  await withReview();
  config.vault.monthReviewTemplate = '80 🧩 Templates/Revisão mensal.md';
  config.vault.yearReviewTemplate = '80 🧩 Templates/Revisão anual.md';
  for (const t of [config.vault.monthReviewTemplate, config.vault.yearReviewTemplate]) {
    await fs.writeFile(path.join(vault, t), '# {{title}}\n\n%% vault-sync:start review %%\n%% vault-sync:end review %%\n');
  }
  google.events_ = [];
  now = new Date(2027, 0, 2, 9, 0);
  await run();
  assert.ok(await exists(path.join(vault, REVIEWS, '2026-12 Revisão.md')));
  const year = await fs.readFile(path.join(vault, REVIEWS, '2026 Revisão.md'), 'utf8');
  assert.ok(year.includes('> - Ler `············` 0/365\n'), year);
  assert.ok(year.includes('> [!calendar] 📊 2026\n> ✅ 0 tarefas feitas · 📅 0 eventos · ✍️ 0/365 dias escritos\n'), year);
});

// --- The morning summary ---------------------------------------------------------------------------------------

test("the refresh reports what's on today, for the morning summary; not when Google couldn't be read", async () => {
  const report: { warnings: string[]; needsSignIn: string[]; today?: DaySummary } = { warnings: [], needsSignIn: [] };
  await refresh({ config, google, state, io: new VaultIO(false, () => {}), log: quietLog, now, report });
  assert.deepEqual(report.today, { date: TODAY, events: 1, first: { time: '18:00', title: 'Reunião' }, due: 1, overdue: 1 });

  google.signedOut = true;
  const offline: typeof report = { warnings: [], needsSignIn: [] };
  await refresh({ config, google, state, io: new VaultIO(false, () => {}), log: quietLog, now, report: offline });
  assert.equal(offline.today, undefined);
});

test("a habit that follows media: a book in the day's reading or media ticks it; a film doesn't; a link by path counts", async () => {
  config.habits = ptHabits().map((h) => (h.property === 'ler' ? { ...h, sources: [{ kind: 'manual' as const }, { kind: 'media' as const, mediaType: 'book' as const }] } : h));
  config.vault = { ...config.vault, mediaFolder: 'Media' };
  await fs.mkdir(path.join(vault, 'Media', 'Livros'), { recursive: true });
  await fs.writeFile(path.join(vault, 'Media', 'Livros', 'Duna.md'), '---\ntipo: livro\n---\n');
  await fs.writeFile(path.join(vault, 'Media', 'Chegada.md'), '---\ntipo: filme\n---\n');
  await run();
  const withMedia = async (date: string, media: string) => {
    await run();
    await fs.writeFile(notePath(date), (await read(date)).replace(/^---\n/, `---\nmedia: ${media}\n`));
  };
  await withMedia(TODAY, '["[[Chegada]]"]');
  await run();
  assert.match(await read(), /^ler: false$/m, 'a film is not reading');
  await fs.writeFile(notePath(), (await read()).replace(/^media: .*$/m, 'media: ["[[Chegada]]", "[[Media/Livros/Duna|Duna]]"]'));
  await run();
  assert.match(await read(), /^ler: true$/m, 'a book, linked by its path');
  // The lists by what you did: anything in reading is a book, with a note or not; watching isn't.
  await fs.writeFile(notePath(), (await read()).replace(/^media: .*$/m, 'watching: [a show]').replace(/^ler: true$/m, 'ler: false'));
  delete state.habitWrites;
  await run();
  assert.match(await read(), /^ler: false$/m, 'watching is not reading');
  await fs.writeFile(notePath(), (await read()).replace(/^watching: .*$/m, 'reading: [a book with no note]'));
  await run();
  assert.match(await read(), /^ler: true$/m, 'reading, without a note');
});

test("a habit that follows the making list: a project in the day's list ticks it; an empty list doesn't", async () => {
  config.habits = ptHabits().map((h) => (h.property === 'treino' ? { ...h, sources: [{ kind: 'manual' as const }, { kind: 'making' as const }] } : h));
  await run();
  await fs.writeFile(notePath(), (await read()).replace(/^---\n/, '---\nmaking: []\n'));
  await run();
  assert.match(await read(), /^treino: false$/m, 'nothing made');
  await fs.writeFile(notePath(), (await read()).replace(/^making: .*$/m, 'making: ["[[Scarf]]"]'));
  await run();
  assert.match(await read(), /^treino: true$/m, 'a project made');
});

test("a habit that follows a task: ticked by the day's list, also in a past note without its property; the rest of it stays", async () => {
  config.habits = [...ptHabits(), { name: 'Vitamins', property: 'vitamins', type: 'checkbox', sources: [{ kind: 'task', title: 'Vitamins' }], combine: 'any', done: { when: 'ticked' } }];
  await run();
  const day = (n: number) => path.join(path.dirname(notePath()), path.basename(notePath()).replace(TODAY, addDays(TODAY, -n)));
  const line = (x: string) => `Words of mine.\n- [${x}] Vitamins · *Home* 🔁 %%t1%%\n`;
  await fs.writeFile(day(1), `---\nmood: good\n---\n${line('x')}`);
  await fs.writeFile(day(2), `---\nmood: good\n---\n${line(' ')}`);
  await run();
  assert.equal(await fs.readFile(day(1), 'utf8'), `---\nmood: good\nvitamins: true\n---\n${line('x')}`);
  assert.equal(await fs.readFile(day(2), 'utf8'), `---\nmood: good\n---\n${line(' ')}`, 'not ticked: nothing added');
  await fs.writeFile(day(1), (await fs.readFile(day(1), 'utf8')).replace('- [x]', '- [ ]'));
  await run();
  assert.match(await fs.readFile(day(1), 'utf8'), /^vitamins: false$/m, 'a tick taken back');
});

test("the refresh reports the day's events and tasks, for the Today screen; not when Google couldn't be read", async () => {
  google.events_ = [{ title: 'Reunião', allDay: false, start: new Date(2026, 10, 30, 18), end: new Date(2026, 10, 30, 19) }];
  google.tasks_ = [
    { id: 'A', title: 'Regar', status: 'needsAction', due: '2026-11-30T00:00:00.000Z' },
    { id: 'B', title: 'Mais tarde', status: 'needsAction', due: '2026-12-05T00:00:00.000Z' },
  ];
  const run = async () => {
    const report: NonNullable<Parameters<typeof refresh>[0]['report']> = { warnings: [], needsSignIn: [] };
    await refresh({ config, google, state, io: new VaultIO(false, () => {}), log: quietLog, now, report });
    return report.day;
  };
  const day = (await run())!;
  assert.equal(day.date, TODAY);
  assert.deepEqual(day.events.map((e) => [e.title, e.calendar]), [['Reunião', 'Personal']]);
  assert.deepEqual(day.tasks.map((t) => [t.title, t.list, t.checked]), [['Regar', 'Personal', false]]);

  google.signedOut = true;
  const out = (await run())!;
  assert.deepEqual([out.missing, out.events], [['personal'], []]);

  google.signedOut = false;
  google.events = async () => { throw new Error('no internet'); };
  assert.equal(await run(), undefined);
});

/** Someone's name typed at the end of an issue's line. */
async function give(issueId: string, name: string, date = TODAY): Promise<void> {
  const file = dailyNotePath(config, date);
  const text = await fs.readFile(file, 'utf8');
  const next = text.replace(new RegExp(`(\\[${issueId}\\].*%%t\\d+%%)`), `$1 ${name}`);
  assert.notEqual(next, text);
  await fs.writeFile(file, next);
}

test('Linear: @someone at the end of a line gives them the issue, and it leaves the agenda', async () => {
  withLinear();
  await run();
  await give('ENG-1', '@Ana');
  // The notebook still shows the task meanwhile.
  assert.ok(noteAgenda(await read(), TODAY, '10:00')!.tasks.some((t) => t.title === 'ENG-1 Fix the login page'));
  await run();
  assert.deepEqual(linear!.sent, ['u1>p1']);
  assert.ok(!(await read()).includes('ENG-1'));
});

test('Linear: a name no one has, or two have, changes nothing and says so', async () => {
  withLinear();
  await run();
  await give('ENG-1', '@Zé');
  await give('ENG-2', '@Rui');
  await tick(`${linked('ENG-2')} Write the release notes`);
  await run();
  const text = await read();
  assert.deepEqual(linear!.sent, ['u2:true'], 'the tick on the same line is still sent');
  assert.match(text, /ENG-1: não há ninguém chamado "Zé"/);
  assert.match(text, /\[ENG-1\].*%%t\d+%%$/m, 'the name is off the line');
  await run();
  assert.ok(!(await read()).includes('Zé'));
});

test('Linear: offline, the name waits in its line; a line of yesterday is not sent twice', async () => {
  withLinear();
  await run();
  await give('ENG-1', '@Ana Silva');
  linear!.offline = true;
  await run();
  assert.match(await read(), /\[ENG-1\].*%%t\d+%% @Ana Silva$/m);
  linear!.offline = false;
  now = new Date(now.getTime() + 86_400_000);
  await run();
  await run();
  assert.deepEqual(linear!.sent, ['u1>p1']);
  assert.ok(!(await fs.readFile(dailyNotePath(config, TODAY), 'utf8')).includes('@Ana'));
});

const PLAN = 'Projects/Plan.md';
const plan = async (text?: string) => {
  const file = path.join(vault, PLAN);
  await fs.mkdir(path.dirname(file), { recursive: true });
  if (text !== undefined) await fs.writeFile(file, text);
  return fs.readFile(file, 'utf8');
};

test('Linear: its teams are kept for the phone, and gone without a key', async () => {
  const l = withLinear();
  await run();
  assert.deepEqual(state.linearTeams, l.teams);
  l.offline = true;
  await run();
  assert.deepEqual(state.linearTeams, l.teams, 'offline, they stay');
  linear = null;
  await run();
  assert.equal(state.linearTeams, undefined);
});

test('Linear: a line with #linear becomes an issue, once, and shares its tick', async () => {
  const l = withLinear();
  l.issues_ = [];
  await plan(`# Plan\n- [ ] Fix the [[Pages/Menu|menu]] #linear 📅 ${TODAY}\r\n- [ ] Not this one\n`);
  await run();
  assert.equal(l.made.length, 0, 'someone may still be writing it');
  l.loses = true;
  await run();
  assert.equal(l.made.length, 1);
  assert.deepEqual({ ...l.made[0], id: '' }, { id: '', teamId: 'team1', title: 'Fix the menu', assigneeId: 'me', dueDate: TODAY });
  assert.ok(!(await plan()).includes('linear.app'), 'the answer was lost');
  await run();
  assert.equal(l.made.length, 1, 'found, not made again');
  const line = `- [ ] ${linked('ENG-50')} Fix the [[Pages/Menu|menu]] #linear 📅 ${TODAY}\r\n`;
  assert.equal(await plan(), `# Plan\n${line}- [ ] Not this one\n`);
  assert.match(await read(), /ENG-50.*Fix the menu/);
  await run();
  assert.equal(l.made.length, 1);

  await plan((await plan()).replace('- [ ] [', '- [x] ['));
  await run();
  assert.equal(l.sent.at(-1), `${l.made[0].id}:true`);
  await plan((await plan()).replace('- [x] [', '- [ ] ['));
  await run();
  assert.equal(l.sent.at(-1), `${l.made[0].id}:false`);
  const before = l.sent.length;
  Object.assign(l.issues_[0], { stateType: 'completed', completedAt: now.toISOString() });
  await run();
  assert.match(await plan(), /^- \[x\] \[ENG-50\]/m, 'done in Linear');
  await run();
  assert.equal(l.sent.length, before);
});

test('Linear: a new line for someone, in a team; what is not clear makes nothing and says so', async () => {
  const l = withLinear();
  l.issues_ = [];
  l.teams.push({ id: 'team2', key: 'DES', name: 'Design' });
  await plan(['- [ ] One #linear/des @Ana Silva 📅 2026-12-04', '- [ ] Two #linear', '- [ ] Three #linear/eng @Zed', '- [ ] Four #linear/eng @Rui', '- [ ] Mail a@b.test to @Ana #linear/eng', '- [x] Done #linear/eng', '- [ ] Bad #linear/eng',
    '- [ ] Other #linearity', '%% - [ ] Hidden #linear/eng %%', ''].join('\n'));
  await run();
  await run();
  assert.deepEqual(l.made.map(({ id, ...x }) => x), [
    { teamId: 'team2', title: 'One', assigneeId: 'p1', dueDate: '2026-12-04' }, { teamId: 'team1', title: 'Mail a@b.test to @Ana', assigneeId: 'me' },
  ]);
  const text = await plan();
  assert.match(text, /^- \[ \] \[ENG-50\]\(\S+\) One #linear\/des 📅 2026-12-04$/m);
  for (const same of ['- [ ] Two #linear', '- [ ] Three #linear/eng @Zed', '- [ ] Four #linear/eng @Rui']) assert.ok(text.includes(`${same}\n`), same);
  const day = await read();
  for (const says of [/"Two".*#linear\/eng, #linear\/des/, /"Three".*"Zed"/, /"Four".*Rui Costa, Rui Pires/, /"Bad"/]) assert.match(day, says);
});

test('Linear: offline, a new line and a tick wait', async () => {
  const l = withLinear();
  l.issues_ = [];
  await plan('- [ ] One #linear\n');
  await run();
  await run();
  await plan((await plan()).replace('- [ ]', '- [x]') + '- [ ] Two #linear\n');
  l.offline = true;
  await run();
  await run();
  assert.equal(l.made.length, 1);
  assert.match(await plan(), /^- \[x\] \[ENG-50\][^]*- \[ \] Two #linear\n$/);
  l.offline = false;
  await run();
  assert.equal(l.made.length, 2);
  assert.deepEqual(l.sent.filter((s) => s.startsWith(l.made[0].id)), [`${l.made[0].id}:true`]);
});
