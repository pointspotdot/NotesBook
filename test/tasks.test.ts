// SPDX-License-Identifier: GPL-3.0-or-later
// Feature 3, end to end: refreshes against a temporary vault and a fake Google Tasks.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import type { GoogleTask } from '../src/agenda.ts';
import { type Config, type TaskListConfig } from '../src/config.ts';

import { PT_LAYOUT, myRoles, ptHabits } from './helpers.ts';
import type { GoogleApi, TaskChange } from '../src/google/api.ts';
import type { Log } from '../src/log.ts';
import { dailyNotePath } from '../src/vault/layout.ts';
import { type State, emptyState } from '../src/state.ts';
import { refresh } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';

const DAILY_TEMPLATE = '---\nler: false\n---\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n';
const T = '05 ✅ Tarefas';

/** Two accounts; personal has the four lists, work its default one. Records every write. */
class FakeTasks implements GoogleApi {
  lists: Record<string, { account: string; title: string; tasks: GoogleTask[] }> = {
    L_tarefas: { account: 'personal', title: 'My Tasks', tasks: [] },
    L_casa: { account: 'personal', title: '🏠: Home list', tasks: [] },
    L_cs: { account: 'work', title: 'As minhas tarefas', tasks: [] },
  };
  writes: string[] = [];
  failWrites = false;
  private n = 0;

  add(listId: string, title: string, extra: Partial<GoogleTask> = {}): GoogleTask {
    const t: GoogleTask = { id: `g${++this.n}`, title, status: 'needsAction', ...extra };
    this.lists[listId].tasks.push(t);
    return t;
  }
  find(title: string): GoogleTask | undefined {
    for (const l of Object.values(this.lists)) for (const t of l.tasks) if (t.title === title) return t;
  }
  vanish(title: string) {
    for (const l of Object.values(this.lists)) l.tasks = l.tasks.filter((t) => t.title !== title || t.status !== 'needsAction');
  }
  private apply(t: GoogleTask, f: TaskChange) {
    if (f.title !== undefined) t.title = f.title;
    if (f.due !== undefined) t.due = f.due ? `${f.due}T00:00:00.000Z` : undefined;
    if (f.done !== undefined) {
      t.status = f.done ? 'completed' : 'needsAction';
      t.completed = f.done ? new Date(2026, 11, 1, 9).toISOString() : undefined;
    }
  }
  async taskLists(account: string) {
    return Object.entries(this.lists).filter(([, l]) => l.account === account).map(([id, l]) => ({ id, title: l.title }));
  }
  /** Tasks Google has but leaves out of its lists, as it does with the past days of a repeating one. */
  unlisted = new Set<string>();
  async tasks(_a: string, listId: string, since: Date) {
    return structuredClone(this.lists[listId].tasks.filter((t) => !this.unlisted.has(t.id)).filter((t) => t.status !== 'completed' || new Date(t.completed!) >= since));
  }
  async getTask(_a: string, listId: string, taskId: string) {
    return structuredClone(this.lists[listId].tasks.find((t) => t.id === taskId) ?? null);
  }
  async insertTask(account: string, listId: string, f: { title: string; due: string | null; done: boolean }) {
    if (this.failWrites) throw new Error('unavailable');
    this.writes.push(`${account} insert ${f.title}`);
    const t = this.add(listId, f.title);
    this.apply(t, f);
    return structuredClone(t);
  }
  async patchTask(account: string, listId: string, taskId: string, f: TaskChange) {
    if (this.failWrites) throw new Error('unavailable');
    this.writes.push(`${account} patch ${taskId} ${JSON.stringify(f)}`);
    this.apply(this.lists[listId].tasks.find((t) => t.id === taskId)!, f);
  }
  async deleteTask(account: string, listId: string, taskId: string) {
    if (this.failWrites) throw new Error('unavailable');
    this.writes.push(`${account} delete ${taskId}`);
    this.lists[listId].tasks = this.lists[listId].tasks.filter((t) => t.id !== taskId);
  }
  async setTaskDone(account: string, listId: string, taskId: string, done: boolean) {
    await this.patchTask(account, listId, taskId, { done });
  }
  // Calendar: nothing.
  async events() {
    return [];
  }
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
}

