// SPDX-License-Identifier: GPL-3.0-or-later
// Vault roles: where everything is in the vault comes from the settings, never from the code.

import { PT_PROPERTIES } from '../src/vault/propertyNames.ts';
import assert from 'node:assert/strict';
import { DEFAULT_HABITS } from '../src/habits.ts';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { validateConfig } from '../src/config.ts';
import type { GoogleApi } from '../src/google/api.ts';
import type { Log } from '../src/log.ts';
import { emptyState } from '../src/state.ts';
import { refresh } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';
import { DEFAULT_ROLES, dailyNote, phoneLogNote } from '../src/vault/roles.ts';
import { saveTemplate, showDivider } from '../src/notebook.ts';
import { notesbookFileContent, writeNotesbookFile } from '../src/vault/notesbookFile.ts';
import { PT_LAYOUT, PT_SLEEP_HABIT, ptHabits } from './helpers.ts';

const base = { vaultPath: 'C:\\vault', oauth: { clientId: 'x', clientSecret: 'y' }, accounts: [{ key: 'personal', calendars: [] }] };
const roles = (extra: object) => validateConfig({ ...base, ...extra });

test("a settings file without a vault block gets a new user's layout", () => {
  assert.deepEqual(roles({}).config!.vault, DEFAULT_ROLES);
  assert.deepEqual(roles({ language: 'pt' }).config!.vault, { ...DEFAULT_ROLES, propertyNames: PT_PROPERTIES }, 'property names in its language');
  // The calendars' "inbox" rule is the inbox.
  const cal = roles({ accounts: [{ key: 'p', calendars: [{ id: 'a', name: 'A' }] }] }).config!;
  assert.deepEqual(cal.accounts[0].calendars[0].notes, { kind: 'folder', folder: 'Inbox', perSeries: true, inbox: true });
});

test('a vault block: what it sets, and neutral defaults for the rest', () => {
  // The reviews and media are the exception: left out, they're off. The event property names left out are the
  // language's.
  assert.deepEqual(roles({ vault: {} }).config!.vault, { ...DEFAULT_ROLES, reviewsFolder: '', reviewTemplate: '', monthReviewTemplate: '', yearReviewTemplate: '', mediaFolder: '', mediaHub: '', mediaTemplate: '', peopleFolder: '' });
  const c = roles({
    vault: { dailyFolder: 'Journal', dailyFormat: 'YYYY/YYYY-MM-DD', inboxFolder: 'Caixa', phone: { folder: 'Phone' } },
    accounts: [{ key: 'p', calendars: [{ id: 'a', name: 'A', notes: 'inbox' }] }],
  }).config!;
  assert.equal(c.vault.dailyFolder, 'Journal');
  assert.equal(c.vault.tasksFolder, 'Tasks');
  assert.deepEqual(c.vault.phone, { folder: 'Phone', logFile: 'YYYY-MM Phone log.md', statusFile: 'Phone app status.md', dataFile: 'YYYY-MM {type} (phone).md' });
  assert.deepEqual(c.accounts[0].calendars[0].notes, { kind: 'folder', folder: 'Caixa', perSeries: true, inbox: true });
  assert.equal(dailyNote(c.vault, '2026-12-02'), 'Journal/2026/2026-12-02.md');
});

test('daily note names follow the format, as Obsidian names them', () => {
  assert.equal(dailyNote(PT_LAYOUT, '2026-12-02'), '50 📔 Diário/2026/12/2026-12-02.md');
  assert.equal(dailyNote(DEFAULT_ROLES, '2026-12-02'), 'Daily/2026-12-02.md');
  assert.equal(dailyNote({ ...DEFAULT_ROLES, dailyFormat: 'YYYY-MM-DD dddd', dailyFolder: '' }, '2026-12-02'), '2026-12-02 Wednesday.md');
  assert.equal(phoneLogNote(PT_LAYOUT, '2026-12'), '40 💪 Saúde/Treino/Diário/2026-12 Treinos (telemóvel).md');
});

