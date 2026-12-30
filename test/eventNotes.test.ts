// SPDX-License-Identifier: GPL-3.0-or-later
// Feature 2, end to end: refreshes against a temporary vault and a fake Google Calendar.

import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { type Config, type TitleRule, validateConfig } from '../src/config.ts';
import { matchRule, notePlace, updateEventNotes } from '../src/eventNotes.ts';
import { calendarPreview } from '../src/settings/calendarPreview.ts';
import { noteRequirements } from '../src/settings/vaultRequirements.ts';

import { INBOX_RULE, PT_LAYOUT, myRoles, ptHabits } from './helpers.ts';
import type { EventInfo, SeriesInfo } from '../src/events.ts';
import { whenStart } from '../src/events.ts';
import type { CalendarEvent } from '../src/agenda.ts';
import type { GoogleApi } from '../src/google/api.ts';
import type { Log } from '../src/log.ts';
import { type State, emptyState } from '../src/state.ts';
import { refresh } from '../src/sync.ts';
import { VaultIO } from '../src/vault/io.ts';

// The template of the Portuguese example layout.
const TEMPLATE =
  '---\ndata: \nhora: \nlocal: \ncalendario: \nevento_id: \nestado_evento: \n---\n' +
  '%% vault-sync:start evento %%\n%% vault-sync:end evento %%\n\n## Notas\n';
const INBOX = '00 📥 Inbox';
const CLUB = 'Clubs/Book Club/Inbox';

/** Events per calendar ID; series are their occurrences (seriesId), plus a deleted flag. */
class FakeCalendar implements GoogleApi {
  cals = new Map<string, EventInfo[]>();
  deletedSeries = new Set<string>();
  asked: string[] = [];

  add(cal: string, ...events: EventInfo[]) {
    this.cals.set(cal, [...(this.cals.get(cal) ?? []), ...events]);
  }
  find(id: string): EventInfo | undefined {
    for (const evs of this.cals.values()) for (const e of evs) if (e.id === id) return e;
  }
  remove(id: string) {
    for (const [c, evs] of this.cals) this.cals.set(c, evs.filter((e) => e.id !== id));
  }
  async upcomingEvents(_a: string, cal: string, from: Date, to: Date) {
    this.asked.push(cal);
    return structuredClone((this.cals.get(cal) ?? []).filter((e) => whenStart(e.when) >= from.getTime() - 86_400_000 && whenStart(e.when) < to.getTime()));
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
  async getEvent(_a: string, cal: string, id: string) {
    return structuredClone((this.cals.get(cal) ?? []).find((e) => e.id === id) ?? null);
  }
  async series(_a: string, cal: string, sid: string, from: Date, to: Date): Promise<SeriesInfo | null> {
    const all = (this.cals.get(cal) ?? []).filter((e) => e.seriesId === sid).sort((a, b) => whenStart(a.when) - whenStart(b.when));
    if (this.deletedSeries.has(sid) || all.length === 0) return null;
    const inRange = all.filter((e) => whenStart(e.when) >= from.getTime() && whenStart(e.when) < to.getTime());
    return structuredClone({ instances: inRange, next: all.find((e) => !e.cancelled && whenStart(e.when) >= from.getTime()) ?? null });
  }
  /** Whether the agenda's call returns the day's events too (most tests only look at event notes). */
  agenda = false;
  async events(_a: string, cal: string, from: Date, to: Date): Promise<Omit<CalendarEvent, 'calendar'>[]> {
    if (!this.agenda) return [];
    return (this.cals.get(cal) ?? [])
      .filter((e) => !e.cancelled && !e.declined && whenStart(e.when) >= from.getTime() && whenStart(e.when) < to.getTime())
      .map((e) => ({
        id: e.id,
        seriesId: e.seriesId,
        title: e.title,
        ...(e.when.allDay ? { allDay: true, startDate: e.when.date, endDate: e.when.endDate } : { allDay: false, start: e.when.start, end: e.when.end }),
      }));
  }
  async taskLists() {
    return [];
  }
  async tasks() {
    return [];
  }
  async setTaskDone() {}
  async getTask() {
    return null;
  }
  async insertTask(): Promise<never> {
    throw new Error('not used');
  }
  async patchTask() {}
  async deleteTask() {}
}

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);
let seq = 0;
function ev(title: string, d: number, h: number, extra: Partial<EventInfo> = {}): EventInfo {
  return {
    id: `e${++seq}`,
    cancelled: false,
    declined: false,
    title,
    description: '',
    location: '',
    when: { allDay: false, start: at(d, h), end: at(d, h + 1) },
    ...extra,
  };
}
/** A weekly series from day `d`, `n` times. */
function weekly(sid: string, title: string, d: number, h: number, n: number, extra: Partial<EventInfo> = {}): EventInfo[] {
  return Array.from({ length: n }, (_, i) => {
    const start = at(d + 7 * i, h);
    return ev(title, d + 7 * i, h, { id: `${sid}_${i}`, seriesId: sid, original: { allDay: false, start }, ...extra });
  });
}