let vault: string;
let config: Config;
let google: FakeTasks;
let state: State;
let warnings: string[];
/** What the service saved to the settings file (new lists); `saveFails`: the file can't be written. */
let savedLists: TaskListConfig[][];
let saveFails: boolean;
const log: Log = { info() {}, warn: (m) => warnings.push(m) };
const now = new Date(2026, 11, 1, 10, 0);

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
  for (const d of [T, '80 🧩 Templates', '50 📔 Diário', 'Projetos']) await fs.mkdir(path.join(vault, d), { recursive: true });
  await fs.writeFile(path.join(vault, '80 🧩 Templates', 'Diário.md'), DAILY_TEMPLATE);
  await fs.writeFile(path.join(vault, '80 🧩 Templates', 'Reunião.md'), '%% Para enviar: - [ ] tarefa #gtask/casa %%\n- [ ] Modelo #gtask/casa\n');
  await fs.writeFile(path.join(vault, PT_LAYOUT.habitsNote), '---\nobjetivo_ativo: 6100\nobjetivo_power: 8400\n---\n');
  config = {
    vaultPath: vault,
    stateDir: path.join(vault, '.state'),
    oauth: { clientId: 'x', clientSecret: 'y' },
    accounts: [
      { key: 'personal', taskSync: true, calendars: [] },
      { key: 'work', taskSync: true, calendars: [] },
    ],
    refreshMinutes: 5,
    tickLookbackDays: 14,
    treinoLookbackDays: 7,
    habits: ptHabits(),
    vault: myRoles(),
    eventWindowDays: 14,
    seriesListDays: 56,
    tray: false,
    apps: [],
    tmdbKey: '',
    igdbKey: '',
    notifications: { off: [], balloons: true },
    language: 'pt' as const,
    phoneStaleHours: 12,
    phoneFilesStaleHours: 6,
    apkFolder: path.join(os.tmpdir(), 'notesbook-os-apk'),
    vaultSync: 'syncthing',
    syncCommand: '',
    notebook: false, notesIn: 'notesbook', openIn: 'window',
    theme: 'system',
    taskLists: [
      { key: 'tarefas', account: 'personal', listId: 'L_tarefas', note: 'Tarefas', recurring: false },
      { key: 'casa', account: 'personal', listId: 'L_casa', note: 'Casa', recurring: true },
    ],
  };
  google = new FakeTasks();
  state = emptyState();
  warnings = [];
  savedLists = [];
  saveFails = false;
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

async function run(dryRun = false, io = new VaultIO(dryRun, () => {})): Promise<string[]> {
  const report = { warnings: [] as string[], needsSignIn: [] as string[] };
  const saveTaskLists = async (lists: TaskListConfig[]) => {
    if (saveFails) return false;
    savedLists.push(structuredClone(lists));
    return true;
  };
  await refresh({ config, google, state, io, log, now, report, saveTaskLists });
  return report.warnings;
}
const read = (rel: string) => fs.readFile(path.join(vault, rel), 'utf8');
const write = (rel: string, text: string) => fs.writeFile(path.join(vault, rel), text);
const section = (text: string, name: string) =>
  text.split(`%% vault-sync:start ${name} %%\n`)[1].split(`%% vault-sync:end ${name} %%`)[0];
const mirror = async (note = 'Tarefas') => section(await read(`${T}/${note}.md`), 'tarefas');
const others = async (note = 'Tarefas') => section(await read(`${T}/${note}.md`), 'outras');
/** Replace text in a vault note (as I would in Obsidian). */
async function edit(rel: string, from: string | RegExp, to: string) {
  const text = await read(rel);
  const next = text.replace(from, to);
  assert.notEqual(next, text, `nothing to edit in ${rel}`);
  await write(rel, next);
}
const idOf = (text: string, title: string) => new RegExp(`${title.replace(/[[\]]/g, '\\$&')}.*%%(t\\d+)%%`).exec(text)?.[1];

// --- Google → vault ---------------------------------------------------------------------------

test('tasks in Google show in their mirror note, with date, notes and 🔁 for recurring lists', async () => {
  google.add('L_tarefas', 'Ligar à Rosa', { due: '2026-12-03T00:00:00.000Z', notes: 'Marcar para sábado\nde manhã' });
  google.add('L_tarefas', 'Sem data');
  google.add('L_casa', '🍽️🫧', { due: '2026-12-01T00:00:00.000Z' });
  await run();
  assert.match(await mirror(), /^- \[ \] Ligar à Rosa 📅 2026-12-03 %%t\d+%%\n    > Marcar para sábado\n    > de manhã\n- \[ \] Sem data %%t\d+%%\n$/);
  assert.match(await mirror('Casa'), /^- \[ \] 🍽️🫧 📅 2026-12-01 🔁 %%t\d+%%\n$/);
});