test('every role is checked: inside the vault, never a hidden folder, notes are .md, names have what they need', () => {
  const fields = (v: object) => roles({ vault: v }).errors.map((e) => e.field);
  assert.deepEqual(fields({ dailyFolder: 'C:\\Daily' }), ['vault.dailyFolder']);
  assert.deepEqual(fields({ tasksFolder: '.obsidian/x' }), ['vault.tasksFolder']);
  assert.deepEqual(fields({ dailyTemplate: 'Templates/Daily' }), ['vault.dailyTemplate']);
  assert.deepEqual(fields({ habitsNote: '../Habits.md' }), ['vault.habitsNote']);
  assert.deepEqual(fields({ dailyFormat: 'YYYY-MM' }), ['vault.dailyFormat'], 'no day');
  assert.deepEqual(fields({ dailyFormat: '../YYYY-MM-DD' }), ['vault.dailyFormat']);
  assert.deepEqual(fields({ phone: { logFile: 'Phone.md' } }), ['vault.phone.logFile'], 'no month');
  assert.deepEqual(fields({ phone: { statusFile: 'Phone/Status.md' } }), ['vault.phone.statusFile'], 'a name, not a path');
  assert.deepEqual(fields({ monthlyNotes: 'x' }), ['vault.monthlyNotes']);
});

// --- A whole refresh against a vault laid out with the neutral defaults ---------------------------------------

const quiet: Log = { info() {}, warn() {} };
const google: GoogleApi = {
  async events() {
    return [];
  },
  async taskLists() {
    return [];
  },
  async tasks() {
    return [];
  },
  async setTaskDone() {},
  async upcomingEvents() {
    return [];
  },
  async insertEvent(): Promise<never> {
    throw new Error('not used');
  },
  async changeEvent(): Promise<never> {
    throw new Error('not used');
  },
  async deleteEvent(): Promise<never> {
    throw new Error('not used');
  },
  async getEvent() {
    return null;
  },
  async series() {
    return null;
  },
  async getTask() {
    return null;
  },
  async insertTask(): Promise<never> {
    throw new Error('not used');
  },
  async patchTask() {},
  async deleteTask() {},
};

let vault: string;
beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-roles-'));
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});
const write = async (rel: string, text: string) => {
  await fs.mkdir(path.dirname(path.join(vault, rel)), { recursive: true });
  await fs.writeFile(path.join(vault, rel), text);
};
const read = (rel: string) => fs.readFile(path.join(vault, rel), 'utf8');