const quiet: Log = { info() {}, warn() {} };
let vault: string;
let config: Config;
let google: FakeCalendar;
let state: State;
let now: Date;

beforeEach(async () => {
  vault = await fs.mkdtemp(path.join(os.tmpdir(), 'notesbook-os-test-'));
  for (const dir of [INBOX, CLUB, '80 🧩 Templates', '50 📔 Diário']) await fs.mkdir(path.join(vault, dir), { recursive: true });
  await fs.writeFile(path.join(vault, PT_LAYOUT.eventTemplate), TEMPLATE);
  await fs.writeFile(path.join(vault, '80 🧩 Templates', 'Diário.md'), '---\nler: false\n---\n%% vault-sync:start agenda %%\n%% vault-sync:end agenda %%\n');
  await fs.writeFile(path.join(vault, PT_LAYOUT.habitsNote), '---\nobjetivo_ativo: 6100\nobjetivo_power: 8400\n---\n');
  config = {
    vaultPath: vault,
    stateDir: path.join(vault, '.state'),
    oauth: { clientId: 'x', clientSecret: 'y' },
    accounts: [
      {
        key: 'personal',
        taskSync: true,
        calendars: [
          { id: 'events', name: 'Events', agenda: true, notes: INBOX_RULE },
          { id: 'todo', name: 'To Do', agenda: true, notes: INBOX_RULE },
          { id: 'health', name: 'Health', agenda: true, notes: { kind: 'ignore' } },
        ],
      },
      { key: 'work', taskSync: true, calendars: [{ id: 'primary', name: 'Book Club', agenda: true, notes: { kind: 'folder', folder: CLUB, perSeries: false } }] },
    ],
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
    notebook: false,
    theme: 'system',
    notesIn: 'notesbook',
    openIn: 'window',
    taskLists: [],
    apps: [],
    tmdbKey: '',
    igdbKey: '',
    notifications: { off: [], balloons: true },
    language: 'pt' as const,
  };
  google = new FakeCalendar();
  state = emptyState();
  now = at(1, 10);
});
afterEach(async () => {
  await fs.rm(vault, { recursive: true, force: true });
});

async function run(dryRun = false): Promise<VaultIO> {
  const io = new VaultIO(dryRun, () => {});
  await refresh({ config, google, state, io, log: quiet, now });
  return io;
}
const read = (rel: string) => fs.readFile(path.join(vault, rel), 'utf8');
const list = async (dir: string) => (await fs.readdir(path.join(vault, dir))).sort();
const prop = (text: string, key: string) => new RegExp(`^${key}: ?(.*)$`, 'm').exec(text)?.[1];
const today = () => read('50 📔 Diário/2026/12/2026-12-01.md');

// --- Which calendars and which events ----------------------------------------------------------

test('only listed calendars with a notes rule are read; ignored and unlisted ones never create notes', async () => {
  google.add('health', ev('Consulta', 3, 9));
  google.add('unlisted', ev('Outro', 3, 9));
  await run();
  assert.deepEqual(google.asked.sort(), ['events', 'primary', 'todo']);
  assert.deepEqual(await list(INBOX), []);
});

test('an upcoming event gets a note in the inbox, from the template', async () => {
  google.add('events', ev('Jantar com a Ana', 5, 20, { id: 'jantar1', location: 'Rua do Sol, 12', description: 'Levar <b>vinho</b>' }));
  await run();
  assert.deepEqual(await list(INBOX), ['2026-12-05 Jantar com a Ana.md']);
  assert.equal(
    await read(`${INBOX}/2026-12-05 Jantar com a Ana.md`),
    '---\ndata: 2026-12-05\nhora: "20:00–21:00"\nlocal: Rua do Sol, 12\ncalendario: Events\nevento_id: jantar1\nestado_evento: agendado\n---\n' +
      '%% vault-sync:start evento %%\nLevar vinho\n%% vault-sync:end evento %%\n\n## Notas\n',
  );
});