test('a task ticked in Google is ticked in the mirror note', async () => {
  google.add('L_tarefas', 'Pagar luz');
  await run();
  google.find('Pagar luz')!.status = 'completed';
  google.find('Pagar luz')!.completed = new Date(2026, 11, 1, 9).toISOString();
  await run();
  assert.match(await mirror(), /^- \[x\] Pagar luz %%t\d+%%\n$/);
});

// --- Vault → Google ----------------------------------------------------------------------------

test('in the mirror note: ticking, editing the text and date, and a new line all reach Google', async () => {
  google.add('L_tarefas', 'Pagar luz');
  await run();
  await edit(`${T}/Tarefas.md`, '- [ ] Pagar luz', '- [x] Pagar luz e água 📅 2026-12-04');
  await edit(`${T}/Tarefas.md`, '%% vault-sync:end tarefas %%', '- [ ] Nova tarefa 📅 2026-12-07\n%% vault-sync:end tarefas %%');
  await run();
  const luz = google.find('Pagar luz e água')!;
  assert.equal(luz.status, 'completed');
  assert.equal(luz.due, '2026-12-04T00:00:00.000Z');
  assert.equal(google.find('Nova tarefa')?.due, '2026-12-07T00:00:00.000Z');
  assert.match(await mirror(), /^- \[ \] Nova tarefa 📅 2026-12-07 %%t\d+%%\n- \[x\] Pagar luz e água 📅 2026-12-04 %%t\d+%%\n$/);
});

test('- [-] in the mirror note deletes the task in Google; while Google refuses, it stays marked', async () => {
  google.add('L_tarefas', 'Pagar luz', { notes: 'Fatura' });
  google.add('L_tarefas', 'Outra');
  await run();
  await edit(`${T}/Tarefas.md`, '- [ ] Pagar luz', '- [-] Pagar luz');
  google.failWrites = true;
  assert.ok((await run()).some((w) => w.includes('por enviar')));
  assert.match(await mirror(), /- \[-\] Pagar luz %%t\d+%%\n    > Fatura\n/);
  google.failWrites = false;
  google.writes = [];
  await run();
  assert.deepEqual(google.writes, ['personal delete g1']);
  assert.match(await mirror(), /^- \[ \] Outra %%t\d+%%\n$/);
  await run();
  assert.deepEqual(google.writes, ['personal delete g1'], 'nothing more to send');
});

test('- [-] in the day deletes the task, of a synced list or not, and waits for Google', async () => {
  const due = '2026-12-01T00:00:00.000Z';
  google.add('L_tarefas', 'Pagar luz', { due });
  google.add('L_cs', 'Só no dia', { due });
  await run();
  const day = path.relative(vault, dailyNotePath(config, '2026-12-01'));
  await fs.mkdir(path.dirname(path.join(vault, day)), { recursive: true });
  await write(day, DAILY_TEMPLATE);
  await run();
  await edit(day, '- [ ] Pagar luz', '- [-] Pagar luz');
  await edit(day, '- [ ] Só no dia', '- [-] Só no dia');
  google.failWrites = true;
  await run();
  assert.match(await read(day), /- \[-\] Pagar luz/);
  assert.match(await read(day), /- \[-\] Só no dia/);
  google.failWrites = false;
  google.writes = [];
  await run();
  assert.deepEqual(google.writes.sort(), ['personal delete g1', 'work delete g2']);
  assert.doesNotMatch(await read(day), /Pagar luz|Só no dia/);
  assert.equal(await mirror(), '');
});

test('- [-] on a task that repeats or has subtasks deletes nothing: the box goes back as it was', async () => {
  google.add('L_casa', 'Lavar');
  const parent = google.add('L_tarefas', 'Mudança');
  google.add('L_tarefas', 'Caixas', { parent: parent.id });
  await run();
  await edit(`${T}/Casa.md`, '- [ ] Lavar', '- [-] Lavar');
  await edit(`${T}/Tarefas.md`, '- [ ] Mudança', '- [-] Mudança');
  google.writes = [];
  const said = await run();
  assert.deepEqual(google.writes, []);
  assert.ok(said.some((w) => w.includes('"Lavar" repete-se')) && said.some((w) => w.includes('"Mudança" tem subtarefas')));
  assert.match(await mirror('Casa'), /^- \[ \] Lavar/);
  assert.match(await mirror(), /^- \[ \] Mudança/);
});