test('neutral layout: daily note, habits, training log, phone log and monthly notes all where the roles say', async () => {
  await write('Templates/Daily.md', '---\nexercise: false\nsteps: 0\nsteps_level: 0\n---\n# {{title}}\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n');
  await write('Templates/Health month.md', '# {{title}}\n');
  await write('Templates/Training month.md', '# {{title}}\n');
  await write('Habits.md', '---\nwater_goal: 2\nsteps_active: 1000\nsteps_power: 2000\n---\n');
  await write('Health/Training/2026-12 Training.md', '### 2026-12-01 · Rotina\n');
  await write('Health/Phone/2026-12 Phone log.md', '### 2026-12-02\n- Steps: 1500\n');
  await fs.mkdir(path.join(vault, '.obsidian'));
  const config = validateConfig({ ...base, vaultPath: vault, vault: {} }).config!;
  const state = emptyState();
  const now = new Date(2026, 11, 2, 9, 0);
  await refresh({ config, google, state, io: new VaultIO(false, () => {}), log: quiet, now });

  const today = await read('Daily/2026-12-02.md');
  assert.match(today, /^# 2026-12-02$/m, 'from the daily template');
  assert.match(today, /^steps: 1500$/m, 'steps from the phone log in Health/Phone');
  assert.match(today, /^steps_level: 1$/m, 'goals from Habits.md');
  assert.ok(!today.includes('⚠️'), today);
  // The training log (read for treino) and the other monthly note were already there or made now.
  assert.equal(await read('Health/2026-12 Health.md'), '# 2026-12 Health\n');
  assert.equal(await read('Health/Training/2026-12 Training.md'), '### 2026-12-01 · Rotina\n', 'existing: untouched');
  const yesterday = await fs.readFile(path.join(vault, 'Daily/2026-12-01.md'), 'utf8').catch(() => null);
  assert.equal(yesterday, null, 'only today is created');
  const { folder, logFile, statusFile } = DEFAULT_ROLES.phone;
  assert.deepEqual(JSON.parse(await read('NotesBook.json')).phone, { folder, logFile, statusFile, capturesFile: 'Shared notes (phone).md', dataTypes: ['steps', 'exercise', 'hydration'], dataFiles: { hydration: 'YYYY-MM Hydration (phone).md' } });
  // Nothing anywhere with the old layout's names.
  const all = (await fs.readdir(vault, { recursive: true })).map(String);
  assert.ok(!all.some((p) => /Diário|Saúde|Inbox|Tarefas|Templates[\\/]Diário/.test(p)), all.join('\n'));
});

// --- NotesBook.json: the phone app's settings, written by the service ----------------------------------------

test('NotesBook.json says what test/fixtures/notesbook.json says (the phone app is tested on the same file)', async () => {
  const fixture = await fs.readFile(path.join(import.meta.dirname, 'fixtures', 'notesbook.json'), 'utf8');
  assert.equal(notesbookFileContent({ vault: PT_LAYOUT, habits: ptHabits(), language: 'pt' }), fixture.replace(/\r\n/g, '\n'));
});

test('NotesBook.json says how the vault syncs, and the command that sends the phone app\'s files', () => {
  const sync = (o: { vaultSync?: any; syncCommand?: string }) => JSON.parse(notesbookFileContent({ vault: DEFAULT_ROLES, habits: DEFAULT_HABITS, ...o })).sync;
  assert.deepEqual(sync({}), { method: 'syncthing' }, 'left out: Syncthing, which has no command');
  assert.deepEqual(sync({ vaultSync: 'git' }), { method: 'git', command: 'obsidian-git:push' });
  assert.deepEqual(sync({ vaultSync: 'other' }), { method: 'other' }, 'no command of its own');
  assert.deepEqual(sync({ vaultSync: 'other', syncCommand: 'remotely-save:start-sync' }), { method: 'other', command: 'remotely-save:start-sync' });
  assert.deepEqual(sync({ vaultSync: 'git', syncCommand: '  ' }), { method: 'git', command: 'obsidian-git:push' }, 'blank: the method\'s own');
});

test("NotesBook.json says the notebook's dividers, for the phone app's tabs: in its order, without the ones turned off", async () => {
  const stateDir = path.join(vault, '.state');
  for (const f of ['10 🎨 Crafts/Scarf.md', '20 🌱 Garden/Beans.md', '80 📦 Archive/Old.md', 'Loose.md']) {
    await fs.mkdir(path.dirname(path.join(vault, f)), { recursive: true });
    await fs.writeFile(path.join(vault, f), 'x');
  }
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, habits: ptHabits(), language: 'en' as const, stateDir };
  const said = async () => {
    await writeNotesbookFile(c, new VaultIO(false, () => {}));
    return JSON.parse(await read('NotesBook.json')).dividers.filter((d: { name: string }) => ['Crafts', 'Garden', 'Archive', ''].includes(d.name));
  };
  assert.deepEqual((await said()).map((d: any) => [d.folder, d.name, d.icon, d.archive ?? false]), [
    ['10 🎨 Crafts', 'Crafts', '🎨', false], ['20 🌱 Garden', 'Garden', '🌱', false], ['80 📦 Archive', 'Archive', '📦', true], ['', '', '', false],
  ]);
  await showDivider({ ...c, stateDir }, '20 🌱 Garden', false);
  assert.ok(!(await said()).some((d: any) => d.name === 'Garden'));

  // How far back a ticked task still reaches Google.
  await writeNotesbookFile({ ...c, tickLookbackDays: 14 }, new VaultIO(false, () => {}));
  assert.equal(JSON.parse(await read('NotesBook.json')).day.tickDays, 14);

  // What a new note starts from: a template of the vault, or NotesBook's own project note.
  await saveTemplate(stateDir, '10 🎨 Crafts', 'Templates/Craft.md');
  await saveTemplate(stateDir, '80 📦 Archive', 'project');
  await fs.mkdir(path.join(vault, '.obsidian'), { recursive: true });
  await fs.writeFile(path.join(vault, '.obsidian', 'templates.json'), '{"dateFormat":"D/M/YYYY"}');
  const [crafts, archive] = await said();
  assert.equal(crafts.template, 'Templates/Craft.md');
  assert.match(archive.templateText, /# \{\{title\}\}/);
  assert.deepEqual(JSON.parse(await read('NotesBook.json')).templates, { dateFormat: 'D/M/YYYY' });
});

test('NotesBook.json is written when missing or different, and otherwise left alone', async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, habits: ptHabits(), language: 'en' as const };
  assert.equal(await writeNotesbookFile(c, io), true);
  const { folder, logFile, statusFile } = DEFAULT_ROLES.phone;
  const { day, ...file } = JSON.parse(await read('NotesBook.json'));
  assert.deepEqual([day.folder, day.habits.length], [DEFAULT_ROLES.dailyFolder, ptHabits().length]);
  assert.deepEqual(file, { version: 1, language: 'en', phone: { folder, logFile, statusFile, capturesFile: 'Shared notes (phone).md', dataTypes: ['steps', 'exercise'], dataFiles: {} }, home: 'Home.md', inbox: 'Inbox', reviews: 'Reviews', sync: { method: 'syncthing' } });
  const { mtimeMs } = await fs.stat(path.join(vault, 'NotesBook.json'));
  assert.equal(await writeNotesbookFile(c, io), false);
  assert.equal((await fs.stat(path.join(vault, 'NotesBook.json'))).mtimeMs, mtimeMs);
  await writeNotesbookFile({ vaultPath: vault, vault: { ...DEFAULT_ROLES, phone: { ...DEFAULT_ROLES.phone, folder: 'Phone' } }, habits: ptHabits() }, io);
  assert.equal(JSON.parse(await read('NotesBook.json')).phone.folder, 'Phone');
  // Dry run: nothing on disk.
  await fs.rm(path.join(vault, 'NotesBook.json'));
  await writeNotesbookFile(c, new VaultIO(true, () => {}));
  await assert.rejects(read('NotesBook.json'));
});