test('no notes for past, cancelled, declined or far-off events; all-day today counts', async () => {
  google.add(
    'events',
    ev('Mais cedo hoje', 1, 8),
    ev('Cancelado', 3, 9, { cancelled: true }),
    ev('Recusado', 3, 10, { declined: true }),
    ev('Daqui a 3 semanas', 22, 9),
    ev('Feriado', 1, 0, { when: { allDay: true, date: '2026-12-01', endDate: '2026-12-02' } }),
    ev('Daqui a 13 dias', 14, 9),
  );
  await run();
  assert.deepEqual(await list(INBOX), ['2026-12-01 Feriado.md', '2026-12-14 Daqui a 13 dias.md']);
  assert.equal(prop(await read(`${INBOX}/2026-12-01 Feriado.md`), 'hora'), 'dia todo');
});

test('A club calendar: one note per occurrence, in its own folder', async () => {
  google.add('primary', ...weekly('ag', 'Reunião de direção', 3, 18, 4));
  await run();
  assert.deepEqual(await list(CLUB), ['2026-12-03 Reunião de direção.md', '2026-12-10 Reunião de direção.md']);
  assert.equal(prop(await read(`${CLUB}/2026-12-10 Reunião de direção.md`), 'evento_id'), 'ag_1');
  assert.deepEqual(await list(INBOX), []);
});

test('To Do (inbox): one note per series, with Próximas datas including moved and cancelled dates', async () => {
  const s = weekly('rev', 'Revisão semanal', 6, 19, 9);
  s[1].when = { allDay: false, start: at(13, 20), end: at(13, 21) }; // moved by an hour
  s[2].cancelled = true;
  google.add('todo', ...s);
  await run();
  assert.deepEqual(await list(INBOX), ['Revisão semanal.md']);
  const text = await read(`${INBOX}/Revisão semanal.md`);
  assert.equal(prop(text, 'evento_id'), 'rev');
  assert.equal(prop(text, 'data'), '2026-12-06');
  assert.ok(
    text.includes(
      '### Próximas datas\n- 2026-12-06 · 19:00–20:00\n- 2026-12-13 · 20:00–21:00 · mudou de 2026-12-13 19:00\n' +
        '- ~~2026-12-20 · 19:00–20:00~~ · cancelado\n- 2026-12-27 · 19:00–20:00\n',
    ),
    text,
  );
  const dates = text.split('\n').filter((l) => l.startsWith('- '));
  assert.equal(dates.at(-1), '- 2026-01-24 · 19:00–20:00'.replace('2026-01', '2027-01'), '8 weeks');
});

test('names: characters that break files are left out, and a taken name gets (2)', async () => {
  await fs.writeFile(path.join(vault, INBOX, '2026-12-05 AG votação.md'), 'minha nota');
  google.add('events', ev('AG: votação?', 5, 18));
  await run();
  assert.deepEqual(await list(INBOX), ['2026-12-05 AG votação (2).md', '2026-12-05 AG votação.md']);
  assert.equal(await read(`${INBOX}/2026-12-05 AG votação.md`), 'minha nota');
});

// --- Moving, renaming, deleting ------------------------------------------------------------------

test('a moved and renamed note is found by evento_id and still updated; no duplicate', async () => {
  google.add('events', ev('Concerto', 6, 21, { id: 'c1' }));
  await run();
  await fs.mkdir(path.join(vault, 'Música'));
  await fs.rename(path.join(vault, INBOX, '2026-12-06 Concerto.md'), path.join(vault, 'Música', 'O concerto do ano.md'));
  google.find('c1')!.location = 'Coliseu';
  await run();
  assert.deepEqual(await list(INBOX), []);
  assert.equal(prop(await read('Música/O concerto do ano.md'), 'local'), 'Coliseu');
});

test('a deleted note is never created again, even when the event changes', async () => {
  google.add('events', ev('Ginásio', 4, 7, { id: 'g1' }));
  await run();
  await fs.rm(path.join(vault, INBOX, '2026-12-04 Ginásio.md'));
  await run();
  google.find('g1')!.title = 'Ginásio (novo)';
  await run();
  now = at(3, 10);
  await run();
  assert.deepEqual(await list(INBOX), []);
});