test('- [-] on a line with #gtask/, there or in the list: it stays cancelled, and unmarked is a new task', async () => {
  await write('Projetos/Casa.md', '- [ ] Pintar #gtask/tarefas\n- [-] Nunca enviada #gtask/tarefas\n');
  await run();
  assert.equal(google.find('Nunca enviada'), undefined);
  await edit(`${T}/Tarefas.md`, '- [ ] Pintar', '- [-] Pintar');
  await run();
  assert.equal(google.find('Pintar'), undefined);
  assert.equal(await read('Projetos/Casa.md'), '- [-] Pintar #gtask/tarefas\n- [-] Nunca enviada #gtask/tarefas\n');
  assert.equal(await others(), '');
  await run();
  assert.equal(google.find('Pintar'), undefined);
  await edit('Projetos/Casa.md', '- [-] Pintar', '- [ ] Pintar');
  await run();
  assert.ok(google.find('Pintar'));
});

test('deleting a line in the mirror note completes the task, and it is not listed again', async () => {
  google.add('L_tarefas', 'Pagar luz');
  await run();
  await edit(`${T}/Tarefas.md`, /- \[ \] Pagar luz %%t\d+%%\n/, '');
  await run();
  assert.equal(google.find('Pagar luz')!.status, 'completed');
  await run();
  assert.equal(await mirror(), '');
  assert.equal(google.lists.L_tarefas.tasks.length, 1, 'never deleted');
});

test('a task reopened in Google comes back to the mirror note, also while the agenda still shows it', async () => {
  const reopen = (title: string) => {
    const t = google.find(title)!;
    t.status = 'needsAction';
    delete t.completed;
  };
  // Due today, so the daily agenda keeps its ID after it leaves the mirror note.
  google.add('L_tarefas', 'Responder à Ana', { due: '2026-12-01T00:00:00.000Z' });
  await run();
  google.find('Responder à Ana')!.status = 'completed';
  google.find('Responder à Ana')!.completed = new Date(2026, 10, 1).toISOString();
  await run(); // ticked
  await run(); // and gone
  assert.equal(await mirror(), '');
  reopen('Responder à Ana');
  await run();
  assert.match(await mirror(), /^- \[ \] Responder à Ana 📅 2026-12-01 %%t\d+%%\n$/);

  // Its line deleted (completed by NotesBook), then reopened in Google.
  await edit(`${T}/Tarefas.md`, /- \[ \] Responder à Ana .*%%t\d+%%\n/, '');
  await run();
  assert.equal(google.find('Responder à Ana')!.status, 'completed');
  reopen('Responder à Ana');
  await run();
  assert.match(await mirror(), /^- \[ \] Responder à Ana 📅 2026-12-01 %%t\d+%%\n$/);
  assert.equal(google.find('Responder à Ana')!.status, 'needsAction', 'not completed again');
});

// --- Tagged lines --------------------------------------------------------------------------------

const P = 'Projetos/Festa.md';
const taggedNote = '# Festa\n\nTexto meu.\n- [ ] Convidar a [[Ana Lopes|Ana]] e o #grupo-teatro 🎭 #gtask/tarefas 📅 2026-12-06\n- [ ] Lista interna sem etiqueta\n';

test('a tagged line with a wikilink and a second tag: created as is, kept as is, listed in the mirror', async () => {
  await write(P, taggedNote);
  await run();
  const task = google.find('Convidar a [[Ana Lopes|Ana]] e o #grupo-teatro 🎭')!;
  assert.ok(task, google.lists.L_tarefas.tasks.map((t) => t.title).join(' | '));
  assert.equal(task.due, '2026-12-06T00:00:00.000Z');
  const text = await read(P);
  const id = idOf(text, 'Convidar');
  assert.equal(text, taggedNote.replace('📅 2026-12-06', `📅 2026-12-06 %%${id}%%`), 'only the ID was added');
  assert.equal(await others(), `- [ ] Convidar a [[Ana Lopes|Ana]] e o #grupo-teatro 🎭 · [[Projetos/Festa|Festa]] %%${id}%%\n`);
  assert.equal(await mirror(), '', 'its home is its own note, not the mirror');
  assert.ok(!google.find('Lista interna sem etiqueta'), 'untagged checkboxes are not synced');
});