test("NotesBook.json tells the phone app which of its syncs reached the PC (from its status file)", async () => {
  const io = new VaultIO(false, () => {});
  const c = { vaultPath: vault, vault: DEFAULT_ROLES, habits: ptHabits() };
  await fs.mkdir(path.join(vault, 'Health', 'Phone'), { recursive: true });
  const status = path.join(vault, 'Health', 'Phone', DEFAULT_ROLES.phone.statusFile);
  await fs.writeFile(status, '---\nultima_sincronizacao: 2026-12-03T22:58:00Z\nresultado: "OK"\n---\n');
  await writeNotesbookFile(c, io);
  assert.equal(JSON.parse(await read('NotesBook.json')).phone.receivedSync, '2026-12-03T22:58:00Z');
  // A newer sync arrives: NotesBook.json follows.
  await fs.writeFile(status, '---\nultima_sincronizacao: 2026-12-04T01:58:00Z\n---\n');
  assert.equal(await writeNotesbookFile(c, io), true);
  assert.equal(JSON.parse(await read('NotesBook.json')).phone.receivedSync, '2026-12-04T01:58:00Z');
  // A garbled date isn't passed on.
  await fs.writeFile(status, '---\nultima_sincronizacao: ontem\n---\n');
  await writeNotesbookFile(c, io);
  assert.equal(JSON.parse(await read('NotesBook.json')).phone.receivedSync, undefined);
});

test('NotesBook.json lists the data the habits use, and names a file for each type outside the log', () => {
  const sleep = JSON.parse(notesbookFileContent({ vault: PT_LAYOUT, habits: [...ptHabits(), PT_SLEEP_HABIT] })).phone;
  assert.deepEqual(sleep.dataTypes, ['steps', 'exercise', 'sleep']);
  assert.deepEqual(sleep.dataFiles, { sleep: 'YYYY-MM Sleep (telemóvel).md' });
  // The app counts the days in a row too: a night without data doesn't break them.
  const { habits } = JSON.parse(notesbookFileContent({ vault: PT_LAYOUT, habits: [...ptHabits(), PT_SLEEP_HABIT] })).day;
  assert.deepEqual(habits.filter((h: { gaps?: boolean }) => h.gaps).map((h: { property: string }) => h.property), ['sono']);
  const fresh = JSON.parse(notesbookFileContent({ vault: DEFAULT_ROLES, habits: DEFAULT_HABITS })).phone;
  assert.deepEqual(fresh.dataTypes, ['steps', 'exercise', 'hydration']);
  assert.deepEqual(fresh.dataFiles, { hydration: 'YYYY-MM Hydration (phone).md' });
  // Only manual habits: the app reads nothing.
  assert.deepEqual(JSON.parse(notesbookFileContent({ vault: DEFAULT_ROLES, habits: [DEFAULT_HABITS[0]] })).phone.dataTypes, []);
});

test("the phone file names are ones the phone app accepts too", () => {
  const fields = (phone: object) => roles({ vault: { phone } }).errors.map((e) => e.field);
  assert.deepEqual(fields({ statusFile: '.status.md' }), ['vault.phone.statusFile']);
  assert.deepEqual(fields({ statusFile: 'YYYY-MM status.md' }), ['vault.phone.statusFile']);
  assert.deepEqual(fields({ logFile: 'YYYY-MM\tlog.md' }), ['vault.phone.logFile']);
  assert.deepEqual(fields({ logFile: 'YYYY-MM Log.MD', folder: 'Phone' }), []);
});