test('a deleted series note stays deleted while the series continues', async () => {
  google.add('todo', ...weekly('w', 'Regar plantas', 2, 9, 20));
  await run();
  await fs.rm(path.join(vault, INBOX, 'Regar plantas.md'));
  for (let week = 0; week < 12; week++) {
    now = new Date(at(1, 10).getTime() + week * 7 * 86_400_000);
    await run();
  }
  assert.deepEqual(await list(INBOX), []);
});

test('if the state is lost, existing notes are found instead of duplicated', async () => {
  google.add('events', ev('Teatro', 7, 21, { id: 't1' }));
  await run();
  state = emptyState();
  await run();
  assert.deepEqual(await list(INBOX), ['2026-12-07 Teatro.md']);
});

// --- Updates -------------------------------------------------------------------------------------

test('a changed event updates only the owned parts; my notes and properties stay byte for byte', async () => {
  google.add('events', ev('Dentista', 9, 10, { id: 'd1', location: 'Clínica A', description: 'Levar exames' }));
  await run();
  const file = `${INBOX}/2026-12-09 Dentista.md`;
  const mine = (await read(file))
    .replace('estado_evento: agendado\n', 'estado_evento: agendado\ntags: saude\n')
    .replace('local: Clínica A\n', '')
    .replace('## Notas\n', '## Notas\nPerguntar pelo siso.\n');
  await fs.writeFile(path.join(vault, file), mine);

  const d = google.find('d1')!;
  d.when = { allDay: false, start: at(10, 15), end: at(10, 16) };
  d.location = 'Clínica B';
  d.description = 'Levar exames e RX';
  await run();
  const text = await read(file);
  assert.equal(prop(text, 'data'), '2026-12-10');
  assert.equal(prop(text, 'hora'), '"15:00–16:00"');
  assert.equal(prop(text, 'local'), undefined, 'a property I deleted is not added back');
  assert.ok(text.includes('%% vault-sync:start evento %%\nLevar exames e RX\n%% vault-sync:end evento %%'));
  assert.ok(text.includes('tags: saude\n'));
  assert.ok(text.endsWith('## Notas\nPerguntar pelo siso.\n'));
  assert.equal(await list(INBOX).then((l) => l.length), 1, 'the name stays: notes are never renamed');
});

test('nothing is written when nothing changed', async () => {
  google.add('events', ev('Yoga', 4, 18), ...weekly('s', 'Coro', 3, 20, 3));
  await run();
  const io = await run();
  assert.equal(io.writes, 0);
});

test('a cancelled or deleted event marks its note cancelado; the note stays', async () => {
  google.add('events', ev('Feira', 6, 10, { id: 'f1' }), ev('Cinema', 7, 21, { id: 'c2' }));
  await run();
  google.find('f1')!.cancelled = true;
  google.remove('c2');
  await run();
  assert.equal(prop(await read(`${INBOX}/2026-12-06 Feira.md`), 'estado_evento'), 'cancelado');
  assert.equal(prop(await read(`${INBOX}/2026-12-07 Cinema.md`), 'estado_evento'), 'cancelado');
  assert.equal(prop(await read(`${INBOX}/2026-12-07 Cinema.md`), 'data'), '2026-12-07', 'last known date kept');
});

test('an event moved beyond the window is still followed', async () => {
  google.add('events', ev('Exame', 5, 9, { id: 'x1' }));
  await run();
  google.find('x1')!.when = { allDay: false, start: at(30, 9), end: at(30, 10) };
  await run();
  assert.equal(prop(await read(`${INBOX}/2026-12-05 Exame.md`), 'data'), '2026-12-30');
});

test('after an event has passed, its note is no longer updated', async () => {
  google.add('events', ev('Almoço', 2, 13, { id: 'a1' }));
  await run();
  now = at(4, 10);
  google.find('a1')!.location = 'mudou depois';
  await run();
  assert.equal(prop(await read(`${INBOX}/2026-12-02 Almoço.md`), 'local'), '');
});

test('a series that ends or is deleted is marked terminado, and then left alone', async () => {
  google.add('todo', ...weekly('fim', 'Curso', 3, 18, 2), ...weekly('del', 'Clube de leitura', 4, 19, 5));
  await run();
  now = at(11, 10); // after the last Curso
  google.deletedSeries.add('del');
  await run();
  const curso = await read(`${INBOX}/Curso.md`);
  assert.equal(prop(curso, 'estado_evento'), 'terminado');
  assert.equal(prop(await read(`${INBOX}/Clube de leitura.md`), 'estado_evento'), 'terminado');
  google.deletedSeries.delete('del');
  const io = await run();
  assert.equal(io.writes, 0, 'no longer updated');
  assert.equal(await read(`${INBOX}/Curso.md`), curso);
});