test('a tagged line: a date change in Google and a tick from the mirror change only those parts, in place', async () => {
  await write(P, taggedNote);
  await run();
  const before = await read(P);
  google.find('Convidar a [[Ana Lopes|Ana]] e o #grupo-teatro 🎭')!.due = '2026-12-10T00:00:00.000Z';
  await run();
  assert.equal(await read(P), before.replace('2026-12-06', '2026-12-10'));
  await edit(`${T}/Tarefas.md`, /- \[ \] Convidar/, '- [x] Convidar');
  await run();
  assert.equal(await read(P), before.replace('2026-12-06', '2026-12-10').replace('- [ ] Convidar', '- [x] Convidar'));
  assert.equal(google.find('Convidar a [[Ana Lopes|Ana]] e o #grupo-teatro 🎭')!.status, 'completed');
  assert.match(await others(), /^- \[x\] Convidar a \[\[Ana Lopes\|Ana\]\]/, 'still listed in De outras notas, ticked');
});

test('a tagged line with the tag in the middle stays exactly as written when Google ticks it', async () => {
  const note = '- [ ] Ligar #gtask/tarefas ao [[João]] #urgente 📞 sobre a festa\n';
  await write(P, note);
  await run();
  const task = google.find('Ligar ao [[João]] #urgente 📞 sobre a festa')!;
  assert.ok(task);
  const id = idOf(await read(P), 'festa');
  task.status = 'completed';
  task.completed = new Date(2026, 11, 1, 9).toISOString();
  await run();
  assert.equal(await read(P), `- [x] Ligar #gtask/tarefas ao [[João]] #urgente 📞 sobre a festa %%${id}%%\n`);
});

test('a tagged line edited in its note: the text, with its wikilink and tag, goes to Google', async () => {
  await write(P, taggedNote);
  await run();
  await edit(P, 'e o #grupo-teatro 🎭', 'e o [[Rui]] #grupo-teatro 🎭 #urgente');
  await run();
  assert.ok(google.find('Convidar a [[Ana Lopes|Ana]] e o [[Rui]] #grupo-teatro 🎭 #urgente'));
});

test('a title changed in Google rewrites the tagged line as title, tag, date, ID', async () => {
  await write(P, taggedNote);
  await run();
  const id = idOf(await read(P), 'Convidar');
  google.find('Convidar a [[Ana Lopes|Ana]] e o #grupo-teatro 🎭')!.title = 'Convidar a [[Ana Lopes|Ana]] já';
  await run();
  assert.ok((await read(P)).includes(`- [ ] Convidar a [[Ana Lopes|Ana]] já #gtask/tarefas 📅 2026-12-06 %%${id}%%\n- [ ] Lista interna`));
});

test('removing the tag, or deleting the line, completes the task in Google', async () => {
  await write(P, taggedNote + '- [ ] Segunda #gtask/tarefas\n');
  await run();
  await edit(P, ' #gtask/tarefas 📅', ' 📅');
  await edit(P, /- \[ \] Segunda.*\n/, '');
  await run();
  assert.equal(google.find('Convidar a [[Ana Lopes|Ana]] e o #grupo-teatro 🎭')!.status, 'completed');
  assert.equal(google.find('Segunda')!.status, 'completed');
  assert.equal(await others(), '');
});

test('a note with tagged tasks can be moved and renamed', async () => {
  await write(P, taggedNote);
  await run();
  await fs.rename(path.join(vault, P), path.join(vault, '50 📔 Diário', 'A festa.md'));
  await run();
  assert.notEqual(google.find('Convidar a [[Ana Lopes|Ana]] e o #grupo-teatro 🎭')!.status, 'completed');
  assert.match(await others(), /\[\[50 📔 Diário\/A festa\|A festa\]\]/);
});

test('templates, comments and owned sections are not tagged tasks', async () => {
  await run();
  assert.equal(google.writes.length, 0);
  assert.ok(!google.find('tarefa') && !google.find('Modelo'));
});

// --- Shared with the agenda (feature 1) -----------------------------------------------------------

test('the agenda shows the same task with the same ID; a tick there reaches the mirror note', async () => {
  google.add('L_tarefas', 'Pagar luz', { due: '2026-12-01T00:00:00.000Z' });
  await run();
  const agendaFile = '50 📔 Diário/2026/12/2026-12-01.md';
  const id = idOf(await mirror(), 'Pagar luz');
  assert.ok((await read(agendaFile)).includes(`> - [ ] Pagar luz · *My Tasks* %%${id}%%`));
  await edit(agendaFile, '- [ ] Pagar luz', '- [x] Pagar luz');
  await run();
  assert.equal(google.find('Pagar luz')!.status, 'completed');
  assert.match(await mirror(), new RegExp(`^- \\[x\\] Pagar luz 📅 2026-12-01 %%${id}%%\\n$`));
});

// --- Conflicts ---------------------------------------------------------------------------------------

test('the text changed on both sides: Google wins, the status line says so, the log keeps mine', async () => {
  google.add('L_tarefas', 'Pagar luz');
  await run();
  google.find('Pagar luz')!.title = 'Pagar luz (Google)';
  await edit(`${T}/Tarefas.md`, '- [ ] Pagar luz', '- [ ] Pagar luz (cofre)');
  const status = await run();
  assert.match(await mirror(), /^- \[ \] Pagar luz \(Google\) %%t\d+%%\n$/);
  assert.ok(status.some((w) => /o texto mudou no Google e no cofre; ficou a versão do Google/.test(w)), status.join('\n'));
  assert.ok(warnings.some((w) => w.includes('"Pagar luz (cofre)"')));
});

// --- Recurring tasks -------------------------------------------------------------------------------------

test('recurring: ticks are sent, text and date edits are not (and are put back)', async () => {
  google.add('L_casa', '🐕👣', { due: '2026-12-01T00:00:00.000Z' });
  await run();
  await edit(`${T}/Casa.md`, '- [ ] 🐕👣 📅 2026-12-01', '- [x] 🐕👣 passeio longo 📅 2026-12-02');
  const status = await run();
  const t = google.find('🐕👣')!;
  assert.equal(t.status, 'completed');
  assert.equal(t.due, '2026-12-01T00:00:00.000Z');
  assert.match(await mirror('Casa'), /^- \[x\] 🐕👣 📅 2026-12-01 🔁 %%t\d+%%\n$/);
  assert.ok(status.some((w) => w.includes('repete-se')));
});

test('a task written here does not repeat, also in a list of repeating ones: it can be changed and deleted', async () => {
  await run();
  await edit(`${T}/Casa.md`, '%% vault-sync:start tarefas %%\n', '%% vault-sync:start tarefas %%\n- [ ] Agradecer 📅 2026-12-01\n');
  await run();
  await run();
  assert.match(await mirror('Casa'), /^- \[ \] Agradecer 📅 2026-12-01 %%t\d+%%\n$/, 'no 🔁, now or later');
  await edit(`${T}/Casa.md`, '- [ ] Agradecer', '- [ ] Agradecer a todas');
  await run();
  assert.ok(google.find('Agradecer a todas'));
  await edit(`${T}/Casa.md`, '- [ ] Agradecer', '- [-] Agradecer');
  await run();
  assert.equal(await mirror('Casa'), '');
  assert.ok(google.writes.some((w) => /delete/i.test(JSON.stringify(w))), JSON.stringify(google.writes));
});

test('an occurrence that disappears from Google leaves the mirror, without completing anything', async () => {
  config.taskLists[0].recurring = false;
  google.add('L_tarefas', 'Regar', { due: '2026-12-01T00:00:00.000Z' });
  await run();
  google.vanish('Regar');
  google.add('L_tarefas', 'Regar', { due: '2026-12-02T00:00:00.000Z' }); // the next occurrence, new ID
  await run();
  assert.match(await mirror(), /^- \[ \] Regar 📅 2026-12-02 🔁 %%t\d+%%\n$/, 'detected as recurring');
  assert.equal(google.writes.length, 0, 'nothing sent to Google');
});

test('a past day Google no longer lists leaves the note when there is a newer one, and stays as it is in Google', async () => {
  const day = (d: number) => ({ due: `2026-12-0${d}T00:00:00.000Z` });
  const [old, ticked, lastOne] = [google.add('L_casa', 'Regar', day(1)), google.add('L_casa', 'Regar', day(2)), google.add('L_casa', 'Limpar', day(1))];
  const once = google.add('L_tarefas', 'Ligar', day(1));
  await run();
  await edit(`${T}/Casa.md`, '- [ ] Regar 📅 2026-12-02', '- [x] Regar 📅 2026-12-02');
  for (const t of [old, ticked, lastOne, once]) google.unlisted.add(t.id);
  google.add('L_casa', 'Regar', day(3));
  google.add('L_tarefas', 'Ligar', day(3));
  await run();
  assert.match(await mirror('Casa'), /^- \[ \] Limpar 📅 2026-12-01 🔁 %%t\d+%%\n- \[ \] Regar 📅 2026-12-03 🔁 %%t\d+%%\n- \[x\] Regar 📅 2026-12-02 🔁 %%t\d+%%\n$/, 'the last of its title and the ticked one stay');
  assert.match(await mirror(), /Ligar 📅 2026-12-01.*\n.*Ligar 📅 2026-12-03/, 'two tasks of one name in a list that does not repeat are two tasks');
  assert.deepEqual(google.writes, [`personal patch ${ticked.id} {"done":true}`], 'only the tick is sent');
  await run();
  await run();
  assert.equal(google.writes.length, 1, 'its missing line is not taken as deleted');
  assert.equal(old.status, 'needsAction');
  google.unlisted.delete(old.id);
  await run();
  assert.match(await mirror('Casa'), /- \[ \] Regar 📅 2026-12-01/, 'listed again, it comes back');
});