// --- When notes can't be created -------------------------------------------------------------------

test('without the template, no notes are created and the status line says why', async () => {
  await fs.rm(path.join(vault, PT_LAYOUT.eventTemplate));
  google.add('events', ev('Festa', 5, 21));
  await run();
  assert.deepEqual(await list(INBOX), []);
  assert.match(await today(), /⚠️ NotesBook: modelo "80 🧩 Templates\/Evento do calendário\.md" não encontrado/);
});

test('without the rule folder, no folder is created and the status line says so', async () => {
  await fs.rm(path.join(vault, CLUB), { recursive: true });
  google.add('primary', ev('Assembleia', 5, 15));
  await run();
  await assert.rejects(fs.stat(path.join(vault, CLUB)));
  assert.match(await today(), /pasta "Clubs\/Book Club\/Inbox" não encontrada/);
});

test('dry run: nothing is created', async () => {
  google.add('events', ev('Festa', 5, 21));
  const io = await run(true);
  assert.ok(io.writes > 0);
  assert.deepEqual(await list(INBOX), []);
});

// --- The agenda links each event to its note ----------------------------------------------------------

/** Today's event lines in the "📅 Agenda" callout. */
async function agendaEvents(): Promise<string[]> {
  const lines = (await today()).split('\n');
  // After the callout's title and its events heading.
  const from = lines.findIndex((l) => l.startsWith('> [!calendar|day]')) + 2;
  // The events: the callout's lines up to its tasks, its end, or the section's.
  const to = lines.findIndex((l, i) => i >= from && (l === '' || l === '>' || !l.startsWith('>')));
  return lines.slice(from, to);
}

test('agenda: an event with a note links to it; one without a note stays plain text', async () => {
  google.agenda = true;
  google.add('events', ev('Jantar com a Ana', 1, 20, { id: 'j1' }));
  google.add('health', ev('Consulta *anual*', 1, 15)); // an ignored calendar: no note
  await run();
  assert.deepEqual(await agendaEvents(), [
    '> - ▶ **15:00–16:00** · Consulta \\*anual\\* · *Health*',
    `> - **20:00–21:00** · [[${INBOX}/2026-12-01 Jantar com a Ana|Jantar com a Ana]] · *Events*`,
  ]);
});

test('agenda: every occurrence links to its series note; one note per occurrence links each to its own', async () => {
  google.agenda = true;
  google.add('todo', ...weekly('rev', 'Revisão semanal', 1, 19, 3));
  google.add('primary', ...weekly('ag', 'Reunião de direção', 1, 18, 3));
  await run();
  assert.deepEqual(await agendaEvents(), [
    `> - ▶ **18:00–19:00** · [[${CLUB}/2026-12-01 Reunião de direção|Reunião de direção]] · *Book Club*`,
    `> - **19:00–20:00** · [[${INBOX}/Revisão semanal|Revisão semanal]] · *To Do*`,
  ]);
  // A week later: the series note again; the occurrence's own (new) note.
  now = at(8, 10);
  await run();
  const lines = (await read('50 📔 Diário/2026/12/2026-12-08.md')).split('\n');
  assert.ok(lines.includes(`> - ▶ **18:00–19:00** · [[${CLUB}/2026-12-08 Reunião de direção|Reunião de direção]] · *Book Club*`), lines.join('\n'));
  assert.ok(lines.includes(`> - **19:00–20:00** · [[${INBOX}/Revisão semanal|Revisão semanal]] · *To Do*`), lines.join('\n'));
});

test('agenda: a moved note is linked at its new path; a deleted one is plain text again', async () => {
  google.agenda = true;
  google.add('events', ev('Concerto', 1, 21, { id: 'c1' }));
  await run();
  await fs.mkdir(path.join(vault, 'Música'));
  await fs.rename(path.join(vault, INBOX, '2026-12-01 Concerto.md'), path.join(vault, 'Música', 'O concerto do ano.md'));
  await run();
  assert.deepEqual(await agendaEvents(), ['> - ▶ **21:00–22:00** · [[Música/O concerto do ano|Concerto]] · *Events*']);
  await fs.rm(path.join(vault, 'Música', 'O concerto do ano.md'));
  await run();
  assert.deepEqual(await agendaEvents(), ['> - ▶ **21:00–22:00** · Concerto · *Events*']);
});