test('a past day leaves for good even if its note was being changed at that moment', async () => {
  const old = google.add('L_casa', 'Regar', { due: '2026-12-01T00:00:00.000Z' });
  await run();
  google.unlisted.add(old.id);
  google.add('L_casa', 'Regar', { due: '2026-12-03T00:00:00.000Z' });
  await run(false, new ChangedMeanwhile('Casa.md', (t) => `${t}my own words\n`));
  await run();
  await run();
  assert.match(await mirror('Casa'), /^- \[ \] Regar 📅 2026-12-03 🔁 %%t\d+%%\n$/);
  assert.ok((await read(`${T}/Casa.md`)).endsWith('my own words\n'));
  assert.deepEqual(google.writes, []);
});

// --- Subtasks, the work account, failures, dry run ------------------------------------------

test('subtasks are not synced, and the status line says so', async () => {
  const parent = google.add('L_tarefas', 'Mudança');
  google.add('L_tarefas', 'Caixas', { parent: parent.id });
  const status = await run();
  assert.ok(!(await mirror()).includes('Caixas'));
  assert.ok(status.some((w) => w.includes('1 subtarefa não sincronizada')));
});

test('the work account is never written to', async () => {
  google.add('L_cs', 'Do work');
  await write(P, taggedNote);
  google.add('L_tarefas', 'Pagar luz');
  await run();
  await edit(`${T}/Tarefas.md`, '- [ ] Pagar luz', '- [x] Pagar luz');
  await run();
  assert.ok(google.writes.length > 0);
  assert.deepEqual(google.writes.filter((w) => w.startsWith('work')), []);
});

test('if Google rejects a change, the vault keeps it and it is sent next time', async () => {
  google.add('L_tarefas', 'Pagar luz');
  await run();
  await edit(`${T}/Tarefas.md`, '- [ ] Pagar luz', '- [x] Pagar luz');
  google.failWrites = true;
  const status = await run();
  assert.match(await mirror(), /^- \[x\] Pagar luz/);
  assert.ok(status.some((w) => w.includes('alteração de tarefa por enviar')));
  google.failWrites = false;
  await run();
  assert.equal(google.find('Pagar luz')!.status, 'completed');
});

test("a note that changed while syncing: its old text is not taken as an edit next time", async () => {
  await write(P, taggedNote);
  await run();
  const before = await read(P);
  google.find('Convidar a [[Ana Lopes|Ana]] e o #grupo-teatro 🎭')!.title = 'Novo título';
  // The write to the note fails once (I was editing it at that moment).
  class OnceFailing extends VaultIO {
    failed = false;
    override async update(file: string, expected: string, next: string, what: string) {
      if (!this.failed && file.endsWith('Festa.md')) {
        this.failed = true;
        return false;
      }
      return super.update(file, expected, next, what);
    }
  }
  await run(false, new OnceFailing(false, () => {}));
  assert.equal(await read(P), before);
  await run();
  assert.equal(google.find('Novo título')?.title, 'Novo título', 'Google kept its title');
  assert.ok((await read(P)).includes('- [ ] Novo título #gtask/tarefas'));
});

test('dry run: nothing sent to Google, nothing written', async () => {
  google.add('L_tarefas', 'Pagar luz');
  await write(P, taggedNote);
  const before = await read(P);
  await run(true);
  assert.equal(google.writes.length, 0);
  assert.equal(await read(P), before);
  await assert.rejects(fs.stat(path.join(vault, T, 'Tarefas.md')));
});

// --- New lists ---------------------------------------------------------------------------------------------