test('agenda: | [ ] and # in a title never break the link', async () => {
  google.agenda = true;
  google.add('events', ev('Ensaio | coro [extra] #2', 1, 18, { id: 'x1' }));
  await run();
  const [line] = await agendaEvents();
  const note = (await list(INBOX))[0].replace(/\.md$/, '');
  assert.equal(line, `> - ▶ **18:00–19:00** · [[${INBOX}/${note}|Ensaio ｜ coro ［extra］ ＃2]] · *Events*`);
  assert.equal(line.match(/\[\[|\]\]|\|/g)!.join(' '), '[[ | ]]', 'one link, one divider');
});

// --- Title rules -------------------------------------------------------------------------------------------

const RPG = '20 🎲 RPG/Sessões';
const RPG_TEMPLATE = '80 🧩 Templates/Sessão RPG.md';

test('title rules: matched without case or accents, the first wins, and the rest follow the calendar', () => {
  const rules: TitleRule[] = [
    { match: 'startsWith', text: 'rpg', folder: RPG, template: RPG_TEMPLATE, perSeries: false },
    { match: 'contains', text: 'Reuniao', folder: CLUB, template: '', perSeries: true },
    { match: 'contains', text: 'rpg', folder: 'never', template: '', perSeries: true },
  ];
  assert.equal(matchRule(rules, 'RPG: Daggerheart'), 0);
  assert.equal(matchRule(rules, 'Sessão de rpg'), 2, 'contains, not starts with');
  assert.equal(matchRule(rules, 'REUNIÃO  de direção'), 1);
  assert.equal(matchRule(rules, 'Jantar'), -1);
  const cal = { notes: { kind: 'ignore' as const }, titleRules: rules };
  assert.deepEqual(notePlace(cal, 'rpg one-shot', 'T/Evento.md'), { folder: RPG, template: RPG_TEMPLATE, perSeries: false, rule: 0 });
  assert.deepEqual(notePlace(cal, 'Reunião', 'T/Evento.md'), { folder: CLUB, template: 'T/Evento.md', perSeries: true, rule: 1 });
  assert.equal(notePlace(cal, 'Jantar', 'T/Evento.md'), null, 'an ignored calendar: only what its rules match');
  assert.equal(notePlace({ notes: INBOX_RULE }, 'Jantar', 'T/Evento.md')!.folder, INBOX);
});

test('title rules in the settings: checked, and "occurrence" or "series" as for a calendar', () => {
  const base = { vaultPath: 'C:/v', oauth: { clientId: 'x', clientSecret: 'y' } };
  const cal = (titleRules: unknown) => validateConfig({ ...base, accounts: [{ key: 'p', calendars: [{ id: 'c', name: 'C', titleRules }] }] });
  assert.deepEqual(cal([{ match: 'startsWith', text: ' RPG ', folder: RPG, template: RPG_TEMPLATE, recurring: 'occurrence' }]).config!.accounts[0].calendars[0].titleRules, [
    { match: 'startsWith', text: 'RPG', folder: RPG, template: RPG_TEMPLATE, perSeries: false },
  ]);
  assert.deepEqual(cal(undefined).config!.accounts[0].calendars[0].titleRules, []);
  assert.deepEqual(cal([{ match: 'equals', text: '', folder: '../x', template: 'T/x' }]).errors.map((e) => e.field), [
    'accounts[0].calendars[0].titleRules[0].match',
    'accounts[0].calendars[0].titleRules[0].text',
    'accounts[0].calendars[0].titleRules[0].folder',
    'accounts[0].calendars[0].titleRules[0].template',
  ]);
});