test('sync new lists: a list made in Google later is synced, with a tag and a note from its name', async () => {
  config.accounts[0].syncNewLists = true;
  google.lists.L_velha = { account: 'personal', title: 'Old list', tasks: [] };
  await run();
  assert.equal(savedLists.length, 0, 'the lists already there are left as they are');
  google.lists.L_geral = { account: 'personal', title: '📮 Geral', tasks: [] };
  google.lists.L_dup = { account: 'personal', title: 'Tarefas', tasks: [] };
  google.add('L_geral', 'Por responder: Inscrição (de Ana Silva)', { due: '2026-12-03T00:00:00.000Z', notes: 'Abrir o email' });
  await run();
  assert.deepEqual(savedLists, [[
    { key: 'geral', account: 'personal', listId: 'L_geral', note: 'Geral', recurring: false },
    { key: 'tarefas-2', account: 'personal', listId: 'L_dup', note: 'Tarefas 2', recurring: false },
  ]]);
  assert.match(await mirror('Geral'), /^- \[ \] Por responder: Inscrição \(de Ana Silva\) 📅 2026-12-03 %%t\d+%%\n    > Abrir o email\n$/);
  // Renamed in Google: same tag and note. Unsynced later (on the settings page): not added again.
  google.lists.L_geral.title = '[geral]';
  config.taskLists = config.taskLists.filter((l) => l.listId !== 'L_dup');
  await run();
  assert.equal(savedLists.length, 1);
  assert.ok(config.taskLists.some((l) => l.listId === 'L_geral' && l.note === 'Geral'));
});

test('sync new lists: off, or with Tasks off, nothing is added; a list that could not be saved is tried again', async () => {
  google.lists.L_a = { account: 'personal', title: 'A', tasks: [] };
  await run();
  google.lists.L_b = { account: 'personal', title: 'B', tasks: [] };
  await run();
  assert.equal(savedLists.length, 0, 'option off');

  config.accounts[0].syncNewLists = true;
  await run(); // the lists there now are known
  google.lists.L_c = { account: 'personal', title: 'C', tasks: [] };
  saveFails = true;
  await run();
  assert.ok(!config.taskLists.some((l) => l.listId === 'L_c'));
  saveFails = false;
  await run();
  assert.deepEqual(savedLists.map((s) => s.map((l) => l.listId)), [['L_c']]);

  config.accounts[1].syncNewLists = true;
  config.accounts[1].taskSync = false;
  await run();
  google.lists.L_w = { account: 'work', title: 'W', tasks: [] };
  await run();
  assert.equal(savedLists.length, 1, 'not for an account with Tasks off');
});

test('sync new lists: a dry run saves nothing', async () => {
  config.accounts[0].syncNewLists = true;
  await run();
  google.lists.L_d = { account: 'personal', title: 'D', tasks: [] };
  await run(true);
  assert.deepEqual(savedLists, []);
  assert.ok(!config.taskLists.some((l) => l.listId === 'L_d'));
});

/** A note changed by hand at the moment it was to be written: the first write to `name` fails. */
class ChangedMeanwhile extends VaultIO {
  private left = true;
  private name: string;
  private change: (text: string) => string;
  constructor(name: string, change: (text: string) => string) {
    super(false, () => {});
    this.name = name;
    this.change = change;
  }
  override async update(file: string, expected: string, next: string, what: string) {
    if (this.left && file.endsWith(this.name)) {
      this.left = false;
      await fs.writeFile(file, this.change(await fs.readFile(file, 'utf8')));
    }
    return super.update(file, expected, next, what);
  }
}

test("a new task from Google whose note changed while syncing is not taken as a line that was deleted", async () => {
  google.add('L_tarefas', 'Pagar luz');
  await run();
  google.add('L_tarefas', 'Pagar gás');
  await run(false, new ChangedMeanwhile('Tarefas.md', (t) => t.replace('- [ ] Pagar luz', '- [x] Pagar luz')));
  await run();
  assert.equal(google.find('Pagar gás')!.status, 'needsAction', 'still open in Google');
  assert.equal(google.find('Pagar luz')!.status, 'completed', 'the tick made meanwhile counts');
  assert.match(await mirror(), /- \[ \] Pagar gás %%t\d+%%/);
});

test('a task written in the note that changed while syncing is made only once', async () => {
  google.add('L_tarefas', 'Pagar luz');
  await run();
  await edit(`${T}/Tarefas.md`, '%% vault-sync:end tarefas %%', '- [ ] Comprar pão\n%% vault-sync:end tarefas %%');
  await run(false, new ChangedMeanwhile('Tarefas.md', (t) => t.replace('%% vault-sync:end tarefas %%', '- [ ] Comprar leite\n%% vault-sync:end tarefas %%')));
  await run();
  await run();
  assert.deepEqual(google.writes.filter((x) => x.includes('insert')), ['personal insert Comprar pão', 'personal insert Comprar leite']);
  assert.equal(google.find('Comprar pão')!.status, 'needsAction');
  assert.equal((await mirror()).match(/Comprar pão/g)!.length, 1);
});