test("a title rule picks a new note's folder and template; notes already made never move", async () => {
  await fs.mkdir(path.join(vault, RPG), { recursive: true });
  await fs.writeFile(path.join(vault, RPG_TEMPLATE), TEMPLATE.replace('## Notas', '## Sessão'));
  config.accounts[0].calendars[0].titleRules = [
    { match: 'startsWith', text: 'rpg', folder: RPG, template: RPG_TEMPLATE, perSeries: false },
    { match: 'contains', text: 'reuniao', folder: CLUB, template: '', perSeries: true },
  ];
  google.add('events', ev('RPG Daggerheart', 2, 20, { id: 'r1' }), ev('Reunião geral', 3, 18, { id: 'g1' }), ev('Jantar', 4, 21, { id: 'j1' }));
  await run();
  assert.deepEqual(await list(RPG), ['2026-12-02 RPG Daggerheart.md']);
  assert.match(await read(`${RPG}/2026-12-02 RPG Daggerheart.md`), /## Sessão\n$/);
  assert.deepEqual(await list(CLUB), ['2026-12-03 Reunião geral.md']);
  assert.deepEqual(await list(INBOX), ['2026-12-04 Jantar.md']);

  // Rules changed: the notes stay; only new events follow the new rules.
  config.accounts[0].calendars[0].titleRules = [];
  google.add('events', ev('RPG night', 5, 20, { id: 'r2' }));
  await run();
  assert.deepEqual(await list(RPG), ['2026-12-02 RPG Daggerheart.md']);
  assert.deepEqual(await list(INBOX), ['2026-12-04 Jantar.md', '2026-12-05 RPG night.md']);
});

test("an ignored calendar's rule makes notes for the events it matches only; a missing folder or template is a warning", async () => {
  const health = config.accounts[0].calendars.find((c) => c.notes.kind === 'ignore')!;
  health.titleRules = [{ match: 'contains', text: 'consulta', folder: INBOX, template: '', perSeries: true }];
  google.add(health.id, ev('Consulta anual', 2, 9, { id: 'h1' }), ev('Análises', 3, 9, { id: 'h2' }));
  await run();
  assert.deepEqual(await list(INBOX), ['2026-12-02 Consulta anual.md']);

  health.titleRules = [{ match: 'contains', text: 'analises', folder: 'Nope', template: 'T/Nope.md', perSeries: true }];
  const warnings: string[] = [];
  await updateEventNotes({ config, google, state, io: new VaultIO(false, () => {}), log: quiet, now }, warnings);
  assert.deepEqual(warnings, ['modelo "T/Nope.md" não encontrado; não foram criadas notas de eventos']);
  health.titleRules[0].template = '';
  warnings.length = 0;
  await updateEventNotes({ config, google, state, io: new VaultIO(false, () => {}), log: quiet, now }, warnings);
  assert.deepEqual(warnings, [`pasta "Nope" não encontrada; não foram criadas notas do calendário "${health.name}"`]);
});

test("the Calendars screen's preview: each event's note place, a series once, and the rules' missing folders", async () => {
  config.accounts[0].calendars[0].titleRules = [
    { match: 'startsWith', text: 'rpg', folder: RPG, template: RPG_TEMPLATE, perSeries: false },
    { match: 'contains', text: 'x', folder: CLUB, template: 'T/Falta.md', perSeries: true },
  ];
  google.add('events', ev('RPG Daggerheart', 2, 20, { id: 'r1' }), ...weekly('s', 'Jantar', 3, 21, 2));
  const p = await calendarPreview(config, (a, id, from, to) => google.upcomingEvents(a, id, from, to), now);
  const events = p.rows.filter((r) => r.calendarId === 'events').map((r) => [r.date, r.title, r.folder, r.rule, r.series]);
  assert.deepEqual(events, [
    ['2026-12-02', 'RPG Daggerheart', RPG, 0, false],
    ['2026-12-03', 'Jantar', INBOX, -1, true],
  ]);
  assert.deepEqual(p.warnings.map((w) => w.field), ['accounts[0].calendars[0].titleRules[0].folder', 'accounts[0].calendars[0].titleRules[0].template', 'accounts[0].calendars[0].titleRules[1].template']);
});

test("a title rule's own template needs what the event template needs: the vault check checks it, once", () => {
  config.accounts[0].calendars[0].titleRules = [
    { match: 'startsWith', text: 'rpg', folder: RPG, template: RPG_TEMPLATE, perSeries: false },
    { match: 'contains', text: 'one-shot', folder: RPG, template: RPG_TEMPLATE, perSeries: false },
    { match: 'contains', text: 'x', folder: INBOX, template: '', perSeries: true },
  ];
  const reqs = noteRequirements(config).filter((r) => r.id.startsWith('rule-template:'));
  assert.deepEqual(reqs.map((r) => [r.path, r.properties.map((p) => p.key).includes('evento_id'), r.sections.map((s) => s.name)]), [[RPG_TEMPLATE, true, ['evento']]]);
});
